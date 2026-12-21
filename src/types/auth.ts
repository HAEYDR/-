export type UserRole = 'super_admin' | 'gym_owner' | 'member';

export type SelfRegistrationRole = 'gym_owner' | 'member';

export type AccountStatus = 'active' | 'suspended';

export type GymStatus = 'pending' | 'active' | 'suspended' | 'rejected';

export type GymSuspensionSource = 'admin' | 'subscription';

export type MembershipStatus = 'pending' | 'active' | 'suspended';

export type SubscriptionCycle = 'monthly' | 'quarterly' | 'yearly';

export type SubscriptionStatus = 'active' | 'expired' | 'pending' | 'cancelled' | 'paused';

export type PaymentMethod = string;

export type PaymentMethodType = 'qi_card' | 'zain_cash' | 'qr' | 'cash' | 'custom';

export interface PaymentMethodConfig {
  id: string;
  type: PaymentMethodType;
  nameAr: string;
  nameEn: string;
  beneficiaryName?: string;
  accountNumber?: string;
  enableNumber: boolean;
  enableQr: boolean;
  qrImageUrl?: string;
  qrStoragePath?: string;
  instructions?: string;
  enabled: boolean;
  visible: boolean;
  isPrimary: boolean;
  sortOrder: number;
}

export type PaymentStatus = 'pending' | 'approved' | 'rejected';

export type ClassDayOfWeek = 'sat' | 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri';

export interface UserProfileRecord {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  role: UserRole;
  gymId?: string | null;
  status: AccountStatus;
  emailVerified: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GymRecord {
  id: string;
  name: string;
  city: string;
  address?: string;
  phone?: string;
  description?: string;
  imageUrl?: string;
  ownerId: string;
  inviteCode: string;
  status: GymStatus;
  suspensionSource?: GymSuspensionSource;
  suspensionReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GymMembershipRecord {
  userId: string;
  gymId: string;
  displayName: string;
  phone?: string;
  notes?: string;
  isOfflineMember?: boolean;
  status: MembershipStatus;
  joinedAt?: unknown;
  updatedAt?: unknown;
}

export interface GymInviteRecord {
  inviteCode: string;
  gymId: string;
  gymName: string;
  city: string;
  ownerId: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GymSubscriptionRecord {
  id: string;
  gymId: string;
  memberId: string;
  memberName: string;
  planName: string;
  cycle: SubscriptionCycle;
  amount: number;
  currency: 'IQD' | 'USD';
  startDate: string;
  endDate: string;
  status: SubscriptionStatus;
  pausedAt?: string;
  pausedRemainingDays?: number;
  note?: string;
  previousSubscriptionId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GymPaymentRecord {
  id: string;
  gymId: string;
  memberId: string;
  memberName: string;
  subscriptionId?: string;
  planName: string;
  cycle: SubscriptionCycle;
  amount: number;
  currency: 'IQD' | 'USD';
  method: PaymentMethod;
  methodLabel?: string;
  reference?: string;
  note?: string;
  receiptUrl?: string;
  receiptStoragePath?: string;
  receiptImageDataUrl?: string;
  receiptVerified?: boolean;
  rejectionReason?: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAt?: unknown;
  status: PaymentStatus;
  submittedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RecommendedPaymentMethod = 'qr' | 'qi_card' | 'cash_in_gym';

export interface GymPaymentConfig {
  id: 'payments';
  gymId: string;
  qrEnabled: boolean;
  qrImageUrl?: string;
  qrInstructions?: string;
  qiCardEnabled: boolean;
  qiCardBeneficiary?: string;
  qiCardNumber?: string;
  qiCardInstructions?: string;
  qiCardRequireReceipt: boolean;
  cashEnabled: boolean;
  cashInstructions?: string;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface GymConversationRecord {
  memberUid: string;
  gymId: string;
  memberName: string;
  lastMessageText: string;
  lastMessageSenderRole: UserRole;
  lastMessageAt?: unknown;
  unreadByOwner: number;
  unreadByMember: number;
  recommendedMethod?: RecommendedPaymentMethod;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GymConversationMessageRecord {
  id: string;
  gymId: string;
  memberUid: string;
  senderUid: string;
  senderName: string;
  senderRole: UserRole;
  body: string;
  recommendedMethod?: RecommendedPaymentMethod;
  relatedPaymentId?: string;
  createdAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  gymId: string;
  memberId: string;
  memberName: string;
  dateKey: string;
  checkInTime: string;
  checkOutTime?: string;
  recordedByUid: string;
  note?: string;
  createdAt?: unknown;
}

export interface GymClassRecord {
  id: string;
  gymId: string;
  title: string;
  coach: string;
  dayOfWeek: ClassDayOfWeek;
  sessionDate?: string;
  startTime: string;
  endTime: string;
  capacity: number;
  enrolledCount?: number;
  note?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GymClassEnrollmentRecord {
  memberId: string;
  gymId: string;
  classId: string;
  memberName: string;
  createdAt?: unknown;
}

export type GymExpenseCategory =
  | 'rent'
  | 'utilities'
  | 'salaries'
  | 'equipment'
  | 'maintenance'
  | 'marketing'
  | 'other';

export interface GymExpenseRecord {
  id: string;
  gymId: string;
  title: string;
  category: GymExpenseCategory;
  amount: number;
  currency: 'IQD' | 'USD';
  dateKey: string;
  note?: string;
  recordedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlatformPaymentConfig {
  id: 'payments';
  qiCardLabel?: string;
  qiCardNumber?: string;
  zainCashLabel?: string;
  zainCashNumber?: string;
  qrLabel?: string;
  qrValue?: string;
  cashInstructions?: string;
  methods?: PaymentMethodConfig[];
  updatedAt?: unknown;
}

export interface PlatformSubscriptionRecord {
  gymId: string;
  gymName: string;
  ownerId: string;
  planCycle: 'monthly' | 'yearly';
  amount: number;
  currency: 'IQD' | 'USD';
  startDate: string;
  endDate: string;
  status: SubscriptionStatus;
  updatedAt?: unknown;
}

export interface PlatformPaymentRecord {
  id: string;
  gymId: string;
  gymName: string;
  ownerId: string;
  requesterName?: string;
  requesterRole?: UserRole;
  planCycle: 'monthly' | 'yearly';
  amount: number;
  currency: 'IQD' | 'USD';
  method: PaymentMethod;
  methodLabel?: string;
  reference?: string;
  note?: string;
  receiptUrl?: string;
  receiptStoragePath?: string;
  receiptImageDataUrl?: string;
  rejectionReason?: string;
  reviewedByUid?: string;
  reviewedAt?: unknown;
  status: PaymentStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationRecord {
  id: string;
  recipientUid: string;
  gymId?: string;
  type:
    | 'payment_approved'
    | 'payment_rejected'
    | 'payment_requested'
    | 'payment_message'
    | 'subscription_updated'
    | 'subscription_expiring'
    | 'subscription_expired'
    | 'class_created'
    | 'class_updated'
    | 'class_enrolled'
    | 'class_cancelled';
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  read: boolean;
  relatedId?: string;
  createdAt?: unknown;
}

export type AuditTargetType =
  | 'user'
  | 'gym'
  | 'membership'
  | 'invite'
  | 'subscription'
  | 'payment'
  | 'gym_payment_config'
  | 'conversation'
  | 'attendance'
  | 'class'
  | 'class_enrollment'
  | 'expense'
  | 'platform_config'
  | 'platform_subscription'
  | 'platform_payment';

export interface AuditLogRecord {
  id: string;
  actorUid: string;
  actorRole: UserRole;
  action: string;
  targetType: AuditTargetType;
  targetId: string;
  gymId?: string | null;
  createdAt?: unknown;
}
