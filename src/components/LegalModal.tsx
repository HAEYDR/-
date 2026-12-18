import React from 'react';
import { X } from 'lucide-react';
import type { AppLang } from '../i18n/translations';

interface LegalModalProps {
  open: boolean;
  mode: 'terms' | 'privacy';
  lang: AppLang;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({ open, mode, lang, onClose }) => {
  if (!open) return null;

  const isTerms = mode === 'terms';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-2xl max-h-[85dvh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {isTerms
              ? lang === 'ar'
                ? 'الشروط والأحكام — Gym Manager'
                : 'Terms & Conditions — Gym Manager'
              : lang === 'ar'
                ? 'سياسة الخصوصية وحماية البيانات'
                : 'Privacy & Data Protection Policy'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {isTerms ? (
            lang === 'ar' ? (
              <>
                <p>
                  1. منصة Gym Manager توفر نظاماً سحابياً لإدارة الصالات الرياضية في العراق مع عزل كامل لبيانات كل صالة (Multi-Tenant Isolation).
                </p>
                <p>
                  2. يتحمل صاحب الصالة مسؤولية دقة بيانات الأعضاء والاشتراكات وإعداد وسائل الدفع الخاصة بصالته.
                </p>
                <p>
                  3. يتم تفعيل اشتراك المنصة عبر مراجعة وصل كي كارد خلال 24 ساعة عمل، وتخضع جميع عمليات التعديل لسجل التدقيق الأمني.
                </p>
              </>
            ) : (
              <>
                <p>
                  1. Gym Manager provides multi-tenant gym operations software with strict data isolation per facility.
                </p>
                <p>
                  2. Gym owners are responsible for the accuracy of member records, membership plans, and local payment methods.
                </p>
                <p>
                  3. Platform billing activations via Qi Card are reviewed by platform administration and logged for audit compliance.
                </p>
              </>
            )
          ) : lang === 'ar' ? (
            <>
              <p>
                1. يتم حفظ بيانات الأعضاء والصور الشخصية وإيصالات الدفع بشكل مشفر ومقيد بصلاحيات الدور الوظيفي داخل الصالة فقط.
              </p>
              <p>
                2. لا يتم مشاركة أرقام الهواتف أو السجلات المالية مع أي صالة أخرى أو طرف ثالث غير مخول.
              </p>
              <p>
                3. يحق للمستخدم حذف صورته الشخصية أو إنهاء جلساته النشطة في أي وقت من صفحة الإعدادات.
              </p>
            </>
          ) : (
            <>
              <p>
                1. Member profiles, avatars, and payment receipts are access-controlled strictly by role and gym tenant.
              </p>
              <p>
                2. Personal phone numbers and financial ledgers are never shared across gyms or unauthorized third parties.
              </p>
              <p>
                3. Users may remove their avatar or revoke active sessions at any time from Account Settings.
              </p>
            </>
          )}
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 px-6 py-3 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 dark:bg-slate-100 px-5 py-2 text-sm font-semibold text-white dark:text-slate-900"
          >
            {lang === 'ar' ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
