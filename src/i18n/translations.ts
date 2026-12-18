export type AppLang = 'ar' | 'en';

export function formatIqd(amount: number | null | undefined, lang: AppLang = 'ar'): string {
  const num = Number(amount || 0);
  const formatted = num.toLocaleString(lang === 'ar' ? 'en-US' : 'en-US');
  return lang === 'ar' ? `${formatted} د.ع` : `${formatted} IQD`;
}

export function formatShortDate(dateInput: string | Date | null | undefined, lang: AppLang = 'ar'): string {
  if (!dateInput) return '—';
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(lang === 'ar' ? 'ar-IQ' : 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(dateInput: string | Date | null | undefined, lang: AppLang = 'ar'): string {
  if (!dateInput) return '—';
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(lang === 'ar' ? 'ar-IQ' : 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ROLE_LABELS: Record<string, { ar: string; en: string }> = {
  super_admin: { ar: 'مالك المنصة', en: 'Platform Super Admin' },
  gym_owner: { ar: 'صاحب الصالة', en: 'Gym Owner' },
  gym_staff: { ar: 'موظف الاستقبال', en: 'Gym Staff' },
  trainer: { ar: 'مدرب', en: 'Trainer' },
  member: { ar: 'عضو الصالة', en: 'Gym Member' },
};

export const STATUS_LABELS: Record<string, { ar: string; en: string }> = {
  active: { ar: 'نشط', en: 'Active' },
  pending: { ar: 'قيد المراجعة', en: 'Pending' },
  pending_subscription: { ar: 'بانتظار الاشتراك', en: 'Pending Subscription' },
  approved: { ar: 'معتمد', en: 'Approved' },
  rejected: { ar: 'مرفوض', en: 'Rejected' },
  expired: { ar: 'منتهي', en: 'Expired' },
  inactive: { ar: 'غير مشترك', en: 'Inactive' },
  frozen: { ar: 'مجمّد', en: 'Frozen' },
  suspended: { ar: 'موقوف', en: 'Suspended' },
  booked: { ar: 'محجوز', en: 'Booked' },
  cancelled: { ar: 'ملغى', en: 'Cancelled' },
  open: { ar: 'مفتوحة', en: 'Open' },
  in_progress: { ar: 'قيد المعالجة', en: 'In Progress' },
  resolved: { ar: 'تم الحل', en: 'Resolved' },
  closed: { ar: 'مغلقة', en: 'Closed' },
};

export function trStatus(status: string | null | undefined, lang: AppLang): string {
  if (!status) return '—';
  const item = STATUS_LABELS[status];
  return item ? (lang === 'ar' ? item.ar : item.en) : status;
}

export const T = {
  ar: {
    brand: 'Gym Manager',
    navFeatures: 'المزايا',
    navRoles: 'الصلاحيات',
    navPricing: 'الأسعار',
    navDemo: 'معاينة حية',
    primaryLoginCta: 'دخول المنصة',
    overview: 'نظرة عامة',
    members: 'الأعضاء',
    subscriptions: 'الاشتراكات',
    attendance: 'الحضور والدخول',
    classes: 'الحصص والجدول',
    trainers: 'المدربون',
    finance: 'المالية والمصاريف',
    paymentMethods: 'طرق الدفع',
    platformBilling: 'اشتراك المنصة',
    supportTickets: 'الدعم الفني',
    profile: 'الملف الشخصي',
    settings: 'الإعدادات',
    logout: 'تسجيل الخروج',
    notifications: 'الإشعارات',
    noNotifications: 'لا توجد إشعارات حالياً.',
    markAllRead: 'تحديد الكل كمقروء',
    refresh: 'تحديث',
    close: 'إغلاق',
    save: 'حفظ التغييرات',
    cancel: 'إلغاء',
    loading: 'جاري التحميل...',
    retry: 'إعادة المحاولة',
  },
  en: {
    brand: 'Gym Manager',
    navFeatures: 'Features',
    navRoles: 'Roles',
    navPricing: 'Pricing',
    navDemo: 'Live Demo',
    primaryLoginCta: 'Open Portal',
    overview: 'Overview',
    members: 'Members',
    subscriptions: 'Subscriptions',
    attendance: 'Check-In',
    classes: 'Classes',
    trainers: 'Trainers',
    finance: 'Finance',
    paymentMethods: 'Payment Methods',
    platformBilling: 'Platform Billing',
    supportTickets: 'Support',
    profile: 'My Profile',
    settings: 'Settings',
    logout: 'Sign Out',
    notifications: 'Notifications',
    noNotifications: 'No notifications yet.',
    markAllRead: 'Mark all read',
    refresh: 'Refresh',
    close: 'Close',
    save: 'Save Changes',
    cancel: 'Cancel',
    loading: 'Loading...',
    retry: 'Retry',
  },
} as const;
