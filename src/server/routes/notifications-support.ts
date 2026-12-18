import { Router } from 'express';
import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  gymMembers,
  gyms,
  notificationReads,
  notifications,
  supportTickets,
  users,
} from '../../db/schema.ts';
import { runExpiryReminderSweep } from '../../db/seed.ts';
import { parsePositiveInt } from '../../lib/security.ts';
import {
  requireAuth,
  requireGymScope,
  requireRole,
  type AuthRequest,
} from '../../middleware/auth.ts';

const router = Router();
router.use(requireAuth);

function buildVisibleNotificationCondition(user: NonNullable<AuthRequest['authUser']>) {
  if (user.roleKey === 'super_admin') {
    return or(
      eq(notifications.recipientUserId, user.id),
      eq(notifications.targetScope, 'super_admin'),
      eq(notifications.targetScope, 'all'),
    );
  }
  if (user.roleKey === 'gym_owner' || user.roleKey === 'gym_staff') {
    return or(
      eq(notifications.recipientUserId, user.id),
      and(
        eq(notifications.gymId, user.gymId ?? -1),
        inArray(notifications.targetScope, ['gym_admins', 'gym_staff', 'gym_all', 'all']),
      ),
    );
  }
  if (user.roleKey === 'trainer') {
    return or(
      eq(notifications.recipientUserId, user.id),
      and(
        eq(notifications.gymId, user.gymId ?? -1),
        inArray(notifications.targetScope, ['trainer', 'gym_all', 'all']),
      ),
    );
  }
  // member
  return or(
    eq(notifications.recipientUserId, user.id),
    and(
      eq(notifications.gymId, user.gymId ?? -1),
      inArray(notifications.targetScope, ['member', 'gym_all', 'all']),
      isNull(notifications.recipientUserId),
    ),
  );
}

router.get('/notifications', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    // Trigger 3-day automated expiry reminder sweep scoped safely
    await runExpiryReminderSweep(user.roleKey === 'super_admin' ? null : user.gymId);

    const visibleCond = buildVisibleNotificationCondition(user);
    const rows = await db
      .select({
        notification: notifications,
        readId: notificationReads.id,
      })
      .from(notifications)
      .leftJoin(
        notificationReads,
        and(
          eq(notificationReads.notificationId, notifications.id),
          eq(notificationReads.userId, user.id),
        ),
      )
      .where(visibleCond)
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    const items = rows.map((r) => ({
      id: r.notification.id,
      gymId: r.notification.gymId,
      recipientUserId: r.notification.recipientUserId,
      targetScope: r.notification.targetScope,
      title: r.notification.title,
      message: r.notification.message,
      type: r.notification.type,
      isRead: Boolean(r.readId) || r.notification.isRead,
      createdAt: r.notification.createdAt.toISOString(),
    }));

    const unreadCount = items.filter((n) => !n.isRead).length;
    res.json({ notifications: items, unreadCount });
  } catch (error) {
    console.error('Fetch notifications error:', error);
    res.status(500).json({ error: 'تعذر جلب الإشعارات.' });
  }
});

router.patch('/notifications/:id/read', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const notificationId = parsePositiveInt(req.params['id']);
    if (!notificationId) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }

    const visibleCond = buildVisibleNotificationCondition(user);
    const [target] = await db
      .select({ id: notifications.id, recipientUserId: notifications.recipientUserId })
      .from(notifications)
      .where(and(eq(notifications.id, notificationId), visibleCond))
      .limit(1);

    if (!target) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }

    const [already] = await db
      .select({ id: notificationReads.id })
      .from(notificationReads)
      .where(
        and(
          eq(notificationReads.notificationId, notificationId),
          eq(notificationReads.userId, user.id),
        ),
      )
      .limit(1);

    if (!already) {
      await db.insert(notificationReads).values({
        notificationId,
        userId: user.id,
      });
    }

    if (target.recipientUserId === user.id) {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.id, notificationId));
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({ error: 'تعذر تحديث حالة الإشعار.' });
  }
});

router.post('/notifications/read-all', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const visibleCond = buildVisibleNotificationCondition(user);

    const visible = await db
      .select({
        id: notifications.id,
        recipientUserId: notifications.recipientUserId,
        readId: notificationReads.id,
      })
      .from(notifications)
      .leftJoin(
        notificationReads,
        and(
          eq(notificationReads.notificationId, notifications.id),
          eq(notificationReads.userId, user.id),
        ),
      )
      .where(visibleCond);

    const unreadIds = visible.filter((v) => !v.readId).map((v) => v.id);
    if (unreadIds.length > 0) {
      await db.insert(notificationReads).values(
        unreadIds.map((nid) => ({
          notificationId: nid,
          userId: user.id,
        })),
      );
    }

    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.recipientUserId, user.id));

    res.json({ ok: true, markedCount: unreadIds.length });
  } catch (error) {
    console.error('Mark all notifications read error:', error);
    res.status(500).json({ error: 'تعذر تحديد الإشعارات كمقروءة.' });
  }
});

router.post('/notifications/trigger-expiry-reminders', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    if (!['super_admin', 'gym_owner', 'gym_staff'].includes(user.roleKey)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const sent = await runExpiryReminderSweep(user.roleKey === 'super_admin' ? null : user.gymId);
    res.json({ ok: true, remindersSent: sent });
  } catch (error) {
    console.error('Trigger expiry reminders error:', error);
    res.status(500).json({ error: 'Failed to trigger expiry reminders.' });
  }
});

router.get(
  '/gym/notifications/sent',
  requireRole('gym_owner', 'gym_staff', 'super_admin'),
  requireGymScope,
  async (req: AuthRequest, res) => {
    try {
      const gymId = req.authUser!.gymId!;
      const rows = await db
        .select()
        .from(notifications)
        .where(
          and(
            eq(notifications.gymId, gymId),
            inArray(notifications.targetScope, ['member', 'trainer', 'gym_all']),
          ),
        )
        .orderBy(desc(notifications.createdAt))
        .limit(40);
      res.json({ notifications: rows });
    } catch (error) {
      console.error('Fetch sent gym notifications error:', error);
      res.status(500).json({ error: 'تعذر تحميل سجل إشعارات الصالة.' });
    }
  },
);

router.post(
  '/gym/notifications/broadcast',
  requireRole('gym_owner', 'gym_staff', 'super_admin'),
  requireGymScope,
  async (req: AuthRequest, res) => {
    try {
      const gymId = req.authUser!.gymId!;
      const title = String(req.body?.title || '').trim();
      const message = String(req.body?.message || '').trim();
      const type = ['info', 'warning', 'success', 'alert'].includes(req.body?.type)
        ? String(req.body.type)
        : 'info';
      const audience = String(req.body?.audience || 'all_members');
      const gymMemberId = parsePositiveInt(req.body?.gymMemberId);

      if (title.length < 2 || message.length < 3) {
        res.status(400).json({ error: 'يرجى كتابة عنوان ونص الإشعار.' });
        return;
      }

      let targetScope: 'member' | 'trainer' | 'gym_all' = 'member';
      let recipientUserId: number | null = null;

      if (audience === 'single_member') {
        if (!gymMemberId) {
          res.status(400).json({ error: 'يرجى اختيار العضو المستهدف.' });
          return;
        }
        const [member] = await db
          .select({ id: gymMembers.id, userId: gymMembers.userId, fullName: gymMembers.fullName })
          .from(gymMembers)
          .where(and(eq(gymMembers.id, gymMemberId), eq(gymMembers.gymId, gymId)))
          .limit(1);
        if (!member) {
          res.status(404).json({ error: 'العضو غير موجود ضمن هذه الصالة.' });
          return;
        }
        if (!member.userId) {
          res.status(400).json({ error: 'هذا العضو لا يملك حساب دخول لتطبيق الأعضاء لاستلام الإشعارات.' });
          return;
        }
        recipientUserId = member.userId;
        targetScope = 'member';
      } else if (audience === 'trainers') {
        targetScope = 'trainer';
      } else if (audience === 'all_gym') {
        targetScope = 'gym_all';
      } else {
        targetScope = 'member';
      }

      const [created] = await db
        .insert(notifications)
        .values({
          gymId,
          recipientUserId,
          targetScope,
          title: title.slice(0, 140),
          message: message.slice(0, 1000),
          type,
          isRead: false,
        })
        .returning();

      await db.insert(auditLogs).values({
        gymId,
        actorUserId: req.authUser!.id,
        action: 'gym.notification_sent',
        entityType: 'notification',
        entityId: String(created.id),
        details: `audience=${audience} scope=${targetScope}`,
      });

      res.status(201).json({ notification: created });
    } catch (error) {
      console.error('Broadcast gym notification error:', error);
      res.status(500).json({ error: 'تعذر إرسال الإشعار.' });
    }
  },
);

router.get('/support-tickets', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const baseQuery = db
      .select({
        ticket: supportTickets,
        gymName: gyms.name,
        creatorName: users.fullName,
      })
      .from(supportTickets)
      .leftJoin(gyms, eq(supportTickets.gymId, gyms.id))
      .leftJoin(users, eq(supportTickets.createdByUserId, users.id));

    const rows =
      user.roleKey === 'super_admin'
        ? await baseQuery.orderBy(desc(supportTickets.createdAt)).limit(100)
        : await baseQuery
            .where(
              user.gymId
                ? eq(supportTickets.gymId, user.gymId)
                : eq(supportTickets.createdByUserId, user.id),
            )
            .orderBy(desc(supportTickets.createdAt))
            .limit(50);

    res.json({
      tickets: rows.map((r) => ({
        ...r.ticket,
        gymName: r.gymName || null,
        creatorName: r.creatorName || null,
      })),
    });
  } catch (error) {
    console.error('List support tickets error:', error);
    res.status(500).json({ error: 'تعذر تحميل تذاكر الدعم.' });
  }
});

router.post('/support-tickets', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const subject = String(req.body?.subject || '').trim();
    const message = String(req.body?.message || '').trim();
    const priority = ['low', 'normal', 'high', 'urgent'].includes(req.body?.priority)
      ? req.body.priority
      : 'normal';

    if (subject.length < 3 || message.length < 5) {
      res.status(400).json({ error: 'يرجى كتابة عنوان وتفاصيل التذكرة.' });
      return;
    }

    const [created] = await db
      .insert(supportTickets)
      .values({
        gymId: user.gymId,
        createdByUserId: user.id,
        subject,
        message,
        priority,
        status: 'open',
      })
      .returning();

    await db.insert(notifications).values({
      gymId: null,
      recipientUserId: null,
      targetScope: 'super_admin',
      title: `تذكرة دعم جديدة: ${subject}`,
      message: `من ${user.fullName} (${user.gymName || 'حساب مباشر'})`,
      type: priority === 'urgent' || priority === 'high' ? 'warning' : 'info',
      isRead: false,
    });

    res.status(201).json({ ticket: created });
  } catch (error) {
    console.error('Create support ticket error:', error);
    res.status(500).json({ error: 'تعذر إرسال تذكرة الدعم.' });
  }
});

router.patch('/support-tickets/:id', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    if (user.roleKey !== 'super_admin') {
      res.status(403).json({ error: 'Only platform super admin can reply to support tickets.' });
      return;
    }

    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid support ticket ID.' });
      return;
    }
    const rawStatus = String(req.body?.status || 'in_progress');
    const status = ['open', 'in_progress', 'resolved', 'closed'].includes(rawStatus)
      ? rawStatus
      : 'in_progress';
    const adminReply = typeof req.body?.adminReply === 'string' ? req.body.adminReply.trim().slice(0, 2000) : undefined;

    const [updated] = await db
      .update(supportTickets)
      .set({
        status,
        ...(adminReply !== undefined ? { adminReply, repliedByUserId: user.id } : {}),
        updatedAt: new Date(),
      })
      .where(eq(supportTickets.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Support ticket not found.' });
      return;
    }

    await db.insert(notifications).values({
      gymId: updated.gymId,
      recipientUserId: updated.createdByUserId,
      targetScope: 'gym_admins',
      title: `رد الإدارة على تذكرة: ${updated.subject}`,
      message: adminReply || `تم تحديث حالة التذكرة إلى ${status}.`,
      type: 'success',
      isRead: false,
    });

    res.json({ ticket: updated });
  } catch (error) {
    console.error('Update support ticket error:', error);
    res.status(500).json({ error: 'تعذر تحديث التذكرة.' });
  }
});

export default router;
