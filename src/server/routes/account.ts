import { Router } from 'express';
import { and, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  gymMembers,
  trainers,
  userAvatars,
  userSessions,
  users,
} from '../../db/schema.ts';
import {
  hashPassword,
  parseAndValidateUploadedImageDataUrl,
  parsePositiveInt,
  sanitizeNotificationPrefs,
  verifyPassword,
} from '../../lib/security.ts';
import {
  loadAuthUserById,
  requireAuth,
  type AuthRequest,
} from '../../middleware/auth.ts';

const router = Router();

router.get('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const sessions = await db
      .select({
        id: userSessions.id,
        userAgent: userSessions.userAgent,
        ipAddress: userSessions.ipAddress,
        rememberMe: userSessions.rememberMe,
        lastActiveAt: userSessions.lastActiveAt,
        expiresAt: userSessions.expiresAt,
        createdAt: userSessions.createdAt,
      })
      .from(userSessions)
      .where(
        and(
          eq(userSessions.userId, user.id),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(userSessions.lastActiveAt));

    res.json({
      user,
      currentSessionId: req.sessionId || null,
      sessions,
    });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

router.patch('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = req.authUser!;
    const {
      fullName,
      firstName,
      lastName,
      username,
      phone,
      preferredLang,
      themePreference,
      notificationPrefs,
    } = req.body || {};

    const cleanFullName =
      typeof fullName === 'string' && fullName.trim().length >= 2
        ? fullName.trim().slice(0, 120)
        : current.fullName;

    const cleanUsername =
      typeof username === 'string' && username.trim().length > 0
        ? username.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 40)
        : current.username ?? null;

    if (cleanUsername) {
      const [conflict] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(sql`LOWER(${users.username})`, cleanUsername),
            ne(users.id, current.id),
          ),
        )
        .limit(1);
      if (conflict) {
        res.status(409).json({ error: 'اسم المستخدم مستخدم من قبل حساب آخر.' });
        return;
      }
    }

    const cleanPhone =
      typeof phone === 'string' ? phone.trim().slice(0, 30) || null : current.phone;

    const cleanLang = preferredLang === 'en' ? 'en' : preferredLang === 'ar' ? 'ar' : current.preferredLang;
    const cleanTheme =
      themePreference === 'light'
        ? 'light'
        : themePreference === 'dark'
          ? 'dark'
          : current.themePreference;

    const mergedNotifPrefs = notificationPrefs && typeof notificationPrefs === 'object'
      ? JSON.stringify(sanitizeNotificationPrefs(notificationPrefs, current.notificationPrefs))
      : undefined;

    await db
      .update(users)
      .set({
        fullName: cleanFullName,
        firstName: typeof firstName === 'string' ? firstName.trim().slice(0, 60) || null : current.firstName ?? null,
        lastName: typeof lastName === 'string' ? lastName.trim().slice(0, 60) || null : current.lastName ?? null,
        username: cleanUsername,
        phone: cleanPhone,
        preferredLang: cleanLang,
        themePreference: cleanTheme,
        ...(mergedNotifPrefs !== undefined ? { notificationPrefs: mergedNotifPrefs } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id));

    // Keep linked member/trainer display name & phone in sync inside same tenant
    if (current.roleKey === 'member' && current.gymId) {
      await db
        .update(gymMembers)
        .set({
          fullName: cleanFullName,
          ...(cleanPhone ? { phone: cleanPhone } : {}),
        })
        .where(and(eq(gymMembers.userId, current.id), eq(gymMembers.gymId, current.gymId)));
    } else if (current.roleKey === 'trainer' && current.gymId) {
      await db
        .update(trainers)
        .set({
          fullName: cleanFullName,
          ...(cleanPhone ? { phone: cleanPhone } : {}),
        })
        .where(and(eq(trainers.userId, current.id), eq(trainers.gymId, current.gymId)));
    }

    const updated = await loadAuthUserById(current.id);
    res.json({ user: updated });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'تعذر تحديث الملف الشخصي.' });
  }
});

router.patch('/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = req.authUser!;
    const { themePreference, preferredLang, notificationPrefs } = req.body || {};

    const updateSet: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (themePreference === 'dark' || themePreference === 'light') {
      updateSet.themePreference = themePreference;
    }
    if (preferredLang === 'ar' || preferredLang === 'en') {
      updateSet.preferredLang = preferredLang;
    }
    if (notificationPrefs && typeof notificationPrefs === 'object') {
      updateSet.notificationPrefs = JSON.stringify(
        sanitizeNotificationPrefs(notificationPrefs, current.notificationPrefs),
      );
    }

    await db.update(users).set(updateSet).where(eq(users.id, current.id));
    const updated = await loadAuthUserById(current.id);
    res.json({ user: updated });
  } catch (error) {
    console.error('Update preferences error:', error);
    res.status(500).json({ error: 'تعذر حفظ التفضيلات.' });
  }
});

router.put('/avatar', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.authUser!.id;
    const parsed = parseAndValidateUploadedImageDataUrl(req.body?.dataUrl, 1.5 * 1024 * 1024);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const [existing] = await db
      .select({ id: userAvatars.id })
      .from(userAvatars)
      .where(eq(userAvatars.userId, userId))
      .limit(1);

    if (existing) {
      await db
        .update(userAvatars)
        .set({
          mimeType: parsed.mimeType,
          fileSizeBytes: parsed.sizeBytes,
          dataBase64: parsed.base64,
          updatedAt: new Date(),
        })
        .where(eq(userAvatars.id, existing.id));
    } else {
      await db.insert(userAvatars).values({
        userId,
        mimeType: parsed.mimeType,
        fileSizeBytes: parsed.sizeBytes,
        dataBase64: parsed.base64,
      });
    }

    const avatarUrl = `/api/account/avatar/${userId}?v=${Date.now()}`;
    await db
      .update(users)
      .set({ avatarUrl, updatedAt: new Date() })
      .where(eq(users.id, userId));

    const updated = await loadAuthUserById(userId);
    res.json({ user: updated, avatarUrl });
  } catch (error) {
    console.error('Avatar upload error:', error);
    res.status(500).json({ error: 'تعذر حفظ الصورة الشخصية.' });
  }
});

router.delete('/avatar', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.authUser!.id;
    await db.delete(userAvatars).where(eq(userAvatars.userId, userId));
    await db
      .update(users)
      .set({ avatarUrl: null, updatedAt: new Date() })
      .where(eq(users.id, userId));

    const updated = await loadAuthUserById(userId);
    res.json({ user: updated });
  } catch (error) {
    console.error('Avatar delete error:', error);
    res.status(500).json({ error: 'تعذر حذف الصورة الشخصية.' });
  }
});

router.get('/avatar/:userId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const targetUserId = parsePositiveInt(req.params['userId']);
    if (!targetUserId) {
      res.status(400).json({ error: 'Invalid user id' });
      return;
    }

    const viewer = req.authUser!;
    if (viewer.id !== targetUserId && viewer.roleKey !== 'super_admin') {
      const [targetUser] = await db
        .select({ gymId: users.gymId })
        .from(users)
        .where(eq(users.id, targetUserId))
        .limit(1);
      if (!targetUser || !viewer.gymId || targetUser.gymId !== viewer.gymId) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
    }

    const [avatar] = await db
      .select()
      .from(userAvatars)
      .where(eq(userAvatars.userId, targetUserId))
      .limit(1);

    if (!avatar) {
      res.status(404).json({ error: 'Avatar not found' });
      return;
    }

    const buf = Buffer.from(avatar.dataBase64, 'base64');
    res.setHeader('Content-Type', avatar.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(buf);
  } catch (error) {
    console.error('Fetch avatar error:', error);
    res.status(500).json({ error: 'Failed to serve avatar.' });
  }
});

router.post('/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.authUser!.id;
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (newPassword.length < 8) {
      res.status(400).json({ error: 'يجب أن تكون كلمة المرور الجديدة 8 أحرف على الأقل.' });
      return;
    }

    const [row] = await db
      .select({ passwordHash: users.passwordHash, isDemo: users.isDemo })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (row.isDemo) {
      res.status(403).json({ error: 'لا يمكن تغيير كلمة المرور لحسابات التجربة.' });
      return;
    }

    if (row.passwordHash && !verifyPassword(currentPassword, row.passwordHash)) {
      res.status(401).json({ error: 'كلمة المرور الحالية غير صحيحة.' });
      return;
    }

    if (row.passwordHash && currentPassword === newPassword) {
      res.status(400).json({ error: 'يجب أن تختلف كلمة المرور الجديدة عن الحالية.' });
      return;
    }

    await db
      .update(users)
      .set({
        passwordHash: hashPassword(newPassword),
        tokenVersion: sql`${users.tokenVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    // Revoke other active sessions while keeping current session alive
    if (req.sessionId) {
      await db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(userSessions.userId, userId), ne(userSessions.id, req.sessionId)));
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'تعذر تغيير كلمة المرور.' });
  }
});

router.delete('/sessions/:sessionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const targetSessionId = String(req.params['sessionId'] || '');
    const userId = req.authUser!.id;

    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(userSessions.id, targetSessionId), eq(userSessions.userId, userId)));

    res.json({ ok: true });
  } catch (error) {
    console.error('Revoke session error:', error);
    res.status(500).json({ error: 'تعذر إنهاء الجلسة.' });
  }
});

export default router;
