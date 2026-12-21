import type {
  GymPaymentConfig,
  GymPaymentRecord,
  PaymentMethodConfig,
  RecommendedPaymentMethod,
} from '../../types/auth.ts';
import {
  estimateDataUrlBytes,
  isSafeQrImageDataUrl,
  isSafeQrImageSrc,
  validateRawQrFile,
  type CompressedQrImage,
} from './qrImage.ts';
import { isCashPaymentMethod } from '../gym/cashPayments.ts';

export type OwnerPaymentQueueFilter =
  | 'all'
  | 'pending'
  | 'electronic'
  | 'cash'
  | 'approved'
  | 'rejected';

export interface GymPaymentConfigDraft {
  qrEnabled: boolean;
  qrImageUrl: string;
  qrInstructions: string;
  qiCardEnabled: boolean;
  qiCardBeneficiary: string;
  qiCardNumber: string;
  qiCardInstructions: string;
  qiCardRequireReceipt: boolean;
  cashEnabled: boolean;
  cashInstructions: string;
}

export const DEFAULT_GYM_PAYMENT_CONFIG_DRAFT: GymPaymentConfigDraft = {
  qrEnabled: false,
  qrImageUrl: '',
  qrInstructions: '',
  qiCardEnabled: false,
  qiCardBeneficiary: '',
  qiCardNumber: '',
  qiCardInstructions: '',
  qiCardRequireReceipt: true,
  cashEnabled: true,
  cashInstructions: '',
};

export function normalizeGymPaymentConfig(
  gymId: string,
  raw?: Partial<GymPaymentConfig> | null,
): GymPaymentConfig {
  const safeQr = raw?.qrImageUrl && isSafeQrImageSrc(raw.qrImageUrl) ? raw.qrImageUrl.trim() : '';
  return {
    id: 'payments',
    gymId,
    qrEnabled: raw?.qrEnabled === true,
    qrImageUrl: safeQr,
    qrInstructions: typeof raw?.qrInstructions === 'string' ? raw.qrInstructions.trim().slice(0, 400) : '',
    qiCardEnabled: raw?.qiCardEnabled === true,
    qiCardBeneficiary: typeof raw?.qiCardBeneficiary === 'string' ? raw.qiCardBeneficiary.trim().slice(0, 100) : '',
    qiCardNumber: typeof raw?.qiCardNumber === 'string' ? raw.qiCardNumber.trim().slice(0, 60) : '',
    qiCardInstructions: typeof raw?.qiCardInstructions === 'string' ? raw.qiCardInstructions.trim().slice(0, 400) : '',
    qiCardRequireReceipt: raw?.qiCardRequireReceipt !== false,
    cashEnabled: raw?.cashEnabled !== false,
    cashInstructions: typeof raw?.cashInstructions === 'string' ? raw.cashInstructions.trim().slice(0, 400) : '',
    updatedByUid: typeof raw?.updatedByUid === 'string' ? raw.updatedByUid : '',
    updatedAt: raw?.updatedAt,
  };
}

export function configToDraft(config: GymPaymentConfig): GymPaymentConfigDraft {
  return {
    qrEnabled: config.qrEnabled,
    qrImageUrl: config.qrImageUrl ?? '',
    qrInstructions: config.qrInstructions ?? '',
    qiCardEnabled: config.qiCardEnabled,
    qiCardBeneficiary: config.qiCardBeneficiary ?? '',
    qiCardNumber: config.qiCardNumber ?? '',
    qiCardInstructions: config.qiCardInstructions ?? '',
    qiCardRequireReceipt: config.qiCardRequireReceipt,
    cashEnabled: config.cashEnabled,
    cashInstructions: config.cashInstructions ?? '',
  };
}

/**
 * Returns ONLY the payment methods explicitly enabled by the gym owner.
 * Order: QR (if enabled), Qi Card (if enabled), Cash at gym (if enabled).
 */
export function buildGymPaymentMethodsList(config: GymPaymentConfig | null | undefined): PaymentMethodConfig[] {
  if (!config) return [];
  const methods: PaymentMethodConfig[] = [];
  let order = 0;

  if (config.qrEnabled) {
    methods.push({
      id: 'qr',
      type: 'qr',
      nameAr: 'الدفع عبر رمز QR',
      nameEn: 'QR Code Payment',
      beneficiaryName: '',
      accountNumber: '',
      enableNumber: false,
      enableQr: true,
      qrImageUrl: config.qrImageUrl && isSafeQrImageSrc(config.qrImageUrl) ? config.qrImageUrl : '',
      instructions: config.qrInstructions || '',
      enabled: true,
      visible: true,
      isPrimary: order === 0,
      sortOrder: order++,
    });
  }

  if (config.qiCardEnabled) {
    methods.push({
      id: 'qi_card',
      type: 'qi_card',
      nameAr: 'الدفع عبر كي كارد (Qi Card)',
      nameEn: 'Qi Card Transfer',
      beneficiaryName: config.qiCardBeneficiary || '',
      accountNumber: config.qiCardNumber || '',
      enableNumber: true,
      enableQr: false,
      qrImageUrl: '',
      instructions: config.qiCardInstructions || '',
      enabled: true,
      visible: true,
      isPrimary: order === 0,
      sortOrder: order++,
    });
  }

  if (config.cashEnabled) {
    methods.push({
      id: 'cash_in_gym',
      type: 'cash',
      nameAr: 'الدفع نقداً داخل الصالة',
      nameEn: 'Cash at the Gym',
      beneficiaryName: '',
      accountNumber: '',
      enableNumber: false,
      enableQr: false,
      qrImageUrl: '',
      instructions: config.cashInstructions || '',
      enabled: true,
      visible: true,
      isPrimary: order === 0,
      sortOrder: order++,
    });
  }

  return methods;
}

export function getEnabledMethodIds(config: GymPaymentConfig | null | undefined): RecommendedPaymentMethod[] {
  if (!config) return [];
  const ids: RecommendedPaymentMethod[] = [];
  if (config.qrEnabled) ids.push('qr');
  if (config.qiCardEnabled) ids.push('qi_card');
  if (config.cashEnabled) ids.push('cash_in_gym');
  return ids;
}

export function requiresReceiptImageForMethod(
  config: GymPaymentConfig | null | undefined,
  methodId: string | null | undefined,
): boolean {
  const normalized = (methodId ?? '').trim().toLowerCase();
  if (normalized === 'qr') return true;
  if (normalized === 'qi_card') return config?.qiCardRequireReceipt !== false;
  return false;
}

export function paymentSupportsReceiptImage(methodId: string | null | undefined): boolean {
  const normalized = (methodId ?? '').trim().toLowerCase();
  return !isCashPaymentMethod(normalized) && normalized.length > 0;
}

export function isElectronicPayment(payment: Pick<GymPaymentRecord, 'method'>): boolean {
  return !isCashPaymentMethod(payment.method);
}

export function getPaymentReceiptSrc(
  payment: Pick<GymPaymentRecord, 'receiptImageDataUrl' | 'receiptUrl'>,
): string | null {
  if (payment.receiptImageDataUrl && isSafeQrImageDataUrl(payment.receiptImageDataUrl)) {
    return payment.receiptImageDataUrl;
  }
  if (payment.receiptUrl && isSafeQrImageSrc(payment.receiptUrl)) {
    return payment.receiptUrl;
  }
  return null;
}

/**
 * Electronic transfers with a receipt or via QR/Qi Card must have explicit owner receipt verification
 * before approval. Cash-in-gym payments only need owner confirmation that cash was received.
 */
export function requiresReceiptVerificationBeforeApproval(
  payment: Pick<GymPaymentRecord, 'method' | 'receiptImageDataUrl' | 'receiptUrl'>,
): boolean {
  if (isCashPaymentMethod(payment.method)) return false;
  const method = payment.method.trim().toLowerCase();
  return method === 'qr' || method === 'qi_card' || Boolean(getPaymentReceiptSrc(payment));
}

export function canOwnerApprovePayment(
  payment: Pick<GymPaymentRecord, 'status' | 'method' | 'receiptImageDataUrl' | 'receiptUrl'>,
  receiptVerified: boolean,
): { allowed: boolean; reason?: 'not_pending' | 'receipt_not_verified' } {
  if (payment.status !== 'pending') {
    return { allowed: false, reason: 'not_pending' };
  }
  if (requiresReceiptVerificationBeforeApproval(payment) && !receiptVerified) {
    return { allowed: false, reason: 'receipt_not_verified' };
  }
  return { allowed: true };
}

export function filterOwnerPaymentQueue(
  payments: readonly GymPaymentRecord[],
  filter: OwnerPaymentQueueFilter,
): GymPaymentRecord[] {
  switch (filter) {
    case 'pending':
      return payments.filter((p) => p.status === 'pending');
    case 'electronic':
      return payments.filter((p) => isElectronicPayment(p));
    case 'cash':
      return payments.filter((p) => isCashPaymentMethod(p.method));
    case 'approved':
      return payments.filter((p) => p.status === 'approved');
    case 'rejected':
      return payments.filter((p) => p.status === 'rejected');
    case 'all':
    default:
      return [...payments];
  }
}

export function getRecommendedMethodLabel(
  method: RecommendedPaymentMethod,
  locale: 'ar' | 'en',
): string {
  if (method === 'qr') return locale === 'ar' ? 'رمز QR' : 'QR Code';
  if (method === 'qi_card') return locale === 'ar' ? 'كي كارد (Qi Card)' : 'Qi Card';
  return locale === 'ar' ? 'الدفع نقداً داخل الصالة' : 'Cash at the Gym';
}

export function validateGymPaymentConfigDraft(
  draft: GymPaymentConfigDraft,
): string | null {
  if (draft.qrImageUrl && !isSafeQrImageSrc(draft.qrImageUrl)) {
    return 'invalid_qr_image';
  }
  if (draft.qrInstructions.length > 400 || draft.qiCardInstructions.length > 400 || draft.cashInstructions.length > 400) {
    return 'instructions_too_long';
  }
  if (draft.qiCardBeneficiary.length > 100) {
    return 'beneficiary_too_long';
  }
  if (draft.qiCardNumber.length > 60) {
    return 'card_number_too_long';
  }
  return null;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode_failed'));
    img.src = src;
  });
}

function scaleReceipt(width: number, height: number, maxSide: number): { width: number; height: number } {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const largest = Math.max(w, h);
  if (largest <= maxSide) return { width: w, height: h };
  const ratio = maxSide / largest;
  return {
    width: Math.max(1, Math.round(w * ratio)),
    height: Math.max(1, Math.round(h * ratio)),
  };
}

/**
 * Compresses a member-selected payment receipt screenshot/photo on-device
 * into a crisp Firestore-safe Base64 Data URL (WebP/JPEG, <= 240 KB chars).
 */
export async function compressReceiptImageToDataUrl(file: File): Promise<CompressedQrImage> {
  const validationError = validateRawQrFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('decode_failed');
    }

    const attempts: ReadonlyArray<{ maxSide: number; mime: 'image/webp' | 'image/jpeg'; quality: number }> = [
      { maxSide: 1080, mime: 'image/webp', quality: 0.82 },
      { maxSide: 960, mime: 'image/jpeg', quality: 0.80 },
      { maxSide: 820, mime: 'image/webp', quality: 0.72 },
      { maxSide: 720, mime: 'image/jpeg', quality: 0.68 },
      { maxSide: 560, mime: 'image/jpeg', quality: 0.58 },
      { maxSide: 440, mime: 'image/jpeg', quality: 0.50 },
    ];

    for (const attempt of attempts) {
      const { width, height } = scaleReceipt(img.naturalWidth, img.naturalHeight, attempt.maxSide);
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);

      const dataUrl = canvas.toDataURL(attempt.mime, attempt.quality);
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
