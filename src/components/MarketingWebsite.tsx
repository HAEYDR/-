import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Moon, Sun } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { CLASS_CATEGORY_META } from '../lib/class-categories';
import type { AppLang } from '../i18n/translations';
import { formatIqd } from '../i18n/translations';
import { BrandMark } from './BrandMark';
import { LegalModal } from './LegalModal';
import { PWAInstallButton } from './PWAInstallButton';

interface LandingPlan {
  id: number;
  planKey: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string | null;
  descriptionEn: string | null;
  durationDays: number;
  priceIqd: number;
}

interface LandingStats {
  demoModeEnabled?: boolean;
  platformName?: string;
  pricing: {
    monthlyPriceIqd: number;
    annualPriceIqd: number;
    merchantName: string;
  };
  plans?: LandingPlan[];
  stats: {
    activeGyms: number;
    managedMembers: number;
  };
}

interface MarketingWebsiteProps {
  lang: AppLang;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onToggleLang: () => void;
  onOpenAuth: (tab: 'login' | 'register' | 'register_member' | 'demo') => void;
}

export const MarketingWebsite: React.FC<MarketingWebsiteProps> = ({
  lang,
  theme,
  onToggleTheme,
  onToggleLang,
  onOpenAuth,
}) => {
  const [landing, setLanding] = useState<LandingStats | null>(null);
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);

  useEffect(() => {
    apiFetch<LandingStats>('/api/public/landing')
      .then(setLanding)
      .catch(() => {});
  }, []);

  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;
  const demoModeEnabled = landing?.demoModeEnabled !== false;
  const monthlyPrice = landing?.pricing?.monthlyPriceIqd ?? 25000;
  const annualPrice = landing?.pricing?.annualPriceIqd ?? 250000;
  const brandLabel = landing?.platformName || 'Gym Manager';

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            <BrandMark className="w-8 h-8 shrink-0" />
            <span>{brandLabel}</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#capabilities"
              className="hover:text-slate-950 dark:hover:text-white transition whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'القدرات' : 'Capabilities'}
            </a>
            <a
              href="#classes"
              className="hover:text-slate-950 dark:hover:text-white transition whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'الحصص' : 'Classes'}
            </a>
            <a
              href="#pricing"
              className="hover:text-slate-950 dark:hover:text-white transition whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'الأسعار' : 'Pricing'}
            </a>
            {demoModeEnabled && (
              <button
                type="button"
                onClick={() => onOpenAuth('demo')}
                className="hover:text-slate-950 dark:hover:text-white transition whitespace-nowrap shrink-0"
              >
                {lang === 'ar' ? 'تجربة حية' : 'Live Demo'}
              </button>
            )}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 transition whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'دخول المنصة' : 'Open Portal'}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="top" className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-14 space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <h1
              className="font-extrabold tracking-tight leading-tight text-slate-950 dark:text-white"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
            >
              {lang === 'ar'
                ? 'نظام متكامل لإدارة الصالات الرياضية في العراق'
                : 'Complete Operations Software for Modern Gyms'}
            </h1>
            <p className="text-base sm:text-lg leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
              {lang === 'ar'
                ? 'إدارة الأعضاء والاشتراكات، تسجيل الحضور، حجز الحصص الرياضية وتصدير التقويم، مع متابعة الإيرادات والمصاريف والدفع المحلي بالدينار العراقي.'
                : 'Manage members, renewals, front-desk check-in, class scheduling with ICS calendar sync, and IQD financial ledgers in one multi-tenant workspace.'}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-bold text-white hover:bg-emerald-500 transition"
              >
                <span>{lang === 'ar' ? 'سجّل صالتك الآن' : 'Register Your Gym'}</span>
                <ArrowIcon className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('register_member')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <span>{lang === 'ar' ? 'انضم كعضو برمز الدعوة' : 'Join Gym via Invite'}</span>
              </button>
              {demoModeEnabled && (
                <button
                  type="button"
                  onClick={() => onOpenAuth('demo')}
                  className="text-sm font-semibold text-slate-700 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 underline-offset-4 hover:underline"
                >
                  {lang === 'ar' ? 'استعراض حسابات التجربة' : 'Explore Sandbox Accounts'}
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 min-h-[280px] lg:min-h-[380px]">
            <img
              src="/src/assets/images/hero_gym_iraq_1797388933233.jpg"
              alt={lang === 'ar' ? 'صالة رياضية حديثة مجهزة بالكامل' : 'Modern athletic gym facility'}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent flex items-end p-6">
              <p className="text-sm font-medium text-slate-100">
                {lang === 'ar'
                  ? 'لوحة تحكم مستقلة لصاحب الصالة، موظف الاستقبال، المدرب، والعضو'
                  : 'Dedicated interfaces for owners, front-desk staff, trainers, and members'}
              </p>
            </div>
          </div>
        </div>

        {/* Full-width 4-column metric strip below hero split */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-slate-200 dark:border-slate-800 py-6">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'الأدوار والصلاحيات' : 'Access Control'}
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums">5</p>
            <p className="text-xs text-slate-500">
              {lang === 'ar' ? 'أدوار معزولة لكل صالة' : 'Tenant-isolated roles'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'الصالات النشطة' : 'Active Gyms'}
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {landing?.stats?.activeGyms ?? 2}+
            </p>
            <p className="text-xs text-slate-500">
              {lang === 'ar' ? 'بيانات معزولة تماماً' : 'Strict tenant isolation'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'تنبيهات التجديد' : 'Expiry Reminders'}
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums">72h</p>
            <p className="text-xs text-slate-500">
              {lang === 'ar' ? 'إشعار تلقائي قبل الانتهاء بـ 3 أيام' : 'Automated 3-day notice'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'تصدير جدول الحصص' : 'Calendar Export'}
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums">ICS</p>
            <p className="text-xs text-slate-500">
              {lang === 'ar' ? 'متوافق مع Apple و Google' : 'Apple & Google ready'}
            </p>
          </div>
        </div>
      </section>

      {/* Capabilities */}
      <section id="capabilities" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-3xl font-bold">
            {lang === 'ar' ? 'مصمم للتشغيل اليومي الفعلي داخل الصالة' : 'Built for Daily Gym Operations'}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[
            {
              num: '01.',
              arTitle: 'إدارة الأعضاء والاشتراكات والتجديد الذاتي',
              enTitle: 'Memberships & Self-Renewal Receipts',
              arDesc:
                'سجّل الأعضاء بأكواد دخول فريدة، وأتح لهم رفع إيصال التحويل المحلي (زين كاش، كي كارد، نقدي) مع مراجعة فورية من الإدارة.',
              enDesc:
                'Unique member codes, flexible IQD plans, and self-service renewal requests with receipt verification.',
            },
            {
              num: '02.',
              arTitle: 'حجز الحصص الرياضية وتصدير التقويم',
              enTitle: 'Class Scheduling & RFC 5545 Calendar Sync',
              arDesc:
                'تصنيفات رياضية واضحة وسعة مقاعد مضبوطة مع إمكانية تصدير الحجوزات بصيغة .ics بتوقيت بغداد المحلي إلى الهاتف.',
              enDesc:
                'Capacity-controlled classes across 9 categories with Asia/Baghdad .ics export and Google Calendar sync.',
            },
            {
              num: '03.',
              arTitle: 'تحليل حضور العضو وتنبيهات الـ 3 أيام',
              enTitle: 'Attendance Analytics & Expiry Alerts',
              arDesc:
                'رسوم بيانية تفاعلية لوتيرة حضور العضو الشهرية وتنبيهات تلقائية قبل انتهاء الاشتراك بثلاثة أيام.',
              enDesc:
                'Monthly attendance progression charts and automated 3-day pre-expiry notifications.',
            },
            {
              num: '04.',
              arTitle: 'التقارير المالية والمصاريف وتثبيت التطبيق PWA',
              enTitle: 'IQD Finance Ledger & Installable PWA',
              arDesc:
                'متابعة الإيرادات والمصاريف وصافي الربح وتصدير CSV، مع إمكانية تثبيت النظام كتطبيق على الهاتف والحاسوب.',
              enDesc:
                'Track revenue, expenses, and net profit with CSV export and full offline-capable PWA support.',
            },
          ].map((item) => (
            <div
              key={item.num}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2"
            >
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {item.num} {lang === 'ar' ? item.arTitle : item.enTitle}
              </h3>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? item.arDesc : item.enDesc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Class Photography Bento */}
      <section id="classes" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
        <h2 className="text-2xl sm:text-3xl font-bold">
          {lang === 'ar' ? 'تغطية شاملة لجميع أقسام التدريب' : 'Programs Across Every Training Discipline'}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {(['bodybuilding', 'fitness', 'martial_arts'] as const).map((key) => {
            const cat = CLASS_CATEGORY_META[key];
            return (
              <div
                key={key}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2"
              >
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {lang === 'ar' ? cat.labelAr : cat.labelEn}
                </h3>
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {lang === 'ar' ? cat.defaultImageDescAr : cat.defaultImageDescEn}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold">
            {lang === 'ar' ? 'باقات اشتراك المنصة لصالات الرياضة' : 'Simple Platform Pricing in IQD'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {lang === 'ar'
              ? 'جميع الميزات، عدد غير محدود من الأعضاء، ودعم فني مباشر عبر تذاكر المنصة.'
              : 'Full feature access, unlimited gym members, and direct platform support.'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 max-w-5xl">
          {(landing?.plans && landing.plans.length > 0
            ? landing.plans
            : [
                {
                  id: 1,
                  planKey: 'monthly',
                  nameAr: 'الاشتراك الشهري',
                  nameEn: 'Monthly Plan',
                  descriptionAr: 'تفعيل سريع عبر Qi Card وبدون التزام طويل',
                  descriptionEn: 'Quick Qi Card activation · 30 days',
                  durationDays: 30,
                  priceIqd: monthlyPrice,
                },
                {
                  id: 2,
                  planKey: 'annual',
                  nameAr: 'الاشتراك السنوي',
                  nameEn: 'Annual Plan',
                  descriptionAr: 'شامل كافة التحديثات والدعم الأولوي لمدة 365 يوماً',
                  descriptionEn: 'Full 365-day coverage & priority support',
                  durationDays: 365,
                  priceIqd: annualPrice,
                },
              ]
          ).map((plan, idx) => {
            const highlighted = plan.planKey === 'annual' || idx === 1;
            return (
              <div
                key={`${plan.id}-${plan.planKey}`}
                className={`rounded-xl border bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-5 ${
                  highlighted ? 'border-emerald-500/40' : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div>
                  <p
                    className={`text-xs font-semibold ${
                      highlighted ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {lang === 'ar' ? `المدة: ${plan.durationDays} يوماً` : `${plan.durationDays} days coverage`}
                  </p>
                  <h3 className="mt-1 text-xl font-bold">{lang === 'ar' ? plan.nameAr : plan.nameEn}</h3>
                  <p
                    className={`mt-4 text-3xl font-extrabold tabular-nums ${
                      highlighted ? 'text-emerald-600 dark:text-emerald-400' : ''
                    }`}
                  >
                    {formatIqd(plan.priceIqd, lang)}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    {lang === 'ar' ? plan.descriptionAr || '' : plan.descriptionEn || ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className={`rounded-lg py-2.5 text-xs font-bold transition ${
                    highlighted
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {lang === 'ar' ? `ابدأ بـ ${plan.nameAr}` : `Choose ${plan.nameEn}`}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>Gym Manager Iraq · {new Date().getFullYear()}</span>
          <div className="flex flex-wrap items-center gap-4">
            <PWAInstallButton lang={lang} compact />
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-slate-100"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{theme === 'dark' ? (lang === 'ar' ? 'وضع نهاري' : 'Light') : (lang === 'ar' ? 'وضع ليلي' : 'Dark')}</span>
            </button>
            <button
              type="button"
              onClick={onToggleLang}
              className="hover:text-slate-900 dark:hover:text-slate-100 font-semibold"
            >
              {lang === 'ar' ? 'English' : 'العربية'}
            </button>
            <button type="button" onClick={() => setLegalModal('terms')} className="hover:underline">
              {lang === 'ar' ? 'الشروط والأحكام' : 'Terms'}
            </button>
            <button type="button" onClick={() => setLegalModal('privacy')} className="hover:underline">
              {lang === 'ar' ? 'الخصوصية' : 'Privacy'}
            </button>
          </div>
        </div>
      </footer>

      <LegalModal
        open={legalModal !== null}
        mode={legalModal || 'terms'}
        lang={lang}
        onClose={() => setLegalModal(null)}
      />
    </div>
  );
};
