import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  CreditCard,
  Eye,
  Loader2,
  QrCode,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import {
  buildGymPaymentMethodsList,
  configToDraft,
  DEFAULT_GYM_PAYMENT_CONFIG_DRAFT,
  normalizeGymPaymentConfig,
  type GymPaymentConfigDraft,
} from '../../core/payments/gymPaymentConfig';
import { compressQrImageToDataUrl, isSafeQrImageSrc } from '../../core/payments/qrImage';
import { saveGymPaymentConfig } from '../../core/services/gymService';
import type { GymPaymentConfig, UserProfileRecord } from '../../types/auth';
import { Button } from '../ui/Button';
import { Surface } from '../ui/Surface';
import { ImageLightbox } from './ImageLightbox';
import { PaymentMethodsShowcase } from './PaymentMethodsShowcase';

interface GymPaymentConfigPanelProps {
  actor: UserProfileRecord;
  gymId: string;
  initialConfig: GymPaymentConfig | null;
  onSaved?: (config: GymPaymentConfig) => void;
}

export function GymPaymentConfigPanel({
  actor,
  gymId,
  initialConfig,
  onSaved,
}: GymPaymentConfigPanelProps) {
  const { locale } = useApp();
  const isAr = locale === 'ar';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [draft, setDraft] = useState<GymPaymentConfigDraft>(() =>
    initialConfig ? configToDraft(initialConfig) : DEFAULT_GYM_PAYMENT_CONFIG_DRAFT,
  );
  const [saving, setSaving] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewMethodId, setPreviewMethodId] = useState('');
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  useEffect(() => {
    if (initialConfig) {
      setDraft(configToDraft(initialConfig));
    }
  }, [initialConfig]);

  const updateField = <K extends keyof GymPaymentConfigDraft>(
    key: K,
    value: GymPaymentConfigDraft[K],
  ) => {
    setSavedNotice(false);
    setError(null);
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleQrFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setCompressing(true);
    setError(null);
    setSavedNotice(false);
    try {
      const compressed = await compressQrImageToDataUrl(file);
      setDraft((prev) => ({ ...prev, qrImageUrl: compressed.dataUrl, qrEnabled: true }));
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'invalid_type') {
        setError(
          isAr
            ? 'يرجى اختيار صورة بصيغة PNG أو JPG أو WEBP فقط.'
            : 'Please select a PNG, JPG, or WEBP image.',
        );
      } else if (code === 'file_too_large' || code === 'qr_too_large') {
        setError(
          isAr
            ? 'حجم صورة QR كبير جداً. جرّب صورة أصغر أو أوضح.'
            : 'QR image is too large. Please try a smaller image.',
        );
      } else {
        setError(
          isAr
            ? 'تعذّرت قراءة الصورة. يرجى اختيار صورة أخرى من جهازك.'
            : 'Could not process the selected image. Please try another.',
        );
      }
    } finally {
      setCompressing(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      if (draft.qrEnabled && !draft.qrImageUrl) {
        setError(
          isAr
            ? 'عند تفعيل الدفع عبر QR يُنصح برفع صورة رمز QR من جهازك أولاً ليتمكن الأعضاء من المسح.'
            : 'Please upload a QR image from your device so members can scan it.',
        );
        setSaving(false);
        return;
      }
      if (draft.qiCardEnabled && !draft.qiCardNumber.trim()) {
        setError(
          isAr
            ? 'أدخل رقم بطاقة كي كارد (Qi Card) قبل التفعيل.'
            : 'Enter your Qi Card number before enabling Qi Card payments.',
        );
        setSaving(false);
        return;
      }

      const saved = await saveGymPaymentConfig(actor, gymId, draft);
      setDraft(configToDraft(saved));
      setSavedNotice(true);
      onSaved?.(saved);
    } catch {
      setError(
        isAr
          ? 'تعذّر حفظ إعدادات الدفع. تأكد من الصلاحيات وأعد المحاولة.'
          : 'Failed to save payment settings. Please check permissions and retry.',
      );
    } finally {
      setSaving(false);
    }
  };

  const previewConfig = normalizeGymPaymentConfig(gymId, {
    ...draft,
    updatedByUid: actor.uid,
  });
  const previewMethods = buildGymPaymentMethodsList(previewConfig);
  const safeQr = isSafeQrImageSrc(draft.qrImageUrl) ? draft.qrImageUrl : '';

  return (
    <Surface className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {isAr ? 'إعدادات وسائل الدفع للأعضاء' : 'Member Payment Methods Settings'}
            </h2>
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-[#064E3B] dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {isAr ? 'خاص بصاحب الصالة' : 'Owner only'}
            </span>
          </div>
          <p className="text-sm text-[#596460] dark:text-[#9CA8A3]">
            {isAr
              ? 'اختر الطرق التي تظهر لأعضاء صالتك فقط. أي تعديل هنا لا يؤثر على الاشتراكات أو المدفوعات السابقة.'
              : 'Choose which payment methods appear to your gym members. Changes never affect past subscriptions or payments.'}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setPreviewOpen((v) => !v)}
        >
          <Eye className="h-4 w-4" aria-hidden="true" />
          {previewOpen
            ? isAr
              ? 'إخفاء معاينة العضو'
              : 'Hide member preview'
            : isAr
              ? 'معاينة كما يراها العضو'
              : 'Preview member view'}
        </Button>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {savedNotice ? (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {isAr
              ? 'تم حفظ إعدادات وسائل الدفع وتحديث ما يظهر للأعضاء فوراً.'
              : 'Payment method settings saved and synced for members.'}
          </span>
        </div>
      ) : null}

      <div className="space-y-4">
        {/* 1. QR Code Method */}
        <section className="rounded-xl border border-[#E3E6E8] bg-[#F8F9FA]/60 p-4 space-y-4 dark:border-[#232F29] dark:bg-[#0D1311]/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#064E3B] dark:bg-emerald-950/50 dark:text-emerald-300">
                <QrCode className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {isAr ? 'الدفع عبر رمز QR' : 'QR Code Payment'}
                </h3>
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {isAr
                    ? 'ارفع صورة رمز QR من جهازك ليتمكن العضو من المسح ورفع إيصال التحويل.'
                    : 'Upload your QR code image so members can scan it and attach a transfer receipt.'}
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm font-medium text-[#0B120F] dark:text-[#F4F7F5]">
              <input
                type="checkbox"
                checked={draft.qrEnabled}
                onChange={(e) => updateField('qrEnabled', e.target.checked)}
                className="h-4 w-4 rounded border-[#CBD2D6] accent-[#064E3B]"
              />
              <span>{draft.qrEnabled ? (isAr ? 'مفعّل' : 'Enabled') : isAr ? 'موقوف' : 'Disabled'}</span>
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-[auto_1fr] items-start">
            <div className="flex flex-col items-start gap-2.5">
              {safeQr ? (
                <button
                  type="button"
                  onClick={() => setLightboxSrc(safeQr)}
                  className="group relative overflow-hidden rounded-xl border border-[#E3E6E8] bg-white p-2 cursor-pointer dark:border-[#2A3831]"
                  aria-label={isAr ? 'تكبير صورة QR' : 'Enlarge QR image'}
                >
                  <img
                    src={safeQr}
                    alt={isAr ? 'رمز QR للدفع' : 'Payment QR Code'}
                    className="h-32 w-32 object-contain"
                  />
                </button>
              ) : (
                <div className="flex h-32 w-32 flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD2D6] bg-white text-center text-xs text-[#596460] dark:border-[#2A3831] dark:bg-[#121916] dark:text-[#9CA8A3]">
                  <QrCode className="mb-1 h-7 w-7 opacity-50" aria-hidden="true" />
                  <span>{isAr ? 'لا توجد صورة' : 'No QR image'}</span>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleQrFileSelected}
                className="sr-only"
                aria-hidden="true"
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={compressing}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {compressing ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="h-4 w-4" aria-hidden="true" />
                  )}
                  {safeQr
                    ? isAr
                      ? 'استبدال صورة QR'
                      : 'Replace QR'
                    : isAr
                      ? 'رفع صورة QR من الجهاز'
                      : 'Upload QR from device'}
                </Button>
                {safeQr ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => updateField('qrImageUrl', '')}
                    className="text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    {isAr ? 'حذف' : 'Remove'}
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="gym-qr-instructions"
                className="block text-xs font-semibold text-[#3F4A46] dark:text-[#C7D0CC]"
              >
                {isAr ? 'تعليمات التحويل عبر QR (اختياري)' : 'QR payment instructions (optional)'}
              </label>
              <textarea
                id="gym-qr-instructions"
                rows={3}
                maxLength={400}
                value={draft.qrInstructions}
                onChange={(e) => updateField('qrInstructions', e.target.value)}
                placeholder={
                  isAr
                    ? 'مثال: امسح الرمز عبر تطبيق مصرفك، حوّل مبلغ الباقة ثم أرفق صورة الإيصال.'
                    : 'e.g. Scan with your banking app, transfer the plan amount, then attach the receipt.'
                }
                className="w-full rounded-xl border border-[#CBD2D6] bg-white px-3.5 py-2.5 text-sm text-[#0B120F] placeholder:text-[#788480] focus:border-[#064E3B] focus:outline-none dark:border-[#2A3831] dark:bg-[#0D1311] dark:text-[#F4F7F5]"
              />
            </div>
          </div>
        </section>

        {/* 2. Qi Card Method */}
        <section className="rounded-xl border border-[#E3E6E8] bg-[#F8F9FA]/60 p-4 space-y-4 dark:border-[#232F29] dark:bg-[#0D1311]/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300">
                <CreditCard className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {isAr ? 'الدفع عبر كي كارد (Qi Card)' : 'Qi Card Transfer'}
                </h3>
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {isAr
                    ? 'اعرض رقم البطاقة واسم المستفيد وتعليمات التحويل للأعضاء.'
                    : 'Display card/account number, beneficiary name, and transfer instructions.'}
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm font-medium text-[#0B120F] dark:text-[#F4F7F5]">
              <input
                type="checkbox"
                checked={draft.qiCardEnabled}
                onChange={(e) => updateField('qiCardEnabled', e.target.checked)}
                className="h-4 w-4 rounded border-[#CBD2D6] accent-[#064E3B]"
              />
              <span>{draft.qiCardEnabled ? (isAr ? 'مفعّل' : 'Enabled') : isAr ? 'موقوف' : 'Disabled'}</span>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="gym-qicard-beneficiary"
                className="block text-xs font-semibold text-[#3F4A46] dark:text-[#C7D0CC]"
              >
                {isAr ? 'اسم المستفيد / صاحب البطاقة' : 'Beneficiary name'}
              </label>
              <input
                id="gym-qicard-beneficiary"
                type="text"
                maxLength={100}
                value={draft.qiCardBeneficiary}
                onChange={(e) => updateField('qiCardBeneficiary', e.target.value)}
                placeholder={isAr ? 'الاسم الكامل لصاحب الحساب' : 'Account holder full name'}
                className="h-11 w-full rounded-xl border border-[#CBD2D6] bg-white px-3.5 text-sm text-[#0B120F] focus:border-[#064E3B] focus:outline-none dark:border-[#2A3831] dark:bg-[#0D1311] dark:text-[#F4F7F5]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="gym-qicard-number"
                className="block text-xs font-semibold text-[#3F4A46] dark:text-[#C7D0CC]"
              >
                {isAr ? 'رقم البطاقة / الحساب' : 'Card / account number'}
              </label>
              <input
                id="gym-qicard-number"
                type="text"
                dir="ltr"
                maxLength={60}
                value={draft.qiCardNumber}
                onChange={(e) => updateField('qiCardNumber', e.target.value)}
                placeholder="5100-XXXX-XXXX-XXXX"
                className="h-11 w-full rounded-xl border border-[#CBD2D6] bg-white px-3.5 font-mono text-sm text-[#0B120F] focus:border-[#064E3B] focus:outline-none dark:border-[#2A3831] dark:bg-[#0D1311] dark:text-[#F4F7F5]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="gym-qicard-instructions"
              className="block text-xs font-semibold text-[#3F4A46] dark:text-[#C7D0CC]"
            >
              {isAr ? 'تعليمات التحويل عبر كي كارد (اختياري)' : 'Qi Card instructions (optional)'}
            </label>
            <textarea
              id="gym-qicard-instructions"
              rows={2}
              maxLength={400}
              value={draft.qiCardInstructions}
              onChange={(e) => updateField('qiCardInstructions', e.target.value)}
              placeholder={
                isAr
                  ? 'مثال: اكتب اسمك الثلاثي في ملاحظة التحويل وأرفق رقم العملية وصورة الإيصال.'
                  : 'e.g. Include your name in the transfer note and attach the receipt image.'
              }
              className="w-full rounded-xl border border-[#CBD2D6] bg-white px-3.5 py-2.5 text-sm text-[#0B120F] placeholder:text-[#788480] focus:border-[#064E3B] focus:outline-none dark:border-[#2A3831] dark:bg-[#0D1311] dark:text-[#F4F7F5]"
            />
          </div>

          <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-[#3F4A46] dark:text-[#C7D0CC]">
            <input
              type="checkbox"
              checked={draft.qiCardRequireReceipt}
              onChange={(e) => updateField('qiCardRequireReceipt', e.target.checked)}
              className="h-4 w-4 rounded border-[#CBD2D6] accent-[#064E3B]"
            />
            <span>
              {isAr
                ? 'إلزام العضو بإرفاق صورة إيصال التحويل عند اختيار كي كارد'
                : 'Require members to attach a transfer receipt photo for Qi Card'}
            </span>
          </label>
        </section>

        {/* 3. Cash at Gym Method */}
        <section className="rounded-xl border border-[#E3E6E8] bg-[#F8F9FA]/60 p-4 space-y-3 dark:border-[#232F29] dark:bg-[#0D1311]/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                <Banknote className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {isAr ? 'الدفع نقداً داخل الصالة' : 'Cash at the Gym'}
                </h3>
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {isAr
                    ? 'يُنشئ طلباً بحالة «بانتظار الدفع في الصالة» ولا يتفعّل الاشتراك حتى تؤكد استلام المبلغ.'
                    : 'Creates a request awaiting cash payment; subscription activates only after you confirm receipt.'}
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm font-medium text-[#0B120F] dark:text-[#F4F7F5]">
              <input
                type="checkbox"
                checked={draft.cashEnabled}
                onChange={(e) => updateField('cashEnabled', e.target.checked)}
                className="h-4 w-4 rounded border-[#CBD2D6] accent-[#064E3B]"
              />
              <span>{draft.cashEnabled ? (isAr ? 'مفعّل' : 'Enabled') : isAr ? 'موقوف' : 'Disabled'}</span>
            </label>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="gym-cash-instructions"
              className="block text-xs font-semibold text-[#3F4A46] dark:text-[#C7D0CC]"
            >
              {isAr ? 'تعليمات الدفع داخل الصالة (اختياري)' : 'Cash-at-gym instructions (optional)'}
            </label>
            <textarea
              id="gym-cash-instructions"
              rows={2}
              maxLength={400}
              value={draft.cashInstructions}
              onChange={(e) => updateField('cashInstructions', e.target.value)}
              placeholder={
                isAr
                  ? 'مثال: يرجى مراجعة الاستقبال خلال ساعات العمل (9 صباحاً – 10 مساءً) لتأكيد الدفع.'
                  : 'e.g. Please visit reception during working hours (9 AM – 10 PM) to complete payment.'
              }
              className="w-full rounded-xl border border-[#CBD2D6] bg-white px-3.5 py-2.5 text-sm text-[#0B120F] placeholder:text-[#788480] focus:border-[#064E3B] focus:outline-none dark:border-[#2A3831] dark:bg-[#0D1311] dark:text-[#F4F7F5]"
            />
          </div>
        </section>
      </div>

      {previewOpen ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3 dark:border-emerald-900/50 dark:bg-emerald-950/20">
          <p className="text-xs font-bold text-[#064E3B] dark:text-emerald-300">
            {isAr
              ? `معاينة الطرق الظاهرة للأعضاء (${previewMethods.length})`
              : `Preview of methods visible to members (${previewMethods.length})`}
          </p>
          {previewMethods.length === 0 ? (
            <p className="text-sm text-[#596460] dark:text-[#9CA8A3]">
              {isAr
                ? 'لا توجد طريقة دفع مفعّلة حالياً. فعّل طريقة واحدة على الأقل.'
                : 'No payment methods are currently enabled. Enable at least one method.'}
            </p>
          ) : (
            <PaymentMethodsShowcase
              methods={previewMethods}
              selectedMethodId={previewMethodId || previewMethods[0]?.id || ''}
              onSelectMethod={(method) => setPreviewMethodId(method.id)}
              readOnly
            />
          )}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#E3E6E8] pt-4 dark:border-[#232F29]">
        <Button type="button" onClick={handleSave} disabled={saving || compressing}>
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" aria-hidden="true" />
          )}
          {isAr ? 'حفظ إعدادات الدفع' : 'Save payment settings'}
        </Button>
      </div>

      <ImageLightbox
        open={Boolean(lightboxSrc)}
        src={lightboxSrc ?? ''}
        alt={isAr ? 'رمز QR للدفع' : 'Payment QR Code'}
        title={isAr ? 'رمز QR للدفع' : 'Payment QR Code'}
        onClose={() => setLightboxSrc(null)}
      />
    </Surface>
  );
}
