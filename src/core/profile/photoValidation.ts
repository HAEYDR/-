export const ALLOWED_PROFILE_PHOTO_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_PROFILE_PHOTO_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'] as const;

export const MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

export type ProfilePhotoValidationIssue = 'file_required' | 'invalid_type' | 'file_too_large';

export interface ProfilePhotoFileLike {
  name?: string;
  type: string;
  size: number;
}

export function validateProfilePhotoFile(
  file: ProfilePhotoFileLike | null | undefined,
): ProfilePhotoValidationIssue | null {
  if (!file) return 'file_required';

  const mime = (file.type ?? '').trim().toLowerCase();
  const isAllowedMime = (ALLOWED_PROFILE_PHOTO_MIME_TYPES as readonly string[]).includes(mime);

  // Some mobile browsers omit MIME type for camera captures; allow safe extension fallback only when MIME is empty.
  const lowerName = (file.name ?? '').trim().toLowerCase();
  const isAllowedExtFallback =
    mime === '' &&
    ALLOWED_PROFILE_PHOTO_EXTENSIONS.some((ext) => lowerName.endsWith(ext));

  if (!isAllowedMime && !isAllowedExtFallback) {
    return 'invalid_type';
  }

  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_PROFILE_PHOTO_BYTES) {
    return 'file_too_large';
  }

  return null;
}

export function formatPhotoFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function getAvatarInitials(name?: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}
