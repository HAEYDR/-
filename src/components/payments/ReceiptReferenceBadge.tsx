import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useApp } from '../../app/AppContext';

export interface ReceiptReferenceBadgeProps {
  reference?: string;
}

export function ReceiptReferenceBadge({ reference }: ReceiptReferenceBadgeProps) {
  const { t } = useApp();
  const [copied, setCopied] = useState(false);
  const value = (reference ?? '').trim();

  if (!value) {
    return (
      <span className="text-xs text-[#596460] dark:text-[#9CA8A3]">
        {t.paymentsSystem.noReceiptLabel}
      </span>
    );
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable inside restricted iframes.
    }
  };

  return (
    <div className="inline-flex max-w-[220px] items-center gap-1.5 rounded-lg border border-[#E3E6E8] bg-[#F6F7F8] px-2.5 py-1 dark:border-[#232F29] dark:bg-[#0B100E]">
      <span
        dir="ltr"
        title={value}
        className="truncate font-mono-tabular text-xs font-bold text-[#0B120F] dark:text-[#F4F7F5]"
      >
        {value}
      </span>
      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label={t.paymentsSystem.copyReceiptNumber}
        title={copied ? t.paymentsSystem.copiedLabel : t.paymentsSystem.copyReceiptNumber}
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#596460] hover:bg-[#E3E6E8] hover:text-[#064E3B] dark:text-[#9CA8A3] dark:hover:bg-[#18211D] dark:hover:text-emerald-400 cursor-pointer"
      >
        {copied ? (
          <Check className="h-3 w-3 text-[#064E3B] dark:text-emerald-400" aria-hidden="true" />
        ) : (
          <Copy className="h-3 w-3" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
