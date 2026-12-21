import { useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { inputClassName } from '../../features/dashboards/DashboardUI';

export interface RejectReasonModalProps {
  open: boolean;
  subtitle?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

export function RejectReasonModal({
  open,
  subtitle,
  busy = false,
  onCancel,
  onConfirm,
}: RejectReasonModalProps) {
  const { t } = useApp();
  const [reason, setReason] = useState('');

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.paymentsSystem.rejectModalTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#E3E6E8] bg-white p-5 shadow-2xl space-y-4 dark:border-[#232F29] dark:bg-[#121916]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#E3E6E8] pb-3 dark:border-[#232F29]">
          <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
            {t.paymentsSystem.rejectModalTitle}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t.paymentsSystem.closeButton}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4D9DC] text-[#3F4A46] hover:bg-[#EFF1F2] dark:border-[#2A3831] dark:text-[#C7D0CC] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {subtitle ? (
          <p className="text-xs font-medium text-[#596460] dark:text-[#9CA8A3]">{subtitle}</p>
        ) : null}

        <Field id="reject-reason-input" label={t.paymentsSystem.rejectReasonLabel}>
          <textarea
            id="reject-reason-input"
            rows={3}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t.paymentsSystem.rejectReasonPlaceholder}
            className={inputClassName}
          />
        </Field>

        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={onCancel}>
            {t.paymentsSystem.cancelButton}
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              onConfirm(reason.trim());
              setReason('');
            }}
            className="bg-red-700 hover:bg-red-800 text-white dark:bg-red-600 dark:hover:bg-red-700"
          >
            {busy ? t.common.saving : t.paymentsSystem.confirmRejectButton}
          </Button>
        </div>
      </div>
    </div>
  );
}
