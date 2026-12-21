import { useState } from 'react';
import { Check, Copy, Download, QrCode, Star, ZoomIn } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import {
  getMethodDisplayName,
  getVisibleMethodsForUsers,
} from '../../core/payments/config';
import { isSafeQrImageSrc } from '../../core/payments/qrImage';
import type { PaymentMethodConfig } from '../../types/auth';
import { Button } from '../ui/Button';
import { ImageLightbox } from './ImageLightbox';

export interface PaymentMethodsShowcaseProps {
  methods: PaymentMethodConfig[];
  selectedMethodId: string;
  onSelectMethod: (method: PaymentMethodConfig) => void;
  disabled?: boolean;
  readOnly?: boolean;
}

export function PaymentMethodsShowcase({
  methods,
  selectedMethodId,
  onSelectMethod,
  disabled = false,
  readOnly = false,
}: PaymentMethodsShowcaseProps) {
  const { t, locale } = useApp();
  const visibleMethods = getVisibleMethodsForUsers(methods);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lightboxMethod, setLightboxMethod] = useState<PaymentMethodConfig | null>(null);

  const selected =
    visibleMethods.find((m) => m.id === selectedMethodId) ?? visibleMethods[0] ?? null;

  const handleCopy = async (methodId: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(methodId);
      setTimeout(() => setCopiedId((prev) => (prev === methodId ? null : prev)), 1800);
    } catch {
      // Clipboard API may be blocked in restricted iframes.
    }
  };

  const handleDownloadQr = async (src: string, fileName: string) => {
    if (src.startsWith('data:')) {
      const link = document.createElement('a');
      link.href = src;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }
    try {
      const response = await fetch(src);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      const link = document.createElement('a');
      link.href = src;
      link.download = fileName;
      link.rel = 'noreferrer';
      link.target = '_blank';
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  };

  if (visibleMethods.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[#D4D9DC] bg-[#F6F7F8]/60 p-5 text-center dark:border-[#2A3831] dark:bg-[#0B100E]/50">
        <p className="text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
          {t.paymentsSystem.noVisibleMethodsTitle}
        </p>
        <p className="mt-1 text-xs text-[#596460] dark:text-[#9CA8A3]">
          {t.paymentsSystem.noVisibleMethodsBody}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
          {t.paymentsSystem.selectMethodHeading}
        </p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleMethods.map((method) => {
            const isSelected = selected?.id === method.id;
            const title = getMethodDisplayName(method, locale);
            return (
              <button
                key={method.id}
                type="button"
                disabled={disabled && !readOnly}
                aria-pressed={isSelected}
                onClick={() => onSelectMethod(method)}
                className={[
                  'flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-start transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60',
                  isSelected
                    ? 'border-[#064E3B] bg-emerald-900/5 text-[#064E3B] dark:border-emerald-400 dark:bg-emerald-500/10 dark:text-emerald-300'
                    : 'border-[#E3E6E8] bg-white text-[#0B120F] hover:bg-[#F6F7F8] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#F4F7F5] dark:hover:bg-[#18211D]',
                ].join(' ')}
              >
                <span className="text-sm font-semibold truncate">{title}</span>
                {method.isPrimary ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#064E3B]/10 px-2 py-0.5 text-[11px] font-semibold text-[#064E3B] dark:bg-emerald-400/15 dark:text-emerald-300">
                    <Star className="h-3 w-3" aria-hidden="true" />
                    <span>{t.paymentsSystem.primaryBadge}</span>
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {selected ? (
        <div className="rounded-xl border border-[#E3E6E8] bg-[#F6F7F8] p-4 space-y-4 dark:border-[#232F29] dark:bg-[#0B100E]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {getMethodDisplayName(selected, locale)}
              </h3>
              {selected.beneficiaryName ? (
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {t.paymentsSystem.beneficiaryNameLabel}:{' '}
                  <span className="font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                    {selected.beneficiaryName}
                  </span>
                </p>
              ) : null}
            </div>
            {selected.isPrimary ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#064E3B] dark:text-emerald-400">
                <Star className="h-3.5 w-3.5" aria-hidden="true" />
                {t.paymentsSystem.primaryBadge}
              </span>
            ) : null}
          </div>

          {selected.enableNumber && selected.accountNumber ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#D4D9DC] bg-white px-3.5 py-2.5 dark:border-[#2A3831] dark:bg-[#121916]">
              <div>
                <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                  {t.paymentsSystem.accountNumberLabel}
                </p>
                <p className="font-mono-tabular text-base font-bold text-[#064E3B] dark:text-emerald-400" dir="ltr">
                  {selected.accountNumber}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleCopy(selected.id, selected.accountNumber ?? '')}
              >
                {copiedId === selected.id ? (
                  <Check className="h-3.5 w-3.5 text-[#064E3B] dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {copiedId === selected.id
                    ? t.paymentsSystem.copiedLabel
                    : t.paymentsSystem.copyNumberButton}
                </span>
              </Button>
            </div>
          ) : null}

          {selected.enableQr && isSafeQrImageSrc(selected.qrImageUrl) ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-lg border border-[#D4D9DC] bg-white p-3.5 dark:border-[#2A3831] dark:bg-[#121916]">
              <button
                type="button"
                onClick={() => setLightboxMethod(selected)}
                aria-label={t.paymentsSystem.enlargeImageButton}
                className="group relative mx-auto sm:mx-0 h-40 w-40 shrink-0 overflow-hidden rounded-xl border border-[#E3E6E8] bg-white p-1.5 dark:border-[#232F29] cursor-pointer"
              >
                <img
                  src={selected.qrImageUrl}
                  alt={`${getMethodDisplayName(selected, locale)} QR`}
                  className="h-full w-full object-contain"
                />
                <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition-all group-hover:bg-black/45 group-hover:opacity-100">
                  <ZoomIn className="h-6 w-6" aria-hidden="true" />
                </span>
              </button>
              <div className="flex-1 space-y-2 text-center sm:text-start">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                  <QrCode className="h-4 w-4 text-[#064E3B] dark:text-emerald-400" aria-hidden="true" />
                  <span>{t.paymentsSystem.qrImageSectionLabel}</span>
                </div>
                <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setLightboxMethod(selected)}
                  >
                    <ZoomIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.paymentsSystem.enlargeImageButton}</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void handleDownloadQr(
                        selected.qrImageUrl ?? '',
                        `vigora-${selected.id}-qr.png`
                      )
                    }
                  >
                    <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.paymentsSystem.downloadImageButton}</span>
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {selected.instructions ? (
            <p className="text-xs leading-relaxed text-[#3F4A46] dark:text-[#C7D0CC]">
              {selected.instructions}
            </p>
          ) : null}
        </div>
      ) : null}

      <ImageLightbox
        open={Boolean(lightboxMethod?.qrImageUrl)}
        src={lightboxMethod?.qrImageUrl ?? ''}
        alt={lightboxMethod ? `${getMethodDisplayName(lightboxMethod, locale)} QR` : 'QR'}
        title={lightboxMethod ? getMethodDisplayName(lightboxMethod, locale) : undefined}
        fileName={lightboxMethod ? `vigora-${lightboxMethod.id}-qr.png` : 'vigora-qr.png'}
        onClose={() => setLightboxMethod(null)}
      />
    </div>
  );
}
