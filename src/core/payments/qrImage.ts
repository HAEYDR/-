import type { PaymentMethodConfig } from '../../types/auth.ts';

export const ALLOWED_QR_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const MAX_QR_RAW_FILE_BYTES = 8 * 1024 * 1024; // 8 MB raw file accepted from phone gallery
export const MAX_QR_DATA_URL_LENGTH = 240_000; // ~180 KB binary image (sharp QR, safe for Firestore 1 MiB doc)
export const MAX_TOTAL_METHODS_PAYLOAD_BYTES = 800_000; // Keep generous headroom below Firestore's 1 MiB limit

const SAFE_QR_DATA_URL_PATTERN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export type QrImageIssue =
  | 'invalid_type'
  | 'file_too_large'
  | 'qr_too_large'
  | 'budget_exceeded'
  | 'decode_failed';

export interface CompressedQrImage {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  byteLength: number;
}

export function isSafeQrImageDataUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_QR_DATA_URL_LENGTH) {
    return false;
  }
  return SAFE_QR_DATA_URL_PATTERN.test(trimmed);
}

export function isSafeQrImageSrc(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:')) {
    return isSafeQrImageDataUrl(trimmed);
  }
  if (trimmed.length > 1200) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateRawQrFile(file: { type?: string; size?: number } | null | undefined): QrImageIssue | null {
  if (!file) return 'invalid_type';
  const mime = (file.type ?? '').toLowerCase();
  if (!ALLOWED_QR_MIME_TYPES.includes(mime as (typeof ALLOWED_QR_MIME_TYPES)[number])) {
    return 'invalid_type';
  }
  const size = typeof file.size === 'number' ? file.size : 0;
  if (size <= 0 || size > MAX_QR_RAW_FILE_BYTES) {
    return 'file_too_large';
  }
  return null;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl.length;
  const base64Length = dataUrl.length - commaIdx - 1;
  return Math.floor((base64Length * 3) / 4);
}

export function estimateMethodsPayloadBytes(methods: readonly PaymentMethodConfig[]): number {
  const json = JSON.stringify(methods);
  return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(json).length : json.length;
}

export function canFitQrInFirestore(
  methods: readonly PaymentMethodConfig[],
  targetId: string,
  nextQrDataUrl: string
): boolean {
  const simulated = methods.map((m) =>
    m.id === targetId ? { ...m, qrImageUrl: nextQrDataUrl } : m
  );
  return estimateMethodsPayloadBytes(simulated) <= MAX_TOTAL_METHODS_PAYLOAD_BYTES;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode_failed'));
    img.src = src;
  });
}

function scaleDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxSide: number
): { width: number; height: number } {
  const w = Math.max(1, naturalWidth);
  const h = Math.max(1, naturalHeight);
  const largest = Math.max(w, h);
  if (largest <= maxSide) {
    return { width: w, height: h };
  }
  const ratio = maxSide / largest;
  return {
    width: Math.max(1, Math.round(w * ratio)),
    height: Math.max(1, Math.round(h * ratio)),
  };
}

/**
 * Compresses a user-selected QR image on-device via HTML5 canvas into a crisp,
 * Firestore-safe Base64 Data URL (PNG/WebP/JPEG) so it can be stored directly
 * inside Cloud Firestore on the free Firebase Spark plan without Firebase Storage.
 */
export async function compressQrImageToDataUrl(file: File): Promise<CompressedQrImage> {
  const validationError = validateRawQrFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('decode_failed');
    }

    const attempts: ReadonlyArray<{ maxSide: number; mime: 'image/png' | 'image/webp' | 'image/jpeg'; quality?: number }> = [
      ...(file.type === 'image/png' ? [{ maxSide: 640, mime: 'image/png' as const }] : []),
      { maxSide: 720, mime: 'image/webp', quality: 0.86 },
      { maxSide: 640, mime: 'image/jpeg', quality: 0.84 },
      { maxSide: 520, mime: 'image/webp', quality: 0.72 },
      { maxSide: 480, mime: 'image/jpeg', quality: 0.70 },
      { maxSide: 380, mime: 'image/jpeg', quality: 0.60 },
    ];

    for (const attempt of attempts) {
      const { width, height } = scaleDimensions(img.naturalWidth, img.naturalHeight, attempt.maxSide);
      canvas.width = width;
      canvas.height = height;
      // Paint a clean white background so transparent PNG QR codes stay scannable in dark mode.
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);

      const dataUrl =
        attempt.mime === 'image/png'
          ? canvas.toDataURL('image/png')
          : canvas.toDataURL(attempt.mime, attempt.quality);

      if (isSafeQrImageDataUrl(dataUrl)) {
        return {
          dataUrl,
          mimeType: attempt.mime,
          width,
          height,
          byteLength: estimateDataUrlBytes(dataUrl),
        };
      }
    }

    throw new Error('qr_too_large');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
