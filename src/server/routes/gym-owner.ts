import crypto from 'crypto';
import { Router } from 'express';
import { and, count, desc, eq, gte, lt, lte, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  attendance,
  classes,
  gymExpenses,
  gymLogos,
  gymMemberSubscriptions,
  gymMembers,
  gymMembershipPlans,
  gymPayments,
  gyms,
  roles,
  trainers,
  users,
} from '../../db/schema.ts';
import { ensureDefaultGymPaymentMethods, runExpiryReminderSweep } from '../../db/seed.ts';
import { hashPassword, parseAndValidateUploadedImageDataUrl, parsePositiveInt } from '../../lib/security.ts';
import {
  loadAuthUserById,
  requireAuth,
  requireGymScope,
  requirePermission,
  requireRole,
  type AuthRequest,
} from '../../middleware/auth.ts';

const router = Router();
router.use(requireAuth, requireGymScope);

function toBaghdadDateKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

router.get('/overview', requireRole('gym_owner', 'gym_staff', 'super_admin'), async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const gymId = user.gymId!;
    await runExpiryReminderSweep(gymId);

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const sevenDaysAgo = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
    sevenDaysAgo.setHours(0, 0, 0, 0);
    const inThreeDays = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

    const [gym] = await db.select().from(gyms).where(eq(gyms.id, gymId)).limit(1);
    const [membersCount] = await db
      .select({ total: count() })
      .from(gymMembers)
      .where(eq(gymMembers.gymId, gymId));
    const [expiredMembersCount] = await db
      .select({ total: count() })
      .from(gymMembers)
      .where(and(eq(gymMembers.gymId, gymId), eq(gymMembers.status, 'expired')));
    const [frozenMembersCount] = await db
      .select({ total: count() })
      .from(gymMembers)
      .where(and(eq(gymMembers.gymId, gymId), eq(gymMembers.status, 'frozen')));
    const [activeSubsCount] = await db
      .select({ total: count() })
      .from(gymMemberSubscriptions)
      .where(and(eq(gymMemberSubscriptions.gymId, gymId), eq(gymMemberSubscriptions.status, 'active')));
    const [pendingSubsCount] = await db
      .select({ total: count() })
      .from(gymMemberSubscriptions)
      .where(and(eq(gymMemberSubscriptions.gymId, gymId), eq(gymMemberSubscriptions.status, 'pending')));
    const expiringSubsRows = await db
      .select({
        subscriptionId: gymMemberSubscriptions.id,
        gymMemberId: gymMembers.id,
        memberName: gymMembers.fullName,
        memberCode: gymMembers.memberCode,
        memberPhone: gymMembers.phone,
        planNameAr: gymMembershipPlans.nameAr,
        planNameEn: gymMembershipPlans.nameEn,
        endDate: gymMemberSubscriptions.endDate,
      })
      .from(gymMemberSubscriptions)
      .innerJoin(gymMembers, eq(gymMemberSubscriptions.gymMemberId, gymMembers.id))
      .innerJoin(gymMembershipPlans, eq(gymMemberSubscriptions.planId, gymMembershipPlans.id))
      .where(
        and(
          eq(gymMemberSubscriptions.gymId, gymId),
          eq(gymMemberSubscriptions.status, 'active'),
          gte(gymMemberSubscriptions.endDate, now),
          lte(gymMemberSubscriptions.endDate, inThreeDays),
        ),
      )
      .orderBy(gymMemberSubscriptions.endDate)
      .limit(25);

    const expiredSubsRows = await db
      .select({
        subscriptionId: gymMemberSubscriptions.id,
        gymMemberId: gymMembers.id,
        memberName: gymMembers.fullName,
        memberCode: gymMembers.memberCode,
        memberPhone: gymMembers.phone,
        planNameAr: gymMembershipPlans.nameAr,
        planNameEn: gymMembershipPlans.nameEn,
        endDate: gymMemberSubscriptions.endDate,
        status: gymMemberSubscriptions.status,
      })
      .from(gymMemberSubscriptions)
      .innerJoin(gymMembers, eq(gymMemberSubscriptions.gymMemberId, gymMembers.id))
      .innerJoin(gymMembershipPlans, eq(gymMemberSubscriptions.planId, gymMembershipPlans.id))
      .where(
        and(
          eq(gymMemberSubscriptions.gymId, gymId),
          or(
            eq(gymMemberSubscriptions.status, 'expired'),
            and(eq(gymMemberSubscriptions.status, 'active'), lt(gymMemberSubscriptions.endDate, now)),
          ),
        ),
      )
      .orderBy(desc(gymMemberSubscriptions.endDate))
      .limit(25);

    const [todayCheckins] = await db
      .select({ total: count() })
      .from(attendance)
      .where(and(eq(attendance.gymId, gymId), gte(attendance.checkInAt, startOfToday)));
    const [trainersCount] = await db
      .select({ total: count() })
      .from(trainers)
      .where(and(eq(trainers.gymId, gymId), eq(trainers.isActive, true)));
    const [classesCount] = await db
      .select({ total: count() })
      .from(classes)
      .where(and(eq(classes.gymId, gymId), eq(classes.isActive, true)));

    const [monthIncomeRow] = await db
      .select({ total: sql<number>`COALESCE(SUM(${gymPayments.amountIqd}), 0)` })
      .from(gymPayments)
      .where(and(eq(gymPayments.gymId, gymId), gte(gymPayments.paidAt, startOfMonth)));

    const [monthExpenseRow] = await db
      .select({ total: sql<number>`COALESCE(SUM(${gymExpenses.amountIqd}), 0)` })
      .from(gymExpenses)
      .where(and(eq(gymExpenses.gymId, gymId), gte(gymExpenses.expenseDate, startOfMonth)));

    const [annualIncomeRow] = await db
      .select({ total: sql<number>`COALESCE(SUM(${gymPayments.amountIqd}), 0)` })
      .from(gymPayments)
      .where(and(eq(gymPayments.gymId, gymId), gte(gymPayments.paidAt, startOfYear)));

    const [annualExpenseRow] = await db
      .select({ total: sql<number>`COALESCE(SUM(${gymExpenses.amountIqd}), 0)` })
      .from(gymExpenses)
      .where(and(eq(gymExpenses.gymId, gymId), gte(gymExpenses.expenseDate, startOfYear)));

    // Build 7-day weekly and 6-month monthly chart series
    const chartStart = sixMonthsAgo < sevenDaysAgo ? sixMonthsAgo : sevenDaysAgo;
    const [paymentRows, expenseRows, attendanceRows, memberRows] = await Promise.all([
      db
        .select({ amountIqd: gymPayments.amountIqd, paidAt: gymPayments.paidAt })
        .from(gymPayments)
        .where(and(eq(gymPayments.gymId, gymId), gte(gymPayments.paidAt, chartStart))),
      db
        .select({ amountIqd: gymExpenses.amountIqd, expenseDate: gymExpenses.expenseDate })
        .from(gymExpenses)
        .where(and(eq(gymExpenses.gymId, gymId), gte(gymExpenses.expenseDate, chartStart))),
      db
        .select({ checkInAt: attendance.checkInAt })
        .from(attendance)
        .where(and(eq(attendance.gymId, gymId), gte(attendance.checkInAt, chartStart))),
      db
        .select({ joinedAt: gymMembers.joinedAt })
        .from(gymMembers)
        .where(and(eq(gymMembers.gymId, gymId), gte(gymMembers.joinedAt, sixMonthsAgo))),
    ]);

    const weekdayLabelsAr = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const weekdayLabelsEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const weeklyMap = new Map<
      string,
      { date: string; labelAr: string; labelEn: string; checkIns: number; revenueIqd: number }
    >();
    const weeklyChart: Array<{
      date: string;
      labelAr: string;
      labelEn: string;
      checkIns: number;
      revenueIqd: number;
    }> = [];

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const key = toBaghdadDateKey(d);
      const entry = {
        date: key,
        labelAr: weekdayLabelsAr[d.getDay()],
        labelEn: weekdayLabelsEn[d.getDay()],
        checkIns: 0,
        revenueIqd: 0,
      };
      weeklyChart.push(entry);
      weeklyMap.set(key, entry);
    }

    const arabicMonths = [
      'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
      'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
    ];
    const engMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlyChart: Array<{
      monthKey: string;
      labelAr: string;
      labelEn: string;
      revenueIqd: number;
      expensesIqd: number;
      newMembers: number;
      checkIns: number;
    }> = [];
    const monthlyMap = new Map<string, (typeof monthlyChart)[number]>();

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const entry = {
        monthKey,
        labelAr: arabicMonths[d.getMonth()],
        labelEn: engMonths[d.getMonth()],
        revenueIqd: 0,
        expensesIqd: 0,
        newMembers: 0,
        checkIns: 0,
      };
      monthlyChart.push(entry);
      monthlyMap.set(monthKey, entry);
    }

    for (const p of paymentRows) {
      const dayKey = toBaghdadDateKey(p.paidAt);
      const w = weeklyMap.get(dayKey);
      if (w) w.revenueIqd += Number(p.amountIqd || 0);
      const mKey = dayKey.slice(0, 7);
      const m = monthlyMap.get(mKey);
      if (m) m.revenueIqd += Number(p.amountIqd || 0);
    }

    for (const e of expenseRows) {
      const mKey = toBaghdadDateKey(e.expenseDate).slice(0, 7);
      const m = monthlyMap.get(mKey);
      if (m) m.expensesIqd += Number(e.amountIqd || 0);
    }

    for (const a of attendanceRows) {
      const dayKey = toBaghdadDateKey(a.checkInAt);
      const w = weeklyMap.get(dayKey);
      if (w) w.checkIns += 1;
      const mKey = dayKey.slice(0, 7);
      const m = monthlyMap.get(mKey);
      if (m) m.checkIns += 1;
    }

    for (const gm of memberRows) {
      const mKey = toBaghdadDateKey(gm.joinedAt).slice(0, 7);
      const m = monthlyMap.get(mKey);
      if (m) m.newMembers += 1;
    }

    const recentAttendance = await db
      .select({
        id: attendance.id,
        memberName: gymMembers.fullName,
        memberCode: gymMembers.memberCode,
        checkInAt: attendance.checkInAt,
        overrideExpired: attendance.overrideExpired,
      })
      .from(attendance)
      .innerJoin(gymMembers, eq(attendance.gymMemberId, gymMembers.id))
      .where(eq(attendance.gymId, gymId))
      .orderBy(desc(attendance.checkInAt))
      .limit(8);

    let branches: Array<{ id: number; name: string; city: string; address: string | null; status: string; inviteCode: string | null }> = [];
    if (user.roleKey === 'gym_owner') {
      branches = await db
        .select({
          id: gyms.id,
          name: gyms.name,
          city: gyms.city,
          address: gyms.address,
          status: gyms.status,
          inviteCode: gyms.inviteCode,
        })
        .from(gyms)
        .where(or(eq(gyms.ownerUserId, user.id), eq(gyms.id, gymId)))
        .orderBy(gyms.id);
    }

    const monthRevenueIqd = Number(monthIncomeRow?.total || 0);
    const monthExpensesIqd = Number(monthExpenseRow?.total || 0);
    const annualRevenueIqd = Number(annualIncomeRow?.total || 0);
    const annualExpensesIqd = Number(annualExpenseRow?.total || 0);

    res.json({
      gym,
      branches,
      kpis: {
        totalMembers: Number(membersCount?.total || 0),
        activeSubscriptions: Number(activeSubsCount?.total || 0),
        expiredMembers: Number(expiredMembersCount?.total || 0),
        frozenMembers: Number(frozenMembersCount?.total || 0),
        pendingSubscriptionRequests: Number(pendingSubsCount?.total || 0),
        expiringWithin3Days: expiringSubsRows.length,
        todayCheckIns: Number(todayCheckins?.total || 0),
        activeTrainers: Number(trainersCount?.total || 0),
        activeClasses: Number(classesCount?.total || 0),
        monthRevenueIqd,
        monthExpensesIqd,
        monthNetProfitIqd: monthRevenueIqd - monthExpensesIqd,
        annualRevenueIqd,
        annualExpensesIqd,
      },
      expiringSubscriptions: expiringSubsRows.map((row) => ({
        ...row,
        daysRemaining: row.endDate
          ? Math.max(0, Math.ceil((row.endDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)))
          : 0,
      })),
      expiredSubscriptions: expiredSubsRows,
      weeklyChart,
      monthlyChart,
      recentAttendance,
    });
  } catch (error) {
    console.error('Gym overview error:', error);
    res.status(500).json({ error: 'Failed to load gym overview.' });
  }
});

router.patch('/profile', requirePermission('gym:settings'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const { name, city, address, phone, email } = req.body || {};

    const [updated] = await db
      .update(gyms)
      .set({
        ...(typeof name === 'string' && name.trim().length >= 2 ? { name: name.trim() } : {}),
        ...(typeof city === 'string' && city.trim().length >= 2 ? { city: city.trim() } : {}),
        ...(typeof address === 'string' ? { address: address.trim() || null } : {}),
        ...(typeof phone === 'string' ? { phone: phone.trim() || null } : {}),
        ...(typeof email === 'string' ? { email: email.trim().toLowerCase() || null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(gyms.id, gymId))
      .returning();

    res.json({ gym: updated });
  } catch (error) {
    console.error('Update gym profile error:', error);
    res.status(500).json({ error: 'تعذر تحديث بيانات الصالة.' });
  }
});

router.put('/logo', requirePermission('gym:settings'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const parsed = parseAndValidateUploadedImageDataUrl(req.body?.dataUrl, 1.5 * 1024 * 1024);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const [existing] = await db
      .select({ id: gymLogos.id })
      .from(gymLogos)
      .where(eq(gymLogos.gymId, gymId))
      .limit(1);

    if (existing) {
      await db
        .update(gymLogos)
        .set({
          mimeType: parsed.mimeType,
          fileSizeBytes: parsed.sizeBytes,
          dataBase64: parsed.base64,
          updatedAt: new Date(),
        })
        .where(eq(gymLogos.id, existing.id));
    } else {
      await db.insert(gymLogos).values({
        gymId,
        mimeType: parsed.mimeType,
        fileSizeBytes: parsed.sizeBytes,
        dataBase64: parsed.base64,
      });
    }

    const logoUrl = `/api/public/gyms/${gymId}/logo?v=${Date.now()}`;
    const [updated] = await db
      .update(gyms)
      .set({ logoUrl, updatedAt: new Date() })
      .where(eq(gyms.id, gymId))
      .returning();

    res.json({ gym: updated, logoUrl });
  } catch (error) {
    console.error('Upload gym logo error:', error);
    res.status(500).json({ error: 'تعذر رفع شعار الصالة.' });
  }
});

router.delete('/logo', requirePermission('gym:settings'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    await db.delete(gymLogos).where(eq(gymLogos.gymId, gymId));
    const [updated] = await db
      .update(gyms)
      .set({ logoUrl: null, updatedAt: new Date() })
      .where(eq(gyms.id, gymId))
      .returning();
    res.json({ gym: updated });
  } catch (error) {
    console.error('Delete gym logo error:', error);
    res.status(500).json({ error: 'تعذر حذف شعار الصالة.' });
  }
});

router.post('/invite-code/regenerate', requirePermission('gym:settings'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    let nextCode = `GYM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    for (let i = 0; i < 6; i++) {
      const [dup] = await db
        .select({ id: gyms.id })
        .from(gyms)
        .where(eq(gyms.inviteCode, nextCode))
        .limit(1);
      if (!dup) break;
      nextCode = `GYM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    }

    const [updated] = await db
      .update(gyms)
      .set({ inviteCode: nextCode, updatedAt: new Date() })
      .where(eq(gyms.id, gymId))
      .returning();

    res.json({ inviteCode: updated?.inviteCode || nextCode, gym: updated });
  } catch (error) {
    console.error('Regenerate invite code error:', error);
    res.status(500).json({ error: 'تعذر تجديد رمز الدعوة.' });
  }
});

router.get('/branches', requireRole('gym_owner'), async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const branches = await db
      .select()
      .from(gyms)
      .where(or(eq(gyms.ownerUserId, user.id), eq(gyms.id, user.gymId!)))
      .orderBy(gyms.id);
    res.json({ branches });
  } catch (error) {
    console.error('List branches error:', error);
    res.status(500).json({ error: 'تعذر تحميل الفروع.' });
  }
});

router.post('/branches', requireRole('gym_owner'), async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const { name, city, address, phone, email } = req.body || {};
    if (!name || String(name).trim().length < 2) {
      res.status(400).json({ error: 'يرجى إدخال اسم الفرع الجديد.' });
      return;
    }

    const [currentGym] = await db
      .select({ status: gyms.status, verifiedAt: gyms.verifiedAt })
      .from(gyms)
      .where(eq(gyms.id, user.gymId!))
      .limit(1);

    const branch = await db.transaction(async (tx) => {
      const inviteCode = `GYM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const slugBase = String(name)
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32);
      const slug = `${slugBase || 'branch'}-${crypto.randomBytes(3).toString('hex')}`;

      const [created] = await tx
        .insert(gyms)
        .values({
          ownerUserId: user.id,
          slug,
          inviteCode,
          name: String(name).trim(),
          city: String(city || user.gymCity || 'بغداد').trim(),
          address: address ? String(address).trim() : null,
          phone: phone ? String(phone).trim() : user.phone,
          email: email ? String(email).trim().toLowerCase() : user.email,
          status: currentGym?.status === 'active' ? 'active' : 'pending_subscription',
          verifiedAt: currentGym?.verifiedAt ?? null,
          isDemo: user.isDemo,
        })
        .returning();

      await ensureDefaultGymPaymentMethods(created.id, tx);

      await tx.insert(gymMembershipPlans).values([
        {
          gymId: created.id,
          nameAr: 'اشتراك شهري',
          nameEn: 'Monthly Plan',
          durationDays: 30,
          priceIqd: 50000,
          discountIqd: 0,
          isActive: true,
        },
        {
          gymId: created.id,
          nameAr: 'اشتراك سنوي',
          nameEn: 'Annual Plan',
          durationDays: 365,
          priceIqd: 500000,
          discountIqd: 0,
          isPromo: true,
          isActive: true,
        },
      ]);

      return created;
    });

    res.status(201).json({ branch });
  } catch (error) {
    console.error('Create branch error:', error);
    res.status(500).json({ error: 'تعذر إنشاء الفرع الجديد.' });
  }
});

router.post('/switch-branch', requireRole('gym_owner'), async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const branchGymId = parsePositiveInt(req.body?.branchGymId);
    if (!branchGymId) {
      res.status(400).json({ error: 'معرف الفرع غير صالح.' });
      return;
    }

    const [target] = await db
      .select()
      .from(gyms)
      .where(
        and(
          eq(gyms.id, branchGymId),
          or(eq(gyms.ownerUserId, user.id), eq(gyms.id, user.gymId!)),
        ),
      )
      .limit(1);

    if (!target) {
      res.status(403).json({ error: 'لا تملك صلاحية الوصول إلى هذا الفرع.' });
      return;
    }

    await db
      .update(users)
      .set({ gymId: target.id, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    const updatedUser = await loadAuthUserById(user.id);
    res.json({ user: updatedUser, branch: target });
  } catch (error) {
    console.error('Switch branch error:', error);
    res.status(500).json({ error: 'تعذر التبديل إلى الفرع المطلوب.' });
  }
});

router.get('/staff', requirePermission('gym:settings'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const staff = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        isActive: users.isActive,
        roleKey: roles.key,
        roleNameAr: roles.nameAr,
        roleNameEn: roles.nameEn,
        createdAt: users.createdAt,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(and(eq(users.gymId, gymId), sql`${users.roleId} IN (2, 3, 4)`))
      .orderBy(users.roleId, users.id);

    res.json({ staff });
  } catch (error) {
    console.error('List staff error:', error);
    res.status(500).json({ error: 'Failed to load gym staff.' });
  }
});

router.post('/staff', requirePermission('gym:settings'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const { fullName, email, phone, password, roleKey } = req.body || {};
    if (!fullName || !email || !password || String(password).length < 8) {
      res.status(400).json({ error: 'يرجى إدخال الاسم والبريد الإلكتروني وكلمة مرور (8+ أحرف).' });
      return;
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const [dup] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(sql`LOWER(${users.email})`, cleanEmail))
      .limit(1);
    if (dup) {
      res.status(409).json({ error: 'البريد الإلكتروني مسجل مسبقاً.' });
      return;
    }

    const assignedRoleId = roleKey === 'trainer' ? 4 : 3;
    const [created] = await db
      .insert(users)
      .values({
        roleId: assignedRoleId,
        gymId,
        fullName: String(fullName).trim(),
        email: cleanEmail,
        phone: phone ? String(phone).trim() : null,
        passwordHash: hashPassword(String(password)),
        isActive: true,
        isDemo: false,
      })
      .returning();

    res.status(201).json({
      staffMember: {
        id: created.id,
        fullName: created.fullName,
        email: created.email,
        phone: created.phone,
        isActive: created.isActive,
        roleKey: assignedRoleId === 4 ? 'trainer' : 'gym_staff',
      },
    });
  } catch (error) {
    console.error('Create staff error:', error);
    res.status(500).json({ error: 'تعذر إضافة الموظف.' });
  }
});

router.patch('/staff/:userId', requirePermission('gym:settings'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const userId = parsePositiveInt(req.params['userId']);
    if (!userId || userId === req.authUser!.id) {
      res.status(400).json({ error: 'Cannot modify own owner state here.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({
        ...(typeof req.body?.isActive === 'boolean' ? { isActive: req.body.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(users.id, userId), eq(users.gymId, gymId), sql`${users.roleId} IN (3, 4)`))
      .returning({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        isActive: users.isActive,
        roleId: users.roleId,
        gymId: users.gymId,
      });

    if (!updated) {
      res.status(404).json({ error: 'Staff member not found in your gym.' });
      return;
    }

    res.json({ staffMember: updated });
  } catch (error) {
    console.error('Update staff error:', error);
    res.status(500).json({ error: 'تعذر تحديث حساب الموظف.' });
  }
});

router.get('/reports/export.csv', requirePermission('reports:export'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const scope = String(req.query['type'] || 'payments');
    const esc = (v: unknown) => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) {
        s = `'${s}`;
      }
      return `"${s.replace(/"/g, '""')}"`;
    };

    let csv = '\uFEFF';
    if (scope === 'members') {
      const rows = await db
        .select()
        .from(gymMembers)
        .where(eq(gymMembers.gymId, gymId))
        .orderBy(desc(gymMembers.joinedAt));
      csv += 'MemberCode,FullName,Phone,Email,Status,JoinedAt\n';
      for (const r of rows) {
        csv += [esc(r.memberCode), esc(r.fullName), esc(r.phone), esc(r.email), esc(r.status), esc(r.joinedAt.toISOString())].join(',') + '\n';
      }
    } else {
      const rows = await db
        .select()
        .from(gymPayments)
        .where(eq(gymPayments.gymId, gymId))
        .orderBy(desc(gymPayments.paidAt));
      csv += 'ID,Category,AmountIQD,Method,PaidAt,Notes\n';
      for (const r of rows) {
        csv += [esc(r.id), esc(r.category), esc(r.amountIqd), esc(r.paymentMethod), esc(r.paidAt.toISOString()), esc(r.notes)].join(',') + '\n';
      }
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="gym-${gymId}-${scope}.csv"`);
    res.send(csv);
  } catch (error) {
    console.error('Export CSV error:', error);
    res.status(500).json({ error: 'Failed to export report.' });
  }
});

export default router;
