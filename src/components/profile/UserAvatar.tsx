import { useEffect, useState } from 'react';
import { getAvatarInitials } from '../../core/profile/photoValidation';

export interface UserAvatarProps {
  name: string;
  photoUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-20 w-20 text-xl',
};

export function UserAvatar({ name, photoUrl, size = 'md', className }: UserAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [photoUrl]);

  const trimmed = (photoUrl ?? '').trim();
  const sizeClass = SIZE_CLASSES[size];

  if (trimmed && !failed) {
    return (
      <img
        src={trimmed}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={[
          'shrink-0 rounded-full border border-[#E3E6E8] object-cover dark:border-[#232F29]',
          sizeClass,
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={[
        'flex shrink-0 items-center justify-center rounded-full border border-emerald-900/10 bg-emerald-900/10 font-bold text-[#064E3B] dark:border-emerald-500/20 dark:bg-emerald-500/15 dark:text-emerald-300',
        sizeClass,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {getAvatarInitials(name)}
    </div>
  );
}
