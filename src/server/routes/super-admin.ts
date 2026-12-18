import { Router } from 'express';
import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  gymMembers,
  gyms,
  notifications,
  paymentReceipts,
  paymentRequests,
  platformPlans,
  platformSettings,
  platformSubscriptions,
  roles,
  supportTickets,
  users,
} from '../../db/schema.ts';
import {
  parseAndValidateUploadedImageDataUrl,
  parsePositiveInt,
  sanitizeExternalOrRelativeUrl,
} from '../../lib/security.ts';
import { validateGymStatusUpdate } from '../../lib/subscription-logic.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';

const router = Router();

router.use(requireAuth, requirePermission('platform:manage'));

function toBaghdadMonthKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
  }).format(date);
}

router.get('/overview', async (_req, res) => {
  try {
    const allGyms = await db.select().from(gyms).orderBy(desc(gyms.createdAt));
    const [totalMembersRow] = await db.select({ total: count() }).from(gymMembers);
    const [totalUsersRow] = await db.select({ total: count() }).from(users);
    const [openTicketsRow] = await db
      .select({ total: count() })
      .from(supportTickets)
      .where(eq(supportTickets.status, 'open'));

    const allRequests = await db
      .select({
        request: paymentRequests,
        gymName: gyms.name,
        gymCity: gyms.city,
        requesterName: users.fullName,
        receiptId: paymentReceipts.id,
        receiptFileName: paymentReceipts.fileName,
      })
      .from(paymentRequests)
      .innerJoin(gyms, eq(paymentRequests.gymId, gyms.id))
      .innerJoin(users, eq(paymentRequests.requestedByUserId, users.id))
      .leftJoin(paymentReceipts, eq(paymentReceipts.paymentRequestId, paymentRequests.id))
      .orderBy(desc(paymentRequests.createdAt))
      .limit(100);

    const [approvedRevenueRow] = await db
      .select({
        total: sql<number>`COALESCE(SUM(${paymentRequests.amountIqd}), 0)`,
      })
      .from(paymentRequests)
      .where(eq(paymentRequests.status, 'approved'));

    const recentLogs = await db
      .select({
        id: auditLogs.id,
        gymId: auditLogs.gymId,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        details: auditLogs.details,
        createdAt: auditLogs.createdAt,
        actorName: users.fullName,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(30);

    const activeSubs = await db
      .select()
      .from(platformSubscriptions)
      .orderBy(desc(platformSubscriptions.createdAt))
      .limit(100);

    const plans = await db
      .select()
      .from(platformPlans)
      .orderBy(asc(platformPlans.sortOrder), asc(platformPlans.id));

    const admins = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        isActive: users.isActive,
        isDemo: users.isDemo,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
        roleKey: roles.key,
        roleNameAr: roles.nameAr,
        roleNameEn: roles.nameEn,
        gymId: gyms.id,
        gymName: gyms.name,
        gymCity: gyms.city,
        gymStatus: gyms.status,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .leftJoin(gyms, eq(users.gymId, gyms.id))
      .where(sql`${users.roleId} IN (2, 3, 4)`)
      .orderBy(users.roleId, desc(users.createdAt));

    // Build 6-month revenue & subscription analytics
    const now = new Date();
    const arabicMonths = [
      'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
      'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
    ];
    const engMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlyAnalytics: Array<{
      monthKey: string;
      labelAr: string;
      labelEn: string;
      revenueIqd: number;
      newGyms: number;
      approvedSubscriptions: number;
    }> = [];
    const monthMap = new Map<string, (typeof monthlyAnalytics)[number]>();

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const entry = {
        monthKey,
        labelAr: arabicMonths[d.getMonth()],
        labelEn: engMonths[d.getMonth()],
        revenueIqd: 0,
        newGyms: 0,
        approvedSubscriptions: 0,
      };
      monthlyAnalytics.push(entry);
      monthMap.set(monthKey, entry);
    }

    for (const g of allGyms) {
      const key = toBaghdadMonthKey(g.createdAt);
      const m = monthMap.get(key);
      if (m) m.newGyms += 1;
    }

    for (const row of allRequests) {
      if (row.request.status === 'approved') {
        const refDate = row.request.paidAt || row.request.createdAt;
        const key = toBaghdadMonthKey(refDate);
        const m = monthMap.get(key);
        if (m) {
          m.revenueIqd += Number(row.request.amountIqd || 0);
          m.approvedSubscriptions += 1;
        }
      }
    }

    const pendingRequestsCount = allRequests.filter((r) => r.request.status === 'pending').length;

    res.json({
      kpis: {
        totalGyms: allGyms.length,
        activeGyms: allGyms.filter((g) => g.status === 'active').length,
        pendingGyms: allGyms.filter((g) => g.status === 'pending_subscription').length,
        suspendedGyms: allGyms.filter((g) => g.status === 'suspended').length,
        rejectedGyms: allGyms.filter((g) => g.status === 'rejected').length,
        totalMembers: Number(totalMembersRow?.total || 0),
        totalUsers: Number(totalUsersRow?.total || 0),
        totalAdmins: admins.length,
        openTickets: Number(openTicketsRow?.total || 0),
        pendingPaymentRequests: pendingRequestsCount,
        totalPlatformRevenueIqd: Number(approvedRevenueRow?.total || 0),
      },
      gyms: allGyms,
      admins,
      plans,
      paymentRequests: allRequests.map((row) => ({
        ...row.request,
        gymName: row.gymName,
        gymCity: row.gymCity,
        requesterName: row.requesterName,
        receiptId: row.receiptId ?? null,
        receiptFileName: row.receiptFileName ?? null,
      })),
      subscriptions: activeSubs,
      monthlyAnalytics,
      auditLogs: recentLogs,
    });
  } catch (error) {
    console.error('Super admin overview error:', error);
    res.status(500).json({ error: 'Failed to load super admin overview.' });
  }
});

router.patch('/gyms/:gymId/status', async (req: AuthRequest, res) => {
  try {
    const gymId = parsePositiveInt(req.params['gymId']);
    if (!gymId) {
      res.status(400).json({ error: 'Invalid gym ID.' });
      return;
    }

    const check = validateGymStatusUpdate({
      nextStatus: String(req.body?.status || ''),
      rejectionReason: req.body?.rejectionReason,
    });
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }

    const now = new Date();
    const [existing] = await db.select().from(gyms).where(eq(gyms.id, gymId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Gym not found.' });
      return;
    }

    const [updated] = await db
      .update(gyms)
      .set({
        status: check.status,
        rejectionReason: check.rejectionReason,
        reviewedAt: now,
        reviewedByUserId: req.authUser!.id,
        ...(check.status === 'active' && !existing.verifiedAt ? { verifiedAt: now } : {}),
        updatedAt: now,
      })
      .where(eq(gyms.id, gymId))
      .returning();

    const statusMsgAr =
      check.status === 'active'
        ? 'تم قبول وتفعيل صالتك على المنصة بنجاح.'
        : check.status === 'rejected'
          ? `تم رفض طلب انضمام الصالة. السبب: ${check.rejectionReason}`
          : check.status === 'suspended'
            ? 'تم تعليق حساب الصالة مؤقتاً من إدارة المنصة.'
            : `تم تحويل حالة "${updated.name}" إلى: بانتظار التفعيل.`;

    await db.insert(notifications).values({
      gymId: updated.id,
      recipientUserId: null,
      targetScope: 'gym_admins',
      title: 'تحديث حالة الصالة على المنصة',
      message: statusMsgAr,
      type: check.status === 'active' ? 'success' : check.status === 'rejected' ? 'alert' : 'warning',
      isRead: false,
    });

    await db.insert(auditLogs).values({
      gymId: updated.id,
      actorUserId: req.authUser!.id,
      action: 'super_admin.gym_status_updated',
      entityType: 'gym',
      entityId: String(updated.id),
      details: `status=${check.status}${check.rejectionReason ? ` reason=${check.rejectionReason}` : ''}`,
    });

    res.json({ gym: updated });
  } catch (error) {
    console.error('Update gym status error:', error);
    res.status(500).json({ error: 'Failed to update gym status.' });
  }
});

router.get('/admins', async (_req, res) => {
  try {
    const admins = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        isActive: users.isActive,
        isDemo: users.isDemo,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
        roleKey: roles.key,
        roleNameAr: roles.nameAr,
        roleNameEn: roles.nameEn,
        gymId: gyms.id,
        gymName: gyms.name,
        gymCity: gyms.city,
        gymStatus: gyms.status,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .leftJoin(gyms, eq(users.gymId, gyms.id))
      .where(sql`${users.roleId} IN (2, 3, 4)`)
      .orderBy(users.roleId, desc(users.createdAt));

    res.json({ admins });
  } catch (error) {
    console.error('List gym admins error:', error);
    res.status(500).json({ error: 'Failed to load gym administrators.' });
  }
});

router.patch('/admins/:userId', async (req: AuthRequest, res) => {
  try {
    const userId = parsePositiveInt(req.params['userId']);
    if (!userId || userId === req.authUser!.id) {
      res.status(400).json({ error: 'Invalid admin user ID.' });
      return;
    }

    const [target] = await db
      .select({ id: users.id, roleId: users.roleId, gymId: users.gymId, fullName: users.fullName })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    // Never allow touching super_admin accounts via gym admins endpoint
    if (target.roleId === 1 || ![2, 3, 4].includes(target.roleId)) {
      res.status(403).json({ error: 'Forbidden: Only gym admin/staff accounts can be managed here.' });
      return;
    }

    const nextActive = typeof req.body?.isActive === 'boolean' ? req.body.isActive : undefined;
    if (nextActive === undefined) {
      res.status(400).json({ error: 'isActive boolean is required.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({ isActive: nextActive, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        isActive: users.isActive,
        roleId: users.roleId,
        gymId: users.gymId,
      });

    await db.insert(auditLogs).values({
      gymId: target.gymId,
      actorUserId: req.authUser!.id,
      action: nextActive ? 'super_admin.admin_enabled' : 'super_admin.admin_disabled',
      entityType: 'user',
      entityId: String(target.id),
      details: `${target.fullName} isActive=${nextActive}`,
    });

    res.json({ admin: updated });
  } catch (error) {
    console.error('Update gym admin error:', error);
    res.status(500).json({ error: 'Failed to update gym admin account.' });
  }
});

router.get('/plans', async (_req, res) => {
  try {
    const plans = await db
      .select()
      .from(platformPlans)
      .orderBy(asc(platformPlans.sortOrder), asc(platformPlans.id));
    res.json({ plans });
  } catch (error) {
    console.error('List platform plans error:', error);
    res.status(500).json({ error: 'Failed to load platform plans.' });
  }
});

router.post('/plans', async (req: AuthRequest, res) => {
  try {
    const nameAr = String(req.body?.nameAr || '').trim();
    const nameEn = String(req.body?.nameEn || nameAr).trim();
    const descriptionAr = typeof req.body?.descriptionAr === 'string' ? req.body.descriptionAr.trim() : null;
    const descriptionEn = typeof req.body?.descriptionEn === 'string' ? req.body.descriptionEn.trim() : null;
    const durationDays = Number(req.body?.durationDays);
    const priceIqd = Number(req.body?.priceIqd);

    if (nameAr.length < 2 || !Number.isFinite(durationDays) || durationDays < 1 || !Number.isFinite(priceIqd) || priceIqd < 0) {
      res.status(400).json({ error: 'يرجى إدخال اسم الخطة ومدتها بالأيام وسعرها بالدينار بشكل صحيح.' });
      return;
    }

    const planKey =
      typeof req.body?.planKey === 'string' && req.body.planKey.trim()
        ? req.body.planKey.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')
        : `plan-${Date.now().toString(36)}`;

    const [created] = await db
      .insert(platformPlans)
      .values({
        planKey,
        nameAr,
        nameEn,
        descriptionAr,
        descriptionEn,
        durationDays: Math.round(durationDays),
        priceIqd: Math.round(priceIqd),
        isActive: req.body?.isActive !== false,
        sortOrder: Number.isFinite(Number(req.body?.sortOrder)) ? Number(req.body.sortOrder) : 10,
      })
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: req.authUser!.id,
      action: 'super_admin.plan_created',
      entityType: 'platform_plan',
      entityId: String(created.id),
      details: `${created.planKey} ${created.priceIqd} IQD / ${created.durationDays}d`,
    });

    res.status(201).json({ plan: created });
  } catch (error) {
    console.error('Create platform plan error:', error);
    res.status(500).json({ error: 'تعذر إنشاء خطة الاشتراك.' });
  }
});

router.patch('/plans/:planId', async (req: AuthRequest, res) => {
  try {
    const planId = parsePositiveInt(req.params['planId']);
    if (!planId) {
      res.status(400).json({ error: 'Invalid plan ID.' });
      return;
    }

    const [existing] = await db.select().from(platformPlans).where(eq(platformPlans.id, planId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }

    const nextNameAr = typeof req.body?.nameAr === 'string' && req.body.nameAr.trim().length >= 2 ? req.body.nameAr.trim() : existing.nameAr;
    const nextNameEn = typeof req.body?.nameEn === 'string' && req.body.nameEn.trim().length >= 2 ? req.body.nameEn.trim() : existing.nameEn;
    const nextDuration = req.body?.durationDays !== undefined ? Number(req.body.durationDays) : existing.durationDays;
    const nextPrice = req.body?.priceIqd !== undefined ? Number(req.body.priceIqd) : existing.priceIqd;
    const nextActive = typeof req.body?.isActive === 'boolean' ? req.body.isActive : existing.isActive;

    if (!Number.isFinite(nextDuration) || nextDuration < 1 || !Number.isFinite(nextPrice) || nextPrice < 0) {
      res.status(400).json({ error: 'مدة الخطة أو السعر غير صالح.' });
      return;
    }

    const [updated] = await db
      .update(platformPlans)
      .set({
        nameAr: nextNameAr,
        nameEn: nextNameEn,
        ...(typeof req.body?.descriptionAr === 'string' ? { descriptionAr: req.body.descriptionAr.trim() || null } : {}),
        ...(typeof req.body?.descriptionEn === 'string' ? { descriptionEn: req.body.descriptionEn.trim() || null } : {}),
        durationDays: Math.round(nextDuration),
        priceIqd: Math.round(nextPrice),
        isActive: nextActive,
        updatedAt: new Date(),
      })
      .where(eq(platformPlans.id, planId))
      .returning();

    // Keep baseline platformSettings in sync when monthly or annual plan price is updated
    if (existing.planKey === 'monthly' || existing.planKey === 'annual') {
      const [settingsRow] = await db.select().from(platformSettings).limit(1);
      if (settingsRow) {
        await db
          .update(platformSettings)
          .set({
            ...(existing.planKey === 'monthly' ? { monthlyPriceIqd: updated.priceIqd } : {}),
            ...(existing.planKey === 'annual' ? { annualPriceIqd: updated.priceIqd } : {}),
            updatedAt: new Date(),
          })
          .where(eq(platformSettings.id, settingsRow.id));
      }
    }

    res.json({ plan: updated });
  } catch (error) {
    console.error('Update platform plan error:', error);
    res.status(500).json({ error: 'تعذر تحديث خطة الاشتراك.' });
  }
});

router.delete('/plans/:planId', async (req: AuthRequest, res) => {
  try {
    const planId = parsePositiveInt(req.params['planId']);
    if (!planId) {
      res.status(400).json({ error: 'Invalid plan ID.' });
      return;
    }
    const [existing] = await db.select().from(platformPlans).where(eq(platformPlans.id, planId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    if (existing.planKey === 'monthly' || existing.planKey === 'annual') {
      res.status(400).json({ error: 'لا يمكن حذف الخطة الشهرية أو السنوية الأساسية — يمكنك تعديل سعرها أو مدتها.' });
      return;
    }
    await db.delete(platformPlans).where(eq(platformPlans.id, planId));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete platform plan error:', error);
    res.status(500).json({ error: 'تعذر حذف الخطة.' });
  }
});

router.get('/settings', async (_req, res) => {
  try {
    const [settings] = await db.select().from(platformSettings).limit(1);
    res.json({ settings: settings || null });
  } catch (error) {
    console.error('Get platform settings error:', error);
    res.status(500).json({ error: 'Failed to load platform settings.' });
  }
});

router.put('/settings', async (req: AuthRequest, res) => {
  try {
    const {
      platformName,
      supportEmail,
      supportPhone,
      autoApproveGyms,
      enabledPaymentMethodsJson,
      monthlyPriceIqd,
      annualPriceIqd,
      qiCardMerchantName,
      qiCardQrUrl,
      qiCardInstructions,
    } = req.body || {};

    const monthly = Number(monthlyPriceIqd);
    const annual = Number(annualPriceIqd);
    if (!Number.isFinite(monthly) || monthly <= 0 || !Number.isFinite(annual) || annual <= 0) {
      res.status(400).json({ error: 'يرجى إدخال أسعار صحيحة بالدينار العراقي.' });
      return;
    }

    let safeQrUrl: string | undefined;
    if (typeof qiCardQrUrl === 'string' && qiCardQrUrl.trim().length > 0) {
      if (qiCardQrUrl.startsWith('data:image/')) {
        const parsed = parseAndValidateUploadedImageDataUrl(qiCardQrUrl, 1.5 * 1024 * 1024);
        if (!parsed.ok) {
          res.status(400).json({ error: parsed.error });
          return;
        }
        safeQrUrl = `data:${parsed.mimeType};base64,${parsed.base64}`;
      } else {
        const sanitized = sanitizeExternalOrRelativeUrl(qiCardQrUrl, 500);
        if (!sanitized) {
          res.status(400).json({ error: 'رابط صورة QR يجب أن يكون رابط HTTPS صالحاً أو مساراً محلياً.' });
          return;
        }
        safeQrUrl = sanitized;
      }
    }

    const [existing] = await db.select().from(platformSettings).limit(1);
    let saved;
    if (existing) {
      const [updated] = await db
        .update(platformSettings)
        .set({
          ...(typeof platformName === 'string' && platformName.trim().length >= 2 ? { platformName: platformName.trim() } : {}),
          ...(typeof supportEmail === 'string' ? { supportEmail: supportEmail.trim() || null } : {}),
          ...(typeof supportPhone === 'string' ? { supportPhone: supportPhone.trim() || null } : {}),
          ...(typeof autoApproveGyms === 'boolean' ? { autoApproveGyms } : {}),
          ...(typeof enabledPaymentMethodsJson === 'string' ? { enabledPaymentMethodsJson } : {}),
          monthlyPriceIqd: Math.round(monthly),
          annualPriceIqd: Math.round(annual),
          qiCardMerchantName: String(qiCardMerchantName || existing.qiCardMerchantName).trim(),
          ...(safeQrUrl !== undefined ? { qiCardQrUrl: safeQrUrl } : {}),
          qiCardInstructions:
            typeof qiCardInstructions === 'string'
              ? qiCardInstructions.trim()
              : existing.qiCardInstructions,
          updatedAt: new Date(),
        })
        .where(eq(platformSettings.id, existing.id))
        .returning();
      saved = updated;
    } else {
      const [created] = await db
        .insert(platformSettings)
        .values({
          platformName: typeof platformName === 'string' && platformName.trim() ? platformName.trim() : 'Gym Manager Iraq',
          supportEmail: typeof supportEmail === 'string' ? supportEmail.trim() || null : null,
          supportPhone: typeof supportPhone === 'string' ? supportPhone.trim() || null : null,
          autoApproveGyms: Boolean(autoApproveGyms),
          enabledPaymentMethodsJson: typeof enabledPaymentMethodsJson === 'string' ? enabledPaymentMethodsJson : null,
          monthlyPriceIqd: Math.round(monthly),
          annualPriceIqd: Math.round(annual),
          qiCardMerchantName: String(qiCardMerchantName || 'Gym Manager Iraq').trim(),
          qiCardQrUrl: safeQrUrl || null,
          qiCardInstructions: typeof qiCardInstructions === 'string' ? qiCardInstructions.trim() : null,
        })
        .returning();
      saved = created;
    }

    // Keep baseline monthly & annual platformPlans prices in sync
    await db
      .update(platformPlans)
      .set({ priceIqd: saved.monthlyPriceIqd, updatedAt: new Date() })
      .where(and(eq(platformPlans.planKey, 'monthly')));
    await db
      .update(platformPlans)
      .set({ priceIqd: saved.annualPriceIqd, updatedAt: new Date() })
      .where(and(eq(platformPlans.planKey, 'annual')));

    await db.insert(auditLogs).values({
      actorUserId: req.authUser!.id,
      action: 'super_admin.settings_updated',
      entityType: 'platform_settings',
      entityId: String(saved.id),
    });

    res.json({ settings: saved });
  } catch (error) {
    console.error('Update platform settings error:', error);
    res.status(500).json({ error: 'تعذر حفظ إعدادات المنصة.' });
  }
});

export default router;
