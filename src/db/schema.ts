import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  key: text('key').notNull(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  description: text('description'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const permissions = pgTable('permissions', {
  id: serial('id').primaryKey(),
  key: text('key').notNull(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  module: text('module').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rolePermissions = pgTable('role_permissions', {
  id: serial('id').primaryKey(),
  roleId: integer('role_id').notNull(),
  permissionId: integer('permission_id').notNull(),
});

export const gyms = pgTable('gyms', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  city: text('city').default('بغداد').notNull(),
  address: text('address'),
  phone: text('phone'),
  email: text('email'),
  logoUrl: text('logo_url'),
  ownerUserId: integer('owner_user_id'),
  inviteCode: text('invite_code'),
  verifiedAt: timestamp('verified_at'),
  status: text('status').default('pending_subscription').notNull(),
  rejectionReason: text('rejection_reason'),
  reviewedAt: timestamp('reviewed_at'),
  reviewedByUserId: integer('reviewed_by_user_id'),
  isDemo: boolean('is_demo').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const gymLogos = pgTable('gym_logos', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull(),
  dataBase64: text('data_base64').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid'),
  roleId: integer('role_id').notNull(),
  gymId: integer('gym_id'),
  fullName: text('full_name').notNull(),
  email: text('email'),
  phone: text('phone'),
  passwordHash: text('password_hash'),
  avatarUrl: text('avatar_url'),
  preferredLang: text('preferred_lang').default('ar').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  isDemo: boolean('is_demo').default(false).notNull(),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  firstName: text('first_name'),
  lastName: text('last_name'),
  username: text('username'),
  themePreference: text('theme_preference').default('dark').notNull(),
  notificationPrefs: text('notification_prefs'),
  tokenVersion: integer('token_version').default(1).notNull(),
  emailVerified: boolean('email_verified').default(false).notNull(),
  phoneVerified: boolean('phone_verified').default(false).notNull(),
});

export const userAvatars = pgTable('user_avatars', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull(),
  dataBase64: text('data_base64').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userSessions = pgTable('user_sessions', {
  id: text('id').primaryKey(),
  userId: integer('user_id').notNull(),
  tokenVersion: integer('token_version').notNull(),
  rememberTokenHash: text('remember_token_hash'),
  userAgent: text('user_agent'),
  ipAddress: text('ip_address'),
  rememberMe: boolean('remember_me').default(false).notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull(),
  tokenHash: text('token_hash').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  ipAddress: text('ip_address'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const platformSettings = pgTable('platform_settings', {
  id: serial('id').primaryKey(),
  platformName: text('platform_name').default('Gym Manager Iraq').notNull(),
  supportEmail: text('support_email'),
  supportPhone: text('support_phone'),
  autoApproveGyms: boolean('auto_approve_gyms').default(false).notNull(),
  enabledPaymentMethodsJson: text('enabled_payment_methods_json'),
  monthlyPriceIqd: integer('monthly_price_iqd').default(25000).notNull(),
  annualPriceIqd: integer('annual_price_iqd').default(250000).notNull(),
  qiCardMerchantName: text('qi_card_merchant_name').default('Gym Manager Iraq').notNull(),
  qiCardQrUrl: text('qi_card_qr_url'),
  qiCardInstructions: text('qi_card_instructions'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const platformPlans = pgTable('platform_plans', {
  id: serial('id').primaryKey(),
  planKey: text('plan_key').notNull(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  descriptionAr: text('description_ar'),
  descriptionEn: text('description_en'),
  durationDays: integer('duration_days').notNull(),
  priceIqd: integer('price_iqd').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  sortOrder: integer('sort_order').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const platformSubscriptions = pgTable('platform_subscriptions', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  platformPlanId: integer('platform_plan_id'),
  planType: text('plan_type').notNull(),
  durationDays: integer('duration_days').default(30).notNull(),
  amountIqd: integer('amount_iqd').notNull(),
  status: text('status').default('pending').notNull(),
  startsAt: timestamp('starts_at'),
  endsAt: timestamp('ends_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const paymentRequests = pgTable('payment_requests', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  platformSubscriptionId: integer('platform_subscription_id'),
  platformPlanId: integer('platform_plan_id'),
  requestedByUserId: integer('requested_by_user_id').notNull(),
  planType: text('plan_type').notNull(),
  durationDays: integer('duration_days').default(30).notNull(),
  amountIqd: integer('amount_iqd').notNull(),
  paymentProvider: text('payment_provider').default('qi_card_qr').notNull(),
  transactionReference: text('transaction_reference').notNull(),
  status: text('status').default('pending').notNull(),
  rejectionReason: text('rejection_reason'),
  reviewedByUserId: integer('reviewed_by_user_id'),
  reviewedAt: timestamp('reviewed_at'),
  paidAt: timestamp('paid_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const paymentReceipts = pgTable('payment_receipts', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  paymentRequestId: integer('payment_request_id').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull(),
  storagePath: text('storage_path').notNull(),
  receiptHash: text('receipt_hash'),
  uploadedByUserId: integer('uploaded_by_user_id').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const gymMembershipPlans = pgTable('gym_membership_plans', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  description: text('description'),
  durationDays: integer('duration_days').notNull(),
  priceIqd: integer('price_iqd').notNull(),
  discountIqd: integer('discount_iqd').default(0).notNull(),
  isPromo: boolean('is_promo').default(false).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const gymMembers = pgTable('gym_members', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  userId: integer('user_id'),
  memberCode: text('member_code').notNull(),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  email: text('email'),
  photoUrl: text('photo_url'),
  status: text('status').default('active').notNull(),
  notes: text('notes'),
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
  isDemo: boolean('is_demo').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const memberProfiles = pgTable('member_profiles', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  gymMemberId: integer('gym_member_id').notNull(),
  dateOfBirth: text('date_of_birth'),
  gender: text('gender'),
  emergencyContactName: text('emergency_contact_name'),
  emergencyContactPhone: text('emergency_contact_phone'),
  fitnessGoal: text('fitness_goal'),
  medicalNotes: text('medical_notes'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const gymMemberSubscriptions = pgTable('gym_member_subscriptions', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  gymMemberId: integer('gym_member_id').notNull(),
  planId: integer('plan_id').notNull(),
  status: text('status').default('pending').notNull(),
  startDate: timestamp('start_date'),
  endDate: timestamp('end_date'),
  pricePaidIqd: integer('price_paid_iqd').notNull(),
  discountAppliedIqd: integer('discount_applied_iqd').default(0).notNull(),
  paymentMethod: text('payment_method').default('cash').notNull(),
  receiptUrl: text('receipt_url'),
  rejectionReason: text('rejection_reason'),
  approvedByUserId: integer('approved_by_user_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  expiryReminder3dSentAt: timestamp('expiry_reminder_3d_sent_at'),
  expiryNoticeSentAt: timestamp('expiry_notice_sent_at'),
  frozenAt: timestamp('frozen_at'),
  frozenUntil: timestamp('frozen_until'),
  remainingDaysAtFreeze: integer('remaining_days_at_freeze'),
  stoppedAt: timestamp('stopped_at'),
  transactionReference: text('transaction_reference'),
  notes: text('notes'),
  reviewedAt: timestamp('reviewed_at'),
});

export const gymPaymentMethods = pgTable('gym_payment_methods', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  methodKey: text('method_key').notNull(),
  labelAr: text('label_ar').notNull(),
  labelEn: text('label_en').notNull(),
  accountDetails: text('account_details'),
  instructions: text('instructions'),
  qrImageDataUrl: text('qr_image_data_url'),
  requiresReceipt: boolean('requires_receipt').default(false).notNull(),
  isEnabled: boolean('is_enabled').default(true).notNull(),
  sortOrder: integer('sort_order').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const memberSubscriptionReceipts = pgTable('member_subscription_receipts', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  subscriptionId: integer('subscription_id').notNull(),
  gymMemberId: integer('gym_member_id').notNull(),
  uploadedByUserId: integer('uploaded_by_user_id').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull(),
  dataBase64: text('data_base64').notNull(),
  receiptHash: text('receipt_hash'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const gymPayments = pgTable('gym_payments', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  gymMemberId: integer('gym_member_id'),
  memberSubscriptionId: integer('member_subscription_id'),
  category: text('category').notNull(),
  amountIqd: integer('amount_iqd').notNull(),
  paymentMethod: text('payment_method').default('cash').notNull(),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
  notes: text('notes'),
  recordedByUserId: integer('recorded_by_user_id'),
});

export const gymExpenses = pgTable('gym_expenses', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  category: text('category').notNull(),
  amountIqd: integer('amount_iqd').notNull(),
  expenseDate: timestamp('expense_date').defaultNow().notNull(),
  paymentMethod: text('payment_method').default('cash').notNull(),
  notes: text('notes'),
  recordedByUserId: integer('recorded_by_user_id'),
});

export const trainers = pgTable('trainers', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  userId: integer('user_id'),
  fullName: text('full_name').notNull(),
  specialty: text('specialty').notNull(),
  phone: text('phone').notNull(),
  photoUrl: text('photo_url'),
  workSchedule: text('work_schedule'),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const classes = pgTable('classes', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  trainerId: integer('trainer_id').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  daysOfWeek: text('days_of_week').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  capacity: integer('capacity').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  category: text('category').default('fitness').notNull(),
  imageUrl: text('image_url'),
  imageDescription: text('image_description'),
  bookingRules: text('booking_rules'),
});

export const classImages = pgTable('class_images', {
  id: serial('id').primaryKey(),
  classId: integer('class_id').notNull(),
  gymId: integer('gym_id').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull(),
  dataBase64: text('data_base64').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const classBookings = pgTable('class_bookings', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  classId: integer('class_id').notNull(),
  gymMemberId: integer('gym_member_id').notNull(),
  bookingDate: text('booking_date').notNull(),
  status: text('status').default('booked').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const attendance = pgTable('attendance', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id').notNull(),
  gymMemberId: integer('gym_member_id').notNull(),
  classId: integer('class_id'),
  checkInAt: timestamp('check_in_at').defaultNow().notNull(),
  checkOutAt: timestamp('check_out_at'),
  recordedByUserId: integer('recorded_by_user_id'),
  overrideExpired: boolean('override_expired').default(false).notNull(),
  notes: text('notes'),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id'),
  recipientUserId: integer('recipient_user_id'),
  targetScope: text('target_scope').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  type: text('type').default('info').notNull(),
  isRead: boolean('is_read').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notificationReads = pgTable('notification_reads', {
  id: serial('id').primaryKey(),
  notificationId: integer('notification_id').notNull(),
  userId: integer('user_id').notNull(),
  readAt: timestamp('read_at').defaultNow().notNull(),
});

export const supportTickets = pgTable('support_tickets', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id'),
  createdByUserId: integer('created_by_user_id').notNull(),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  status: text('status').default('open').notNull(),
  priority: text('priority').default('normal').notNull(),
  adminReply: text('admin_reply'),
  repliedByUserId: integer('replied_by_user_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  gymId: integer('gym_id'),
  actorUserId: integer('actor_user_id'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  details: text('details'),
  ipAddress: text('ip_address'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
