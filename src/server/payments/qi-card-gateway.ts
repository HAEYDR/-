import crypto from 'node:crypto';

export type QiCardPlanType = 'monthly' | 'annual';
export type QiCardProviderMode = 'static_qr_manual' | 'official_api';

export interface QiCardCheckoutInput {
  gymId: number;
  gymName: string;
  planType: QiCardPlanType;
  amountIqd: number;
  merchantName: string;
  qrImageUrl: string | null;
  instructions: string | null;
}

export interface QiCardCheckoutSession {
  providerKey: 'qi_card_qr' | 'qi_card_api';
  mode: QiCardProviderMode;
  autoIntegrationActive: boolean;
  requiresManualReview: boolean;
  merchantName: string;
  qrImageUrl: string | null;
  instructions: string;
  amountIqd: number;
  currency: 'IQD';
  planType: QiCardPlanType;
  durationDays: number;
  checkoutUrl: string | null;
  externalSessionId: string | null;
}

export interface QiCardVerificationResult {
  verified: boolean;
  requiresManualReview: boolean;
  providerKey: 'qi_card_qr' | 'qi_card_api';
  message: string;
}

export interface QiCardGatewayStatus {
  mode: QiCardProviderMode;
  autoIntegrationActive: boolean;
  officialApiConfigured: boolean;
  providerKey: 'qi_card_qr' | 'qi_card_api';
  noteAr: string;
  noteEn: string;
}

export interface QiCardPaymentProvider {
  readonly providerKey: 'qi_card_qr' | 'qi_card_api';
  readonly mode: QiCardProviderMode;
  readonly autoIntegrationActive: boolean;
  createPaymentSession(input: QiCardCheckoutInput): Promise<QiCardCheckoutSession>;
  verifyTransaction(transactionReference: string): Promise<QiCardVerificationResult>;
  verifyWebhookSignature(rawPayload: string, signatureHeader: string): boolean;
}

/**
 * Phase 1 Active Provider:
 * Static Merchant QR + Manual Transaction Reference + Receipt Upload + Super Admin Verification.
 * Never activates subscriptions automatically.
 */
export class StaticQrQiCardProvider implements QiCardPaymentProvider {
  readonly providerKey = 'qi_card_qr' as const;
  readonly mode = 'static_qr_manual' as const;
  readonly autoIntegrationActive = false;

  async createPaymentSession(input: QiCardCheckoutInput): Promise<QiCardCheckoutSession> {
    const durationDays = input.planType === 'annual' ? 365 : 30;
    const defaultInstructions =
      'افتح تطبيق Qi Card، امسح رمز QR الرسمي لحساب التاجر، حوّل المبلغ المطلوب بالضبط بالدينار العراقي، ثم أدخل رقم المعاملة وأرفق صورة الإيصال ليقوم مالك المنصة بالتحقق والتفعيل.';

    return {
      providerKey: this.providerKey,
      mode: this.mode,
      autoIntegrationActive: false,
      requiresManualReview: true,
      merchantName: input.merchantName,
      qrImageUrl: input.qrImageUrl,
      instructions: input.instructions?.trim() || defaultInstructions,
      amountIqd: input.amountIqd,
      currency: 'IQD',
      planType: input.planType,
      durationDays,
      checkoutUrl: null,
      externalSessionId: null,
    };
  }

  async verifyTransaction(_transactionReference: string): Promise<QiCardVerificationResult> {
    return {
      verified: false,
      requiresManualReview: true,
      providerKey: this.providerKey,
      message:
        'لا يوجد ربط تلقائي ببوابة Qi Card حالياً. يتطلب تأكيداً يدوياً من مالك المنصة بعد التحقق من وصول المبلغ.',
    };
  }

  verifyWebhookSignature(_rawPayload: string, _signatureHeader: string): boolean {
    return false;
  }
}

/**
 * Future Official Qi Card API Gateway Adapter:
 * Ready to connect when official merchant API credentials & webhook secret are provisioned in process.env.
 */
export class OfficialApiQiCardProvider implements QiCardPaymentProvider {
  readonly providerKey = 'qi_card_api' as const;
  readonly mode = 'official_api' as const;
  readonly autoIntegrationActive = true;

  private getConfig() {
    const baseUrl = (process.env['QI_CARD_API_BASE_URL'] || '').trim();
    const merchantId = (process.env['QI_CARD_MERCHANT_ID'] || '').trim();
    const apiKey = (process.env['QI_CARD_API_KEY'] || '').trim();
    const webhookSecret = (process.env['QI_CARD_WEBHOOK_SECRET'] || '').trim();
    return { baseUrl, merchantId, apiKey, webhookSecret };
  }

  isConfigured(): boolean {
    const { baseUrl, merchantId, apiKey } = this.getConfig();
    if (!baseUrl || !merchantId || !apiKey) return false;
    try {
      const parsed = new URL(baseUrl);
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        host === '169.254.169.254'
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  async createPaymentSession(_input: QiCardCheckoutInput): Promise<QiCardCheckoutSession> {
    if (!this.isConfigured()) {
      throw new Error('QI_CARD_OFFICIAL_API_NOT_CONFIGURED');
    }
    throw new Error('QI_CARD_OFFICIAL_API_ENDPOINT_PENDING_CREDENTIALS');
  }

  async verifyTransaction(_transactionReference: string): Promise<QiCardVerificationResult> {
    return {
      verified: false,
      requiresManualReview: true,
      providerKey: this.providerKey,
      message: 'بانتظار ربط اعتمادية API الرسمية مع مزود خدمة Qi Card.',
    };
  }

  verifyWebhookSignature(rawPayload: string, signatureHeader: string): boolean {
    const { webhookSecret } = this.getConfig();
    if (!webhookSecret || !signatureHeader) return false;
    const expected = crypto.createHmac('sha256', webhookSecret).update(rawPayload).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signatureHeader.trim().toLowerCase(), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
}

export function getQiCardGatewayStatus(): QiCardGatewayStatus {
  const officialProvider = new OfficialApiQiCardProvider();
  const enabledFlag = process.env['QI_CARD_OFFICIAL_API_ENABLED'] === 'true';
  const configured = officialProvider.isConfigured();

  return {
    mode: enabledFlag && configured ? 'official_api' : 'static_qr_manual',
    autoIntegrationActive: false,
    officialApiConfigured: configured,
    providerKey: 'qi_card_qr',
    noteAr:
      'تتم المدفوعات حالياً عبر رمز QR الثابت لحساب التاجر والمراجعة اليدوية من مالك المنصة (لا يوجد تفعيل تلقائي بدون API رسمي). البنية البرمجية جاهزة للربط التلقائي مستقبلاً.',
    noteEn:
      'Payments currently operate via official static merchant QR and manual verification by the Platform Owner (no automatic activation without an official API). Architecture is ready for future gateway integration.',
  };
}

export function getQiCardProvider(): QiCardPaymentProvider {
  return new StaticQrQiCardProvider();
}
