import { type FormEvent, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  Lock,
  Trash2,
  Upload,
  ZoomIn,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { formatCurrencyAmount } from '../../core/gym/metrics';
import {
  formatTimestampForDisplay,
  getMethodDisplayName,
  RECEIPT_REFERENCE_MAX_LENGTH,
  RECEIPT_REFERENCE_MIN_LENGTH,
} from '../../core/payments/config';
import { compressReceiptImageToDataUrl } from '../../core/payments/gymPaymentConfig';
import {
  getPlatformPaymentReceiptSrc,
  resolvePlatformSubscriptionDisplayState,
} from '../../core/payments/paymentSeparation';
import {
  calculatePlatformEndDate,
  formatIqdNumber,
  formatIqdPrice,
  getPlatformPlanSpec,
} from '../../core/subscriptions/pricing';
import type {
  PaymentMethodConfig,
  PlatformPaymentRecord,
  PlatformSubscriptionRecord,
} from '../../types/auth';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Surface } from '../ui/Surface';
import { PlatformPricingCards } from '../subscriptions/PlatformPricingCards';
import { ImageLightbox } from './ImageLightbox';
import { PaymentMethodsShowcase } from './PaymentMethodsShowcase';
import { ReceiptReferenceBadge } from './ReceiptReferenceBadge';

const inputClassName =
  'w-full rounded-lg border border-[#CBD2D6] bg-white px-3 py-2 text-sm text-[#0B120F] placeholder:text-[#788480] focus:border-[#064E3B] focus:outline-none disabled:opacity-60 dark:border-[#2A3831] dark:bg-[#0D1311] dark:text-[#F4F7F5]';
const selectClassName =
  'w-full rounded-lg border border-[#CBD2D6] bg-white px-3 py-2 text-sm text-[#0B120F] focus:border-[#064E3B] focus:outline-none disabled:opacity-60 dark:border-[#2A3831] dark:bg-[#0D1311] dark:text-[#F4F7F5]';

export interface OwnerPlatformSubscriptionPanelProps {
  platformSub: PlatformSubscriptionRecord | null;
  platformSubLoadError?: boolean;
  platformPayments: PlatformPaymentRecord[];
  paymentMethods: PaymentMethodConfig[];
  visiblePaymentMethods: PaymentMethodConfig[];
  todayKey: string;
  canAct: boolean;
  busyId: string | null;
  ppCycle: 'monthly' | 'yearly';
  onSelectCycle: (cycle: 'monthly' | 'yearly') => void;
  ppMethod: string;
  onSelectMethod: (methodId: string) => void;
  ppReference: string;
  onChangeReference: (value: string) => void;
  ppReceiptImageDataUrl: string;
  onChangeReceiptImageDataUrl: (value: string) => void;
  onSubmitPayment: (event: FormEvent) => void;
  resolveMethodLabel: (method: string, fallback?: string) => string;
  onOpenReceiptLightbox: (info: { src: string; title: string; fileName: string }) => void;
  statusTextRenderer: (status: PlatformPaymentRecord['status']) => React.ReactNode;
}

export function OwnerPlatformSubscriptionPanel({
  platformSub,
  platformSubLoadError = false,
  platformPayments,
  paymentMethods,
  visiblePaymentMethods,
  todayKey,
  canAct,
  busyId,
  ppCycle,
  onSelectCycle,
  ppMethod,
  onSelectMethod,
  ppReference,
  onChangeReference,
  ppReceiptImageDataUrl,
  onChangeReceiptImageDataUrl,
  onSubmitPayment,
  resolveMethodLabel,
  onOpenReceiptLightbox,
  statusTextRenderer,
}: OwnerPlatformSubscriptionPanelProps) {
  const { t, locale } = useApp();
  const isAr = locale === 'ar';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewLightboxOpen, setPreviewLightboxOpen] = useState(false);

  const subState = resolvePlatformSubscriptionDisplayState({
    platformSub,
    platformPayments,
    todayKey,
    selectedCycle: ppCycle,
  });

  const selectedPlan = getPlatformPlanSpec(ppCycle);
  const expectedStart = todayKey;
  const expectedEnd = calculatePlatformEndDate(expectedStart, ppCycle);

  const toneStyles: Record<typeof subState.tone, string> = {
    success:
      'border-emerald-200 bg-emerald-50 text-[#064E3B] dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300',
    danger:
      'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300',
    warning:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300',
    info:
      'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300',
  };

  const handleReceiptSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setCompressing(true);
    setUploadError(null);
    try {
      const compressed = await compressReceiptImageToDataUrl(file);
      onChangeReceiptImageDataUrl(compressed.dataUrl);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'invalid_type') {
        setUploadError(
          isAr
            ? 'يرجى اختيار صورة إيصال بصيغة JPG أو PNG أو WEBP فقط.'
            : 'Please select a JPG, PNG, or WEBP receipt image.'
        );
      } else if (code === 'file_too_large' || code === 'qr_too_large') {
        setUploadError(
          isAr
            ? 'حجم صورة الإيصال كبير جداً. جرّب صورة أصغر.'
            : 'Receipt image is too large. Please try a smaller image.'
        );
      } else {
        setUploadError(
          isAr
            ? 'تعذّرت قراءة صورة الإيصال. جرّب صورة أخرى.'
            : 'Could not read receipt image. Please try another file.'
        );
      }
    } finally {
      setCompressing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. Current platform subscription summary card */}
      <Surface className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E3E6E8] pb-3.5 dark:border-[#232F29]">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {isAr ? 'اشتراكي في منصة VIGORA' : 'My VIGORA Platform Subscription'}
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-0.5 text-xs font-bold ${toneStyles[subState.tone]}`}
              >
                {subState.key === 'active' ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : subState.key === 'under_review' ? (
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isAr ? subState.labelAr : subState.labelEn}</span>
              </span>
            </div>
            <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
              {isAr
                ? 'هذا القسم مخصص حصرياً لاشتراك صالتك في منصة VIGORA، ومنفصل تماماً عن مدفوعات أعضاء الصالة.'
                : 'Dedicated exclusively to your gym’s VIGORA platform subscription — fully isolated from member payments.'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E6E8] bg-[#F8F9FA] px-2.5 py-1.5 text-[11px] font-semibold text-[#3F4A46] dark:border-[#232F29] dark:bg-[#0D1311] dark:text-[#C7D0CC]">
            <Lock className="h-3.5 w-3.5 text-[#064E3B] dark:text-emerald-400" aria-hidden="true" />
            <span>
              {isAr ? 'الوسائل والأسعار تُدار من إدارة المنصة فقط' : 'Managed by platform admin only'}
            </span>
          </span>
        </div>

        {platformSubLoadError && !platformSub ? (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.ownerDashboard.platformSubLoadError}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[#E3E6E8] bg-[#F8F9FA] p-3.5 dark:border-[#232F29] dark:bg-[#0D1311]">
            <p className="text-[11px] font-semibold text-[#596460] dark:text-[#9CA8A3]">
              {isAr ? 'نوع الخطة الحالية' : 'Current Plan'}
            </p>
            <p className="mt-1 text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {subState.planCycle ? t.common.cycles[subState.planCycle] : isAr ? 'غير محددة' : 'Not set'}
            </p>
          </div>
          <div className="rounded-xl border border-[#E3E6E8] bg-[#F8F9FA] p-3.5 dark:border-[#232F29] dark:bg-[#0D1311]">
            <p className="text-[11px] font-semibold text-[#596460] dark:text-[#9CA8A3]">
              {isAr ? 'قيمة الاشتراك المستحق' : 'Subscription Amount'}
            </p>
            <p
              className="mt-1 font-mono-tabular text-sm font-extrabold text-[#064E3B] dark:text-emerald-400"
              dir="ltr"
            >
              {formatIqdPrice(subState.amountIqd, locale)}
            </p>
          </div>
          <div className="rounded-xl border border-[#E3E6E8] bg-[#F8F9FA] p-3.5 dark:border-[#232F29] dark:bg-[#0D1311]">
            <p className="flex items-center gap-1 text-[11px] font-semibold text-[#596460] dark:text-[#9CA8A3]">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'تاريخ البداية' : 'Start Date'}</span>
            </p>
            <p className="mt-1 font-mono-tabular text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]" dir="ltr">
              {subState.startDate || '—'}
            </p>
          </div>
          <div className="rounded-xl border border-[#E3E6E8] bg-[#F8F9FA] p-3.5 dark:border-[#232F29] dark:bg-[#0D1311]">
            <p className="flex items-center gap-1 text-[11px] font-semibold text-[#596460] dark:text-[#9CA8A3]">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'تاريخ الانتهاء' : 'End Date'}</span>
            </p>
            <p className="mt-1 font-mono-tabular text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]" dir="ltr">
              {subState.endDate || '—'}
            </p>
          </div>
        </div>

        {subState.hasPendingRenewal ? (
          <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
            <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {isAr
                ? 'يوجد طلب اشتراك/تجديد قيد المراجعة حالياً من قبل مالك منصة VIGORA. لا يتفعّل الاشتراك إلا بعد الموافقة على الدفع.'
                : 'A subscription/renewal request is currently under review by the VIGORA platform owner. Activation happens only after approval.'}
            </span>
          </div>
        ) : null}
      </Surface>

      {/* 2. Renew / pay platform subscription */}
      <Surface className="space-y-5">
        <div className="space-y-1 border-b border-[#E3E6E8] pb-3 dark:border-[#232F29]">
          <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
            {subState.key === 'active'
              ? isAr
                ? 'تجديد اشتراك منصة VIGORA'
                : 'Renew VIGORA Platform Subscription'
              : t.ownerDashboard.platformSubSubmitTitle}
          </h3>
          <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
            {isAr
              ? 'اختر الخطة الرسمية، ثم حوّل المبلغ عبر إحدى وسائل الدفع المعتمدة من إدارة منصة VIGORA وأرفق رقم الإيصال وصورة التحويل.'
              : 'Select an official plan, pay using a method approved by VIGORA admin, and attach your receipt reference and image.'}
          </p>
        </div>

        <PlatformPricingCards
          selectedCycle={ppCycle}
          onSelectCycle={onSelectCycle}
          disabled={!canAct}
        />

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {isAr
                ? 'وسائل الدفع المعتمدة من منصة VIGORA (للقراءة فقط)'
                : 'Official VIGORA Platform Payment Methods (Read-only)'}
            </p>
            <span className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
              {isAr
                ? 'هذه الوسائل خاصة باشتراك المنصة فقط ولا تؤثر على وسائل دفع أعضاء صالتك.'
                : 'Strictly for platform billing — separate from your gym member methods.'}
            </span>
          </div>
          <PaymentMethodsShowcase
            methods={paymentMethods}
            selectedMethodId={ppMethod}
            onSelectMethod={(method) => onSelectMethod(method.id)}
            disabled={!canAct}
            readOnly
          />
        </div>

        <form onSubmit={onSubmitPayment} className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-[#064E3B]/25 bg-[#064E3B]/[0.04] p-4 dark:border-emerald-500/30 dark:bg-emerald-500/[0.07]">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-[#596460] dark:text-[#9CA8A3]">
                  {t.pricing.selectedPlanLabel}
                </p>
                <p className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {ppCycle === 'yearly' ? t.pricing.yearlyTitle : t.pricing.monthlyTitle}
                  {' · '}
                  {ppCycle === 'yearly' ? t.pricing.yearlyDuration : t.pricing.monthlyDuration}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-[#596460] dark:text-[#9CA8A3]">
                  {t.pricing.lockedPriceLabel}
                </p>
                <div className="flex flex-wrap items-baseline gap-2">
                  <span
                    dir="ltr"
                    className="font-mono-tabular text-base font-extrabold text-[#064E3B] dark:text-emerald-400"
                  >
                    {formatIqdPrice(selectedPlan.priceIqd, locale)}
                  </span>
                  {selectedPlan.originalPriceIqd ? (
                    <span
                      dir="ltr"
                      className="font-mono-tabular text-xs font-semibold text-[#596460] line-through decoration-red-600/80 dark:text-[#9CA8A3]"
                    >
                      {formatIqdNumber(selectedPlan.originalPriceIqd)}
                    </span>
                  ) : null}
                </div>
                {selectedPlan.savingsIqd > 0 ? (
                  <p className="text-[11px] font-semibold text-[#064E3B] dark:text-emerald-400">
                    {t.pricing.savingsBadge.replace('{amount}', formatIqdNumber(selectedPlan.savingsIqd))}
                  </p>
                ) : null}
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-[#596460] dark:text-[#9CA8A3]">
                  {t.pricing.expectedPeriodLabel}
                </p>
                <p dir="ltr" className="font-mono-tabular text-xs font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                  {expectedStart} → {expectedEnd}
                </p>
              </div>
            </div>
            <p className="mt-2.5 text-[11px] text-[#596460] dark:text-[#9CA8A3]">
              {t.pricing.lockedPriceHint}
            </p>
          </div>

          <Field id="pp-method" label={t.ownerDashboard.paymentMethodLabel}>
            <select
              id="pp-method"
              value={ppMethod}
              onChange={(e) => onSelectMethod(e.target.value)}
              disabled={!canAct || visiblePaymentMethods.length === 0}
              className={selectClassName}
            >
              {visiblePaymentMethods.map((m) => (
                <option key={m.id} value={m.id}>
                  {getMethodDisplayName(m, locale)}
                </option>
              ))}
            </select>
          </Field>

          <div className="sm:col-span-2">
            <Field id="pp-ref" label={`${t.paymentsSystem.receiptNumberLabel} *`}>
              <input
                id="pp-ref"
                required
                dir="ltr"
                minLength={RECEIPT_REFERENCE_MIN_LENGTH}
                maxLength={RECEIPT_REFERENCE_MAX_LENGTH}
                value={ppReference}
                onChange={(e) => onChangeReference(e.target.value)}
                placeholder={t.paymentsSystem.receiptNumberPlaceholder}
                disabled={!canAct}
                className={`${inputClassName} font-mono-tabular text-start`}
              />
            </Field>
            <p className="mt-1.5 text-[11px] text-[#596460] dark:text-[#9CA8A3]">
              {t.paymentsSystem.receiptNumberHint}
            </p>
          </div>

          {/* Direct receipt image upload for platform renewal */}
          <div className="sm:col-span-2 lg:col-span-3 space-y-2.5 rounded-xl border border-[#E3E6E8] bg-[#F8F9FA] p-4 dark:border-[#232F29] dark:bg-[#0D1311]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {isAr ? 'صورة إيصال التحويل (موصى بها)' : 'Transfer receipt image (recommended)'}
                </p>
                <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                  {isAr
                    ? 'ارفع لقطة شاشة أو صورة واضحة لإيصال الدفع (JPG أو PNG أو WEBP).'
                    : 'Upload a clear screenshot or photo of your transfer receipt (JPG, PNG, or WEBP).'}
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleReceiptSelected(e)}
                className="sr-only"
                disabled={!canAct || compressing}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!canAct || compressing}
                onClick={() => fileInputRef.current?.click()}
              >
                {compressing ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {ppReceiptImageDataUrl
                    ? isAr
                      ? 'استبدال صورة الإيصال'
                      : 'Replace receipt image'
                    : isAr
                      ? 'رفع صورة الإيصال من الهاتف'
                      : 'Upload receipt image'}
                </span>
              </Button>
            </div>

            {uploadError ? (
              <p className="text-xs font-medium text-red-700 dark:text-red-400">{uploadError}</p>
            ) : null}

            {ppReceiptImageDataUrl ? (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setPreviewLightboxOpen(true)}
                  className="group relative h-24 w-24 overflow-hidden rounded-lg border border-[#CBD2D6] bg-white dark:border-[#2A3831]"
                >
                  <img
                    src={ppReceiptImageDataUrl}
                    alt={isAr ? 'معاينة إيصال دفع المنصة' : 'Platform receipt preview'}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                    <ZoomIn className="h-5 w-5 text-white" aria-hidden="true" />
                  </span>
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setPreviewLightboxOpen(true)}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isAr ? 'تكبير' : 'Zoom'}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => onChangeReceiptImageDataUrl('')}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                    <span className="text-red-600">{isAr ? 'حذف الصورة' : 'Remove'}</span>
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
              {isAr
                ? 'لا يتم تفعيل اشتراك المنصة بمجرد رفع الإيصال — يبقى بحالة «قيد المراجعة» حتى موافقة مالك منصة VIGORA.'
                : 'Your platform subscription activates only after the VIGORA platform owner approves your payment.'}
            </p>
            <Button
              type="submit"
              disabled={!canAct || compressing || busyId !== null || visiblePaymentMethods.length === 0}
            >
              {busyId === 'ppay:submit' ? t.common.saving : t.memberDashboard.submitPaymentButton}
            </Button>
          </div>
        </form>
      </Surface>

      {/* 3. Isolated platform payment history */}
      <Surface padded={false} className="overflow-hidden">
        <div className="space-y-1 border-b border-[#E3E6E8] px-5 py-4 dark:border-[#232F29]">
          <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
            {isAr ? 'سجل مدفوعات اشتراك منصة VIGORA' : 'VIGORA Platform Payment History'}
          </h3>
          <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
            {isAr
              ? 'يعرض هذا السجل دفعات اشتراكك في المنصة فقط، ولا يظهر فيه أي دفع خاص بأعضاء الصالة.'
              : 'Shows only your VIGORA platform subscription payments — never gym member payments.'}
          </p>
        </div>

        {platformPayments.length === 0 ? (
          <p className="px-5 py-6 text-sm text-[#596460] dark:text-[#9CA8A3]">
            {isAr
              ? 'لا توجد دفعات اشتراك منصة مسجّلة حتى الآن.'
              : 'No platform subscription payments recorded yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-start text-xs">
              <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                <tr>
                  <th className="px-4 py-3 text-start">{t.adminDashboard.colCycle}</th>
                  <th className="px-4 py-3 text-start">{t.adminDashboard.colAmount}</th>
                  <th className="px-4 py-3 text-start">{t.adminDashboard.colMethod}</th>
                  <th className="px-4 py-3 text-start">{t.paymentsSystem.colReceipt}</th>
                  <th className="px-4 py-3 text-start">{t.paymentsSystem.colDate}</th>
                  <th className="px-4 py-3 text-start">{t.adminDashboard.colStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                {platformPayments.map((pp) => {
                  const receiptSrc = getPlatformPaymentReceiptSrc(pp);
                  return (
                    <tr key={pp.id}>
                      <td className="px-4 py-3 font-medium">{t.common.cycles[pp.planCycle]}</td>
                      <td className="px-4 py-3 font-mono-tabular whitespace-nowrap" dir="ltr">
                        {formatCurrencyAmount(pp.amount, pp.currency, locale)}
                      </td>
                      <td className="px-4 py-3">
                        {resolveMethodLabel(pp.method, pp.methodLabel)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1.5">
                          <ReceiptReferenceBadge reference={pp.reference} />
                          {receiptSrc ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                onOpenReceiptLightbox({
                                  src: receiptSrc,
                                  title: `${isAr ? 'إيصال اشتراك منصة VIGORA' : 'VIGORA Platform Receipt'} — ${resolveMethodLabel(pp.method, pp.methodLabel)}`,
                                  fileName: `vigora-platform-receipt-${pp.id}.webp`,
                                })
                              }
                            >
                              <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>{t.paymentsSystem.viewReceiptButton}</span>
                            </Button>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[#596460] dark:text-[#9CA8A3]">
                        {formatTimestampForDisplay(pp.createdAt, locale)}
                      </td>
                      <td className="px-4 py-3 space-y-1">
                        {pp.status === 'pending' ? (
                          <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300">
                            {isAr ? 'قيد المراجعة' : 'Under Review'}
                          </span>
                        ) : (
                          statusTextRenderer(pp.status)
                        )}
                        {pp.rejectionReason ? (
                          <p className="max-w-[200px] text-[11px] text-red-700 dark:text-red-400">
                            {pp.rejectionReason}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Surface>

      <ImageLightbox
        open={previewLightboxOpen && Boolean(ppReceiptImageDataUrl)}
        src={ppReceiptImageDataUrl}
        alt={isAr ? 'معاينة إيصال دفع المنصة' : 'Platform receipt preview'}
        title={isAr ? 'معاينة إيصال دفع المنصة' : 'Platform receipt preview'}
        onClose={() => setPreviewLightboxOpen(false)}
      />
    </div>
  );
}
