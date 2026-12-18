import { asc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { gymPaymentMethods } from '../../db/schema.ts';

export interface DefaultGymPaymentMethodSeed {
  methodKey: string;
  labelAr: string;
  labelEn: string;
  accountDetails: string;
  instructions: string;
  requiresReceipt: boolean;
  isEnabled: boolean;
  sortOrder: number;
}

const DEFAULT_GYM_PAYMENT_METHODS: DefaultGymPaymentMethodSeed[] = [
  {
    methodKey: 'cash_at_desk',
    labelAr: 'دفع نقدي في استقبال الصالة',
    labelEn: 'Cash at Gym Reception',
    accountDetails: 'صندوق استقبال الصالة الرياضية',
    instructions: 'يتم تسديد المبلغ نقداً لدى موظف الاستقبال داخل الصالة عند الحضور لتفعيل الاشتراك.',
    requiresReceipt: false,
    isEnabled: true,
    sortOrder: 1,
  },
  {
    methodKey: 'qi_card',
    labelAr: 'تحويل Qi Card (حساب الصالة)',
    labelEn: 'Qi Card Transfer (Gym Account)',
    accountDetails: 'يرجى تحديث رقم بطاقة/حساب الصالة من الإعدادات',
    instructions: 'حوّل مبلغ الباقة إلى حساب Qi Card الخاص بالصالة فقط، ثم أرفق صورة إشعار التحويل ورقم المرجع.',
    requiresReceipt: true,
    isEnabled: true,
    sortOrder: 2,
  },
  {
    methodKey: 'zain_cash',
    labelAr: 'محفظة زين كاش (ZainCash)',
    labelEn: 'ZainCash Wallet',
    accountDetails: 'يرجى تحديث رقم محفظة زين كاش الخاص بالصالة',
    instructions: 'أرسل مبلغ الاشتراك إلى رقم محفظة الصالة في زين كاش وأرفق صورة الإيصال للمراجعة.',
    requiresReceipt: true,
    isEnabled: true,
    sortOrder: 3,
  },
  {
    methodKey: 'bank_transfer',
    labelAr: 'تحويل مصرفي مباشر',
    labelEn: 'Bank Transfer',
    accountDetails: 'يرجى تحديث رقم الحساب المصرفي الخاص بالصالة',
    instructions: 'أرفق إشعار التحويل المصرفي مع رقم المرجع ليتم تدقيقه وتفعيل اشتراكك.',
    requiresReceipt: true,
    isEnabled: false,
    sortOrder: 4,
  },
];

export async function ensureDefaultGymPaymentMethods(gymId: number) {
  const existing = await db
    .select()
    .from(gymPaymentMethods)
    .where(eq(gymPaymentMethods.gymId, gymId))
    .orderBy(asc(gymPaymentMethods.sortOrder), asc(gymPaymentMethods.id));

  if (existing.length > 0) {
    return existing;
  }

  for (const item of DEFAULT_GYM_PAYMENT_METHODS) {
    await db
      .insert(gymPaymentMethods)
      .values({
        gymId,
        ...item,
      })
      .onConflictDoNothing();
  }

  return db
    .select()
    .from(gymPaymentMethods)
    .where(eq(gymPaymentMethods.gymId, gymId))
    .orderBy(asc(gymPaymentMethods.sortOrder), asc(gymPaymentMethods.id));
}
