import crypto from 'crypto';
import { Router } from 'express';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  gyms,
  notifications,
  paymentReceipts,
  paymentRequests,
  platformPlans,
  platformSettings,
  platformSubscriptions,
} from '../../db/schema.ts';
import { parseAndValidateUploadedImageDataUrl, parsePositiveInt } from '../../lib/security.ts';
import { resolvePlatformPlanBilling } from '../../lib/subscription-logic.ts';
import {
  requireAuth,
  requirePermission,
  requireRole,
  type AuthRequest,
} from '../../middleware/auth.ts';

const router = Router();

router.use(requireAuth);

router.get('/status', requireRole('gym_owner', 'super_admin'), async (req: AuthRequest, res) => {
  try {
    const [settings] = await db.select().from(platformSettings).limit(1);
    const activePlans = await db
      .select()
      .from(platformPlans)
      .where(eq(platformPlans.isActive, true))
      .orderBy(asc(platformPlans.sortOrder), asc(platformPlans.id));
    const gymId = req.authUser!.gymId;

    if (!gymId) {
      res.json({
        settings: settings || null,
        plans: activePlans,
        gym: null,
        subscriptions: [],
        requests: [],
      });
      return;
    }

    const [gym] = await db.select().from(gyms).where(eq(gyms.id, gymId)).limit(1);
    const subs = await db
      .select()
      .from(platformSubscriptions)
      .where(eq(platformSubscriptions.gymId, gymId))
      .orderBy(desc(platformSubscriptions.createdAt));

    const reqs = await db
      .select({
        request: paymentRequests,
        receiptId: paymentReceipts.id,
        receiptFileName: paymentReceipts.fileName,
      })
      .from(paymentRequests)
      .leftJoin(paymentReceipts, eq(paymentReceipts.paymentRequestId, paymentRequests.id))
      .where(eq(paymentRequests.gymId, gymId))
      .orderBy(desc(paymentRequests.createdAt));

    res.json({
      settings: settings || null,
      plans: activePlans,
      gym: gym || null,
      subscriptions: subs,
      requests: reqs.map((r) => ({
        ...r.request,
        receiptId: r.receiptId ?? null,
        receiptFileName: r.receiptFileName ?? null,
      })),
    });
  } catch (error) {
    console.error('Platform billing status error:', error);
    res.status(500).json({ error: 'Failed to load platform billing status.' });
  }
});

router.post('/requests', requireRole('gym_owner'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId;
    if (!gymId) {
      res.status(403).json({ error: 'Account is not linked to a gym.' });
      return;
    }

    const requestedPlanId = parsePositiveInt(req.body?.platformPlanId);
    const requestedPlanKey = typeof req.body?.planType === 'string' ? req.body.planType.trim() : 'monthly';
    const paymentProvider =
      typeof req.body?.paymentProvider === 'string' && req.body.paymentProvider.trim()
        ? req.body.paymentProvider.trim().slice(0, 40)
        : 'qi_card_qr';
    const transactionReference = String(req.body?.transactionReference || '').trim();
    const receiptDataUrl = req.body?.receiptDataUrl;
    const receiptFileName = String(req.body?.receiptFileName || 'receipt.jpg').slice(0, 120);

    if (transactionReference.length < 4) {
      res.status(400).json({ error: 'يرجى إدخال رقم المرجع / الحوالة لعملية كي كارد.' });
      return;
    }

    const [dup] = await db
      .select({ id: paymentRequests.id })
      .from(paymentRequests)
      .where(eq(paymentRequests.transactionReference, transactionReference))
      .limit(1);

    if (dup) {
      res.status(409).json({ error: 'رقم المرجع هذا مستخدم في طلب سابق.' });
      return;
    }

    let parsedReceipt: ReturnType<typeof parseAndValidateUploadedImageDataUrl> | null = null;
    let receiptHash: string | null = null;
    if (receiptDataUrl) {
      parsedReceipt = parseAndValidateUploadedImageDataUrl(receiptDataUrl, 2 * 1024 * 1024);
      if (!parsedReceipt.ok) {
        res.status(400).json({ error: parsedReceipt.error });
        return;
      }
      receiptHash = crypto
        .createHash('sha256')
        .update(Buffer.from(parsedReceipt.base64, 'base64'))
        .digest('hex');

      const [dupReceipt] = await db
        .select({ id: paymentReceipts.id })
        .from(paymentReceipts)
        .innerJoin(paymentRequests, eq(paymentReceipts.paymentRequestId, paymentRequests.id))
        .where(
          and(
            eq(paymentReceipts.receiptHash, receiptHash),
            inArray(paymentRequests.status, ['pending', 'approved']),
          ),
        )
        .limit(1);

      if (dupReceipt) {
        res.status(409).json({
          error: 'صورة الإيصال هذه مستخدمة في طلب اشتراك منصة سابق قيد المراجعة أو معتمد بالفعل.',
        });
        return;
      }
    }

    const [settings] = await db.select().from(platformSettings).limit(1);
    let customPlan: typeof platformPlans.$inferSelect | undefined;
    if (requestedPlanId) {
      const [foundPlan] = await db
        .select()
        .from(platformPlans)
        .where(and(eq(platformPlans.id, requestedPlanId), eq(platformPlans.isActive, true)))
        .limit(1);
      customPlan = foundPlan;
    } else {
      const [foundPlan] = await db
        .select()
        .from(platformPlans)
        .where(and(eq(platformPlans.planKey, requestedPlanKey), eq(platformPlans.isActive, true)))
        .limit(1);
      customPlan = foundPlan;
    }

    const resolvedBilling = resolvePlatformPlanBilling({
      planKey: requestedPlanKey,
      monthlyPriceIqd: settings?.monthlyPriceIqd ?? 25000,
      annualPriceIqd: settings?.annualPriceIqd ?? 250000,
      customPlan: customPlan
        ? {
            planKey: customPlan.planKey,
            priceIqd: customPlan.priceIqd,
            durationDays: customPlan.durationDays,
          }
        : null,
    });

    const { sub, paymentReq } = await db.transaction(async (tx) => {
      const [subRow] = await tx
        .insert(platformSubscriptions)
        .values({
          gymId,
          platformPlanId: customPlan?.id ?? null,
          planType: resolvedBilling.planType,
          durationDays: resolvedBilling.durationDays,
          amountIqd: resolvedBilling.amountIqd,
          status: 'pending',
        })
        .returning();

      const [reqRow] = await tx
        .insert(paymentRequests)
        .values({
          gymId,
          platformSubscriptionId: subRow.id,
          platformPlanId: customPlan?.id ?? null,
          requestedByUserId: req.authUser!.id,
          planType: resolvedBilling.planType,
          durationDays: resolvedBilling.durationDays,
          amountIqd: resolvedBilling.amountIqd,
          paymentProvider,
          transactionReference,
          status: 'pending',
        })
        .returning();

      if (parsedReceipt && parsedReceipt.ok) {
        await tx.insert(paymentReceipts).values({
          gymId,
          paymentRequestId: reqRow.id,
          fileName: receiptFileName,
          mimeType: parsedReceipt.mimeType,
          fileSizeBytes: parsedReceipt.sizeBytes,
          receiptHash,
          storagePath: `data:${parsedReceipt.mimeType};base64,${parsedReceipt.base64}`,
          uploadedByUserId: req.authUser!.id,
        });
      }

      await tx.insert(notifications).values({
        gymId: null,
        recipientUserId: null,
        targetScope: 'super_admin',
        title: `طلب دفع اشتراك منصة جديد (${req.authUser!.gymName || `#${gymId}`})`,
        message: `تم إرسال طلب ${customPlan?.nameAr || (resolvedBilling.planType === 'annual' ? 'سنوي' : 'شهري')} بقيمة ${resolvedBilling.amountIqd.toLocaleString()} د.ع (مرجع: ${transactionReference}).`,
        type: 'info',
        isRead: false,
      });

      return { sub: subRow, paymentReq: reqRow };
    });

    res.status(201).json({ request: paymentReq, subscription: sub });
  } catch (error) {
    console.error('Submit platform payment request error:', error);
    res.status(500).json({ error: 'تعذر إرسال طلب الدفع.' });
  }
});

router.get('/receipts/:receiptId', async (req: AuthRequest, res) => {
  try {
    const receiptId = Number(req.params['receiptId']);
    if (!Number.isFinite(receiptId)) {
      res.status(400).json({ error: 'Invalid receipt ID.' });
      return;
    }

    const [receipt] = await db
      .select()
      .from(paymentReceipts)
      .where(eq(paymentReceipts.id, receiptId))
      .limit(1);

    if (!receipt) {
      res.status(404).json({ error: 'Receipt not found.' });
      return;
    }

    const viewer = req.authUser!;
    if (viewer.roleKey !== 'super_admin' && viewer.gymId !== receipt.gymId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const match = /^data:([^;]+);base64,(.+)$/.exec(receipt.storagePath);
    if (!match) {
      res.status(404).json({ error: 'Receipt image data unavailable.' });
      return;
    }

    const buf = Buffer.from(match[2], 'base64');
    res.setHeader('Content-Type', receipt.mimeType || match[1]);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(buf);
  } catch (error) {
    console.error('Fetch platform receipt error:', error);
    res.status(500).json({ error: 'Failed to serve receipt.' });
  }
});

router.post(
  '/requests/:requestId/approve',
  requirePermission('platform:payments_review'),
  async (req: AuthRequest, res) => {
    try {
      const requestId = Number(req.params['requestId']);
      if (!Number.isFinite(requestId)) {
        res.status(400).json({ error: 'Invalid request ID.' });
        return;
      }

      const result = await db.transaction(async (tx) => {
        const [found] = await tx
          .select()
          .from(paymentRequests)
          .where(eq(paymentRequests.id, requestId))
          .limit(1);

        if (!found) {
          return { errorStatus: 404, error: 'Payment request not found.' };
        }
        if (found.status !== 'pending') {
          return { errorStatus: 409, error: 'هذا الطلب تمت معالجته مسبقاً.' };
        }

        const now = new Date();
        const durationDays =
          found.durationDays && found.durationDays > 0
            ? found.durationDays
            : found.planType === 'annual'
              ? 365
              : 30;
        const endsAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

        const [updatedReq] = await tx
          .update(paymentRequests)
          .set({
            status: 'approved',
            reviewedByUserId: req.authUser!.id,
            reviewedAt: now,
            paidAt: now,
          })
          .where(and(eq(paymentRequests.id, requestId), eq(paymentRequests.status, 'pending')))
          .returning();

        if (!updatedReq) {
          return { errorStatus: 409, error: 'تمت معالجة الطلب بالفعل.' };
        }

        if (found.platformSubscriptionId) {
          await tx
            .update(platformSubscriptions)
            .set({
              status: 'active',
              startsAt: now,
              endsAt,
            })
            .where(eq(platformSubscriptions.id, found.platformSubscriptionId));
        }

        const [gymRow] = await tx
          .select({ verifiedAt: gyms.verifiedAt })
          .from(gyms)
          .where(eq(gyms.id, found.gymId))
          .limit(1);

        await tx
          .update(gyms)
          .set({
            status: 'active',
            verifiedAt: gymRow?.verifiedAt ?? now,
            updatedAt: now,
          })
          .where(eq(gyms.id, found.gymId));

        await tx.insert(notifications).values({
          gymId: found.gymId,
          recipientUserId: null,
          targetScope: 'gym_admins',
          title: 'تمت الموافقة على اشتراك المنصة وتفعيل الصالة',
          message: `تم تأكيد دفعة كي كارد (${found.amountIqd.toLocaleString()} د.ع) وتفعيل صالتك حتى ${endsAt.toISOString().slice(0, 10)}.`,
          type: 'success',
          isRead: false,
        });

        await tx.insert(auditLogs).values({
          gymId: found.gymId,
          actorUserId: req.authUser!.id,
          action: 'platform_billing.approved',
          entityType: 'payment_request',
          entityId: String(found.id),
        });

        return { request: updatedReq, endsAt };
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }

      res.json({ request: result.request, endsAt: result.endsAt });
    } catch (error) {
      console.error('Approve platform payment error:', error);
      res.status(500).json({ error: 'تعذر اعتماد طلب الدفع.' });
    }
  },
);

router.post(
  '/requests/:requestId/reject',
  requirePermission('platform:payments_review'),
  async (req: AuthRequest, res) => {
    try {
      const requestId = Number(req.params['requestId']);
      if (!Number.isFinite(requestId)) {
        res.status(400).json({ error: 'Invalid request ID.' });
        return;
      }
      const reason = String(req.body?.reason || '').trim() || 'لم يتم التحقق من الحوالة.';

      const result = await db.transaction(async (tx) => {
        const [found] = await tx
          .select()
          .from(paymentRequests)
          .where(eq(paymentRequests.id, requestId))
          .limit(1);

        if (!found) {
          return { errorStatus: 404, error: 'Payment request not found.' };
        }
        if (found.status !== 'pending') {
          return { errorStatus: 409, error: 'لا يمكن رفض طلب تمت معالجته مسبقاً.' };
        }

        const now = new Date();
        const [updatedReq] = await tx
          .update(paymentRequests)
          .set({
            status: 'rejected',
            rejectionReason: reason,
            reviewedByUserId: req.authUser!.id,
            reviewedAt: now,
          })
          .where(and(eq(paymentRequests.id, requestId), eq(paymentRequests.status, 'pending')))
          .returning();

        if (!updatedReq) {
          return { errorStatus: 409, error: 'تمت معالجة الطلب مسبقاً.' };
        }

        if (found.platformSubscriptionId) {
          await tx
            .update(platformSubscriptions)
            .set({ status: 'rejected' })
            .where(eq(platformSubscriptions.id, found.platformSubscriptionId));
        }

        await tx.insert(notifications).values({
          gymId: found.gymId,
          recipientUserId: null,
          targetScope: 'gym_admins',
          title: 'تم رفض طلب دفع اشتراك المنصة',
          message: `السبب: ${reason}. يمكنك إعادة إرسال طلب جديد مع وصل واضح.`,
          type: 'alert',
          isRead: false,
        });

        return { request: updatedReq };
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }

      res.json({ request: result.request });
    } catch (error) {
      console.error('Reject platform payment error:', error);
      res.status(500).json({ error: 'تعذر رفض الطلب.' });
    }
  },
);

export default router;
