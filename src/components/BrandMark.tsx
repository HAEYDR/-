import React from 'react';

interface BrandMarkProps {
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ className = 'w-9 h-9' }) => (
  <svg
    viewBox="0 0 512 512"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect width="512" height="512" rx="112" fill="#0f172a" />
    <rect
      x="28"
      y="28"
      width="456"
      height="456"
      rx="88"
      stroke="#10b981"
      strokeOpacity="0.32"
      strokeWidth="8"
    />
    <rect x="192" y="236" width="128" height="40" rx="12" fill="#f8fafc" />
    <rect x="92" y="196" width="42" height="120" rx="16" fill="#34d399" />
    <rect x="142" y="148" width="54" height="216" rx="18" fill="#10b981" />
    <rect x="316" y="148" width="54" height="216" rx="18" fill="#10b981" />
    <rect x="378" y="196" width="42" height="120" rx="16" fill="#34d399" />
    <rect
      x="234"
      y="234"
      width="44"
      height="44"
      rx="10"
      transform="rotate(45 256 256)"
      fill="#0f172a"
    />
    <rect
      x="241"
      y="241"
      width="30"
      height="30"
      rx="6"
      transform="rotate(45 256 256)"
      fill="#f59e0b"
    />
  </svg>
);
