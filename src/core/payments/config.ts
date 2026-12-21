import type {
  PaymentMethodConfig,
  PaymentMethodType,
  PaymentStatus,
  PlatformPaymentConfig,
} from '../../types/auth';

export const MAX_PAYMENT_METHODS = 20;
export const MAX_UPLOAD_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const PAYMENT_METHOD_ID_PATTERN = /^[a-z0-9_]{2,40}$/;
export const RECEIPT_REFERENCE_MIN_LENGTH = 2;
export const RECEIPT_REFERENCE_MAX_LENGTH = 100;

export type ImageValidationIssue = 'file_required' | 'invalid_type' | 'file_too_large';
export type ReceiptReferenceIssue = 'reference_required' | 'reference_too_short' | 'reference_too_long';

export function validateReceiptReference(raw: string | null | undefined): ReceiptReferenceIssue | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return 'reference_required';
  }
  if (trimmed.length < RECEIPT_REFERENCE_MIN_LENGTH) {
    return 'reference_too_short';
  }
  if (trimmed.length > RECEIPT_REFERENCE_MAX_LENGTH) {
    return 'reference_too_long';
  }
  return null;
}

export function validateImageFile(file: { type?: string; size?: number } | null | undefined): ImageValidationIssue | null {
  if (!file) {
    return 'file_required';
  }
  const mime = (file.type ?? '').toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(mime as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    return 'invalid_type';
  }
  const size = typeof file.size === 'number' ? file.size : 0;
  if (size <= 0 || size > MAX_UPLOAD_IMAGE_BYTES) {
    return 'file_too_large';
  }
  return null;
}

export function isSafeHttpOrHttpsUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1200) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeMethodId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  if (cleaned.length >= 2) {
    return cleaned;
  }
  const suffix = Math.random().toString(36).slice(2, 8);
  return `custom_${suffix}`;
}

export function createEmptyCustomMethod(sortOrder: number, seedLabel = ''): PaymentMethodConfig {
  const slug = seedLabel ? sanitizeMethodId(`custom_${seedLabel}`) : `custom_${Date.now().toString(36).slice(-6)}`;
  return {
    id: PAYMENT_METHOD_ID_PATTERN.test(slug) ? slug : `custom_${Date.now().toString(36).slice(-6)}`,
    type: 'custom',
    nameAr: '',
    nameEn: '',
    beneficiaryName: '',
    accountNumber: '',
    enableNumber: true,
    enableQr: false,
    qrImageUrl: '',
    qrStoragePath: '',
    instructions: '',
    enabled: false,
    visible: false,
    isPrimary: false,
    sortOrder,
  };
}

/**
 * Safely migrates a legacy flat PlatformPaymentConfig document into the
 * extensible methods[] list WITHOUT deleting legacy fields or inventing fake account details.
 */
export function normalizePlatformPaymentConfig(
  raw: PlatformPaymentConfig | null | undefined
): PaymentMethodConfig[] {
  if (raw && Array.isArray(raw.methods) && raw.methods.length > 0) {
    const normalized = raw.methods
      .filter((m): m is PaymentMethodConfig => Boolean(m && typeof m.id === 'string'))
      .map((m, index) => ({
        id: m.id,
        type: (m.type ?? inferMethodType(m.id)) as PaymentMethodType,
        nameAr: (m.nameAr ?? '').trim(),
        nameEn: (m.nameEn ?? '').trim(),
        beneficiaryName: (m.beneficiaryName ?? '').trim(),
        accountNumber: (m.accountNumber ?? '').trim(),
        enableNumber: typeof m.enableNumber === 'boolean' ? m.enableNumber : true,
        enableQr: typeof m.enableQr === 'boolean' ? m.enableQr : Boolean(m.qrImageUrl),
        qrImageUrl: (m.qrImageUrl ?? '').trim(),
        qrStoragePath: (m.qrStoragePath ?? '').trim(),
        instructions: (m.instructions ?? '').trim(),
        enabled: typeof m.enabled === 'boolean' ? m.enabled : true,
        visible: typeof m.visible === 'boolean' ? m.visible : true,
        isPrimary: Boolean(m.isPrimary),
        sortOrder: typeof m.sortOrder === 'number' && Number.isFinite(m.sortOrder) ? m.sortOrder : index,
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((m, idx) => ({ ...m, sortOrder: idx }));

    // Guarantee at most one primary method; default to Qi Card if present.
    const primaryCount = normalized.filter((m) => m.isPrimary).length;
    if (primaryCount === 0) {
      const qiIdx = normalized.findIndex((m) => m.id === 'qi_card');
      const targetIdx = qiIdx >= 0 ? qiIdx : 0;
      normalized[targetIdx] = { ...normalized[targetIdx], isPrimary: true };
    } else if (primaryCount > 1) {
      let kept = false;
      return normalized.map((m) => {
        if (m.isPrimary && !kept) {
          kept = true;
          return m;
        }
        return { ...m, isPrimary: false };
      });
    }
    return normalized;
  }

  // Legacy migration preserving every existing field verbatim (no fake defaults).
  const qiNumber = (raw?.qiCardNumber ?? '').trim();
  const zcNumber = (raw?.zainCashNumber ?? '').trim();
  const legacyQr = (raw?.qrValue ?? '').trim();
  const cashInst = (raw?.cashInstructions ?? '').trim();

  const migrated: PaymentMethodConfig[] = [
    {
      id: 'qi_card',
      type: 'qi_card',
      nameAr: (raw?.qiCardLabel ?? '').trim() || 'كي كارد',
      nameEn: (raw?.qiCardLabel ?? '').trim() || 'Qi Card',
      beneficiaryName: '',
      accountNumber: qiNumber,
      enableNumber: true,
      enableQr: Boolean(legacyQr),
      qrImageUrl: '',
      qrStoragePath: '',
      instructions: '',
      enabled: true,
      visible: true,
      isPrimary: true,
      sortOrder: 0,
    },
    {
      id: 'zain_cash',
      type: 'zain_cash',
      nameAr: (raw?.zainCashLabel ?? '').trim() || 'زين كاش',
      nameEn: (raw?.zainCashLabel ?? '').trim() || 'Zain Cash',
      beneficiaryName: '',
      accountNumber: zcNumber,
      enableNumber: true,
      enableQr: false,
      qrImageUrl: '',
      qrStoragePath: '',
      instructions: '',
      enabled: Boolean(zcNumber),
      visible: Boolean(zcNumber),
      isPrimary: false,
      sortOrder: 1,
    },
    {
      id: 'qr',
      type: 'qr',
      nameAr: (raw?.qrLabel ?? '').trim() || 'رمز QR',
      nameEn: (raw?.qrLabel ?? '').trim() || 'QR Code',
      beneficiaryName: '',
      accountNumber: '',
      enableNumber: false,
      enableQr: Boolean(legacyQr),
      qrImageUrl: isSafeHttpOrHttpsUrl(legacyQr) ? legacyQr : '',
      qrStoragePath: '',
      instructions: '',
      enabled: Boolean(legacyQr),
      visible: Boolean(legacyQr),
      isPrimary: false,
      sortOrder: 2,
    },
    {
      id: 'cash',
      type: 'cash',
      nameAr: 'دفع نقدي',
      nameEn: 'Cash',
      beneficiaryName: '',
      accountNumber: '',
      enableNumber: false,
      enableQr: false,
      qrImageUrl: '',
      qrStoragePath: '',
      instructions: cashInst,
      enabled: Boolean(cashInst),
      visible: Boolean(cashInst),
      isPrimary: false,
      sortOrder: 3,
    },
  ];

  return migrated;
}

export function inferMethodType(id: string): PaymentMethodType {
  if (id === 'qi_card' || id === 'zain_cash' || id === 'qr' || id === 'cash') {
    return id;
  }
  return 'custom';
}

export function getMethodDisplayName(
  method: Pick<PaymentMethodConfig, 'id' | 'nameAr' | 'nameEn'>,
  locale: 'ar' | 'en'
): string {
  const preferred = locale === 'ar' ? method.nameAr : method.nameEn;
  const fallback = locale === 'ar' ? method.nameEn : method.nameAr;
  return (preferred || fallback || method.id).trim();
}

export function getVisibleMethodsForUsers(methods: PaymentMethodConfig[]): PaymentMethodConfig[] {
  return [...methods]
    .filter((m) => m.enabled && m.visible)
    .sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
      return a.sortOrder - b.sortOrder;
    });
}

export function getPrimaryMethod(methods: PaymentMethodConfig[]): PaymentMethodConfig | null {
  return methods.find((m) => m.isPrimary) ?? methods[0] ?? null;
}

export function setPrimaryMethod(
  methods: PaymentMethodConfig[],
  targetId: string
): PaymentMethodConfig[] {
  const exists = methods.some((m) => m.id === targetId);
  if (!exists) return methods;
  return methods.map((m) => ({
    ...m,
    isPrimary: m.id === targetId,
    enabled: m.id === targetId ? true : m.enabled,
    visible: m.id === targetId ? true : m.visible,
  }));
}

export function moveMethodOrder(
  methods: PaymentMethodConfig[],
  targetId: string,
  direction: 'up' | 'down'
): PaymentMethodConfig[] {
  const sorted = [...methods].sort((a, b) => a.sortOrder - b.sortOrder);
  const index = sorted.findIndex((m) => m.id === targetId);
  if (index < 0) return sorted;
  const swapIndex = direction === 'up' ? index - 1 : index + 1;
  if (swapIndex < 0 || swapIndex >= sorted.length) return sorted;
  const copy = [...sorted];
  const temp = copy[index];
  copy[index] = copy[swapIndex];
  copy[swapIndex] = temp;
  return copy.map((m, idx) => ({ ...m, sortOrder: idx }));
}

export function buildLegacyFieldsFromMethods(
  methods: PaymentMethodConfig[],
  existing?: PlatformPaymentConfig | null
): Pick<
  PlatformPaymentConfig,
  | 'qiCardLabel'
  | 'qiCardNumber'
  | 'zainCashLabel'
  | 'zainCashNumber'
  | 'qrLabel'
  | 'qrValue'
  | 'cashInstructions'
> {
  const qi = methods.find((m) => m.id === 'qi_card');
  const zc = methods.find((m) => m.id === 'zain_cash');
  const qr = methods.find((m) => m.id === 'qr');
  const cash = methods.find((m) => m.id === 'cash');

  const rawQrUrl = (qr?.qrImageUrl ?? '').trim();
  const legacyQrValue =
    rawQrUrl && !rawQrUrl.startsWith('data:') && rawQrUrl.length <= 1200
      ? rawQrUrl
      : rawQrUrl.startsWith('data:')
        ? (existing?.qrValue ?? '')
        : (qr?.qrImageUrl ?? existing?.qrValue ?? '');

  return {
    qiCardLabel: qi?.nameAr || qi?.nameEn || existing?.qiCardLabel || '',
    qiCardNumber: qi?.accountNumber ?? existing?.qiCardNumber ?? '',
    zainCashLabel: zc?.nameAr || zc?.nameEn || existing?.zainCashLabel || '',
    zainCashNumber: zc?.accountNumber ?? existing?.zainCashNumber ?? '',
    qrLabel: qr?.nameAr || qr?.nameEn || existing?.qrLabel || '',
    qrValue: legacyQrValue,
    cashInstructions: cash?.instructions ?? existing?.cashInstructions ?? '',
  };
}

export function canTransitionPaymentStatus(
  current: PaymentStatus,
  next: 'approved' | 'rejected'
): boolean {
  return current === 'pending' && (next === 'approved' || next === 'rejected');
}

export function getExtensionFromMime(mime: string): string {
  switch (mime.toLowerCase()) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/jpeg':
    default:
      return 'jpg';
  }
}

export function formatTimestampForDisplay(value: unknown, locale: 'ar' | 'en'): string {
  if (!value) return '—';
  let date: Date | null = null;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    date = (value as { toDate: () => Date }).toDate();
  } else if (typeof value === 'object' && value !== null && 'seconds' in value && typeof (value as { seconds?: unknown }).seconds === 'number') {
    date = new Date((value as { seconds: number }).seconds * 1000);
  } else if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date) return '—';
  try {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-IQ' : 'en-GB', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}
