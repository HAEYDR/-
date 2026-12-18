import crypto from 'crypto';
import { Router } from 'express';
import { and, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  gymLogos,
  gymMembers,
  gymMembershipPlans,
  gyms,
  notifications,
  passwordResetTokens,
  platformSettings,
  roles,
  userAvatars,
  userSessions,
  users,
} from '../../db/schema.ts';
import { ensureDefaultGymPaymentMethods } from '../../db/seed.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import {
  checkLoginRateLimit,
  clearLoginRateLimit,
  extractRequestIp,
  hashPassword,
  hashToken,
  parseAndValidateUploadedImageDataUrl,
  parsePositiveInt,
  recordLoginFailure,
  verifyPassword,
} from '../../lib/security.ts';
import { normalizeInviteCode } from '../../lib/subscription-logic.ts';
import {
  clearUserSessionCookie,
  createUserSessionCookie,
  loadAuthUserById,
  requireAuth,
  type AuthRequest,
} from '../../middleware/auth.ts';

const router = Router();

async function createUniqueInviteCode(txClient: Pick<typeof db, 'select'> = db): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const code = `GYM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const [exists] = await txClient
      .select({ id: gyms.id })
      .from(gyms)
      .where(eq(gyms.inviteCode, code))
      .limit(1);
    if (!exists) return code;
  }
  return `GYM-${Date.now().toString(36).toUpperCase()}`;
}

async function sendPasswordResetEmailIfConfigured(params: {
  email: string | null;
  fullName: string;
  resetCode: string;
}): Promise<boolean> {
  if (!params.email) return false;
  const resendApiKey = process.env['RESEND_API_KEY'];
  const webhookUrl = process.env['SMTP_WEBHOOK_URL'];
  const fromEmail = process.env['SMTP_FROM'] || 'noreply@gymmanager.iq';

  try {
    if (resendApiKey) {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [params.email],
          subject: 'رمز استعادة كلمة المرور — Gym Manager Iraq',
          html: `<div dir="rtl" style="font-family:sans-serif;line-height:1.7"><p>مرحباً ${params.fullName}،</p><p>رمز استعادة كلمة المرور الخاص بك هو:</p><p style="font-size:20px;font-weight:bold;letter-spacing:2px">${params.resetCode}</p><p>الرمز صالح لمدة 30 دقيقة.</p></div>`,
        }),
      });
      return resp.ok;
    }

    if (webhookUrl) {
      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'password_reset',
          to: params.email,
          fullName: params.fullName,
          resetCode: params.resetCode,
        }),
      });
      return resp.ok;
    }
  } catch (err) {
    console.error('External password reset dispatch failed:', err);
  }
  return false;
}

function isDemoModeEnabled(): boolean {
  const flag = process.env['ALLOW_DEMO_MODE'];
  if (flag === 'false') return false;
  if (process.env['NODE_ENV'] === 'production') {
    return flag === 'true';
  }
  return true;
}

function makeSlug(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const rand = crypto.randomBytes(3).toString('hex');
  return `${base || 'gym'}-${rand}`;
}

function getPlatformOwnerEnvConfig() {
  const email = (process.env['PLATFORM_OWNER_EMAIL'] || '').trim().toLowerCase();
  const passcode = (process.env['PLATFORM_OWNER_PASSCODE'] || '').trim();
  return { email, passcode };
}

async function countActiveSuperAdmins(): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`COUNT(*)` })
    .from(users)
    .where(and(eq(users.roleId, 1), eq(users.isActive, true), eq(users.isDemo, false)));
  return Number(row?.total || 0);
}

router.get('/session', async (req: AuthRequest, res) => {
  try {
    if (!req.authUser) {
      res.json({ user: null });
      return;
    }
    res.json({ user: req.authUser });
  } catch (error) {
    console.error('Session check error:', error);
    res.status(500).json({ error: 'Failed to load session.' });
  }
});

router.get('/platform-owner-status', async (_req, res) => {
  try {
    const superAdminCount = await countActiveSuperAdmins();
    const { email, passcode } = getPlatformOwnerEnvConfig();
    res.json({
      hasSuperAdmin: superAdminCount > 0,
      passcodeEnabled: passcode.length > 0,
      googleOwnerEmailConfigured: email.length > 0,
    });
  } catch (error) {
    console.error('Platform owner status error:', error);
    res.status(500).json({ error: 'Failed to check platform owner status.' });
  }
});

router.post('/platform-owner-bootstrap', async (req, res) => {
  try {
    const fullName = String(req.body?.fullName || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (fullName.length < 2) {
      res.status(400).json({ error: 'يرجى إدخال الاسم الكامل للمالك الرئيسي.' });
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح.' });
      return;
    }
    if (password.length < 10) {
      res.status(400).json({ error: 'كلمة مرور المالك الرئيسي يجب أن تكون 10 أحرف على الأقل.' });
      return;
    }

    const reqIp = extractRequestIp(req);
    const rateKey = `bootstrap:${reqIp}`;
    const rateCheck = checkLoginRateLimit(rateKey);
    if (!rateCheck.allowed) {
      res.status(429).json({ error: 'تم تجاوز عدد المحاولات المسموح به. يرجى المحاولة لاحقاً.' });
      return;
    }

    const outcome = await db.transaction(async (tx) => {
      const [existingSuper] = await tx
        .select({ total: sql<number>`COUNT(*)` })
        .from(users)
        .where(and(eq(users.roleId, 1), eq(users.isActive, true), eq(users.isDemo, false)));
      if (Number(existingSuper?.total || 0) > 0) {
        return { errorStatus: 403, error: 'تم إعداد حساب المالك الرئيسي مسبقاً. يرجى تسجيل الدخول.' };
      }

      const [dupEmail] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(sql`LOWER(${users.email})`, email))
        .limit(1);
      if (dupEmail) {
        return { errorStatus: 409, error: 'هذا البريد الإلكتروني مستخدم في حساب صالة آخر. يرجى استخدام بريد خاص بالمالك الرئيسي.' };
      }

      const [created] = await tx
        .insert(users)
        .values({
          roleId: 1,
          gymId: null,
          fullName,
          email,
          passwordHash: hashPassword(password),
          preferredLang: req.body?.preferredLang === 'en' ? 'en' : 'ar',
          themePreference: 'dark',
          isActive: true,
          isDemo: false,
          emailVerified: true,
          lastLoginAt: new Date(),
        })
        .returning();

      await tx.insert(auditLogs).values({
        actorUserId: created.id,
        action: 'platform_owner.bootstrapped',
        entityType: 'user',
        entityId: String(created.id),
        ipAddress: reqIp,
      });

      return { userRow: created };
    });

    if ('error' in outcome) {
      recordLoginFailure(rateKey);
      res.status(outcome.errorStatus ?? 400).json({ error: outcome.error });
      return;
    }

    clearLoginRateLimit(rateKey);
    const { token } = await createUserSessionCookie(
      req,
      res,
      outcome.userRow.id,
      outcome.userRow.tokenVersion,
      true,
    );
    const authUser = await loadAuthUserById(outcome.userRow.id);
    res.status(201).json({ user: authUser, token });
  } catch (error) {
    console.error('Platform owner bootstrap error:', error);
    res.status(500).json({ error: 'تعذر إعداد حساب المالك الرئيسي.' });
  }
});

router.post('/platform-owner-login', async (req, res) => {
  try {
    const { email: envEmail, passcode: envPasscode } = getPlatformOwnerEnvConfig();
    if (!envPasscode) {
      res.status(403).json({ error: 'رمز دخول المالك الرئيسي غير مفعل على الخادم.' });
      return;
    }

    const submitted = String(req.body?.passcode || '').trim();
    const rememberMe = Boolean(req.body?.rememberMe);
    const reqIp = extractRequestIp(req);
    const rateKey = `owner-passcode:${reqIp}`;
    const rateCheck = checkLoginRateLimit(rateKey);
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSec));
      res.status(429).json({ error: 'تم تجاوز محاولات الدخول المسموحة. حاول بعد قليل.' });
      return;
    }

    const a = crypto.createHash('sha256').update(submitted).digest();
    const b = crypto.createHash('sha256').update(envPasscode).digest();
    if (!submitted || !crypto.timingSafeEqual(a, b)) {
      recordLoginFailure(rateKey);
      res.status(401).json({ error: 'رمز المالك الرئيسي غير صحيح.' });
      return;
    }
    clearLoginRateLimit(rateKey);

    let [ownerUser] = await db
      .select()
      .from(users)
      .where(and(eq(users.roleId, 1), eq(users.isActive, true), eq(users.isDemo, false)))
      .limit(1);

    if (!ownerUser) {
      const targetEmail = envEmail || 'platform-owner@gymmanager.iq';
      const [collision] = await db
        .select({ id: users.id, roleId: users.roleId })
        .from(users)
        .where(eq(sql`LOWER(${users.email})`, targetEmail))
        .limit(1);
      const safeEmail = collision && collision.roleId !== 1 ? `superadmin+${Date.now()}@gymmanager.iq` : targetEmail;

      const [created] = await db
        .insert(users)
        .values({
          roleId: 1,
          gymId: null,
          fullName: 'مالك المنصة الرئيسي',
          email: safeEmail,
          preferredLang: 'ar',
          themePreference: 'dark',
          isActive: true,
          isDemo: false,
          emailVerified: true,
          lastLoginAt: new Date(),
        })
        .returning();
      ownerUser = created;
    } else {
      await db
        .update(users)
        .set({ lastLoginAt: new Date(), updatedAt: new Date() })
        .where(eq(users.id, ownerUser.id));
    }

    const { token } = await createUserSessionCookie(
      req,
      res,
      ownerUser.id,
      ownerUser.tokenVersion,
      rememberMe,
    );
    const authUser = await loadAuthUserById(ownerUser.id);
    await db.insert(auditLogs).values({
      actorUserId: ownerUser.id,
      action: 'platform_owner.passcode_login',
      entityType: 'user',
      entityId: String(ownerUser.id),
      ipAddress: reqIp,
    });
    res.json({ user: authUser, token });
  } catch (error) {
    console.error('Platform owner login error:', error);
    res.status(500).json({ error: 'تعذر تسجيل دخول المالك الرئيسي.' });
  }
});

router.get('/demo-accounts', async (_req, res) => {
  try {
    if (!isDemoModeEnabled()) {
      res.json({ accounts: [], demoModeEnabled: false });
      return;
    }
    const rows = await db
      .select({
        id: users.id,
        roleKey: roles.key,
        roleNameAr: roles.nameAr,
        roleNameEn: roles.nameEn,
        fullName: users.fullName,
        email: users.email,
        gymName: gyms.name,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .leftJoin(gyms, eq(users.gymId, gyms.id))
      .where(and(eq(users.isDemo, true), eq(users.isActive, true)))
      .orderBy(users.roleId, users.id);

    res.json({ accounts: rows, demoModeEnabled: true });
  } catch (error) {
    console.error('Failed to list demo accounts:', error);
    res.status(500).json({ error: 'Failed to load demo accounts.' });
  }
});

router.post('/demo-login', async (req, res) => {
  try {
    if (!isDemoModeEnabled()) {
      res.status(403).json({ error: 'وضع الحسابات التجريبية معطل حالياً.' });
      return;
    }
    const userId = parsePositiveInt(req.body?.userId);
    const roleKey = typeof req.body?.roleKey === 'string' ? req.body.roleKey : null;

    let targetUser: typeof users.$inferSelect | undefined;
    if (userId) {
      const [row] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, userId), eq(users.isDemo, true), eq(users.isActive, true)))
        .limit(1);
      targetUser = row;
    } else if (roleKey && roleKey !== 'super_admin') {
      const [row] = await db
        .select({ user: users })
        .from(users)
        .innerJoin(roles, eq(users.roleId, roles.id))
        .where(and(eq(roles.key, roleKey), eq(users.isDemo, true), eq(users.isActive, true)))
        .limit(1);
      targetUser = row?.user;
    }

    if (!targetUser) {
      res.status(404).json({ error: 'Demo account is unavailable or disabled.' });
      return;
    }

    await db
      .update(users)
      .set({ lastLoginAt: new Date() })
      .where(eq(users.id, targetUser.id));

    const { token } = await createUserSessionCookie(
      req,
      res,
      targetUser.id,
      targetUser.tokenVersion,
      false,
    );
    const authUser = await loadAuthUserById(targetUser.id);
    res.json({ user: authUser, token });
  } catch (error) {
    console.error('Demo login failed:', error);
    res.status(500).json({ error: 'Demo login failed.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const identifier = String(req.body?.identifier || req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const rememberMe = Boolean(req.body?.rememberMe);

    if (!identifier || !password) {
      res.status(400).json({ error: 'يرجى إدخال البريد/الهاتف وكلمة المرور.' });
      return;
    }

    const reqIp = extractRequestIp(req);
    const rateKey = `${reqIp}:${identifier}`;
    const rateCheck = checkLoginRateLimit(rateKey);
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSec));
      res.status(429).json({
        error: `تم تجاوز الحد المسموح من محاولات الدخول الفاشلة. يرجى المحاولة بعد ${Math.ceil(rateCheck.retryAfterSec / 60)} دقيقة.`,
      });
      return;
    }

    const [found] = await db
      .select()
      .from(users)
      .where(
        or(
          eq(sql`LOWER(${users.email})`, identifier),
          eq(users.phone, identifier),
          eq(sql`LOWER(${users.username})`, identifier),
        ),
      )
      .limit(1);

    if (!found || !found.isActive || !verifyPassword(password, found.passwordHash)) {
      recordLoginFailure(rateKey);
      res.status(401).json({ error: 'بيانات تسجيل الدخول غير صحيحة.' });
      return;
    }

    clearLoginRateLimit(rateKey);

    await db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, found.id));

    const { token } = await createUserSessionCookie(
      req,
      res,
      found.id,
      found.tokenVersion,
      rememberMe,
    );
    const authUser = await loadAuthUserById(found.id);

    await db.insert(auditLogs).values({
      gymId: found.gymId,
      actorUserId: found.id,
      action: 'auth.login',
      entityType: 'user',
      entityId: String(found.id),
      ipAddress: extractRequestIp(req),
    });

    res.json({ user: authUser, token });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'تعذر إتمام تسجيل الدخول.' });
  }
});

router.post('/firebase', async (req, res) => {
  try {
    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice('Bearer '.length).trim()
      : '';
    const idToken = String(req.body?.idToken || bearer || '').trim();
    const rememberMe = Boolean(req.body?.rememberMe);

    if (!idToken) {
      res.status(400).json({ error: 'Missing Firebase ID token.' });
      return;
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = decoded.email ? decoded.email.trim().toLowerCase() : null;

    let [found] = await db
      .select()
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);

    if (!found && email) {
      const [byEmail] = await db
        .select()
        .from(users)
        .where(eq(sql`LOWER(${users.email})`, email))
        .limit(1);
      found = byEmail;
    }

    if (!found && email) {
      const { email: envOwnerEmail } = getPlatformOwnerEnvConfig();
      if (envOwnerEmail && email === envOwnerEmail && Boolean(decoded.email_verified)) {
        const [createdOwner] = await db
          .insert(users)
          .values({
            uid: decoded.uid,
            roleId: 1,
            gymId: null,
            fullName: decoded.name || 'مالك المنصة الرئيسي',
            email,
            preferredLang: 'ar',
            themePreference: 'dark',
            isActive: true,
            isDemo: false,
            emailVerified: true,
            lastLoginAt: new Date(),
          })
          .returning();
        found = createdOwner;
      }
    }

    if (!found) {
      res.json({
        user: null,
        needsRegistration: true,
        firebaseProfile: {
          uid: decoded.uid,
          email: email || '',
          fullName: decoded.name || '',
          avatarUrl: decoded.picture || null,
        },
      });
      return;
    }

    if (!found.isActive) {
      res.status(403).json({ error: 'هذا الحساب معطل حالياً.' });
      return;
    }

    await db
      .update(users)
      .set({
        uid: decoded.uid,
        emailVerified: Boolean(decoded.email_verified),
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, found.id));

    const { token } = await createUserSessionCookie(
      req,
      res,
      found.id,
      found.tokenVersion,
      rememberMe,
    );
    const authUser = await loadAuthUserById(found.id);
    res.json({ user: authUser, token, needsRegistration: false });
  } catch (error) {
    console.error('Firebase auth error:', error);
    res.status(401).json({ error: 'فشل التحقق من حساب Google / Firebase.' });
  }
});

router.post('/register-gym', async (req, res) => {
  try {
    const {
      gymName,
      city,
      address,
      ownerName,
      email,
      phone,
      password,
      logoDataUrl,
      termsAccepted,
      firebaseIdToken,
      preferredLang,
    } = req.body || {};

    if (termsAccepted !== true) {
      res.status(400).json({ error: 'يجب الموافقة على الشروط والأحكام وسياسة الخصوصية.' });
      return;
    }
    if (!gymName || String(gymName).trim().length < 2) {
      res.status(400).json({ error: 'يرجى إدخال اسم الصالة الرياضية.' });
      return;
    }
    if (!ownerName || String(ownerName).trim().length < 2) {
      res.status(400).json({ error: 'يرجى إدخال اسم صاحب الصالة.' });
      return;
    }

    let verifiedUid: string | null = null;
    let verifiedEmail: string | null = email ? String(email).trim().toLowerCase() : null;
    let emailVerified = false;

    if (firebaseIdToken) {
      const decoded = await adminAuth.verifyIdToken(String(firebaseIdToken));
      verifiedUid = decoded.uid;
      if (decoded.email) verifiedEmail = decoded.email.toLowerCase();
      emailVerified = Boolean(decoded.email_verified);
    } else {
      if (!verifiedEmail || !password || String(password).length < 8) {
        res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني وكلمة مرور لا تقل عن 8 أحرف.' });
        return;
      }
    }

    let parsedLogo: ReturnType<typeof parseAndValidateUploadedImageDataUrl> | null = null;
    if (logoDataUrl) {
      parsedLogo = parseAndValidateUploadedImageDataUrl(logoDataUrl, 1.5 * 1024 * 1024);
      if (!parsedLogo.ok) {
        res.status(400).json({ error: parsedLogo.error });
        return;
      }
    }

    if (verifiedEmail) {
      const [existingEmail] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(sql`LOWER(${users.email})`, verifiedEmail))
        .limit(1);
      if (existingEmail) {
        res.status(409).json({ error: 'البريد الإلكتروني مسجل مسبقاً.' });
        return;
      }
    }

    const cleanPhone = phone ? String(phone).trim() : null;
    if (cleanPhone) {
      const [existingPhone] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.phone, cleanPhone))
        .limit(1);
      if (existingPhone) {
        res.status(409).json({ error: 'رقم الهاتف مسجل بحساب آخر مسبقاً.' });
        return;
      }
    }

    const passwordHash = password ? hashPassword(String(password)) : null;
    const [settingsRow] = await db.select({ autoApproveGyms: platformSettings.autoApproveGyms }).from(platformSettings).limit(1);
    const initialGymStatus = settingsRow?.autoApproveGyms ? 'active' : 'pending_subscription';

    const { createdGym, createdOwner } = await db.transaction(async (tx) => {
      const inviteCode = await createUniqueInviteCode(tx);
      const [gymRow] = await tx
        .insert(gyms)
        .values({
          slug: makeSlug(String(gymName)),
          inviteCode,
          name: String(gymName).trim(),
          city: String(city || 'بغداد').trim(),
          address: address ? String(address).trim() : null,
          phone: cleanPhone,
          email: verifiedEmail,
          status: initialGymStatus,
          verifiedAt: initialGymStatus === 'active' ? new Date() : null,
          isDemo: false,
        })
        .returning();

      if (parsedLogo && parsedLogo.ok) {
        await tx.insert(gymLogos).values({
          gymId: gymRow.id,
          mimeType: parsedLogo.mimeType,
          fileSizeBytes: parsedLogo.sizeBytes,
          dataBase64: parsedLogo.base64,
        });
        const logoUrl = `/api/public/gyms/${gymRow.id}/logo?v=${Date.now()}`;
        await tx.update(gyms).set({ logoUrl }).where(eq(gyms.id, gymRow.id));
        gymRow.logoUrl = logoUrl;
      }

      await ensureDefaultGymPaymentMethods(gymRow.id, tx);

      // Seed baseline Monthly & Annual plans so owner can customize or use immediately
      await tx.insert(gymMembershipPlans).values([
        {
          gymId: gymRow.id,
          nameAr: 'اشتراك شهري',
          nameEn: 'Monthly Plan',
          description: 'صلاحية دخول كاملة لمدة 30 يوماً',
          durationDays: 30,
          priceIqd: 50000,
          discountIqd: 0,
          isActive: true,
        },
        {
          gymId: gymRow.id,
          nameAr: 'اشتراك سنوي',
          nameEn: 'Annual Plan',
          description: 'اشتراك سنوي مخفض لمدة 365 يوماً',
          durationDays: 365,
          priceIqd: 500000,
          discountIqd: 0,
          isPromo: true,
          isActive: true,
        },
      ]);

      const [ownerRow] = await tx
        .insert(users)
        .values({
          uid: verifiedUid,
          roleId: 2, // Strictly enforce gym_owner role; ignore any client-supplied roleId
          gymId: gymRow.id,
          fullName: String(ownerName).trim(),
          email: verifiedEmail,
          phone: cleanPhone,
          passwordHash,
          preferredLang: preferredLang === 'en' ? 'en' : 'ar',
          themePreference: 'dark',
          isActive: true,
          isDemo: false,
          emailVerified,
          lastLoginAt: new Date(),
        })
        .returning();

      await tx
        .update(gyms)
        .set({ ownerUserId: ownerRow.id })
        .where(eq(gyms.id, gymRow.id));

      gymRow.ownerUserId = ownerRow.id;

      await tx.insert(notifications).values({
        gymId: null,
        recipientUserId: null,
        targetScope: 'super_admin',
        title: `صالة جديدة مسجلة: ${gymRow.name}`,
        message: `قام ${ownerRow.fullName} بتسجيل صالة جديدة في ${gymRow.city} وهي بانتظار المراجعة وتفعيل الاشتراك.`,
        type: 'info',
        isRead: false,
      });

      return { createdGym: gymRow, createdOwner: ownerRow };
    });

    const { token } = await createUserSessionCookie(
      req,
      res,
      createdOwner.id,
      createdOwner.tokenVersion,
      true,
    );
    const authUser = await loadAuthUserById(createdOwner.id);
    res.status(201).json({ user: authUser, token, gym: createdGym });
  } catch (error) {
    console.error('Register gym error:', error);
    res.status(500).json({ error: 'حدث خطأ أثناء تسجيل الصالة.' });
  }
});

router.get('/gym-invite/:code', async (req, res) => {
  try {
    const normalized = normalizeInviteCode(String(req.params['code'] || ''));
    if (normalized.length < 4) {
      res.status(400).json({ error: 'رمز الدعوة غير صالح.' });
      return;
    }

    const [gym] = await db
      .select({
        id: gyms.id,
        name: gyms.name,
        city: gyms.city,
        address: gyms.address,
        logoUrl: gyms.logoUrl,
        inviteCode: gyms.inviteCode,
        status: gyms.status,
      })
      .from(gyms)
      .where(eq(sql`UPPER(${gyms.inviteCode})`, normalized))
      .limit(1);

    if (!gym) {
      res.status(404).json({ error: 'لم يتم العثور على صالة مرتبطة بهذا الرمز.' });
      return;
    }

    if (gym.status === 'suspended' || gym.status === 'rejected') {
      res.status(403).json({ error: 'هذه الصالة متوقفة حالياً ولا تستقبل تسجيلات جديدة.' });
      return;
    }

    res.json({ gym });
  } catch (error) {
    console.error('Lookup gym invite error:', error);
    res.status(500).json({ error: 'تعذر التحقق من رمز دعوة الصالة.' });
  }
});

router.post('/register-member', async (req, res) => {
  try {
    const {
      inviteCode,
      fullName,
      phone,
      email,
      password,
      avatarDataUrl,
      termsAccepted,
      preferredLang,
    } = req.body || {};

    if (termsAccepted !== true) {
      res.status(400).json({ error: 'يجب الموافقة على الشروط والأحكام.' });
      return;
    }

    const normalizedCode = normalizeInviteCode(String(inviteCode || ''));
    if (normalizedCode.length < 4) {
      res.status(400).json({ error: 'يرجى إدخال رمز دعوة الصالة أو مسح رمز QR الخاص بها.' });
      return;
    }

    if (!fullName || String(fullName).trim().length < 2) {
      res.status(400).json({ error: 'يرجى إدخال الاسم الكامل للعضو.' });
      return;
    }

    const cleanPhone = String(phone || '').trim();
    if (cleanPhone.length < 6) {
      res.status(400).json({ error: 'يرجى إدخال رقم هاتف صحيح.' });
      return;
    }

    if (!password || String(password).length < 8) {
      res.status(400).json({ error: 'يجب أن تكون كلمة المرور 8 أحرف على الأقل.' });
      return;
    }

    const cleanEmail = email ? String(email).trim().toLowerCase() : null;
    let parsedAvatar: ReturnType<typeof parseAndValidateUploadedImageDataUrl> | null = null;
    if (avatarDataUrl) {
      parsedAvatar = parseAndValidateUploadedImageDataUrl(avatarDataUrl, 1.5 * 1024 * 1024);
      if (!parsedAvatar.ok) {
        res.status(400).json({ error: parsedAvatar.error });
        return;
      }
    }

    const [targetGym] = await db
      .select()
      .from(gyms)
      .where(eq(sql`UPPER(${gyms.inviteCode})`, normalizedCode))
      .limit(1);

    if (!targetGym) {
      res.status(404).json({ error: 'رمز الدعوة غير صحيح أو غير مرتبط بصالة مسجلة.' });
      return;
    }

    if (targetGym.status === 'suspended' || targetGym.status === 'rejected') {
      res.status(403).json({ error: 'هذه الصالة متوقفة حالياً عن استقبال أعضاء جدد.' });
      return;
    }

    if (cleanEmail) {
      const [dupEmail] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(sql`LOWER(${users.email})`, cleanEmail))
        .limit(1);
      if (dupEmail) {
        res.status(409).json({ error: 'البريد الإلكتروني مسجل بحساب آخر مسبقاً.' });
        return;
      }
    }

    const [dupPhone] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.phone, cleanPhone))
      .limit(1);
    if (dupPhone) {
      res.status(409).json({ error: 'رقم الهاتف مسجل بحساب آخر مسبقاً.' });
      return;
    }

    const passwordHash = hashPassword(String(password));
    const memberCode = `GM-${targetGym.id}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const createdUser = await db.transaction(async (tx) => {
      const [userRow] = await tx
        .insert(users)
        .values({
          roleId: 5, // Strictly member role
          gymId: targetGym.id,
          fullName: String(fullName).trim(),
          phone: cleanPhone,
          email: cleanEmail,
          passwordHash,
          preferredLang: preferredLang === 'en' ? 'en' : 'ar',
          themePreference: 'dark',
          isActive: true,
          isDemo: false,
          lastLoginAt: new Date(),
        })
        .returning();

      if (parsedAvatar && parsedAvatar.ok) {
        await tx.insert(userAvatars).values({
          userId: userRow.id,
          mimeType: parsedAvatar.mimeType,
          fileSizeBytes: parsedAvatar.sizeBytes,
          dataBase64: parsedAvatar.base64,
        });
        const avatarUrl = `/api/account/avatar/${userRow.id}?v=${Date.now()}`;
        await tx.update(users).set({ avatarUrl }).where(eq(users.id, userRow.id));
      }

      await tx.insert(gymMembers).values({
        gymId: targetGym.id,
        userId: userRow.id,
        memberCode,
        fullName: String(fullName).trim(),
        phone: cleanPhone,
        email: cleanEmail,
        status: 'inactive',
        isDemo: false,
      });

      await tx.insert(notifications).values({
        gymId: targetGym.id,
        recipientUserId: null,
        targetScope: 'gym_admins',
        title: `انضمام عضو جديد: ${String(fullName).trim()}`,
        message: `انضم ${String(fullName).trim()} (${cleanPhone}) إلى ${targetGym.name} عبر رمز الدعوة.`,
        type: 'info',
        isRead: false,
      });

      return userRow;
    });

    const { token } = await createUserSessionCookie(
      req,
      res,
      createdUser.id,
      createdUser.tokenVersion,
      true,
    );
    const authUser = await loadAuthUserById(createdUser.id);
    res.status(201).json({ user: authUser, token });
  } catch (error) {
    console.error('Register member error:', error);
    res.status(500).json({ error: 'تعذر إتمام تسجيل العضو.' });
  }
});

router.post('/forgot-password', async (req, res) => {
  try {
    const identifier = String(req.body?.identifier || '').trim().toLowerCase();
    if (!identifier) {
      res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني أو رقم الهاتف.' });
      return;
    }

    const [found] = await db
      .select({ id: users.id, email: users.email, fullName: users.fullName, isDemo: users.isDemo })
      .from(users)
      .where(
        or(
          eq(sql`LOWER(${users.email})`, identifier),
          eq(users.phone, identifier),
        ),
      )
      .limit(1);

    let emailDispatched = false;
    if (found && !found.isDemo) {
      const rawToken = crypto.randomBytes(4).toString('hex').toUpperCase();
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      await db.insert(passwordResetTokens).values({
        userId: found.id,
        tokenHash,
        expiresAt,
        ipAddress: extractRequestIp(req),
      });
      emailDispatched = await sendPasswordResetEmailIfConfigured({
        email: found.email,
        fullName: found.fullName,
        resetCode: rawToken,
      });
    }

    res.json({
      ok: true,
      emailDispatched,
      message:
        'إذا كان الحساب مسجلاً لدينا، تم إنشاء طلب استعادة كلمة المرور. يرجى التحقق من البريد الإلكتروني أو مراجعة إدارة الصالة لاستلام رمز الاستعادة وإدخاله أدناه.',
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'تعذر معالجة طلب استعادة كلمة المرور.' });
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    if (!token || newPassword.length < 8) {
      res.status(400).json({ error: 'الرمز غير صالح أو كلمة المرور أقل من 8 أحرف.' });
      return;
    }

    const tokenHash = hashToken(token);
    const [resetRow] = await db
      .select()
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!resetRow) {
      res.status(400).json({ error: 'رمز الاستعادة منتهي الصلاحية أو غير صالح.' });
      return;
    }

    const nextHash = hashPassword(newPassword);
    await db
      .update(users)
      .set({
        passwordHash: nextHash,
        tokenVersion: sql`${users.tokenVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, resetRow.userId));

    await db
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.id, resetRow.id));

    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(eq(userSessions.userId, resetRow.userId));

    res.json({ ok: true });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'تعذر تحديث كلمة المرور.' });
  }
});

router.post('/logout', async (req: AuthRequest, res) => {
  try {
    if (req.sessionId) {
      await db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(eq(userSessions.id, req.sessionId));
    }
    clearUserSessionCookie(res);
    res.json({ ok: true });
  } catch (error) {
    console.error('Logout error:', error);
    clearUserSessionCookie(res);
    res.json({ ok: true });
  }
});

router.post('/logout-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.authUser!.id;
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(eq(userSessions.userId, userId));

    await db
      .update(users)
      .set({
        tokenVersion: sql`${users.tokenVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    clearUserSessionCookie(res);
    res.json({ ok: true });
  } catch (error) {
    console.error('Logout all error:', error);
    res.status(500).json({ error: 'تعذر تسجيل الخروج من جميع الأجهزة.' });
  }
});

export default router;
