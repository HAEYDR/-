import React, { useEffect, useState } from 'react';
import { fetchAuthenticatedBlobUrl } from '../lib/api';

interface UserAvatarProps {
  fullName: string;
  avatarUrl?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-24 w-24 text-2xl',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  fullName,
  avatarUrl,
  size = 'md',
  className = '',
}) => {
  const [failed, setFailed] = useState(false);
  const [blobSrc, setBlobSrc] = useState<string | null>(null);
  const isProtectedApi = Boolean(avatarUrl && avatarUrl.startsWith('/api/'));

  useEffect(() => {
    setFailed(false);
    setBlobSrc(null);
    if (!avatarUrl || !avatarUrl.startsWith('/api/')) return;

    const controller = new AbortController();
    let createdUrl: string | null = null;
    fetchAuthenticatedBlobUrl(avatarUrl, controller.signal)
      .then((objUrl) => {
        createdUrl = objUrl;
        setBlobSrc(objUrl);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setFailed(true);
      });

    return () => {
      controller.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [avatarUrl]);

  const resolvedSrc = !failed ? (isProtectedApi ? blobSrc : avatarUrl) : null;

  if (resolvedSrc) {
    return (
      <img
        src={resolvedSrc}
        alt={fullName}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${SIZE_CLASSES[size]} rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={fullName}
      className={`${SIZE_CLASSES[size]} rounded-full bg-emerald-600/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-500/30 font-bold flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {getInitials(fullName)}
    </div>
  );
};
