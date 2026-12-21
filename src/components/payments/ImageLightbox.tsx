import { useEffect, useState } from 'react';
import { Download, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { Button } from '../ui/Button';

export interface ImageLightboxProps {
  open: boolean;
  src: string;
  alt: string;
  title?: string;
  fileName?: string;
  onClose: () => void;
}

export function ImageLightbox({
  open,
  src,
  alt,
  title,
  fileName = 'vigora-image.png',
  onClose,
}: ImageLightboxProps) {
  const { t } = useApp();
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (!open) {
      setZoomed(false);
      return;
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open || !src) return null;

  const handleDownload = async () => {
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || alt}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#232F29] bg-white shadow-2xl dark:bg-[#121916]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#E3E6E8] px-4 py-3 dark:border-[#232F29]">
          <h3 className="truncate text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
            {title || alt}
          </h3>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              size="sm"
              variant="outline"
              aria-label={t.paymentsSystem.enlargeImageButton}
              onClick={() => setZoomed((prev) => !prev)}
            >
              {zoomed ? (
                <ZoomOut className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ZoomIn className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleDownload()}
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{t.paymentsSystem.downloadImageButton}</span>
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.paymentsSystem.closeButton}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#D4D9DC] text-[#3F4A46] hover:bg-[#EFF1F2] dark:border-[#2A3831] dark:text-[#C7D0CC] dark:hover:bg-[#18211D] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-[#F6F7F8] p-4 flex items-center justify-center dark:bg-[#0B100E]">
          <img
            src={src}
            alt={alt}
            onClick={() => setZoomed((prev) => !prev)}
            className={[
              'rounded-xl bg-white object-contain transition-transform duration-200 shadow-sm cursor-zoom-in',
              zoomed ? 'scale-150 cursor-zoom-out max-w-none' : 'max-h-[72vh] w-auto max-w-full',
            ].join(' ')}
          />
        </div>
      </div>
    </div>
  );
}
