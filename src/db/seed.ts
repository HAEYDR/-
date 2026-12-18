import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  gymPaymentMethods,
  gyms,
  permissions,
  platformPlans,
  platformSettings,
  rolePermissions,
  roles,
  users,
} from './schema.ts';
import { dispatchExpiringMemberSubscriptionReminders } from '../server/services/subscription-reminders.ts';

export const DEFAULT_GYM_PAYMENT_METHODS = [
  {
    methodKey: 'cash_at_desk',
    labelAr: 'الدفع نقداً في الصالة',
    labelEn: 'Cash at Reception',
    accountDetails: 'الاستقبال الرئيسي للصالة',
    instructions: 'ادفع المبلغ نقداً لموظف الاستقبال ليتم تفعيل اشتراكك فوراً.',
    requiresReceipt: false,
    isEnabled: true,
    sortOrder: 1,
  },
  {
    methodKey: 'qi_card',
    labelAr: 'تحويل كي كارد (Qi Card)',
    labelEn: 'Qi Card Transfer',
    accountDetails: 'رقم البطاقة / الحساب يُحدد من إعدادات الصالة',
    instructions: 'حوّل قيمة الاشتراك وأرفق صورة الوصل ورقم العملية المرجعي.',
    requiresReceipt: true,
    isEnabled: true,
    sortOrder: 2,
  },
  {
    methodKey: 'zain_cash',
    labelAr: 'زين كاش (ZainCash)',
    labelEn: 'ZainCash Wallet',
    accountDetails: 'محفظة زين كاش الصالة',
    instructions: 'أرسل المبلغ عبر زين كاش وأدخل رقم المعاملة وأرفق لقطة شاشة الوصل.',
    requiresReceipt: true,
    isEnabled: true,
    sortOrder: 3,
  },
  {
    methodKey: 'bank_transfer',
    labelAr: 'تحويل مصرفي / FIB',
    labelEn: 'Bank Transfer / FIB',
    accountDetails: 'حساب الصالة المصرفي',
    instructions: 'قم بالتحويل وأرفق صورة إيصال التحويل للمراجعة من إدارة الصالة.',
    requiresReceipt: true,
    isEnabled: true,
    sortOrder: 4,
  },
];

export async function ensureDefaultGymPaymentMethods(
  gymId: number,
  txClient: Pick<typeof db, 'select' | 'insert'> = db,
): Promise<void> {
  const existing = await txClient
    .select({ id: gymPaymentMethods.id, methodKey: gymPaymentMethods.methodKey })
    .from(gymPaymentMethods)
    .where(eq(gymPaymentMethods.gymId, gymId));

  const existingKeys = new Set(existing.map((row) => row.methodKey));
  const missing = DEFAULT_GYM_PAYMENT_METHODS.filter((m) => !existingKeys.has(m.methodKey));
  if (missing.length > 0) {
    await txClient.insert(gymPaymentMethods).values(
      missing.map((m) => ({
        gymId,
        methodKey: m.methodKey,
        labelAr: m.labelAr,
        labelEn: m.labelEn,
        accountDetails: m.accountDetails,
        instructions: m.instructions,
        requiresReceipt: m.requiresReceipt,
        isEnabled: m.isEnabled,
        sortOrder: m.sortOrder,
      })),
    );
  }
}

export async function ensurePlatformSeedData(): Promise<void> {
  try {
    let [settingsRow] = await db.select().from(platformSettings).limit(1);
    if (!settingsRow) {
      const [inserted] = await db
        .insert(platformSettings)
        .values({
          platformName: 'Gym Manager Iraq',
          monthlyPriceIqd: 25000,
          annualPriceIqd: 250000,
          qiCardMerchantName: 'Gym Manager Iraq',
          qiCardInstructions: 'يرجى المسح عبر تطبيق كي كارد وإدخال رقم المرجع مع إرفاق صورة الوصل.',
        })
        .returning();
      settingsRow = inserted;
    }

    const existingPlans = await db.select({ id: platformPlans.id }).from(platformPlans).limit(1);
    if (existingPlans.length === 0) {
      await db.insert(platformPlans).values([
        {
          planKey: 'monthly',
          nameAr: 'الاشتراك الشهري',
          nameEn: 'Monthly Plan',
          descriptionAr: 'تفعيل سريع عبر Qi Card وبدون التزام طويل',
          descriptionEn: 'Quick Qi Card activation with full access for 30 days',
          durationDays: 30,
          priceIqd: settingsRow?.monthlyPriceIqd ?? 25000,
          isActive: true,
          sortOrder: 1,
        },
        {
          planKey: 'annual',
          nameAr: 'الاشتراك السنوي',
          nameEn: 'Annual Plan',
          descriptionAr: 'شامل كافة التحديثات والدعم الأولوي لمدة 365 يوماً',
          descriptionEn: 'Full 365-day coverage & priority platform support',
          durationDays: 365,
          priceIqd: settingsRow?.annualPriceIqd ?? 250000,
          isActive: true,
          sortOrder: 2,
        },
      ]);
    }

    const existingRoles = await db.select({ id: roles.id }).from(roles).limit(1);
    if (existingRoles.length === 0) {
      await db
        .insert(roles)
        .values([
          { id: 1, key: 'super_admin', nameAr: 'مالك المنصة', nameEn: 'Platform Super Admin' },
          { id: 2, key: 'gym_owner', nameAr: 'صاحب الصالة', nameEn: 'Gym Owner' },
          { id: 3, key: 'gym_staff', nameAr: 'موظف الصالة', nameEn: 'Gym Staff' },
          { id: 4, key: 'trainer', nameAr: 'المدرب', nameEn: 'Trainer' },
          { id: 5, key: 'member', nameAr: 'عضو الصالة', nameEn: 'Gym Member' },
        ])
        .onConflictDoNothing();
    }

    const existingPerms = await db.select({ id: permissions.id }).from(permissions).limit(1);
    if (existingPerms.length === 0) {
      await db
        .insert(permissions)
        .values([
          { id: 1, key: 'platform:manage', nameAr: 'إدارة المنصة', nameEn: 'Manage Platform', module: 'platform' },
          { id: 2, key: 'platform:payments_review', nameAr: 'مراجعة مدفوعات المنصة', nameEn: 'Review Platform Payments', module: 'platform' },
          { id: 3, key: 'gym:settings', nameAr: 'إعدادات الصالة', nameEn: 'Gym Settings', module: 'gym' },
          { id: 4, key: 'members:read', nameAr: 'عرض الأعضاء', nameEn: 'View Members', module: 'members' },
          { id: 5, key: 'members:write', nameAr: 'إدارة الأعضاء', nameEn: 'Manage Members', module: 'members' },
          { id: 6, key: 'subscriptions:manage', nameAr: 'إدارة الاشتراكات', nameEn: 'Manage Subscriptions', module: 'subscriptions' },
          { id: 7, key: 'attendance:checkin', nameAr: 'تسجيل الحضور', nameEn: 'Attendance Check-in', module: 'attendance' },
          { id: 8, key: 'trainers:manage', nameAr: 'إدارة المدربين', nameEn: 'Manage Trainers', module: 'trainers' },
          { id: 9, key: 'classes:read', nameAr: 'عرض الحصص', nameEn: 'View Classes', module: 'classes' },
          { id: 10, key: 'classes:manage', nameAr: 'إدارة الحصص', nameEn: 'Manage Classes', module: 'classes' },
          { id: 11, key: 'finance:read', nameAr: 'عرض المالية', nameEn: 'View Finance', module: 'finance' },
          { id: 12, key: 'finance:write', nameAr: 'تعديل المالية', nameEn: 'Manage Finance', module: 'finance' },
          { id: 13, key: 'reports:export', nameAr: 'تصدير التقارير', nameEn: 'Export Reports', module: 'reports' },
          { id: 14, key: 'tickets:manage', nameAr: 'تذاكر الدعم', nameEn: 'Manage Support Tickets', module: 'support' },
          { id: 15, key: 'self:portal', nameAr: 'بوابة العضو', nameEn: 'Member Portal', module: 'member' },
        ])
        .onConflictDoNothing();
    }

    const existingRp = await db.select({ id: rolePermissions.id }).from(rolePermissions).limit(1);
    if (existingRp.length === 0) {
      const rpValues: Array<{ roleId: number; permissionId: number }> = [];
      for (let p = 1; p <= 15; p++) rpValues.push({ roleId: 1, permissionId: p });
      for (let p = 3; p <= 14; p++) rpValues.push({ roleId: 2, permissionId: p });
      for (const p of [4, 5, 7, 9]) rpValues.push({ roleId: 3, permissionId: p });
      for (const p of [7, 9]) rpValues.push({ roleId: 4, permissionId: p });
      for (const p of [9, 15]) rpValues.push({ roleId: 5, permissionId: p });
      await db.insert(rolePermissions).values(rpValues).onConflictDoNothing();
    }

    const activeGyms = await db
      .select({ id: gyms.id, inviteCode: gyms.inviteCode, ownerUserId: gyms.ownerUserId })
      .from(gyms)
      .limit(200);
    for (const g of activeGyms) {
      await ensureDefaultGymPaymentMethods(g.id);

      const updates: Partial<typeof gyms.$inferInsert> = {};
      if (!g.inviteCode) {
        updates.inviteCode = `GYM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      }
      if (!g.ownerUserId) {
        const [ownerUser] = await db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.gymId, g.id), eq(users.roleId, 2)))
          .limit(1);
        if (ownerUser) {
          updates.ownerUserId = ownerUser.id;
        }
      }
      if (Object.keys(updates).length > 0) {
        await db.update(gyms).set(updates).where(eq(gyms.id, g.id));
      }
    }
  } catch (error) {
    console.error('Seed data check failed:', error);
  }
}

export async function runExpiryReminderSweep(gymIdFilter?: number | null): Promise<number> {
  return dispatchExpiringMemberSubscriptionReminders({
    gymId: gymIdFilter ?? undefined,
  });
}
