import crypto from 'crypto';
import { Router } from 'express';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  attendance,
  classBookings,
  classImages,
  classes,
  gymMemberSubscriptions,
  gymMembers,
  gymMembershipPlans,
  gymPaymentMethods,
  gymPayments,
  gyms,
  memberSubscriptionReceipts,
  notifications,
  trainers,
} from '../../db/schema.ts';
import { ensureDefaultGymPaymentMethods, runExpiryReminderSweep } from '../../db/seed.ts';
import { generateIcsCalendarString } from '../../lib/calendar-export.ts';
import { parseAndValidateUploadedImageDataUrl, parsePositiveInt } from '../../lib/security.ts';
import { computeMemberAnalytics } from '../services/member-analytics.ts';
import {
  requireAuth,
  requireGymScope,
  type AuthRequest,
} from '../../middleware/auth.ts';

const router = Router();
router.use(requireAuth, requireGymScope);

async function resolveMemberForUser(user: NonNullable<AuthRequest['authUser']>) {
  const gymId = user.gymId!;
  const [existing] = await db
    .select()
    .from(gymMembers)
    .where(and(eq(gymMembers.userId, user.id), eq(gymMembers.gymId, gymId)))
    .limit(1);
  if (existing) return existing;

  const memberCode = `GM-${gymId}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const [created] = await db
    .insert(gymMembers)
    .values({
      gymId,
      userId: user.id,
      memberCode,
      fullName: user.fullName,
      phone: user.phone || '07700000000',
      email: user.email,
      status: 'inactive',
      isDemo: user.isDemo,
    })
    .returning();
  return created;
}

router.get('/overview', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const gymId = user.gymId!;
    await runExpiryReminderSweep(gymId);
    await ensureDefaultGymPaymentMethods(gymId);

    const member = await resolveMemberForUser(user);
    const [gym] = await db.select().from(gyms).where(eq(gyms.id, gymId)).limit(1);

    const subscriptions = await db
      .select({
        sub: gymMemberSubscriptions,
        planNameAr: gymMembershipPlans.nameAr,
        planNameEn: gymMembershipPlans.nameEn,
        durationDays: gymMembershipPlans.durationDays,
        receiptId: memberSubscriptionReceipts.id,
        receiptFileName: memberSubscriptionReceipts.fileName,
      })
      .from(gymMemberSubscriptions)
      .innerJoin(gymMembershipPlans, eq(gymMemberSubscriptions.planId, gymMembershipPlans.id))
      .leftJoin(
        memberSubscriptionReceipts,
        eq(memberSubscriptionReceipts.subscriptionId, gymMemberSubscriptions.id),
      )
      .where(
        and(
          eq(gymMemberSubscriptions.gymMemberId, member.id),
          eq(gymMemberSubscriptions.gymId, gymId),
        ),
      )
      .orderBy(desc(gymMemberSubscriptions.createdAt));

    const plans = await db
      .select()
      .from(gymMembershipPlans)
      .where(and(eq(gymMembershipPlans.gymId, gymId), eq(gymMembershipPlans.isActive, true)))
      .orderBy(gymMembershipPlans.durationDays);

    const paymentMethods = await db
      .select()
      .from(gymPaymentMethods)
      .where(and(eq(gymPaymentMethods.gymId, gymId), eq(gymPaymentMethods.isEnabled, true)))
      .orderBy(gymPaymentMethods.sortOrder, gymPaymentMethods.id);

    const gymClasses = await db
      .select({
        cls: classes,
        trainerName: trainers.fullName,
        hasUploadedImage: sql<boolean>`(${classImages.id} IS NOT NULL)`,
      })
      .from(classes)
      .innerJoin(trainers, eq(classes.trainerId, trainers.id))
      .leftJoin(classImages, eq(classImages.classId, classes.id))
      .where(and(eq(classes.gymId, gymId), eq(classes.isActive, true)))
      .orderBy(classes.startTime);

    const bookingCounts = await db
      .select({
        classId: classBookings.classId,
        count: sql<number>`COUNT(*)`,
      })
      .from(classBookings)
      .where(and(eq(classBookings.gymId, gymId), eq(classBookings.status, 'booked')))
      .groupBy(classBookings.classId);
    const countMap = new Map(bookingCounts.map((b) => [b.classId, Number(b.count)]));

    const myBookings = await db
      .select({
        booking: classBookings,
        classTitle: classes.title,
        classDescription: classes.description,
        category: classes.category,
        startTime: classes.startTime,
        endTime: classes.endTime,
        trainerName: trainers.fullName,
      })
      .from(classBookings)
      .innerJoin(classes, eq(classBookings.classId, classes.id))
      .innerJoin(trainers, eq(classes.trainerId, trainers.id))
      .where(
        and(eq(classBookings.gymMemberId, member.id), eq(classBookings.gymId, gymId)),
      )
      .orderBy(desc(classBookings.bookingDate), desc(classBookings.createdAt));

    const recentAttendance = await db
      .select()
      .from(attendance)
      .where(and(eq(attendance.gymMemberId, member.id), eq(attendance.gymId, gymId)))
      .orderBy(desc(attendance.checkInAt))
      .limit(30);

    const paymentHistory = await db
      .select()
      .from(gymPayments)
      .where(and(eq(gymPayments.gymMemberId, member.id), eq(gymPayments.gymId, gymId)))
      .orderBy(desc(gymPayments.paidAt))
      .limit(40);

    const detailedAnalytics = await computeMemberAnalytics({
      gymId,
      gymMemberId: member.id,
    });

    res.json({
      gym,
      member,
      subscriptions: subscriptions.map((s) => ({
        ...s.sub,
        planNameAr: s.planNameAr,
        planNameEn: s.planNameEn,
        durationDays: s.durationDays,
        receiptId: s.receiptId ?? null,
        receiptFileName: s.receiptFileName ?? null,
      })),
      paymentHistory,
      plans,
      paymentMethods,
      classes: gymClasses.map((c) => ({
        ...c.cls,
        trainerName: c.trainerName,
        hasUploadedImage: Boolean(c.hasUploadedImage),
        imageUrl: c.hasUploadedImage ? `/api/classes/${c.cls.id}/image` : c.cls.imageUrl,
        bookedCount: countMap.get(c.cls.id) || 0,
      })),
      bookings: myBookings.map((b) => ({
        ...b.booking,
        classTitle: b.classTitle,
        classDescription: b.classDescription,
        category: b.category,
        startTime: b.startTime,
        endTime: b.endTime,
        trainerName: b.trainerName,
        gymName: gym?.name || '',
        gymAddress: gym?.address || null,
        gymCity: gym?.city || null,
      })),
      attendance: recentAttendance,
      attendanceSummary: {
        totalVisits: detailedAnalytics.athleticProgress.totalAttendedVisits,
        monthVisits: detailedAnalytics.monthly.summary.totalVisits,
        monthBookedClasses: detailedAnalytics.monthly.summary.bookedClassesInMonth,
        monthAttendedClasses: detailedAnalytics.monthly.summary.attendedClassesInMonth,
        monthMissedClasses: detailedAnalytics.monthly.summary.missedClassesInMonth,
        commitmentRatePct: detailedAnalytics.monthly.summary.commitmentRatePct,
      },
    });
  } catch (error) {
    console.error('Member overview error:', error);
    res.status(500).json({ error: 'تعذر تحميل بيانات العضو.' });
  }
});

router.get('/analytics', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const gymId = user.gymId!;
    const member = await resolveMemberForUser(user);

    const now = new Date();
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

    const attendanceRows = await db
      .select({ checkInAt: attendance.checkInAt })
      .from(attendance)
      .where(
        and(
          eq(attendance.gymMemberId, member.id),
          eq(attendance.gymId, gymId),
          gte(attendance.checkInAt, sixMonthsAgo),
        ),
      );

    const bookingRows = await db
      .select({ bookingDate: classBookings.bookingDate, status: classBookings.status })
      .from(classBookings)
      .where(
        and(eq(classBookings.gymMemberId, member.id), eq(classBookings.gymId, gymId)),
      );

    const monthBuckets: Array<{
      key: string;
      labelAr: string;
      labelEn: string;
      visits: number;
      classesBooked: number;
      target: number;
    }> = [];

    const arabicMonths = [
      'يناير',
      'فبراير',
      'مارس',
      'أبريل',
      'مايو',
      'يونيو',
      'يوليو',
      'أغسطس',
      'سبتمبر',
      'أكتوبر',
      'نوفمبر',
      'ديسمبر',
    ];
    const engMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthBuckets.push({
        key: ym,
        labelAr: arabicMonths[d.getMonth()],
        labelEn: engMonths[d.getMonth()],
        visits: 0,
        classesBooked: 0,
        target: 12,
      });
    }

    const bucketMap = new Map(monthBuckets.map((b) => [b.key, b]));
    for (const row of attendanceRows) {
      const d = row.checkInAt;
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const b = bucketMap.get(ym);
      if (b) b.visits += 1;
    }

    for (const bRow of bookingRows) {
      if (bRow.status === 'cancelled') continue;
      const ym = bRow.bookingDate.slice(0, 7);
      const b = bucketMap.get(ym);
      if (b) b.classesBooked += 1;
    }

    const totalVisitsLast6Months = monthBuckets.reduce((acc, m) => acc + m.visits, 0);
    const currentMonthVisits = monthBuckets[monthBuckets.length - 1]?.visits ?? 0;

    res.json({
      monthlySeries: monthBuckets,
      summary: {
        totalVisitsLast6Months,
        currentMonthVisits,
        monthlyTarget: 12,
        totalActiveBookings: bookingRows.filter((b) => b.status === 'booked').length,
      },
    });
  } catch (error) {
    console.error('Member analytics error:', error);
    res.status(500).json({ error: 'تعذر تحميل إحصائيات الحضور.' });
  }
});

router.post('/bookings', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const gymId = user.gymId!;
    const member = await resolveMemberForUser(user);

    const classId = parsePositiveInt(req.body?.classId);
    const bookingDate = String(req.body?.bookingDate || '').trim();
    if (!classId || !/^\d{4}-\d{2}-\d{2}$/.test(bookingDate)) {
      res.status(400).json({ error: 'يرجى تحديد الحصة وتاريخ صحيح (YYYY-MM-DD).' });
      return;
    }

    const [cls] = await db
      .select()
      .from(classes)
      .where(and(eq(classes.id, classId), eq(classes.gymId, gymId), eq(classes.isActive, true)))
      .limit(1);

    if (!cls) {
      res.status(404).json({ error: 'الحصة غير متوفرة في صالتك.' });
      return;
    }

    const [dup] = await db
      .select({ id: classBookings.id })
      .from(classBookings)
      .where(
        and(
          eq(classBookings.gymId, gymId),
          eq(classBookings.classId, classId),
          eq(classBookings.gymMemberId, member.id),
          eq(classBookings.bookingDate, bookingDate),
          eq(classBookings.status, 'booked'),
        ),
      )
      .limit(1);

    if (dup) {
      res.status(409).json({ error: 'لديك حجز مؤكد لهذه الحصة في هذا التاريخ مسبقاً.' });
      return;
    }

    const [capCount] = await db
      .select({ total: sql<number>`COUNT(*)` })
      .from(classBookings)
      .where(
        and(
          eq(classBookings.gymId, gymId),
          eq(classBookings.classId, classId),
          eq(classBookings.bookingDate, bookingDate),
          eq(classBookings.status, 'booked'),
        ),
      );

    if (Number(capCount?.total || 0) >= cls.capacity) {
      res.status(409).json({ error: 'اكتمل العدد الاستيعابي لهذه الحصة في التاريخ المحدد.' });
      return;
    }

    const [created] = await db
      .insert(classBookings)
      .values({
        gymId,
        classId,
        gymMemberId: member.id,
        bookingDate,
        status: 'booked',
      })
      .returning();

    res.status(201).json({ booking: created });
  } catch (error) {
    console.error('Create booking error:', error);
    res.status(500).json({ error: 'تعذر حجز الحصة.' });
  }
});

router.patch('/bookings/:bookingId/cancel', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const gymId = user.gymId!;
    const member = await resolveMemberForUser(user);
    const bookingId = parsePositiveInt(req.params['bookingId']);
    if (!bookingId) {
      res.status(400).json({ error: 'Invalid booking ID.' });
      return;
    }

    const [updated] = await db
      .update(classBookings)
      .set({ status: 'cancelled' })
      .where(
        and(
          eq(classBookings.id, bookingId),
          eq(classBookings.gymMemberId, member.id),
          eq(classBookings.gymId, gymId),
        ),
      )
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    res.json({ booking: updated });
  } catch (error) {
    console.error('Cancel booking error:', error);
    res.status(500).json({ error: 'تعذر إلغاء الحجز.' });
  }
});

router.get('/bookings/export.ics', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const gymId = user.gymId!;
    const member = await resolveMemberForUser(user);
    const rawBookingId = req.query['bookingId'];
    const bookingIdParam = rawBookingId !== undefined && rawBookingId !== '' ? parsePositiveInt(rawBookingId) : null;
    if (rawBookingId !== undefined && rawBookingId !== '' && !bookingIdParam) {
      res.status(400).json({ error: 'معرف الحجز غير صالح.' });
      return;
    }
    const includeCancelled = req.query['includeCancelled'] === 'true';

    const [gym] = await db.select().from(gyms).where(eq(gyms.id, gymId)).limit(1);
    const rows = await db
      .select({
        booking: classBookings,
        classTitle: classes.title,
        classDescription: classes.description,
        startTime: classes.startTime,
        endTime: classes.endTime,
        trainerName: trainers.fullName,
      })
      .from(classBookings)
      .innerJoin(classes, eq(classBookings.classId, classes.id))
      .innerJoin(trainers, eq(classes.trainerId, trainers.id))
      .where(
        and(
          eq(classBookings.gymMemberId, member.id),
          eq(classBookings.gymId, gymId),
          ...(bookingIdParam ? [eq(classBookings.id, bookingIdParam)] : []),
        ),
      )
      .orderBy(classBookings.bookingDate);

    const filtered = rows.filter((r) => includeCancelled || r.booking.status !== 'cancelled');
    if (filtered.length === 0) {
      res.status(404).json({ error: 'لا توجد حجوزات نشطة مطابقة للتصدير.' });
      return;
    }

    const ics = generateIcsCalendarString(
      filtered.map((r) => ({
        id: r.booking.id,
        classId: r.booking.classId,
        classTitle: r.classTitle,
        classDescription: r.classDescription,
        trainerName: r.trainerName,
        gymName: gym?.name || 'Gym Manager',
        gymAddress: gym?.address || null,
        gymCity: gym?.city || null,
        bookingDate: r.booking.bookingDate,
        startTime: r.startTime,
        endTime: r.endTime,
        status: r.booking.status,
        createdAt: r.booking.createdAt,
      })),
      `${gym?.name || 'Gym Manager'} — جدول الحصص`,
    );

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="gym-classes-${bookingIdParam || 'schedule'}.ics"`,
    );
    res.send(ics);
  } catch (error) {
    console.error('Export ICS error:', error);
    res.status(500).json({ error: 'تعذر تصدير ملف التقويم.' });
  }
});

router.post('/subscriptions/request', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const gymId = user.gymId!;
    const member = await resolveMemberForUser(user);

    const {
      planId,
      paymentMethod,
      transactionReference,
      notes,
      receiptDataUrl,
      receiptFileName,
    } = req.body || {};

    const parsedPlanId = parsePositiveInt(planId);
    if (!parsedPlanId) {
      res.status(400).json({ error: 'معرف الباقة غير صالح.' });
      return;
    }

    const [plan] = await db
      .select()
      .from(gymMembershipPlans)
      .where(
        and(
          eq(gymMembershipPlans.id, parsedPlanId),
          eq(gymMembershipPlans.gymId, gymId),
          eq(gymMembershipPlans.isActive, true),
        ),
      )
      .limit(1);

    if (!plan) {
      res.status(404).json({ error: 'الباقة المطلوبة غير متوفرة.' });
      return;
    }

    const methodKey = String(paymentMethod || 'cash_at_desk').trim();
    await ensureDefaultGymPaymentMethods(gymId);
    const [methodRow] = await db
      .select()
      .from(gymPaymentMethods)
      .where(
        and(
          eq(gymPaymentMethods.gymId, gymId),
          eq(gymPaymentMethods.methodKey, methodKey),
          eq(gymPaymentMethods.isEnabled, true),
        ),
      )
      .limit(1);

    if (!methodRow) {
      res.status(400).json({ error: 'وسيلة الدفع المختارة غير مفعلة أو غير متوفرة في هذه الصالة.' });
      return;
    }

    const cleanTxRef = transactionReference ? String(transactionReference).trim() : null;
    if (cleanTxRef) {
      const [dupTx] = await db
        .select({ id: gymMemberSubscriptions.id })
        .from(gymMemberSubscriptions)
        .where(
          and(
            eq(gymMemberSubscriptions.gymId, gymId),
            eq(gymMemberSubscriptions.transactionReference, cleanTxRef),
          ),
        )
        .limit(1);
      if (dupTx) {
        res.status(409).json({ error: 'رقم المرجع هذا مستخدم في طلب اشتراك سابق.' });
        return;
      }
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
        .select({ id: memberSubscriptionReceipts.id })
        .from(memberSubscriptionReceipts)
        .innerJoin(
          gymMemberSubscriptions,
          eq(memberSubscriptionReceipts.subscriptionId, gymMemberSubscriptions.id),
        )
        .where(
          and(
            eq(memberSubscriptionReceipts.gymId, gymId),
            eq(memberSubscriptionReceipts.receiptHash, receiptHash),
            inArray(gymMemberSubscriptions.status, ['pending', 'active']),
          ),
        )
        .limit(1);

      if (dupReceipt) {
        res.status(409).json({
          error: 'تم رفع صورة هذا الإيصال مسبقاً في طلب قيد المراجعة أو اشتراك معتمد، لا يمكن تكرار استخدام نفس الإيصال.',
        });
        return;
      }
    } else if (methodRow.requiresReceipt) {
      res.status(400).json({ error: 'هذه الوسيلة تتطلب إرفاق صورة إيصال التحويل.' });
      return;
    }

    const netPrice = Math.max(0, plan.priceIqd - (plan.discountIqd || 0));
    const created = await db.transaction(async (tx) => {
      const [subRow] = await tx
        .insert(gymMemberSubscriptions)
        .values({
          gymId,
          gymMemberId: member.id,
          planId: plan.id,
          status: 'pending',
          pricePaidIqd: netPrice,
          discountAppliedIqd: plan.discountIqd || 0,
          paymentMethod: methodKey,
          transactionReference: cleanTxRef,
          notes: notes ? String(notes).trim() : null,
        })
        .returning();

      if (parsedReceipt && parsedReceipt.ok) {
        await tx.insert(memberSubscriptionReceipts).values({
          gymId,
          subscriptionId: subRow.id,
          gymMemberId: member.id,
          uploadedByUserId: user.id,
          fileName: String(receiptFileName || 'receipt.jpg').slice(0, 120),
          mimeType: parsedReceipt.mimeType,
          fileSizeBytes: parsedReceipt.sizeBytes,
          receiptHash,
          dataBase64: parsedReceipt.base64,
        });
      }

      await tx.insert(notifications).values({
        gymId,
        recipientUserId: null,
        targetScope: 'gym_admins',
        title: `طلب تجديد اشتراك من ${member.fullName}`,
        message: `طلب باقة "${plan.nameAr}" (${netPrice.toLocaleString()} د.ع) عبر ${methodRow?.labelAr || methodKey}.`,
        type: 'info',
        isRead: false,
      });

      return subRow;
    });

    res.status(201).json({ subscription: created });
  } catch (error) {
    console.error('Member subscription request error:', error);
    res.status(500).json({ error: 'تعذر إرسال طلب الاشتراك.' });
  }
});

router.post('/subscriptions/:subId/cancel', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const gymId = user.gymId!;
    const member = await resolveMemberForUser(user);
    const subId = parsePositiveInt(req.params['subId']);
    if (!subId) {
      res.status(400).json({ error: 'Invalid subscription ID.' });
      return;
    }

    const [updated] = await db
      .update(gymMemberSubscriptions)
      .set({ status: 'cancelled', reviewedAt: new Date() })
      .where(
        and(
          eq(gymMemberSubscriptions.id, subId),
          eq(gymMemberSubscriptions.gymMemberId, member.id),
          eq(gymMemberSubscriptions.gymId, gymId),
          eq(gymMemberSubscriptions.status, 'pending'),
        ),
      )
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'لا يمكن إلغاء هذا الطلب أو أنه لم يعد قيد المراجعة.' });
      return;
    }

    res.json({ subscription: updated });
  } catch (error) {
    console.error('Cancel member pending subscription error:', error);
    res.status(500).json({ error: 'تعذر إلغاء طلب الاشتراك.' });
  }
});

export default router;
