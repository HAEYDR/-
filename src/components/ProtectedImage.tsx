import React, { useEffect, useState } from 'react';
import { Dumbbell } from 'lucide-react';
import { fetchAuthenticatedBlobUrl } from '../lib/api';
import { CLASS_CATEGORY_META, normalizeClassCategory } from '../lib/class-categories';

interface ProtectedImageProps {
  src?: string | null;
  alt: string;
  category?: string | null;
  className?: string;
  objectFit?: 'cover' | 'contain';
  fallbackLabel?: string;
}

export const ProtectedImage: React.FC<ProtectedImageProps> = ({
  src,
  alt,
  category,
  className = 'w-full h-44',
  objectFit = 'cover',
  fallbackLabel,
}) => {
  const [errored, setErrored] = useState(false);
  const [blobSrc, setBlobSrc] = useState<string | null>(null);
  const meta = CLASS_CATEGORY_META[normalizeClassCategory(category)];
  const rawSrc = src || meta.defaultImagePath;
  const isProtectedApiSrc = Boolean(rawSrc && rawSrc.startsWith('/api/'));

  useEffect(() => {
    setErrored(false);
    setBlobSrc(null);
    if (!rawSrc || !rawSrc.startsWith('/api/')) return;

    const controller = new AbortController();
    let createdUrl: string | null = null;
    fetchAuthenticatedBlobUrl(rawSrc, controller.signal)
      .then((objUrl) => {
        createdUrl = objUrl;
        setBlobSrc(objUrl);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrored(true);
      });

    return () => {
      controller.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [rawSrc]);

  const resolvedSrc = !errored ? (isProtectedApiSrc ? blobSrc : rawSrc) : null;

  if (isProtectedApiSrc && !resolvedSrc && !errored) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`animate-pulse bg-slate-200 dark:bg-slate-800 ${className}`}
      />
    );
  }

  if (!resolvedSrc) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`relative overflow-hidden bg-gradient-to-br ${meta.gradientClass} flex flex-col items-center justify-center p-4 text-white ${className}`}
      >
        <Dumbbell className="h-8 w-8 text-emerald-400/80 mb-2" />
        <span className="text-xs font-semibold text-slate-200 text-center line-clamp-2">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      className={`${objectFit === 'contain' ? 'object-contain' : 'object-cover'} ${className}`}
    />
  );
};
