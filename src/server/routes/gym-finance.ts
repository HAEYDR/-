import crypto from 'crypto';
import { Router } from 'express';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  gymExpenses,
  gymMemberSubscriptions,
  gymMembers,
  gymMembershipPlans,
  gymPaymentMethods,
  gymPayments,
  memberSubscriptionReceipts,
  notifications,
} from '../../db/schema.ts';
import { ensureDefaultGymPaymentMethods } from '../../db/seed.ts';
import {
  parseAndValidateUploadedImageDataUrl,
  parsePositiveInt,
  sanitizeExternalOrRelativeUrl,
} from '../../lib/security.ts';
import {
  canActivatePaidSubscription,
  computeFreezeSnapshot,
  computeSubscriptionEndDate,
  computeUnfrozenEndDate,
} from '../../lib/subscription-logic.ts';
import {
  requireAuth,
  requireGymScope,
  requirePermission,
  requireRole,
  type AuthRequest,
} from '../../middleware/auth.ts';

const router = Router();
router.use(requireAuth);

// Protected member subscription receipt binary endpoint
router.get('/member-subscriptions/:subId/receipt', async (req: AuthRequest, res) => {
  try {
    const subId = parsePositiveInt(req.params['subId']);
    if (!subId) {
      res.status(400).json({ error: 'Invalid subscription ID.' });
      return;
    }

    const [receipt] = await db
      .select()
      .from(memberSubscriptionReceipts)
      .where(eq(memberSubscriptionReceipts.subscriptionId, subId))
      .orderBy(desc(memberSubscriptionReceipts.createdAt))
      .limit(1);

    if (!receipt) {
      res.status(404).json({ error: 'Receipt not found.' });
      return;
    }

    const viewer = req.authUser!;
    let authorized = false;
    if (viewer.roleKey === 'super_admin') {
      authorized = true;
    } else if (
      viewer.gymId === receipt.gymId &&
      ['gym_owner', 'gym_staff'].includes(viewer.roleKey)
    ) {
      authorized = true;
    } else if (viewer.gymId === receipt.gymId && viewer.id === receipt.uploadedByUserId) {
      authorized = true;
    }

    if (!authorized) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const buf = Buffer.from(receipt.dataBase64, 'base64');
    res.setHeader('Content-Type', receipt.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(buf);
  } catch (error) {
    console.error('Serve member subscription receipt error:', error);
    res.status(500).json({ error: 'Failed to serve receipt.' });
  }
});

// Per-Gym Payment Methods (strictly separate from platform Qi Card billing)
router.get('/gym/payment-methods', requireGymScope, requireRole('gym_owner', 'gym_staff', 'super_admin'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    await ensureDefaultGymPaymentMethods(gymId);
    const methods = await db
      .select()
      .from(gymPaymentMethods)
      .where(eq(gymPaymentMethods.gymId, gymId))
      .orderBy(gymPaymentMethods.sortOrder, gymPaymentMethods.id);
    res.json({ methods });
  } catch (error) {
    console.error('List gym payment methods error:', error);
    res.status(500).json({ error: 'تعذر تحميل طرق الدفع.' });
  }
});

function validateOptionalQrImage(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === null || raw === '') return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false, error: 'صيغة صورة QR غير صالحة.' };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (trimmed.startsWith('data:image/')) {
    const parsed = parseAndValidateUploadedImageDataUrl(trimmed, 1.5 * 1024 * 1024);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return { ok: true, value: `data:${parsed.mimeType};base64,${parsed.base64}` };
  }
  const sanitized = sanitizeExternalOrRelativeUrl(trimmed, 500);
  if (!sanitized) {
    return { ok: false, error: 'رابط رمز QR يجب أن يكون صورة مرفوعة أو رابط HTTPS صالح.' };
  }
  return { ok: true, value: sanitized };
}

router.post('/gym/payment-methods', requireGymScope, requirePermission('finance:write'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const {
      methodKey,
      labelAr,
      labelEn,
      accountDetails,
      instructions,
      requiresReceipt,
      isEnabled,
      qrImageDataUrl,
    } = req.body || {};

    if (!labelAr || !methodKey) {
      res.status(400).json({ error: 'يرجى إدخال اسم ومفتاح وسيلة الدفع.' });
      return;
    }

    let safeQr: string | null = null;
    if (qrImageDataUrl !== undefined) {
      const checked = validateOptionalQrImage(qrImageDataUrl);
      if (!checked.ok) {
        res.status(400).json({ error: checked.error });
        return;
      }
      safeQr = checked.value;
    }

    const [created] = await db
      .insert(gymPaymentMethods)
      .values({
        gymId,
        methodKey: String(methodKey).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_'),
        labelAr: String(labelAr).trim(),
        labelEn: String(labelEn || labelAr).trim(),
        accountDetails: accountDetails ? String(accountDetails).trim() : null,
        instructions: instructions ? String(instructions).trim() : null,
        qrImageDataUrl: safeQr,
        requiresReceipt: Boolean(requiresReceipt),
        isEnabled: isEnabled !== false,
        sortOrder: 10,
      })
      .returning();

    res.status(201).json({ method: created });
  } catch (error) {
    console.error('Create payment method error:', error);
    res.status(500).json({ error: 'تعذر إضافة وسيلة الدفع.' });
  }
});

router.patch('/gym/payment-methods/:id', requireGymScope, requirePermission('finance:write'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid payment method ID.' });
      return;
    }
    const {
      labelAr,
      labelEn,
      accountDetails,
      instructions,
      requiresReceipt,
      isEnabled,
      qrImageDataUrl,
    } = req.body || {};

    let nextQrUpdate: { qrImageDataUrl: string | null } | undefined;
    if (qrImageDataUrl !== undefined) {
      const checked = validateOptionalQrImage(qrImageDataUrl);
      if (!checked.ok) {
        res.status(400).json({ error: checked.error });
        return;
      }
      nextQrUpdate = { qrImageDataUrl: checked.value };
    }

    const [updated] = await db
      .update(gymPaymentMethods)
      .set({
        ...(typeof labelAr === 'string' && labelAr.trim() ? { labelAr: labelAr.trim() } : {}),
        ...(typeof labelEn === 'string' && labelEn.trim() ? { labelEn: labelEn.trim() } : {}),
        ...(typeof accountDetails === 'string' ? { accountDetails: accountDetails.trim() || null } : {}),
        ...(typeof instructions === 'string' ? { instructions: instructions.trim() || null } : {}),
        ...(nextQrUpdate || {}),
        ...(typeof requiresReceipt === 'boolean' ? { requiresReceipt } : {}),
        ...(typeof isEnabled === 'boolean' ? { isEnabled } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(gymPaymentMethods.id, id), eq(gymPaymentMethods.gymId, gymId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Payment method not found.' });
      return;
    }
    res.json({ method: updated });
  } catch (error) {
    console.error('Update payment method error:', error);
    res.status(500).json({ error: 'تعذر تحديث وسيلة الدفع.' });
  }
});

// Member Subscriptions inside gym
router.get('/gym/member-subscriptions', requireGymScope, requirePermission('subscriptions:manage'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const rows = await db
      .select({
        sub: gymMemberSubscriptions,
        memberName: gymMembers.fullName,
        memberCode: gymMembers.memberCode,
        memberPhone: gymMembers.phone,
        planNameAr: gymMembershipPlans.nameAr,
        planNameEn: gymMembershipPlans.nameEn,
        durationDays: gymMembershipPlans.durationDays,
        receiptId: memberSubscriptionReceipts.id,
        receiptFileName: memberSubscriptionReceipts.fileName,
      })
      .from(gymMemberSubscriptions)
      .innerJoin(gymMembers, eq(gymMemberSubscriptions.gymMemberId, gymMembers.id))
      .innerJoin(gymMembershipPlans, eq(gymMemberSubscriptions.planId, gymMembershipPlans.id))
      .leftJoin(
        memberSubscriptionReceipts,
        eq(memberSubscriptionReceipts.subscriptionId, gymMemberSubscriptions.id),
      )
      .where(eq(gymMemberSubscriptions.gymId, gymId))
      .orderBy(desc(gymMemberSubscriptions.createdAt))
      .limit(100);

    res.json({
      subscriptions: rows.map((r) => ({
        ...r.sub,
        memberName: r.memberName,
        memberCode: r.memberCode,
        memberPhone: r.memberPhone,
        planNameAr: r.planNameAr,
        planNameEn: r.planNameEn,
        durationDays: r.durationDays,
        receiptId: r.receiptId ?? null,
        receiptFileName: r.receiptFileName ?? null,
      })),
    });
  } catch (error) {
    console.error('List member subscriptions error:', error);
    res.status(500).json({ error: 'تعذر تحميل اشتراكات الأعضاء.' });
  }
});

router.post('/gym/member-subscriptions', requireGymScope, requirePermission('subscriptions:manage'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const { gymMemberId, planId, paymentMethod, discountIqd, notes, paymentConfirmed } = req.body || {};

    const [member] = await db
      .select()
      .from(gymMembers)
      .where(and(eq(gymMembers.id, Number(gymMemberId)), eq(gymMembers.gymId, gymId)))
      .limit(1);
    const [plan] = await db
      .select()
      .from(gymMembershipPlans)
      .where(and(eq(gymMembershipPlans.id, Number(planId)), eq(gymMembershipPlans.gymId, gymId)))
      .limit(1);

    if (!member || !plan) {
      res.status(404).json({ error: 'العضو أو الباقة غير موجودة في صالتك.' });
      return;
    }

    const appliedDiscount = Math.max(0, Number(discountIqd ?? plan.discountIqd ?? 0));
    const netPrice = Math.max(0, plan.priceIqd - appliedDiscount);
    const isPaymentConfirmed = paymentConfirmed !== false;

    const guard = canActivatePaidSubscription({
      amountIqd: netPrice,
      hasPaymentConfirmation: isPaymentConfirmed,
    });
    if (!guard.allowed) {
      res.status(400).json({ error: guard.reason || 'لا يمكن تفعيل اشتراك مدفوع دون تأكيد الدفع.' });
      return;
    }

    const startDate = new Date();
    const now = startDate;
    const endDate = computeSubscriptionEndDate(startDate, plan.durationDays);
    const methodKey = String(paymentMethod || 'cash_at_desk').trim();

    const createdSub = await db.transaction(async (tx) => {
      const [subRow] = await tx
        .insert(gymMemberSubscriptions)
        .values({
          gymId,
          gymMemberId: member.id,
          planId: plan.id,
          status: 'active',
          startDate,
          endDate,
          pricePaidIqd: netPrice,
          discountAppliedIqd: appliedDiscount,
          paymentMethod: methodKey,
          approvedByUserId: req.authUser!.id,
          reviewedAt: now,
          notes: notes ? String(notes).trim() : null,
        })
        .returning();

      await tx.insert(gymPayments).values({
        gymId,
        gymMemberId: member.id,
        memberSubscriptionId: subRow.id,
        category: 'subscription',
        amountIqd: netPrice,
        paymentMethod: methodKey,
        notes: `تفعيل اشتراك: ${plan.nameAr}`,
        recordedByUserId: req.authUser!.id,
      });

      await tx
        .update(gymMembers)
        .set({ status: 'active' })
        .where(and(eq(gymMembers.id, member.id), eq(gymMembers.gymId, gymId)));

      if (member.userId) {
        await tx.insert(notifications).values({
          gymId,
          recipientUserId: member.userId,
          targetScope: 'member',
          title: 'تم تفعيل اشتراكك بنجاح',
          message: `تم تفعيل باقة "${plan.nameAr}" من ${startDate.toISOString().slice(0, 10)} حتى ${endDate.toISOString().slice(0, 10)}.`,
          type: 'success',
          isRead: false,
        });
      }

      return subRow;
    });

    res.status(201).json({ subscription: createdSub });
  } catch (error) {
    console.error('Create member subscription error:', error);
    res.status(500).json({ error: 'تعذر تفعيل اشتراك العضو.' });
  }
});

router.post('/gym/member-subscriptions/:subId/approve', requireGymScope, requirePermission('subscriptions:manage'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const subId = parsePositiveInt(req.params['subId']);
    if (!subId) {
      res.status(400).json({ error: 'Invalid subscription ID.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          sub: gymMemberSubscriptions,
          plan: gymMembershipPlans,
          member: gymMembers,
          receiptHash: memberSubscriptionReceipts.receiptHash,
        })
        .from(gymMemberSubscriptions)
        .innerJoin(gymMembershipPlans, eq(gymMemberSubscriptions.planId, gymMembershipPlans.id))
        .innerJoin(gymMembers, eq(gymMemberSubscriptions.gymMemberId, gymMembers.id))
        .leftJoin(
          memberSubscriptionReceipts,
          eq(memberSubscriptionReceipts.subscriptionId, gymMemberSubscriptions.id),
        )
        .where(and(eq(gymMemberSubscriptions.id, subId), eq(gymMemberSubscriptions.gymId, gymId)))
        .limit(1);

      if (!row) {
        return { errorStatus: 404, error: 'Subscription request not found.' };
      }

      if (row.sub.status !== 'pending') {
        return { errorStatus: 409, error: 'هذا الطلب تمت معالجته مسبقاً أو لم يعد قيد المراجعة.' };
      }

      const guard = canActivatePaidSubscription({
        amountIqd: row.sub.pricePaidIqd,
        hasPaymentConfirmation: true,
      });
      if (!guard.allowed) {
        return { errorStatus: 400, error: guard.reason || 'لا يمكن اعتماد الاشتراك دون تأكيد الدفع.' };
      }

      if (row.receiptHash) {
        const [dupApproved] = await tx
          .select({ subId: gymMemberSubscriptions.id })
          .from(memberSubscriptionReceipts)
          .innerJoin(
            gymMemberSubscriptions,
            eq(memberSubscriptionReceipts.subscriptionId, gymMemberSubscriptions.id),
          )
          .where(
            and(
              eq(memberSubscriptionReceipts.gymId, gymId),
              eq(memberSubscriptionReceipts.receiptHash, row.receiptHash),
              eq(gymMemberSubscriptions.status, 'active'),
              ne(gymMemberSubscriptions.id, subId),
            ),
          )
          .limit(1);
        if (dupApproved) {
          return { errorStatus: 409, error: 'تم اعتماد نفس صورة الإيصال في اشتراك آخر مسبقاً، يرجى رفض هذا الطلب المكرر.' };
        }
      }

      const startDate = new Date();
      const now = startDate;
      const endDate = computeSubscriptionEndDate(startDate, row.plan.durationDays);

      const [updated] = await tx
        .update(gymMemberSubscriptions)
        .set({
          status: 'active',
          startDate,
          endDate,
          approvedByUserId: req.authUser!.id,
          reviewedAt: now,
        })
        .where(
          and(
            eq(gymMemberSubscriptions.id, subId),
            eq(gymMemberSubscriptions.gymId, gymId),
            eq(gymMemberSubscriptions.status, 'pending'),
          ),
        )
        .returning();

      if (!updated) {
        return { errorStatus: 409, error: 'تمت معالجة الطلب في طلب متزامن آخر.' };
      }

      await tx.insert(gymPayments).values({
        gymId,
        gymMemberId: row.member.id,
        memberSubscriptionId: updated.id,
        category: 'subscription',
        amountIqd: updated.pricePaidIqd,
        paymentMethod: updated.paymentMethod,
        notes: `اعتماد دفع واشتراك: ${row.plan.nameAr}`,
        recordedByUserId: req.authUser!.id,
      });

      await tx
        .update(gymMembers)
        .set({ status: 'active' })
        .where(and(eq(gymMembers.id, row.member.id), eq(gymMembers.gymId, gymId)));

      if (row.member.userId) {
        await tx.insert(notifications).values({
          gymId,
          recipientUserId: row.member.userId,
          targetScope: 'member',
          title: 'تمت الموافقة على الدفع وتفعيل اشتراكك',
          message: `تم قبول طلب اشتراكك في "${row.plan.nameAr}" وهو سارٍ حتى ${endDate.toISOString().slice(0, 10)}.`,
          type: 'success',
          isRead: false,
        });
      }

      await tx.insert(auditLogs).values({
        gymId,
        actorUserId: req.authUser!.id,
        action: 'gym_finance.subscription_approved',
        entityType: 'gym_member_subscription',
        entityId: String(updated.id),
        details: `amount=${updated.pricePaidIqd}, memberId=${row.member.id}`,
      });

      return { subscription: updated };
    });

    if ('error' in result) {
      res.status(result.errorStatus ?? 400).json({ error: result.error });
      return;
    }

    res.json({ subscription: result.subscription });
  } catch (error) {
    console.error('Approve member subscription error:', error);
    res.status(500).json({ error: 'تعذر اعتماد طلب الاشتراك.' });
  }
});

router.post('/gym/member-subscriptions/:subId/reject', requireGymScope, requirePermission('subscriptions:manage'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const subId = parsePositiveInt(req.params['subId']);
    if (!subId) {
      res.status(400).json({ error: 'Invalid subscription ID.' });
      return;
    }
    const reason = String(req.body?.reason || '').trim() || 'لم يتم تأكيد الدفع أو الإيصال غير واضح.';

    const [row] = await db
      .select({
        sub: gymMemberSubscriptions,
        member: gymMembers,
      })
      .from(gymMemberSubscriptions)
      .innerJoin(gymMembers, eq(gymMemberSubscriptions.gymMemberId, gymMembers.id))
      .where(and(eq(gymMemberSubscriptions.id, subId), eq(gymMemberSubscriptions.gymId, gymId)))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Subscription request not found.' });
      return;
    }
    if (row.sub.status !== 'pending') {
      res.status(409).json({ error: 'لا يمكن رفض طلب تمت معالجته مسبقاً.' });
      return;
    }

    const [updated] = await db
      .update(gymMemberSubscriptions)
      .set({
        status: 'rejected',
        rejectionReason: reason,
        approvedByUserId: req.authUser!.id,
        reviewedAt: new Date(),
      })
      .where(
        and(
          eq(gymMemberSubscriptions.id, subId),
          eq(gymMemberSubscriptions.gymId, gymId),
          eq(gymMemberSubscriptions.status, 'pending'),
        ),
      )
      .returning();

    if (!updated) {
      res.status(409).json({ error: 'تمت معالجة هذا الطلب مسبقاً.' });
      return;
    }

    if (row.member.userId) {
      await db.insert(notifications).values({
        gymId,
        recipientUserId: row.member.userId,
        targetScope: 'member',
        title: 'تم رفض إيصال الدفع وطلب الاشتراك',
        message: `سبب الرفض: ${reason}. يرجى تصحيح البيانات أو رفع وصل واضح من التطبيق.`,
        type: 'alert',
        isRead: false,
      });
    }

    res.json({ subscription: updated });
  } catch (error) {
    console.error('Reject member subscription error:', error);
    res.status(500).json({ error: 'تعذر رفض الطلب.' });
  }
});

router.post('/gym/member-subscriptions/:subId/freeze', requireGymScope, requirePermission('subscriptions:manage'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const subId = parsePositiveInt(req.params['subId']);
    if (!subId) {
      res.status(400).json({ error: 'Invalid subscription ID.' });
      return;
    }

    const rawFrozenUntil = req.body?.frozenUntil ? new Date(String(req.body.frozenUntil)) : null;
    const frozenUntil = rawFrozenUntil && !Number.isNaN(rawFrozenUntil.getTime()) ? rawFrozenUntil : null;

    const result = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          sub: gymMemberSubscriptions,
          member: gymMembers,
        })
        .from(gymMemberSubscriptions)
        .innerJoin(gymMembers, eq(gymMemberSubscriptions.gymMemberId, gymMembers.id))
        .where(and(eq(gymMemberSubscriptions.id, subId), eq(gymMemberSubscriptions.gymId, gymId)))
        .limit(1);

      if (!row) return { errorStatus: 404, error: 'الاشتراك غير موجود.' };
      if (row.sub.status !== 'active') {
        return { errorStatus: 409, error: 'يمكن تجميد الاشتراكات النشطة فقط.' };
      }

      const now = new Date();
      const snap = computeFreezeSnapshot(row.sub.endDate, now);
      const remainingDays = snap.remainingDaysAtFreeze;

      const [updated] = await tx
        .update(gymMemberSubscriptions)
        .set({
          status: 'frozen',
          frozenAt: snap.frozenAt,
          frozenUntil,
          remainingDaysAtFreeze: remainingDays,
        })
        .where(
          and(
            eq(gymMemberSubscriptions.id, subId),
            eq(gymMemberSubscriptions.gymId, gymId),
            eq(gymMemberSubscriptions.status, 'active'),
          ),
        )
        .returning();

      if (!updated) return { errorStatus: 409, error: 'تعذر تجميد الاشتراك.' };

      await tx
        .update(gymMembers)
        .set({ status: 'frozen' })
        .where(and(eq(gymMembers.id, row.member.id), eq(gymMembers.gymId, gymId)));

      if (row.member.userId) {
        await tx.insert(notifications).values({
          gymId,
          recipientUserId: row.member.userId,
          targetScope: 'member',
          title: 'تم تجميد اشتراكك مؤقتاً',
          message: `تم تجميد اشتراكك وحفظ ${remainingDays} يوماً متبقياً لحين فك التجميد.`,
          type: 'info',
          isRead: false,
        });
      }

      return { subscription: updated };
    });

    if ('error' in result) {
      res.status(result.errorStatus ?? 400).json({ error: result.error });
      return;
    }

    res.json({ subscription: result.subscription });
  } catch (error) {
    console.error('Freeze subscription error:', error);
    res.status(500).json({ error: 'تعذر تجميد الاشتراك.' });
  }
});

router.post('/gym/member-subscriptions/:subId/unfreeze', requireGymScope, requirePermission('subscriptions:manage'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const subId = parsePositiveInt(req.params['subId']);
    if (!subId) {
      res.status(400).json({ error: 'Invalid subscription ID.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          sub: gymMemberSubscriptions,
          member: gymMembers,
        })
        .from(gymMemberSubscriptions)
        .innerJoin(gymMembers, eq(gymMemberSubscriptions.gymMemberId, gymMembers.id))
        .where(and(eq(gymMemberSubscriptions.id, subId), eq(gymMemberSubscriptions.gymId, gymId)))
        .limit(1);

      if (!row) return { errorStatus: 404, error: 'الاشتراك غير موجود.' };
      if (row.sub.status !== 'frozen') {
        return { errorStatus: 409, error: 'هذا الاشتراك غير مجمد حالياً.' };
      }

      const now = new Date();
      const nextEndDate = computeUnfrozenEndDate(
        row.sub.remainingDaysAtFreeze,
        row.sub.endDate,
        now,
      );

      const [updated] = await tx
        .update(gymMemberSubscriptions)
        .set({
          status: 'active',
          endDate: nextEndDate,
          frozenAt: null,
          frozenUntil: null,
          remainingDaysAtFreeze: null,
          expiryReminder3dSentAt: null,
        })
        .where(
          and(
            eq(gymMemberSubscriptions.id, subId),
            eq(gymMemberSubscriptions.gymId, gymId),
            eq(gymMemberSubscriptions.status, 'frozen'),
          ),
        )
        .returning();

      if (!updated) return { errorStatus: 409, error: 'تعذر فك تجميد الاشتراك.' };

      await tx
        .update(gymMembers)
        .set({ status: 'active' })
        .where(and(eq(gymMembers.id, row.member.id), eq(gymMembers.gymId, gymId)));

      if (row.member.userId) {
        await tx.insert(notifications).values({
          gymId,
          recipientUserId: row.member.userId,
          targetScope: 'member',
          title: 'تم استئناف اشتراكك',
          message: `تم فك تجميد اشتراكك وهو سارٍ الآن حتى ${nextEndDate.toISOString().slice(0, 10)}.`,
          type: 'success',
          isRead: false,
        });
      }

      return { subscription: updated };
    });

    if ('error' in result) {
      res.status(result.errorStatus ?? 400).json({ error: result.error });
      return;
    }

    res.json({ subscription: result.subscription });
  } catch (error) {
    console.error('Unfreeze subscription error:', error);
    res.status(500).json({ error: 'تعذر فك تجميد الاشتراك.' });
  }
});

router.post('/gym/member-subscriptions/:subId/stop', requireGymScope, requirePermission('subscriptions:manage'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const subId = parsePositiveInt(req.params['subId']);
    if (!subId) {
      res.status(400).json({ error: 'Invalid subscription ID.' });
      return;
    }
    const reason = String(req.body?.reason || '').trim() || 'تم إيقاف الاشتراك من إدارة الصالة.';

    const result = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          sub: gymMemberSubscriptions,
          member: gymMembers,
        })
        .from(gymMemberSubscriptions)
        .innerJoin(gymMembers, eq(gymMemberSubscriptions.gymMemberId, gymMembers.id))
        .where(and(eq(gymMemberSubscriptions.id, subId), eq(gymMemberSubscriptions.gymId, gymId)))
        .limit(1);

      if (!row) return { errorStatus: 404, error: 'الاشتراك غير موجود.' };
      if (!['active', 'frozen'].includes(row.sub.status)) {
        return { errorStatus: 409, error: 'يمكن إيقاف الاشتراك النشط أو المجمد فقط.' };
      }

      const now = new Date();
      const [updated] = await tx
        .update(gymMemberSubscriptions)
        .set({
          status: 'cancelled',
          stoppedAt: now,
          notes: reason,
        })
        .where(
          and(
            eq(gymMemberSubscriptions.id, subId),
            eq(gymMemberSubscriptions.gymId, gymId),
          ),
        )
        .returning();

      const [otherActive] = await tx
        .select({ id: gymMemberSubscriptions.id })
        .from(gymMemberSubscriptions)
        .where(
          and(
            eq(gymMemberSubscriptions.gymId, gymId),
            eq(gymMemberSubscriptions.gymMemberId, row.member.id),
            eq(gymMemberSubscriptions.status, 'active'),
            ne(gymMemberSubscriptions.id, subId),
          ),
        )
        .limit(1);

      if (!otherActive) {
        await tx
          .update(gymMembers)
          .set({ status: 'inactive' })
          .where(and(eq(gymMembers.id, row.member.id), eq(gymMembers.gymId, gymId)));
      }

      if (row.member.userId) {
        await tx.insert(notifications).values({
          gymId,
          recipientUserId: row.member.userId,
          targetScope: 'member',
          title: 'تم إيقاف الاشتراك',
          message: `${reason}`,
          type: 'warning',
          isRead: false,
        });
      }

      return { subscription: updated };
    });

    if ('error' in result) {
      res.status(result.errorStatus ?? 400).json({ error: result.error });
      return;
    }

    res.json({ subscription: result.subscription });
  } catch (error) {
    console.error('Stop subscription error:', error);
    res.status(500).json({ error: 'تعذر إيقاف الاشتراك.' });
  }
});

// Gym Finance Ledger (Income & Expenses)
router.get('/gym/finance', requireGymScope, requirePermission('finance:read'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const payments = await db
      .select({
        payment: gymPayments,
        memberName: gymMembers.fullName,
      })
      .from(gymPayments)
      .leftJoin(gymMembers, eq(gymPayments.gymMemberId, gymMembers.id))
      .where(eq(gymPayments.gymId, gymId))
      .orderBy(desc(gymPayments.paidAt))
      .limit(100);

    const expenses = await db
      .select()
      .from(gymExpenses)
      .where(eq(gymExpenses.gymId, gymId))
      .orderBy(desc(gymExpenses.expenseDate))
      .limit(100);

    const [incomeSum] = await db
      .select({ total: sql<number>`COALESCE(SUM(${gymPayments.amountIqd}), 0)` })
      .from(gymPayments)
      .where(eq(gymPayments.gymId, gymId));
    const [expenseSum] = await db
      .select({ total: sql<number>`COALESCE(SUM(${gymExpenses.amountIqd}), 0)` })
      .from(gymExpenses)
      .where(eq(gymExpenses.gymId, gymId));

    const totalIncomeIqd = Number(incomeSum?.total || 0);
    const totalExpensesIqd = Number(expenseSum?.total || 0);

    res.json({
      summary: {
        totalIncomeIqd,
        totalExpensesIqd,
        netProfitIqd: totalIncomeIqd - totalExpensesIqd,
      },
      payments: payments.map((p) => ({
        ...p.payment,
        memberName: p.memberName || null,
      })),
      expenses,
    });
  } catch (error) {
    console.error('Gym finance error:', error);
    res.status(500).json({ error: 'تعذر تحميل السجل المالي.' });
  }
});

router.post('/gym/payments', requireGymScope, requirePermission('finance:write'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const { gymMemberId, category, amountIqd, paymentMethod, notes } = req.body || {};
    const amount = Number(amountIqd);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'يرجى إدخال مبلغ صحيح.' });
      return;
    }

    let validatedMemberId: number | null = null;
    if (gymMemberId) {
      const parsedMemberId = parsePositiveInt(gymMemberId);
      if (!parsedMemberId) {
        res.status(400).json({ error: 'معرف العضو غير صالح.' });
        return;
      }
      const [memberRow] = await db
        .select({ id: gymMembers.id })
        .from(gymMembers)
        .where(and(eq(gymMembers.id, parsedMemberId), eq(gymMembers.gymId, gymId)))
        .limit(1);
      if (!memberRow) {
        res.status(404).json({ error: 'العضو غير موجود ضمن صالتك.' });
        return;
      }
      validatedMemberId = memberRow.id;
    }

    const [created] = await db
      .insert(gymPayments)
      .values({
        gymId,
        gymMemberId: validatedMemberId,
        category: String(category || 'other_income').trim(),
        amountIqd: Math.round(amount),
        paymentMethod: String(paymentMethod || 'cash_at_desk'),
        notes: notes ? String(notes).trim() : null,
        recordedByUserId: req.authUser!.id,
      })
      .returning();

    res.status(201).json({ payment: created });
  } catch (error) {
    console.error('Create gym payment error:', error);
    res.status(500).json({ error: 'تعذر تسجيل الدفعة.' });
  }
});

router.post('/gym/expenses', requireGymScope, requirePermission('finance:write'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const { category, amountIqd, paymentMethod, notes } = req.body || {};
    const amount = Number(amountIqd);
    if (!category || !Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'يرجى إدخال تصنيف المصروف ومبلغ صحيح.' });
      return;
    }

    const [created] = await db
      .insert(gymExpenses)
      .values({
        gymId,
        category: String(category).trim(),
        amountIqd: Math.round(amount),
        paymentMethod: String(paymentMethod || 'cash'),
        notes: notes ? String(notes).trim() : null,
        recordedByUserId: req.authUser!.id,
      })
      .returning();

    res.status(201).json({ expense: created });
  } catch (error) {
    console.error('Create gym expense error:', error);
    res.status(500).json({ error: 'تعذر تسجيل المصروف.' });
  }
});

router.delete('/gym/expenses/:id', requireGymScope, requirePermission('finance:write'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid expense ID.' });
      return;
    }
    await db
      .delete(gymExpenses)
      .where(and(eq(gymExpenses.id, id), eq(gymExpenses.gymId, gymId)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete gym expense error:', error);
    res.status(500).json({ error: 'تعذر حذف المصروف.' });
  }
});

export default router;
