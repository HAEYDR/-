import React, { useCallback, useEffect, useState } from 'react';
import { Eye, QrCode, Upload, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { compressImageFileToDataUrl } from '../lib/image-compression';
import type { AppLang } from '../i18n/translations';
import { formatDateTime, formatIqd, formatShortDate, trStatus } from '../i18n/translations';
import { ProtectedImage } from './ProtectedImage';

interface PlatformPlanOption {
  id: number;
  planKey: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string | null;
  descriptionEn: string | null;
  durationDays: number;
  priceIqd: number;
}

interface PlatformBillingData {
  settings: {
    monthlyPriceIqd: number;
    annualPriceIqd: number;
    qiCardMerchantName: string;
    qiCardQrUrl: string | null;
    qiCardInstructions: string | null;
  } | null;
  plans?: PlatformPlanOption[];
  gym: {
    id: number;
    name: string;
    status: string;
  } | null;
  subscriptions: Array<{
    id: number;
    planType: string;
    durationDays?: number | null;
    amountIqd: number;
    status: string;
    startsAt: string | null;
    endsAt: string | null;
  }>;
  requests: Array<{
    id: number;
    planType: string;
    durationDays?: number | null;
    amountIqd: number;
    transactionReference: string;
    status: string;
    rejectionReason: string | null;
    receiptId: number | null;
    receiptFileName: string | null;
    createdAt: string;
  }>;
}

export const GymPlatformSubscriptionTab: React.FC<{ lang: AppLang }> = ({ lang }) => {
  const [data, setData] = useState<PlatformBillingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedPlanKey, setSelectedPlanKey] = useState<string>('monthly');
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
  const [txRef, setTxRef] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | null>(null);
  const [receiptName, setReceiptName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [previewReceiptId, setPreviewReceiptId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<PlatformBillingData>('/api/platform-billing/status');
      setData(res);
      if (res.plans && res.plans.length > 0) {
        const first = res.plans[0];
        setSelectedPlanKey((prev) => (res.plans!.some((p) => p.planKey === prev) ? prev : first.planKey));
        setSelectedPlanId((prev) =>
          prev && res.plans!.some((p) => p.id === prev) ? prev : first.id,
        );
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load billing.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFileToDataUrl(file, { maxDimension: 1200, maxBytes: 700 * 1024 });
      setReceiptDataUrl(compressed.dataUrl);
      setReceiptName(compressed.fileName);
      setFeedback(null);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Invalid receipt image.' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch('/api/platform-billing/requests', {
        method: 'POST',
        body: JSON.stringify({
          platformPlanId: selectedPlanId ?? undefined,
          planType: selectedPlanKey,
          transactionReference: txRef,
          receiptDataUrl,
          receiptFileName: receiptName || 'qi-receipt.jpg',
        }),
      });
      setTxRef('');
      setReceiptDataUrl(null);
      setReceiptName('');
      setFeedback({
        type: 'ok',
        text:
          lang === 'ar'
            ? 'تم إرسال طلب اشتراك المنصة بنجاح وسيتم مراجعته من مالك المنصة.'
            : 'Platform subscription request submitted for review.',
      });
      window.dispatchEvent(new Event('gm:notifications-changed'));
      await load();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Submission failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="p-6 text-sm text-slate-500">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</div>;
  }

  const settings = data?.settings;
  const activeSub = data?.subscriptions.find((s) => s.status === 'active');
  const plansList: PlatformPlanOption[] =
    data?.plans && data.plans.length > 0
      ? data.plans
      : [
          {
            id: 0,
            planKey: 'monthly',
            nameAr: 'الخطة الشهرية',
            nameEn: 'Monthly',
            descriptionAr: 'تفعيل لمدة 30 يوماً',
            descriptionEn: '30-day access',
            durationDays: 30,
            priceIqd: settings?.monthlyPriceIqd ?? 25000,
          },
          {
            id: 0,
            planKey: 'annual',
            nameAr: 'الخطة السنوية',
            nameEn: 'Annual',
            descriptionAr: 'تفعيل لمدة 365 يوماً',
            descriptionEn: '365-day access',
            durationDays: 365,
            priceIqd: settings?.annualPriceIqd ?? 250000,
          },
        ];

  return (
    <div className="space-y-6">
      {/* Status & Qi Card Checkout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {lang === 'ar' ? 'حالة اشتراك الصالة في المنصة' : 'Gym Platform Subscription Status'}
          </h3>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'حالة الصالة' : 'Gym Status'}</span>
              <p className="mt-1 font-bold text-slate-900 dark:text-slate-100">
                {trStatus(data?.gym?.status, lang)}
              </p>
            </div>
            <div>
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'انتهاء الاشتراك' : 'Valid Until'}</span>
              <p className="mt-1 font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {activeSub ? formatShortDate(activeSub.endsAt, lang) : '—'}
              </p>
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
            <div className="flex items-center gap-2">
              <QrCode className="h-4 w-4 text-emerald-500" />
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {lang === 'ar' ? 'الدفع عبر Qi Card' : 'Pay via Qi Card QR'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {lang === 'ar' ? 'اسم التاجر:' : 'Merchant:'} <strong>{settings?.qiCardMerchantName}</strong>
            </p>
            {settings?.qiCardQrUrl ? (
              <img
                src={settings.qiCardQrUrl}
                alt="Qi Card QR"
                className="h-44 w-44 rounded-lg border border-slate-200 dark:border-slate-700 object-contain bg-white p-2"
              />
            ) : (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs text-slate-500">
                {lang === 'ar'
                  ? 'لم يقم مالك المنصة برفع صورة QR بعد — يمكنك التحويل وإدخال رقم المرجع.'
                  : 'QR image not configured yet — submit your transaction reference below.'}
              </div>
            )}
            {settings?.qiCardInstructions && (
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {settings.qiCardInstructions}
              </p>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {lang === 'ar' ? 'إرسال طلب تفعيل / تجديد بالوصل' : 'Submit Qi Card Payment Request'}
          </h3>

          {feedback && (
            <div
              className={`rounded-lg px-4 py-2.5 text-xs font-medium ${
                feedback.type === 'ok'
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {plansList.map((plan) => {
                const isSelected = selectedPlanKey === plan.planKey && (plan.id === 0 || selectedPlanId === plan.id);
                return (
                  <button
                    key={`${plan.id}-${plan.planKey}`}
                    type="button"
                    onClick={() => {
                      setSelectedPlanKey(plan.planKey);
                      setSelectedPlanId(plan.id > 0 ? plan.id : null);
                    }}
                    className={`rounded-xl border p-3.5 text-start transition ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-500/10'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span className="block text-xs text-slate-500">
                      {lang === 'ar' ? plan.nameAr : plan.nameEn} ({plan.durationDays}{' '}
                      {lang === 'ar' ? 'يوم' : 'd'})
                    </span>
                    <strong className="mt-1 block text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatIqd(plan.priceIqd, lang)}
                    </strong>
                  </button>
                );
              })}
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'رقم مرجع عملية Qi Card' : 'Qi Card Transaction Reference'}
              </span>
              <input
                type="text"
                required
                minLength={4}
                value={txRef}
                onChange={(e) => setTxRef(e.target.value)}
                placeholder="e.g. QI-84920144"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
            </label>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'صورة إيصال التحويل (JPG / PNG / WebP)' : 'Payment Receipt Image'}
              </span>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-4 py-3 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <Upload className="h-4 w-4 text-emerald-500" />
                <span>{receiptName || (lang === 'ar' ? 'اختر صورة الوصل' : 'Choose Receipt Image')}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} className="hidden" />
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {submitting
                ? lang === 'ar'
                  ? 'جاري الإرسال...'
                  : 'Submitting...'
                : lang === 'ar'
                  ? 'إرسال طلب الدفع للمراجعة'
                  : 'Submit Payment Request'}
            </button>
          </form>
        </div>
      </div>

      {/* Request History */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {lang === 'ar' ? 'سجل طلبات اشتراك المنصة' : 'Platform Payment Requests'}
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-start">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="py-2.5 pe-4 font-semibold">{lang === 'ar' ? 'الخطة' : 'Plan'}</th>
                <th className="py-2.5 pe-4 font-semibold">{lang === 'ar' ? 'المبلغ' : 'Amount'}</th>
                <th className="py-2.5 pe-4 font-semibold">{lang === 'ar' ? 'رقم المرجع' : 'Reference'}</th>
                <th className="py-2.5 pe-4 font-semibold">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                <th className="py-2.5 pe-4 font-semibold">{lang === 'ar' ? 'التاريخ' : 'Date'}</th>
                <th className="py-2.5 font-semibold">{lang === 'ar' ? 'الوصل' : 'Receipt'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data?.requests.length ? (
                data.requests.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 pe-4 font-medium">
                      {r.planType === 'annual'
                        ? (lang === 'ar' ? 'سنوي' : 'Annual')
                        : r.planType === 'monthly'
                          ? (lang === 'ar' ? 'شهري' : 'Monthly')
                          : r.planType}
                    </td>
                    <td className="py-3 pe-4 tabular-nums">{formatIqd(r.amountIqd, lang)}</td>
                    <td className="py-3 pe-4 font-mono text-xs">{r.transactionReference}</td>
                    <td className="py-3 pe-4">
                      <span className="text-xs font-semibold">{trStatus(r.status, lang)}</span>
                      {r.rejectionReason && (
                        <span className="block text-[11px] text-rose-500">{r.rejectionReason}</span>
                      )}
                    </td>
                    <td className="py-3 pe-4 text-xs text-slate-500 tabular-nums">
                      {formatDateTime(r.createdAt, lang)}
                    </td>
                    <td className="py-3">
                      {r.receiptId ? (
                        <button
                          type="button"
                          onClick={() => setPreviewReceiptId(r.receiptId)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>{lang === 'ar' ? 'عرض' : 'View'}</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-xs text-slate-500">
                    {lang === 'ar' ? 'لا توجد طلبات دفع سابقة.' : 'No payment requests found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {previewReceiptId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold">{lang === 'ar' ? 'معاينة الإيصال' : 'Receipt Preview'}</h4>
              <button type="button" onClick={() => setPreviewReceiptId(null)} className="p-1">
                <X className="h-4 w-4" />
              </button>
            </div>
            <ProtectedImage
              src={`/api/platform-billing/receipts/${previewReceiptId}`}
              alt="Platform receipt"
              objectFit="contain"
              fallbackLabel={lang === 'ar' ? 'تعذر تحميل صورة الإيصال' : 'Unable to load receipt image'}
              className="max-h-[70dvh] w-full rounded-lg bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
};
