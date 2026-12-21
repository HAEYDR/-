import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  AttendanceRecord,
  AuditLogRecord,
  ClassDayOfWeek,
  GymClassEnrollmentRecord,
  GymClassRecord,
  GymConversationMessageRecord,
  GymConversationRecord,
  GymExpenseCategory,
  GymExpenseRecord,
  GymInviteRecord,
  GymMembershipRecord,
  GymPaymentConfig,
  GymPaymentRecord,
  GymRecord,
  GymStatus,
  GymSubscriptionRecord,
  GymSuspensionSource,
  MembershipStatus,
  NotificationRecord,
  PaymentMethod,
  PaymentMethodConfig,
  PaymentStatus,
  PlatformPaymentConfig,
  PlatformPaymentRecord,
  PlatformSubscriptionRecord,
  RecommendedPaymentMethod,
  SubscriptionCycle,
  SubscriptionStatus,
  UserProfileRecord,
} from '../../types/auth';
import { db } from '../firebase/client';
import { handleFirestoreError, OperationType } from '../firebase/firestoreErrors';
import { isCashPaymentMethod } from '../gym/cashPayments';
import { computeNextRenewalDates } from '../gym/managementHelpers';
import { addCycleToDate, getTodayDateKey } from '../gym/metrics';
import {
  getEffectiveGymSuspensionSource,
  shouldAutoReactivateGymOnSubscriptionApproval,
} from '../gym/ownerDashboardHelpers';
import {
  buildPendingExpiryNotifications,
  computePausePatch,
  computeResumePatch,
} from '../gym/memberSubscriptions';
import { buildLegacyFieldsFromMethods } from '../payments/config';
import {
  normalizeGymPaymentConfig,
  validateGymPaymentConfigDraft,
  type GymPaymentConfigDraft,
} from '../payments/gymPaymentConfig';
import {
  MAX_TOTAL_METHODS_PAYLOAD_BYTES,
  estimateMethodsPayloadBytes,
  isSafeQrImageDataUrl,
  isSafeQrImageSrc,
} from '../payments/qrImage';
import { generateInviteCode } from '../validation/auth';

const GYMS_COLLECTION = 'gyms';
const USERS_COLLECTION = 'users';
const INVITES_COLLECTION = 'gymInvites';
const AUDIT_COLLECTION = 'auditLogs';
const NOTIFICATIONS_COLLECTION = 'notifications';
const PLATFORM_CONFIG_COLLECTION = 'platformConfig';
const PLATFORM_SUBSCRIPTIONS_COLLECTION = 'platformSubscriptions';
const PLATFORM_PAYMENTS_COLLECTION = 'platformPayments';

function makeAuditRef() {
  return doc(collection(db, AUDIT_COLLECTION));
}

function makeDocId(prefix: string): string {
  const random =
    typeof globalThis.crypto !== 'undefined' && globalThis.crypto.randomUUID
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${random}`;
}

export function makePaymentDocId(prefix: 'pay' | 'ppay'): string {
  return makeDocId(prefix);
}

// ----------------------------------------------------------------------
// Gym creation & profile management
// ----------------------------------------------------------------------
export async function createGymForOwner(
  owner: UserProfileRecord,
  input: {
    name: string;
    city: string;
    address: string;
    phone: string;
    description?: string;
    imageUrl?: string;
  }
): Promise<GymRecord> {
  const gymRef = doc(collection(db, GYMS_COLLECTION));
  const inviteCode = generateInviteCode(input.city);
  const inviteRef = doc(db, INVITES_COLLECTION, inviteCode);
  const userRef = doc(db, USERS_COLLECTION, owner.uid);
  const auditRef = makeAuditRef();

  const initialStatus: GymStatus = owner.role === 'super_admin' ? 'active' : 'pending';
  const inviteActive = initialStatus === 'active';

  const trimmedName = input.name.trim();
  const trimmedCity = input.city.trim();
  const trimmedAddress = input.address.trim();
  const trimmedPhone = input.phone.trim();
  const trimmedDesc = (input.description ?? '').trim();
  const trimmedImage = (input.imageUrl ?? '').trim();

  const gymPayload: Record<string, unknown> = {
    id: gymRef.id,
    name: trimmedName,
    city: trimmedCity,
    ownerId: owner.uid,
    inviteCode,
    status: initialStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (trimmedAddress) gymPayload.address = trimmedAddress;
  if (trimmedPhone) gymPayload.phone = trimmedPhone;
  if (trimmedDesc) gymPayload.description = trimmedDesc;
  if (trimmedImage) gymPayload.imageUrl = trimmedImage;

  const batch = writeBatch(db);
  batch.set(gymRef, gymPayload);
  batch.set(inviteRef, {
    inviteCode,
    gymId: gymRef.id,
    gymName: trimmedName,
    city: trimmedCity,
    ownerId: owner.uid,
    active: inviteActive,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(userRef, {
    gymId: gymRef.id,
    updatedAt: serverTimestamp(),
  });
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: owner.uid,
    actorRole: owner.role,
    action: 'gym.created',
    targetType: 'gym',
    targetId: gymRef.id,
    gymId: gymRef.id,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      id: gymRef.id,
      name: trimmedName,
      city: trimmedCity,
      ...(trimmedAddress ? { address: trimmedAddress } : {}),
      ...(trimmedPhone ? { phone: trimmedPhone } : {}),
      ...(trimmedDesc ? { description: trimmedDesc } : {}),
      ...(trimmedImage ? { imageUrl: trimmedImage } : {}),
      ownerId: owner.uid,
      inviteCode,
      status: initialStatus,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${GYMS_COLLECTION}/${gymRef.id}`);
  }
}

export async function updateGymDetails(
  gym: GymRecord,
  input: {
    name: string;
    city: string;
    address: string;
    phone: string;
    description?: string;
    imageUrl?: string;
  }
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gym.id}`;
  const trimmedName = input.name.trim();
  const trimmedCity = input.city.trim();
  const trimmedAddress = input.address.trim();
  const trimmedPhone = input.phone.trim();
  const trimmedDesc = (input.description ?? '').trim();
  const trimmedImage = (input.imageUrl ?? '').trim();

  const batch = writeBatch(db);
  batch.update(doc(db, GYMS_COLLECTION, gym.id), {
    name: trimmedName,
    city: trimmedCity,
    address: trimmedAddress,
    phone: trimmedPhone,
    description: trimmedDesc,
    imageUrl: trimmedImage,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, INVITES_COLLECTION, gym.inviteCode), {
    gymName: trimmedName,
    city: trimmedCity,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getGymById(gymId: string): Promise<GymRecord | null> {
  const path = `${GYMS_COLLECTION}/${gymId}`;
  try {
    const snap = await getDoc(doc(db, GYMS_COLLECTION, gymId));
    if (!snap.exists()) {
      return null;
    }
    return snap.data() as GymRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getOwnerGym(ownerId: string): Promise<GymRecord | null> {
  const path = GYMS_COLLECTION;
  try {
    const q = query(
      collection(db, GYMS_COLLECTION),
      where('ownerId', '==', ownerId),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      return null;
    }
    return snap.docs[0].data() as GymRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ----------------------------------------------------------------------
// Memberships (join requests, approvals, offline members, editing, removal)
// ----------------------------------------------------------------------
export async function listGymMemberships(gymId: string): Promise<GymMembershipRecord[]> {
  const path = `${GYMS_COLLECTION}/${gymId}/memberships`;
  try {
    const q = query(collection(db, GYMS_COLLECTION, gymId, 'memberships'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((entry) => entry.data() as GymMembershipRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addOfflineMemberToGym(
  actor: UserProfileRecord,
  gymId: string,
  input: { displayName: string; phone?: string; notes?: string }
): Promise<GymMembershipRecord> {
  const memberId = makeDocId('mem');
  const path = `${GYMS_COLLECTION}/${gymId}/memberships/${memberId}`;
  const displayName = input.displayName.trim();
  const phone = (input.phone ?? '').trim();
  const notes = (input.notes ?? '').trim();

  const payload: Record<string, unknown> = {
    userId: memberId,
    gymId,
    displayName,
    isOfflineMember: true,
    status: 'active',
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (phone) payload.phone = phone;
  if (notes) payload.notes = notes;

  const batch = writeBatch(db);
  batch.set(doc(db, GYMS_COLLECTION, gymId, 'memberships', memberId), payload);
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: actor.uid,
    actorRole: actor.role,
    action: 'membership.added_by_owner',
    targetType: 'membership',
    targetId: memberId,
    gymId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      userId: memberId,
      gymId,
      displayName,
      ...(phone ? { phone } : {}),
      ...(notes ? { notes } : {}),
      isOfflineMember: true,
      status: 'active',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMembershipDetails(
  gymId: string,
  memberUid: string,
  input: { displayName: string; phone?: string; notes?: string; status?: MembershipStatus },
  actor?: UserProfileRecord
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/memberships/${memberUid}`;
  const updatePayload: Record<string, unknown> = {
    displayName: input.displayName.trim(),
    phone: (input.phone ?? '').trim(),
    notes: (input.notes ?? '').trim(),
    updatedAt: serverTimestamp(),
  };
  if (input.status) {
    updatePayload.status = input.status;
  }

  try {
    if (actor) {
      const batch = writeBatch(db);
      batch.update(doc(db, GYMS_COLLECTION, gymId, 'memberships', memberUid), updatePayload);
      const auditRef = makeAuditRef();
      batch.set(auditRef, {
        id: auditRef.id,
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'membership.updated',
        targetType: 'membership',
        targetId: memberUid,
        gymId,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await updateDoc(doc(db, GYMS_COLLECTION, gymId, 'memberships', memberUid), updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMembershipStatus(
  actor: UserProfileRecord,
  gymId: string,
  memberUid: string,
  status: MembershipStatus
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/memberships/${memberUid}`;
  const batch = writeBatch(db);
  batch.update(doc(db, GYMS_COLLECTION, gymId, 'memberships', memberUid), {
    status,
    updatedAt: serverTimestamp(),
  });
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: actor.uid,
    actorRole: actor.role,
    action: `membership.${status}`,
    targetType: 'membership',
    targetId: memberUid,
    gymId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeGymMember(
  actor: UserProfileRecord,
  gymId: string,
  memberUid: string
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/memberships/${memberUid}`;
  const batch = writeBatch(db);
  batch.delete(doc(db, GYMS_COLLECTION, gymId, 'memberships', memberUid));
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: actor.uid,
    actorRole: actor.role,
    action: 'membership.removed',
    targetType: 'membership',
    targetId: memberUid,
    gymId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function lookupGymInvite(inviteCode: string): Promise<GymInviteRecord | null> {
  const normalized = inviteCode.trim().toUpperCase();
  const path = `${INVITES_COLLECTION}/${normalized}`;
  try {
    const snap = await getDoc(doc(db, INVITES_COLLECTION, normalized));
    if (!snap.exists()) {
      return null;
    }
    return snap.data() as GymInviteRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function joinGymByInvite(
  member: UserProfileRecord,
  invite: GymInviteRecord
): Promise<GymMembershipRecord> {
  const membershipRef = doc(db, GYMS_COLLECTION, invite.gymId, 'memberships', member.uid);
  const userRef = doc(db, USERS_COLLECTION, member.uid);
  const auditRef = makeAuditRef();

  const batch = writeBatch(db);
  batch.set(membershipRef, {
    userId: member.uid,
    gymId: invite.gymId,
    displayName: member.displayName,
    status: 'pending',
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(userRef, {
    gymId: invite.gymId,
    updatedAt: serverTimestamp(),
  });
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: member.uid,
    actorRole: member.role,
    action: 'membership.requested',
    targetType: 'membership',
    targetId: member.uid,
    gymId: invite.gymId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      userId: member.uid,
      gymId: invite.gymId,
      displayName: member.displayName,
      status: 'pending',
    };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `${GYMS_COLLECTION}/${invite.gymId}/memberships/${member.uid}`
    );
  }
}

export async function leaveGym(member: UserProfileRecord, gymId: string): Promise<void> {
  const membershipRef = doc(db, GYMS_COLLECTION, gymId, 'memberships', member.uid);
  const userRef = doc(db, USERS_COLLECTION, member.uid);
  const auditRef = makeAuditRef();

  const batch = writeBatch(db);
  batch.delete(membershipRef);
  batch.update(userRef, {
    gymId: null,
    updatedAt: serverTimestamp(),
  });
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: member.uid,
    actorRole: member.role,
    action: 'membership.left',
    targetType: 'membership',
    targetId: member.uid,
    gymId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `${GYMS_COLLECTION}/${gymId}/memberships/${member.uid}`
    );
  }
}

export async function getMemberMembership(
  gymId: string,
  memberUid: string
): Promise<GymMembershipRecord | null> {
  const path = `${GYMS_COLLECTION}/${gymId}/memberships/${memberUid}`;
  try {
    const snap = await getDoc(doc(db, GYMS_COLLECTION, gymId, 'memberships', memberUid));
    if (!snap.exists()) {
      return null;
    }
    return snap.data() as GymMembershipRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// ----------------------------------------------------------------------
// Member Subscriptions (isolated under /gyms/{gymId}/subscriptions)
// ----------------------------------------------------------------------
export async function listGymSubscriptions(
  gymId: string,
  memberId?: string
): Promise<GymSubscriptionRecord[]> {
  const path = `${GYMS_COLLECTION}/${gymId}/subscriptions`;
  try {
    const colRef = collection(db, GYMS_COLLECTION, gymId, 'subscriptions');
    const q = memberId
      ? query(colRef, where('memberId', '==', memberId), limit(50))
      : query(colRef, limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((entry) => entry.data() as GymSubscriptionRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createOrRenewGymSubscription(
  actor: UserProfileRecord,
  gymId: string,
  input: {
    memberId: string;
    memberName: string;
    planName: string;
    cycle: SubscriptionCycle;
    amount: number;
    currency: 'IQD' | 'USD';
    startDate: string;
    endDate: string;
    status?: SubscriptionStatus;
    note?: string;
    previousSubscriptionId?: string;
  }
): Promise<GymSubscriptionRecord> {
  const subId = makeDocId('sub');
  const path = `${GYMS_COLLECTION}/${gymId}/subscriptions/${subId}`;
  const status: SubscriptionStatus = input.status ?? 'active';
  const note = (input.note ?? '').trim().slice(0, 300);
  const isRenewal = Boolean(input.previousSubscriptionId);

  const subPayload: Record<string, unknown> = {
    id: subId,
    gymId,
    memberId: input.memberId,
    memberName: input.memberName.trim(),
    planName: input.planName.trim(),
    cycle: input.cycle,
    amount: Number(input.amount),
    currency: input.currency,
    startDate: input.startDate,
    endDate: input.endDate,
    status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (note) subPayload.note = note;
  if (input.previousSubscriptionId) {
    subPayload.previousSubscriptionId = input.previousSubscriptionId;
  }

  const batch = writeBatch(db);
  batch.set(doc(db, GYMS_COLLECTION, gymId, 'subscriptions', subId), subPayload);
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: actor.uid,
    actorRole: actor.role,
    action: isRenewal ? 'subscription.renewed' : 'subscription.created',
    targetType: 'subscription',
    targetId: subId,
    gymId,
    createdAt: serverTimestamp(),
  });

  if (input.memberId && !input.memberId.startsWith('mem_')) {
    const notifId = makeDocId('ntf');
    batch.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
      id: notifId,
      recipientUid: input.memberId,
      gymId,
      type: 'subscription_updated',
      titleAr: isRenewal ? 'تم تجديد اشتراكك' : 'تم تفعيل اشتراك جديد',
      titleEn: isRenewal ? 'Subscription renewed' : 'New subscription activated',
      bodyAr: `خطة "${input.planName.trim()}" فعّالة من ${input.startDate} حتى ${input.endDate}.`,
      bodyEn: `"${input.planName.trim()}" is active from ${input.startDate} to ${input.endDate}.`,
      read: false,
      relatedId: subId,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {
      id: subId,
      gymId,
      memberId: input.memberId,
      memberName: input.memberName.trim(),
      planName: input.planName.trim(),
      cycle: input.cycle,
      amount: Number(input.amount),
      currency: input.currency,
      startDate: input.startDate,
      endDate: input.endDate,
      status,
      ...(note ? { note } : {}),
      ...(input.previousSubscriptionId ? { previousSubscriptionId: input.previousSubscriptionId } : {}),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGymSubscriptionDetails(
  actor: UserProfileRecord,
  gymId: string,
  sub: GymSubscriptionRecord,
  input: {
    planName: string;
    cycle: SubscriptionCycle;
    amount: number;
    currency: 'IQD' | 'USD';
    startDate: string;
    endDate: string;
    note?: string;
  }
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/subscriptions/${sub.id}`;
  const note = (input.note ?? '').trim().slice(0, 300);
  const payload: Record<string, unknown> = {
    planName: input.planName.trim(),
    cycle: input.cycle,
    amount: Number(input.amount),
    currency: input.currency,
    startDate: input.startDate,
    endDate: input.endDate,
    note: note ? note : deleteField(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, GYMS_COLLECTION, gymId, 'subscriptions', sub.id), payload);
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: actor.uid,
    actorRole: actor.role,
    action: 'subscription.updated',
    targetType: 'subscription',
    targetId: sub.id,
    gymId,
    createdAt: serverTimestamp(),
  });
  if (sub.memberId && !sub.memberId.startsWith('mem_')) {
    const notifId = makeDocId('ntf');
    batch.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
      id: notifId,
      recipientUid: sub.memberId,
      gymId,
      type: 'subscription_updated',
      titleAr: 'تم تحديث بيانات اشتراكك',
      titleEn: 'Subscription updated',
      bodyAr: `خطة "${input.planName.trim()}" (${input.startDate} → ${input.endDate}).`,
      bodyEn: `Plan "${input.planName.trim()}" (${input.startDate} → ${input.endDate}).`,
      read: false,
      relatedId: sub.id,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function pauseGymSubscription(
  actor: UserProfileRecord,
  gymId: string,
  sub: GymSubscriptionRecord,
  todayKey: string
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/subscriptions/${sub.id}`;
  const patch = computePausePatch(sub, todayKey);
  const batch = writeBatch(db);
  batch.update(doc(db, GYMS_COLLECTION, gymId, 'subscriptions', sub.id), {
    status: patch.status,
    pausedAt: patch.pausedAt,
    pausedRemainingDays: patch.pausedRemainingDays,
    updatedAt: serverTimestamp(),
  });
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: actor.uid,
    actorRole: actor.role,
    action: 'subscription.paused',
    targetType: 'subscription',
    targetId: sub.id,
    gymId,
    createdAt: serverTimestamp(),
  });
  if (sub.memberId && !sub.memberId.startsWith('mem_')) {
    const notifId = makeDocId('ntf');
    batch.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
      id: notifId,
      recipientUid: sub.memberId,
      gymId,
      type: 'subscription_updated',
      titleAr: 'تم إيقاف اشتراكك مؤقتاً',
      titleEn: 'Subscription paused',
      bodyAr: `تم تجميد اشتراك "${sub.planName}" مع حفظ ${patch.pausedRemainingDays} يوم متبقٍ.`,
      bodyEn: `Your "${sub.planName}" subscription is paused with ${patch.pausedRemainingDays} day(s) preserved.`,
      read: false,
      relatedId: sub.id,
      createdAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resumeGymSubscription(
  actor: UserProfileRecord,
  gymId: string,
  sub: GymSubscriptionRecord,
  todayKey: string
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/subscriptions/${sub.id}`;
  const patch = computeResumePatch(sub, todayKey);
  const batch = writeBatch(db);
  batch.update(doc(db, GYMS_COLLECTION, gymId, 'subscriptions', sub.id), {
    status: patch.status,
    endDate: patch.endDate,
    pausedAt: deleteField(),
    pausedRemainingDays: deleteField(),
    updatedAt: serverTimestamp(),
  });
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: actor.uid,
    actorRole: actor.role,
    action: 'subscription.resumed',
    targetType: 'subscription',
    targetId: sub.id,
    gymId,
    createdAt: serverTimestamp(),
  });
  if (sub.memberId && !sub.memberId.startsWith('mem_')) {
    const notifId = makeDocId('ntf');
    batch.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
      id: notifId,
      recipientUid: sub.memberId,
      gymId,
      type: 'subscription_updated',
      titleAr: 'تم استئناف اشتراكك',
      titleEn: 'Subscription resumed',
      bodyAr: `اشتراك "${sub.planName}" عاد للعمل وينتهي بتاريخ ${patch.endDate}.`,
      bodyEn: `Your "${sub.planName}" subscription is active again until ${patch.endDate}.`,
      read: false,
      relatedId: sub.id,
      createdAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncMemberSubscriptionExpiryNotifications(params: {
  gymId: string;
  gymName: string;
  ownerUid: string;
  subscriptions: readonly GymSubscriptionRecord[];
  existingOwnerNotifIds: ReadonlySet<string>;
  todayKey: string;
}): Promise<string[]> {
  const pending = buildPendingExpiryNotifications({
    gymId: params.gymId,
    gymName: params.gymName,
    ownerUid: params.ownerUid,
    subscriptions: params.subscriptions,
    existingNotifIds: params.existingOwnerNotifIds,
    todayKey: params.todayKey,
  });
  if (pending.length === 0) return [];

  const createdIds: string[] = [];
  for (const item of pending) {
    try {
      const ref = doc(db, NOTIFICATIONS_COLLECTION, item.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        createdIds.push(item.id);
        continue;
      }
      await setDoc(ref, {
        id: item.id,
        recipientUid: item.recipientUid,
        gymId: item.gymId,
        type: item.type,
        titleAr: item.titleAr,
        titleEn: item.titleEn,
        bodyAr: item.bodyAr,
        bodyEn: item.bodyEn,
        read: false,
        relatedId: item.relatedId,
        createdAt: serverTimestamp(),
      });
      createdIds.push(item.id);
    } catch {
      // Non-fatal: notifications retry cleanly on next load without blocking dashboard.
    }
  }
  return createdIds;
}

export async function updateGymSubscriptionStatus(
  gymId: string,
  subId: string,
  status: SubscriptionStatus,
  endDate?: string,
  actor?: UserProfileRecord
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/subscriptions/${subId}`;
  const payload: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (endDate) payload.endDate = endDate;
  try {
    if (actor) {
      const batch = writeBatch(db);
      batch.update(doc(db, GYMS_COLLECTION, gymId, 'subscriptions', subId), payload);
      const auditRef = makeAuditRef();
      batch.set(auditRef, {
        id: auditRef.id,
        actorUid: actor.uid,
        actorRole: actor.role,
        action: `subscription.${status}`,
        targetType: 'subscription',
        targetId: subId,
        gymId,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await updateDoc(doc(db, GYMS_COLLECTION, gymId, 'subscriptions', subId), payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ----------------------------------------------------------------------
// Member Payments & Renewal Receipts (/gyms/{gymId}/payments)
// ----------------------------------------------------------------------
export async function listGymPayments(
  gymId: string,
  memberId?: string
): Promise<GymPaymentRecord[]> {
  const path = `${GYMS_COLLECTION}/${gymId}/payments`;
  try {
    const colRef = collection(db, GYMS_COLLECTION, gymId, 'payments');
    const q = memberId
      ? query(colRef, where('memberId', '==', memberId), limit(50))
      : query(colRef, limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((entry) => entry.data() as GymPaymentRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitGymPayment(
  actor: UserProfileRecord,
  gymId: string,
  input: {
    paymentId?: string;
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
    notifyOwnerUid?: string;
    status?: PaymentStatus;
  }
): Promise<GymPaymentRecord> {
  const paymentId = input.paymentId || makeDocId('pay');
  const path = `${GYMS_COLLECTION}/${gymId}/payments/${paymentId}`;
  const status: PaymentStatus =
    actor.role === 'member' ? 'pending' : (input.status ?? 'approved');
  const reference = (input.reference ?? '').trim();
  const note = (input.note ?? '').trim();
  const methodLabel = (input.methodLabel ?? '').trim();
  const receiptUrl = (input.receiptUrl ?? '').trim();
  const receiptStoragePath = (input.receiptStoragePath ?? '').trim();
  const receiptImageDataUrl = (input.receiptImageDataUrl ?? '').trim();
  const subscriptionId = (input.subscriptionId ?? '').trim();

  if (receiptImageDataUrl && !isSafeQrImageDataUrl(receiptImageDataUrl)) {
    throw new Error('INVALID_RECEIPT_IMAGE');
  }

  const payload: Record<string, unknown> = {
    id: paymentId,
    gymId,
    memberId: input.memberId,
    memberName: input.memberName.trim(),
    planName: input.planName.trim(),
    cycle: input.cycle,
    amount: Number(input.amount),
    currency: input.currency,
    method: input.method,
    status,
    submittedByUid: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (subscriptionId) payload.subscriptionId = subscriptionId;
  if (methodLabel) payload.methodLabel = methodLabel.slice(0, 80);
  if (reference) payload.reference = reference;
  if (note) payload.note = note;
  if (receiptUrl) payload.receiptUrl = receiptUrl;
  if (receiptStoragePath) payload.receiptStoragePath = receiptStoragePath;
  if (receiptImageDataUrl) payload.receiptImageDataUrl = receiptImageDataUrl;

  let ownerUid = (input.notifyOwnerUid ?? '').trim();
  if (actor.role === 'member' && !ownerUid) {
    try {
      const gymSnap = await getDoc(doc(db, GYMS_COLLECTION, gymId));
      if (gymSnap.exists()) {
        const gData = gymSnap.data() as Partial<GymRecord>;
        if (typeof gData.ownerId === 'string') ownerUid = gData.ownerId;
      }
    } catch {
      // Non-fatal: notification simply skipped if owner lookup fails.
    }
  }

  const batch = writeBatch(db);
  batch.set(doc(db, GYMS_COLLECTION, gymId, 'payments', paymentId), payload);
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: actor.uid,
    actorRole: actor.role,
    action: `payment.${status}`,
    targetType: 'payment',
    targetId: paymentId,
    gymId,
    createdAt: serverTimestamp(),
  });

  if (actor.role === 'member' && ownerUid && ownerUid !== actor.uid) {
    const isCash = isCashPaymentMethod(input.method);
    const notifId = makeDocId('ntf');
    batch.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
      id: notifId,
      recipientUid: ownerUid,
      gymId,
      type: 'payment_requested',
      titleAr: isCash ? 'طلب دفع نقدي جديد' : 'طلب دفع اشتراك جديد',
      titleEn: isCash ? 'New cash payment request' : 'New subscription payment request',
      bodyAr: `${input.memberName.trim()} أرسل ${isCash ? 'طلب دفع نقدي داخل الصالة' : 'إيصال تحويل'} لباقة ${input.planName.trim()} بقيمة ${Number(input.amount).toLocaleString()} ${input.currency}.`.slice(0, 300),
      bodyEn: `${input.memberName.trim()} submitted a ${isCash ? 'cash-at-gym request' : 'transfer receipt'} for ${input.planName.trim()} (${Number(input.amount).toLocaleString()} ${input.currency}).`.slice(0, 300),
      read: false,
      relatedId: paymentId,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {
      id: paymentId,
      gymId,
      memberId: input.memberId,
      memberName: input.memberName.trim(),
      ...(subscriptionId ? { subscriptionId } : {}),
      planName: input.planName.trim(),
      cycle: input.cycle,
      amount: Number(input.amount),
      currency: input.currency,
      method: input.method,
      ...(methodLabel ? { methodLabel } : {}),
      ...(reference ? { reference } : {}),
      ...(note ? { note } : {}),
      ...(receiptUrl ? { receiptUrl } : {}),
      ...(receiptStoragePath ? { receiptStoragePath } : {}),
      ...(receiptImageDataUrl ? { receiptImageDataUrl } : {}),
      status,
      submittedByUid: actor.uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function reviewGymPayment(
  actor: UserProfileRecord,
  gymId: string,
  payment: GymPaymentRecord,
  nextStatus: 'approved' | 'rejected',
  rejectionReason?: string,
  options?: { receiptVerified?: boolean }
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/payments/${payment.id}`;
  const paymentRef = doc(db, GYMS_COLLECTION, gymId, 'payments', payment.id);
  const cleanReason = (rejectionReason ?? '').trim().slice(0, 300);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(paymentRef);
      if (!snap.exists()) {
        throw new Error('NOT_FOUND');
      }
      const current = snap.data() as GymPaymentRecord;
      if (current.status !== 'pending') {
        throw new Error('ALREADY_REVIEWED');
      }

      const isCash = isCashPaymentMethod(current.method);
      const reviewerName = (actor.displayName ?? '').trim().slice(0, 80);

      // Read linked subscription before any writes if present so renewals chain cleanly.
      let linkedSub: GymSubscriptionRecord | null = null;
      if (nextStatus === 'approved' && current.subscriptionId) {
        const linkedSubRef = doc(
          db,
          GYMS_COLLECTION,
          gymId,
          'subscriptions',
          current.subscriptionId,
        );
        const linkedSubSnap = await tx.get(linkedSubRef);
        if (linkedSubSnap.exists()) {
          linkedSub = linkedSubSnap.data() as GymSubscriptionRecord;
        }
      }

      const updateFields: Record<string, unknown> = {
        status: nextStatus,
        reviewedByUid: actor.uid,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (reviewerName) {
        updateFields.reviewedByName = reviewerName;
      }
      if (nextStatus === 'approved' && typeof options?.receiptVerified === 'boolean') {
        updateFields.receiptVerified = options.receiptVerified;
      }
      if (nextStatus === 'rejected' && cleanReason) {
        updateFields.rejectionReason = cleanReason;
      }
      tx.update(paymentRef, updateFields);

      if (nextStatus === 'approved') {
        const todayKey = getTodayDateKey();
        const { startDate, endDate } = linkedSub
          ? computeNextRenewalDates(linkedSub, current.cycle, todayKey)
          : { startDate: todayKey, endDate: addCycleToDate(todayKey, current.cycle) };
        const subId = makeDocId('sub');
        tx.set(doc(db, GYMS_COLLECTION, gymId, 'subscriptions', subId), {
          id: subId,
          gymId,
          memberId: current.memberId,
          memberName: current.memberName,
          planName: current.planName,
          cycle: current.cycle,
          amount: current.amount,
          currency: current.currency,
          startDate,
          endDate,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Notify real member account (skip offline synthetic member IDs starting with mem_).
      if (current.submittedByUid && current.submittedByUid !== actor.uid) {
        const notifId = makeDocId('ntf');
        tx.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
          id: notifId,
          recipientUid: current.submittedByUid,
          type: nextStatus === 'approved' ? 'payment_approved' : 'payment_rejected',
          titleAr:
            nextStatus === 'approved'
              ? isCash
                ? 'تم تأكيد استلام المبلغ النقدي'
                : 'تمت الموافقة على دفعتك'
              : isCash
                ? 'تم رفض طلب الدفع النقدي'
                : 'تم رفض طلب الدفع',
          titleEn:
            nextStatus === 'approved'
              ? isCash
                ? 'Cash payment confirmed'
                : 'Payment approved'
              : isCash
                ? 'Cash payment request rejected'
                : 'Payment rejected',
          bodyAr:
            nextStatus === 'approved'
              ? isCash
                ? `تم تأكيد استلام المبلغ النقدي لباقة ${current.planName} وتفعيل اشتراكك.`
                : `تم تأكيد دفعتك لباقة ${current.planName} وتفعيل اشتراكك.`
              : cleanReason
                ? `تم رفض ${isCash ? 'طلب الدفع النقدي' : 'دفعة'} ${current.planName}. السبب: ${cleanReason}`
                : isCash
                  ? `تم رفض طلب الدفع النقدي لباقة ${current.planName}. يرجى مراجعة إدارة الصالة.`
                  : `تم رفض دفعة ${current.planName}. يرجى مراجعة الإيصال وإعادة المحاولة.`,
          bodyEn:
            nextStatus === 'approved'
              ? isCash
                ? `Your cash payment for ${current.planName} was confirmed and your subscription is now active.`
                : `Your payment for ${current.planName} has been confirmed and your subscription is now active.`
              : cleanReason
                ? `Your ${isCash ? 'cash payment request' : 'payment'} for ${current.planName} was rejected. Reason: ${cleanReason}`
                : isCash
                  ? `Your cash payment request for ${current.planName} was rejected. Please contact gym reception.`
                  : `Your payment for ${current.planName} was rejected. Please review your receipt and try again.`,
          read: false,
          relatedId: payment.id,
          createdAt: serverTimestamp(),
        });
      }

      const auditRef = makeAuditRef();
      tx.set(auditRef, {
        id: auditRef.id,
        actorUid: actor.uid,
        actorRole: actor.role,
        action: isCash ? `payment.cash_${nextStatus}` : `payment.${nextStatus}`,
        targetType: 'payment',
        targetId: payment.id,
        gymId,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (error.message === 'ALREADY_REVIEWED' || error.message === 'NOT_FOUND')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ----------------------------------------------------------------------
// Attendance (/gyms/{gymId}/attendance)
// ----------------------------------------------------------------------
export async function listGymAttendance(
  gymId: string,
  memberId?: string
): Promise<AttendanceRecord[]> {
  const path = `${GYMS_COLLECTION}/${gymId}/attendance`;
  try {
    const colRef = collection(db, GYMS_COLLECTION, gymId, 'attendance');
    const q = memberId
      ? query(colRef, where('memberId', '==', memberId), limit(60))
      : query(colRef, orderBy('createdAt', 'desc'), limit(80));
    const snap = await getDocs(q);
    return snap.docs.map((entry) => entry.data() as AttendanceRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function recordAttendanceEntry(
  actor: UserProfileRecord,
  gymId: string,
  input: { memberId: string; memberName: string; dateKey: string; checkInTime: string; note?: string }
): Promise<AttendanceRecord> {
  const entryId = makeDocId('att');
  const path = `${GYMS_COLLECTION}/${gymId}/attendance/${entryId}`;
  const note = (input.note ?? '').trim().slice(0, 200);

  const payload: Record<string, unknown> = {
    id: entryId,
    gymId,
    memberId: input.memberId,
    memberName: input.memberName.trim(),
    dateKey: input.dateKey,
    checkInTime: input.checkInTime,
    recordedByUid: actor.uid,
    createdAt: serverTimestamp(),
  };
  if (note) payload.note = note;

  const batch = writeBatch(db);
  batch.set(doc(db, GYMS_COLLECTION, gymId, 'attendance', entryId), payload);
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: actor.uid,
    actorRole: actor.role,
    action: 'attendance.checked_in',
    targetType: 'attendance',
    targetId: entryId,
    gymId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      id: entryId,
      gymId,
      memberId: input.memberId,
      memberName: input.memberName.trim(),
      dateKey: input.dateKey,
      checkInTime: input.checkInTime,
      recordedByUid: actor.uid,
      ...(note ? { note } : {}),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function recordAttendanceCheckOut(
  actor: UserProfileRecord,
  gymId: string,
  entryId: string,
  checkOutTime: string,
  note?: string
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/attendance/${entryId}`;
  const payload: Record<string, unknown> = { checkOutTime };
  if (typeof note === 'string') {
    payload.note = note.trim().slice(0, 200);
  }

  const batch = writeBatch(db);
  batch.update(doc(db, GYMS_COLLECTION, gymId, 'attendance', entryId), payload);
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: actor.uid,
    actorRole: actor.role,
    action: 'attendance.checked_out',
    targetType: 'attendance',
    targetId: entryId,
    gymId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAttendanceEntry(gymId: string, entryId: string): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/attendance/${entryId}`;
  try {
    await deleteDoc(doc(db, GYMS_COLLECTION, gymId, 'attendance', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ----------------------------------------------------------------------
// Classes & Training Schedule (/gyms/{gymId}/classes)
// ----------------------------------------------------------------------
export async function listGymClasses(gymId: string): Promise<GymClassRecord[]> {
  const path = `${GYMS_COLLECTION}/${gymId}/classes`;
  try {
    const q = query(collection(db, GYMS_COLLECTION, gymId, 'classes'), limit(80));
    const snap = await getDocs(q);
    return snap.docs.map((entry) => entry.data() as GymClassRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createGymClass(
  gymId: string,
  input: {
    title: string;
    coach: string;
    dayOfWeek: ClassDayOfWeek;
    sessionDate?: string;
    startTime: string;
    endTime: string;
    capacity: number;
    note?: string;
  },
  actor?: UserProfileRecord
): Promise<GymClassRecord> {
  const classId = makeDocId('cls');
  const path = `${GYMS_COLLECTION}/${gymId}/classes/${classId}`;
  const note = (input.note ?? '').trim().slice(0, 300);
  const sessionDate = (input.sessionDate ?? '').trim();

  const payload: Record<string, unknown> = {
    id: classId,
    gymId,
    title: input.title.trim(),
    coach: input.coach.trim(),
    dayOfWeek: input.dayOfWeek,
    startTime: input.startTime,
    endTime: input.endTime,
    capacity: Math.round(Number(input.capacity)),
    enrolledCount: 0,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (sessionDate) payload.sessionDate = sessionDate;
  if (note) payload.note = note;

  try {
    if (actor) {
      const batch = writeBatch(db);
      batch.set(doc(db, GYMS_COLLECTION, gymId, 'classes', classId), payload);
      const auditRef = makeAuditRef();
      batch.set(auditRef, {
        id: auditRef.id,
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'class.created',
        targetType: 'class',
        targetId: classId,
        gymId,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await setDoc(doc(db, GYMS_COLLECTION, gymId, 'classes', classId), payload);
    }
    return {
      id: classId,
      gymId,
      title: input.title.trim(),
      coach: input.coach.trim(),
      dayOfWeek: input.dayOfWeek,
      ...(sessionDate ? { sessionDate } : {}),
      startTime: input.startTime,
      endTime: input.endTime,
      capacity: Math.round(Number(input.capacity)),
      enrolledCount: 0,
      ...(note ? { note } : {}),
      active: true,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGymClass(
  actor: UserProfileRecord,
  gymId: string,
  classId: string,
  input: {
    title: string;
    coach: string;
    dayOfWeek: ClassDayOfWeek;
    sessionDate?: string;
    startTime: string;
    endTime: string;
    capacity: number;
    note?: string;
    active?: boolean;
  }
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/classes/${classId}`;
  const note = (input.note ?? '').trim().slice(0, 300);
  const sessionDate = (input.sessionDate ?? '').trim();

  const payload: Record<string, unknown> = {
    title: input.title.trim(),
    coach: input.coach.trim(),
    dayOfWeek: input.dayOfWeek,
    sessionDate: sessionDate ? sessionDate : deleteField(),
    startTime: input.startTime,
    endTime: input.endTime,
    capacity: Math.round(Number(input.capacity)),
    note: note ? note : deleteField(),
    updatedAt: serverTimestamp(),
  };
  if (typeof input.active === 'boolean') {
    payload.active = input.active;
  }

  const batch = writeBatch(db);
  batch.update(doc(db, GYMS_COLLECTION, gymId, 'classes', classId), payload);
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: actor.uid,
    actorRole: actor.role,
    action: 'class.updated',
    targetType: 'class',
    targetId: classId,
    gymId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleGymClassActive(
  gymId: string,
  classId: string,
  active: boolean,
  actor?: UserProfileRecord
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/classes/${classId}`;
  try {
    if (actor) {
      const batch = writeBatch(db);
      batch.update(doc(db, GYMS_COLLECTION, gymId, 'classes', classId), {
        active,
        updatedAt: serverTimestamp(),
      });
      const auditRef = makeAuditRef();
      batch.set(auditRef, {
        id: auditRef.id,
        actorUid: actor.uid,
        actorRole: actor.role,
        action: active ? 'class.reactivated' : 'class.cancelled',
        targetType: 'class',
        targetId: classId,
        gymId,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await updateDoc(doc(db, GYMS_COLLECTION, gymId, 'classes', classId), {
        active,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGymClass(
  gymId: string,
  classId: string,
  actor?: UserProfileRecord
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/classes/${classId}`;
  try {
    if (actor) {
      const batch = writeBatch(db);
      batch.delete(doc(db, GYMS_COLLECTION, gymId, 'classes', classId));
      const auditRef = makeAuditRef();
      batch.set(auditRef, {
        id: auditRef.id,
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'class.deleted',
        targetType: 'class',
        targetId: classId,
        gymId,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await deleteDoc(doc(db, GYMS_COLLECTION, gymId, 'classes', classId));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ----------------------------------------------------------------------
// Class Enrollments (/gyms/{gymId}/classes/{classId}/enrollments/{uid})
// ----------------------------------------------------------------------
export async function listClassEnrollments(
  gymId: string,
  classId: string
): Promise<GymClassEnrollmentRecord[]> {
  const path = `${GYMS_COLLECTION}/${gymId}/classes/${classId}/enrollments`;
  try {
    const q = query(collection(db, GYMS_COLLECTION, gymId, 'classes', classId, 'enrollments'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((entry) => entry.data() as GymClassEnrollmentRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getMyClassEnrollmentIds(
  gymId: string,
  memberUid: string,
  classIds: readonly string[]
): Promise<string[]> {
  const results = await Promise.all(
    classIds.map(async (classId) => {
      try {
        const snap = await getDoc(
          doc(db, GYMS_COLLECTION, gymId, 'classes', classId, 'enrollments', memberUid)
        );
        return snap.exists() ? classId : null;
      } catch {
        return null;
      }
    })
  );
  return results.filter((id): id is string => id !== null);
}

export async function enrollMemberInClass(
  actor: UserProfileRecord,
  gymId: string,
  classId: string,
  memberUid: string,
  memberName: string
): Promise<number> {
  const classRef = doc(db, GYMS_COLLECTION, gymId, 'classes', classId);
  const enrollRef = doc(db, GYMS_COLLECTION, gymId, 'classes', classId, 'enrollments', memberUid);
  const path = `${GYMS_COLLECTION}/${gymId}/classes/${classId}/enrollments/${memberUid}`;

  try {
    return await runTransaction(db, async (tx) => {
      const [clsSnap, enrollSnap] = await Promise.all([tx.get(classRef), tx.get(enrollRef)]);
      if (!clsSnap.exists()) {
        throw new Error('CLASS_NOT_FOUND');
      }
      if (enrollSnap.exists()) {
        throw new Error('ALREADY_ENROLLED');
      }
      const cls = clsSnap.data() as GymClassRecord;
      if (!cls.active) {
        throw new Error('CLASS_INACTIVE');
      }
      const currentCount = typeof cls.enrolledCount === 'number' ? cls.enrolledCount : 0;
      if (currentCount >= cls.capacity) {
        throw new Error('CLASS_FULL');
      }
      const nextCount = currentCount + 1;

      tx.set(enrollRef, {
        memberId: memberUid,
        gymId,
        classId,
        memberName: memberName.trim().slice(0, 80),
        createdAt: serverTimestamp(),
      });
      tx.update(classRef, {
        enrolledCount: nextCount,
        updatedAt: serverTimestamp(),
      });
      const auditRef = makeAuditRef();
      tx.set(auditRef, {
        id: auditRef.id,
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'class_enrollment.created',
        targetType: 'class_enrollment',
        targetId: classId,
        gymId,
        createdAt: serverTimestamp(),
      });
      if (actor.role === 'member' && actor.uid === memberUid) {
        const notifId = makeDocId('ntf');
        tx.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
          id: notifId,
          recipientUid: actor.uid,
          type: 'class_enrolled',
          titleAr: 'تم تأكيد تسجيلك في الحصة',
          titleEn: 'Class enrollment confirmed',
          bodyAr: `تم حجز مقعدك في حصة "${cls.title}" (${cls.startTime} – ${cls.endTime}).`.slice(0, 300),
          bodyEn: `Your seat in "${cls.title}" (${cls.startTime} – ${cls.endTime}) is confirmed.`.slice(0, 300),
          read: false,
          relatedId: classId,
          createdAt: serverTimestamp(),
        });
      }
      return nextCount;
    });
  } catch (error) {
    if (
      error instanceof Error &&
      ['CLASS_NOT_FOUND', 'ALREADY_ENROLLED', 'CLASS_INACTIVE', 'CLASS_FULL'].includes(error.message)
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function cancelMemberClassEnrollment(
  actor: UserProfileRecord,
  gymId: string,
  classId: string,
  memberUid: string
): Promise<number> {
  const classRef = doc(db, GYMS_COLLECTION, gymId, 'classes', classId);
  const enrollRef = doc(db, GYMS_COLLECTION, gymId, 'classes', classId, 'enrollments', memberUid);
  const path = `${GYMS_COLLECTION}/${gymId}/classes/${classId}/enrollments/${memberUid}`;

  try {
    return await runTransaction(db, async (tx) => {
      const [clsSnap, enrollSnap] = await Promise.all([tx.get(classRef), tx.get(enrollRef)]);
      if (!clsSnap.exists()) {
        throw new Error('CLASS_NOT_FOUND');
      }
      if (!enrollSnap.exists()) {
        throw new Error('NOT_ENROLLED');
      }
      const cls = clsSnap.data() as GymClassRecord;
      const currentCount = typeof cls.enrolledCount === 'number' ? cls.enrolledCount : 0;
      const nextCount = Math.max(0, currentCount - 1);

      tx.delete(enrollRef);
      tx.update(classRef, {
        enrolledCount: nextCount,
        updatedAt: serverTimestamp(),
      });
      const auditRef = makeAuditRef();
      tx.set(auditRef, {
        id: auditRef.id,
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'class_enrollment.cancelled',
        targetType: 'class_enrollment',
        targetId: classId,
        gymId,
        createdAt: serverTimestamp(),
      });
      if (actor.role === 'member' && actor.uid === memberUid) {
        const notifId = makeDocId('ntf');
        tx.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
          id: notifId,
          recipientUid: actor.uid,
          type: 'class_cancelled',
          titleAr: 'تم إلغاء حجز الحصة',
          titleEn: 'Class booking cancelled',
          bodyAr: `تم إلغاء تسجيلك في حصة "${cls.title}".`.slice(0, 300),
          bodyEn: `Your enrollment in "${cls.title}" was cancelled.`.slice(0, 300),
          read: false,
          relatedId: classId,
          createdAt: serverTimestamp(),
        });
      }
      return nextCount;
    });
  } catch (error) {
    if (error instanceof Error && ['CLASS_NOT_FOUND', 'NOT_ENROLLED'].includes(error.message)) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ----------------------------------------------------------------------
// Operational Expenses (/gyms/{gymId}/expenses) — Owner & Super Admin only
// ----------------------------------------------------------------------
export async function listGymExpenses(gymId: string): Promise<GymExpenseRecord[]> {
  const path = `${GYMS_COLLECTION}/${gymId}/expenses`;
  try {
    const q = query(collection(db, GYMS_COLLECTION, gymId, 'expenses'), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((entry) => entry.data() as GymExpenseRecord)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createGymExpense(
  actor: UserProfileRecord,
  gymId: string,
  input: {
    title: string;
    category: GymExpenseCategory;
    amount: number;
    currency: 'IQD' | 'USD';
    dateKey: string;
    note?: string;
  }
): Promise<GymExpenseRecord> {
  const expenseId = makeDocId('exp');
  const path = `${GYMS_COLLECTION}/${gymId}/expenses/${expenseId}`;
  const note = (input.note ?? '').trim().slice(0, 300);

  const payload: Record<string, unknown> = {
    id: expenseId,
    gymId,
    title: input.title.trim().slice(0, 100),
    category: input.category,
    amount: Number(input.amount),
    currency: input.currency,
    dateKey: input.dateKey,
    recordedByUid: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (note) payload.note = note;

  const batch = writeBatch(db);
  batch.set(doc(db, GYMS_COLLECTION, gymId, 'expenses', expenseId), payload);
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: actor.uid,
    actorRole: actor.role,
    action: 'expense.created',
    targetType: 'expense',
    targetId: expenseId,
    gymId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      id: expenseId,
      gymId,
      title: input.title.trim().slice(0, 100),
      category: input.category,
      amount: Number(input.amount),
      currency: input.currency,
      dateKey: input.dateKey,
      ...(note ? { note } : {}),
      recordedByUid: actor.uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteGymExpense(
  actor: UserProfileRecord,
  gymId: string,
  expenseId: string
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/expenses/${expenseId}`;
  const batch = writeBatch(db);
  batch.delete(doc(db, GYMS_COLLECTION, gymId, 'expenses', expenseId));
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: actor.uid,
    actorRole: actor.role,
    action: 'expense.deleted',
    targetType: 'expense',
    targetId: expenseId,
    gymId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ----------------------------------------------------------------------
// Platform Config (Qi Card / Zain Cash / QR / Cash), Subscriptions & Payments
// ----------------------------------------------------------------------
export async function getPlatformPaymentConfig(): Promise<PlatformPaymentConfig | null> {
  const path = `${PLATFORM_CONFIG_COLLECTION}/payments`;
  try {
    const snap = await getDoc(doc(db, PLATFORM_CONFIG_COLLECTION, 'payments'));
    if (!snap.exists()) {
      return null;
    }
    return snap.data() as PlatformPaymentConfig;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePlatformPaymentConfig(
  adminUid: string,
  input: Omit<PlatformPaymentConfig, 'id' | 'updatedAt'>,
  existing?: PlatformPaymentConfig | null
): Promise<void> {
  const path = `${PLATFORM_CONFIG_COLLECTION}/payments`;
  const methods = Array.isArray(input.methods) ? input.methods : existing?.methods ?? [];
  const legacy =
    methods.length > 0
      ? buildLegacyFieldsFromMethods(methods, existing)
      : {
          qiCardLabel: (input.qiCardLabel ?? existing?.qiCardLabel ?? '').trim(),
          qiCardNumber: (input.qiCardNumber ?? existing?.qiCardNumber ?? '').trim(),
          zainCashLabel: (input.zainCashLabel ?? existing?.zainCashLabel ?? '').trim(),
          zainCashNumber: (input.zainCashNumber ?? existing?.zainCashNumber ?? '').trim(),
          qrLabel: (input.qrLabel ?? existing?.qrLabel ?? '').trim(),
          qrValue: (input.qrValue ?? existing?.qrValue ?? '').trim(),
          cashInstructions: (input.cashInstructions ?? existing?.cashInstructions ?? '').trim(),
        };

  const payload: Record<string, unknown> = {
    id: 'payments',
    qiCardLabel: (legacy.qiCardLabel ?? '').trim().slice(0, 80),
    qiCardNumber: (legacy.qiCardNumber ?? '').trim().slice(0, 60),
    zainCashLabel: (legacy.zainCashLabel ?? '').trim().slice(0, 80),
    zainCashNumber: (legacy.zainCashNumber ?? '').trim().slice(0, 60),
    qrLabel: (legacy.qrLabel ?? '').trim().slice(0, 80),
    qrValue: (legacy.qrValue ?? '').trim().slice(0, 1200),
    cashInstructions: (legacy.cashInstructions ?? '').trim().slice(0, 300),
    updatedAt: serverTimestamp(),
  };

  if (methods.length > 0) {
    const normalizedMethods = methods.map((m, idx) => {
      const rawQr = (m.qrImageUrl ?? '').trim();
      const safeQr = isSafeQrImageSrc(rawQr) ? rawQr : '';
      return {
        id: m.id,
        type: m.type,
        nameAr: (m.nameAr ?? '').trim().slice(0, 80),
        nameEn: (m.nameEn ?? '').trim().slice(0, 80),
        beneficiaryName: (m.beneficiaryName ?? '').trim().slice(0, 100),
        accountNumber: (m.accountNumber ?? '').trim().slice(0, 80),
        enableNumber: Boolean(m.enableNumber),
        enableQr: Boolean(m.enableQr),
        qrImageUrl: safeQr,
        qrStoragePath: (m.qrStoragePath ?? '').trim().slice(0, 240),
        instructions: (m.instructions ?? '').trim().slice(0, 400),
        enabled: Boolean(m.enabled),
        visible: Boolean(m.visible),
        isPrimary: Boolean(m.isPrimary),
        sortOrder: idx,
      };
    });
    if (estimateMethodsPayloadBytes(normalizedMethods) > MAX_TOTAL_METHODS_PAYLOAD_BYTES) {
      throw new Error('budget_exceeded');
    }
    payload.methods = normalizedMethods;
  }

  const batch = writeBatch(db);
  batch.set(doc(db, PLATFORM_CONFIG_COLLECTION, 'payments'), payload);
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: adminUid,
    actorRole: 'super_admin',
    action: 'platform_config.updated',
    targetType: 'platform_config',
    targetId: 'payments',
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getGymPlatformSubscription(
  gymId: string
): Promise<PlatformSubscriptionRecord | null> {
  const path = `${PLATFORM_SUBSCRIPTIONS_COLLECTION}/${gymId}`;
  try {
    const snap = await getDoc(doc(db, PLATFORM_SUBSCRIPTIONS_COLLECTION, gymId));
    if (!snap.exists()) return null;
    return snap.data() as PlatformSubscriptionRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listPlatformSubscriptionsForAdmin(): Promise<PlatformSubscriptionRecord[]> {
  try {
    const q = query(collection(db, PLATFORM_SUBSCRIPTIONS_COLLECTION), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((entry) => entry.data() as PlatformSubscriptionRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, PLATFORM_SUBSCRIPTIONS_COLLECTION);
  }
}

export async function upsertPlatformSubscriptionByAdmin(
  adminUid: string,
  input: Omit<PlatformSubscriptionRecord, 'updatedAt'>
): Promise<{ reactivatedGym: boolean }> {
  const path = `${PLATFORM_SUBSCRIPTIONS_COLLECTION}/${input.gymId}`;
  const subRef = doc(db, PLATFORM_SUBSCRIPTIONS_COLLECTION, input.gymId);
  const gymRef = doc(db, GYMS_COLLECTION, input.gymId);
  let reactivatedGym = false;

  try {
    await runTransaction(db, async (tx) => {
      const gymSnap = await tx.get(gymRef);
      const gymData = gymSnap.exists() ? (gymSnap.data() as GymRecord) : null;
      const shouldReactivate =
        input.status === 'active' && shouldAutoReactivateGymOnSubscriptionApproval(gymData);
      const inviteRef =
        shouldReactivate && gymData?.inviteCode
          ? doc(db, INVITES_COLLECTION, gymData.inviteCode)
          : null;
      const inviteSnap = inviteRef ? await tx.get(inviteRef) : null;

      tx.set(subRef, {
        ...input,
        updatedAt: serverTimestamp(),
      });

      if (shouldReactivate && gymData) {
        tx.update(gymRef, {
          status: 'active',
          suspensionSource: deleteField(),
          suspensionReason: deleteField(),
          updatedAt: serverTimestamp(),
        });
        if (inviteRef && inviteSnap?.exists()) {
          tx.update(inviteRef, {
            active: true,
            updatedAt: serverTimestamp(),
          });
        }
        const reactivateAuditRef = makeAuditRef();
        tx.set(reactivateAuditRef, {
          id: reactivateAuditRef.id,
          actorUid: adminUid,
          actorRole: 'super_admin',
          action: 'gym.reactivated_by_subscription',
          targetType: 'gym',
          targetId: input.gymId,
          gymId: input.gymId,
          createdAt: serverTimestamp(),
        });
        reactivatedGym = true;
      }

      const auditRef = makeAuditRef();
      tx.set(auditRef, {
        id: auditRef.id,
        actorUid: adminUid,
        actorRole: 'super_admin',
        action: 'platform_subscription.updated',
        targetType: 'platform_subscription',
        targetId: input.gymId,
        gymId: input.gymId,
        createdAt: serverTimestamp(),
      });
    });
    return { reactivatedGym };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listPlatformPayments(ownerId?: string): Promise<PlatformPaymentRecord[]> {
  try {
    const colRef = collection(db, PLATFORM_PAYMENTS_COLLECTION);
    const q = ownerId
      ? query(colRef, where('ownerId', '==', ownerId), limit(50))
      : query(colRef, limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((entry) => entry.data() as PlatformPaymentRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, PLATFORM_PAYMENTS_COLLECTION);
  }
}

export async function submitPlatformPaymentForGym(
  gym: GymRecord,
  input: {
    paymentId?: string;
    requesterName?: string;
    requesterRole?: UserProfileRecord['role'];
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
  }
): Promise<PlatformPaymentRecord> {
  const paymentId = input.paymentId || makeDocId('ppay');
  const path = `${PLATFORM_PAYMENTS_COLLECTION}/${paymentId}`;
  const reference = (input.reference ?? '').trim();
  const note = (input.note ?? '').trim();
  const methodLabel = (input.methodLabel ?? '').trim();
  const receiptUrl = (input.receiptUrl ?? '').trim();
  const receiptStoragePath = (input.receiptStoragePath ?? '').trim();
  const receiptImageDataUrl = (input.receiptImageDataUrl ?? '').trim();
  const requesterName = (input.requesterName ?? '').trim();

  const payload: Record<string, unknown> = {
    id: paymentId,
    gymId: gym.id,
    gymName: gym.name,
    ownerId: gym.ownerId,
    planCycle: input.planCycle,
    amount: Number(input.amount),
    currency: input.currency,
    method: input.method,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (requesterName) payload.requesterName = requesterName.slice(0, 80);
  if (input.requesterRole) payload.requesterRole = input.requesterRole;
  if (methodLabel) payload.methodLabel = methodLabel.slice(0, 80);
  if (reference) payload.reference = reference;
  if (note) payload.note = note;
  if (receiptUrl) payload.receiptUrl = receiptUrl;
  if (receiptStoragePath) payload.receiptStoragePath = receiptStoragePath;
  if (receiptImageDataUrl) payload.receiptImageDataUrl = receiptImageDataUrl;

  try {
    await setDoc(doc(db, PLATFORM_PAYMENTS_COLLECTION, paymentId), payload);
    return {
      id: paymentId,
      gymId: gym.id,
      gymName: gym.name,
      ownerId: gym.ownerId,
      ...(requesterName ? { requesterName } : {}),
      ...(input.requesterRole ? { requesterRole: input.requesterRole } : {}),
      planCycle: input.planCycle,
      amount: Number(input.amount),
      currency: input.currency,
      method: input.method,
      ...(methodLabel ? { methodLabel } : {}),
      ...(reference ? { reference } : {}),
      ...(note ? { note } : {}),
      ...(receiptUrl ? { receiptUrl } : {}),
      ...(receiptStoragePath ? { receiptStoragePath } : {}),
      ...(receiptImageDataUrl ? { receiptImageDataUrl } : {}),
      status: 'pending',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function reviewPlatformPaymentByAdmin(
  adminUid: string,
  payment: PlatformPaymentRecord,
  nextStatus: 'approved' | 'rejected',
  rejectionReason?: string
): Promise<{
  reactivatedGym: boolean;
  remainsAdminSuspended: boolean;
  needsLegacyReview: boolean;
}> {
  const path = `${PLATFORM_PAYMENTS_COLLECTION}/${payment.id}`;
  const paymentRef = doc(db, PLATFORM_PAYMENTS_COLLECTION, payment.id);
  const cleanReason = (rejectionReason ?? '').trim().slice(0, 300);
  let reactivatedGym = false;
  let remainsAdminSuspended = false;
  let needsLegacyReview = false;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(paymentRef);
      if (!snap.exists()) {
        throw new Error('NOT_FOUND');
      }
      const current = snap.data() as PlatformPaymentRecord;
      if (current.status !== 'pending') {
        throw new Error('ALREADY_REVIEWED');
      }

      // Read gym & invite docs BEFORE any transaction writes (Firestore requirement).
      const gymRef = doc(db, GYMS_COLLECTION, current.gymId);
      const gymSnap = nextStatus === 'approved' ? await tx.get(gymRef) : null;
      const gymData = gymSnap?.exists() ? (gymSnap.data() as GymRecord) : null;
      const suspensionKind = getEffectiveGymSuspensionSource(gymData);
      const shouldReactivate =
        nextStatus === 'approved' && shouldAutoReactivateGymOnSubscriptionApproval(gymData);
      const inviteRef =
        shouldReactivate && gymData?.inviteCode
          ? doc(db, INVITES_COLLECTION, gymData.inviteCode)
          : null;
      const inviteSnap = inviteRef ? await tx.get(inviteRef) : null;

      if (nextStatus === 'approved' && suspensionKind === 'admin') {
        remainsAdminSuspended = true;
      } else if (nextStatus === 'approved' && suspensionKind === 'unspecified') {
        needsLegacyReview = true;
      }

      const updateFields: Record<string, unknown> = {
        status: nextStatus,
        reviewedByUid: adminUid,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (nextStatus === 'rejected' && cleanReason) {
        updateFields.rejectionReason = cleanReason;
      }
      tx.update(paymentRef, updateFields);

      if (nextStatus === 'approved') {
        const startDate = getTodayDateKey();
        const endDate = addCycleToDate(startDate, current.planCycle);
        tx.set(doc(db, PLATFORM_SUBSCRIPTIONS_COLLECTION, current.gymId), {
          gymId: current.gymId,
          gymName: current.gymName,
          ownerId: current.ownerId,
          planCycle: current.planCycle,
          amount: current.amount,
          currency: current.currency,
          startDate,
          endDate,
          status: 'active',
          updatedAt: serverTimestamp(),
        });

        if (shouldReactivate && gymData) {
          tx.update(gymRef, {
            status: 'active',
            suspensionSource: deleteField(),
            suspensionReason: deleteField(),
            updatedAt: serverTimestamp(),
          });
          if (inviteRef && inviteSnap?.exists()) {
            tx.update(inviteRef, {
              active: true,
              updatedAt: serverTimestamp(),
            });
          }
          const reactivateAuditRef = makeAuditRef();
          tx.set(reactivateAuditRef, {
            id: reactivateAuditRef.id,
            actorUid: adminUid,
            actorRole: 'super_admin',
            action: 'gym.reactivated_by_subscription',
            targetType: 'gym',
            targetId: current.gymId,
            gymId: current.gymId,
            createdAt: serverTimestamp(),
          });
          reactivatedGym = true;
        }
      }

      const cycleAr = current.planCycle === 'yearly' ? 'سنوي' : 'شهري';
      const approvedBodyAr = reactivatedGym
        ? `تم تأكيد الدفعة الخاصة بصالة ${current.gymName} وتفعيل الاشتراك (${cycleAr}) وإعادة تفعيل الصالة تلقائياً.`
        : remainsAdminSuspended
          ? `تم تأكيد الدفعة الخاصة بصالة ${current.gymName} وتفعيل الاشتراك (${cycleAr}). ملاحظة: الصالة لا تزال موقوفة إدارياً بقرار مستقل من المنصة.`
          : needsLegacyReview
            ? `تم تأكيد الدفعة الخاصة بصالة ${current.gymName} وتفعيل الاشتراك (${cycleAr}). الصالة حالياً بانتظار مراجعة إعادة التفعيل من إدارة المنصة.`
            : `تم تأكيد الدفعة الخاصة بصالة ${current.gymName} وتفعيل الاشتراك (${cycleAr}).`;
      const approvedBodyEn = reactivatedGym
        ? `Payment for ${current.gymName} was confirmed, the ${current.planCycle} subscription is now active, and the gym was automatically reactivated.`
        : remainsAdminSuspended
          ? `Payment for ${current.gymName} was confirmed and the ${current.planCycle} subscription is active. Note: an independent administrative suspension remains in effect.`
          : needsLegacyReview
            ? `Payment for ${current.gymName} was confirmed and the ${current.planCycle} subscription is active. The gym is awaiting reactivation review by platform administration.`
            : `Payment for ${current.gymName} was confirmed and the ${current.planCycle} subscription is now active.`;

      const notifId = makeDocId('ntf');
      tx.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
        id: notifId,
        recipientUid: current.ownerId,
        type: nextStatus === 'approved' ? 'payment_approved' : 'payment_rejected',
        titleAr:
          nextStatus === 'approved'
            ? 'تم قبول دفعة اشتراك المنصة'
            : 'تم رفض دفعة اشتراك المنصة',
        titleEn:
          nextStatus === 'approved'
            ? 'Platform subscription payment approved'
            : 'Platform subscription payment rejected',
        bodyAr:
          nextStatus === 'approved'
            ? approvedBodyAr
            : cleanReason
              ? `تم رفض دفعة صالة ${current.gymName}. السبب: ${cleanReason}`
              : `تم رفض دفعة صالة ${current.gymName}. يرجى مراجعة الإيصال وإعادة الإرسال.`,
        bodyEn:
          nextStatus === 'approved'
            ? approvedBodyEn
            : cleanReason
              ? `Payment for ${current.gymName} was rejected. Reason: ${cleanReason}`
              : `Payment for ${current.gymName} was rejected. Please review the receipt and resubmit.`,
        read: false,
        relatedId: payment.id,
        createdAt: serverTimestamp(),
      });

      const auditRef = makeAuditRef();
      tx.set(auditRef, {
        id: auditRef.id,
        actorUid: adminUid,
        actorRole: 'super_admin',
        action: `platform_payment.${nextStatus}`,
        targetType: 'platform_payment',
        targetId: payment.id,
        gymId: current.gymId,
        createdAt: serverTimestamp(),
      });
    });
    return { reactivatedGym, remainsAdminSuspended, needsLegacyReview };
  } catch (error) {
    if (error instanceof Error && (error.message === 'ALREADY_REVIEWED' || error.message === 'NOT_FOUND')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ----------------------------------------------------------------------
// Real-time Firestore subscriptions for Owner Dashboard live sync
// ----------------------------------------------------------------------
export function subscribeToGymById(
  gymId: string,
  onData: (gym: GymRecord | null) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const path = `${GYMS_COLLECTION}/${gymId}`;
  return onSnapshot(
    doc(db, GYMS_COLLECTION, gymId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as GymRecord) : null);
    },
    (error) => {
      console.warn(`[VIGORA:sync] Failed listening to ${path}`, error);
      onError?.(error);
    }
  );
}

export function subscribeToPlatformSubscription(
  gymId: string,
  onData: (sub: PlatformSubscriptionRecord | null) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const path = `${PLATFORM_SUBSCRIPTIONS_COLLECTION}/${gymId}`;
  return onSnapshot(
    doc(db, PLATFORM_SUBSCRIPTIONS_COLLECTION, gymId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as PlatformSubscriptionRecord) : null);
    },
    (error) => {
      console.warn(`[VIGORA:sync] Failed listening to ${path}`, error);
      onError?.(error);
    }
  );
}

export function subscribeToOwnerPlatformPayments(
  ownerId: string,
  onData: (payments: PlatformPaymentRecord[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, PLATFORM_PAYMENTS_COLLECTION),
    where('ownerId', '==', ownerId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((entry) => entry.data() as PlatformPaymentRecord));
    },
    (error) => {
      console.warn(`[VIGORA:sync] Failed listening to ${PLATFORM_PAYMENTS_COLLECTION}`, error);
      onError?.(error);
    }
  );
}

export function subscribeToUserNotifications(
  recipientUid: string,
  onData: (notifications: NotificationRecord[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, NOTIFICATIONS_COLLECTION),
    where('recipientUid', '==', recipientUid),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((entry) => entry.data() as NotificationRecord));
    },
    (error) => {
      console.warn(`[VIGORA:sync] Failed listening to ${NOTIFICATIONS_COLLECTION}`, error);
      onError?.(error);
    }
  );
}

// ----------------------------------------------------------------------
// Private per-user notifications
// ----------------------------------------------------------------------
export async function listNotificationsForUser(recipientUid: string): Promise<NotificationRecord[]> {
  try {
    const q = query(
      collection(db, NOTIFICATIONS_COLLECTION),
      where('recipientUid', '==', recipientUid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((entry) => entry.data() as NotificationRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, NOTIFICATIONS_COLLECTION);
  }
}

export async function markNotificationAsRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
      read: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${NOTIFICATIONS_COLLECTION}/${notifId}`);
  }
}

export async function markAllNotificationsAsRead(notifIds: readonly string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(notifIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;
  try {
    const chunkSize = 400;
    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const id of uniqueIds.slice(i, i + chunkSize)) {
        batch.update(doc(db, NOTIFICATIONS_COLLECTION, id), { read: true });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, NOTIFICATIONS_COLLECTION);
  }
}

export async function notifyActiveGymMembersAboutClass(
  actor: UserProfileRecord,
  gymId: string,
  cls: Pick<GymClassRecord, 'id' | 'title' | 'coach' | 'dayOfWeek' | 'startTime' | 'endTime'>,
  eventType: 'class_created' | 'class_updated'
): Promise<void> {
  if (actor.role !== 'gym_owner' && actor.role !== 'super_admin') return;
  try {
    const members = await listGymMemberships(gymId);
    const recipients = members.filter(
      (m) =>
        m.status === 'active' &&
        !m.isOfflineMember &&
        m.userId !== actor.uid &&
        !m.userId.startsWith('mem_')
    );
    if (recipients.length === 0) return;

    const dayLabelAr: Record<ClassDayOfWeek, string> = {
      sat: 'السبت',
      sun: 'الأحد',
      mon: 'الاثنين',
      tue: 'الثلاثاء',
      wed: 'الأربعاء',
      thu: 'الخميس',
      fri: 'الجمعة',
    };
    const dayLabelEn: Record<ClassDayOfWeek, string> = {
      sat: 'Saturday',
      sun: 'Sunday',
      mon: 'Monday',
      tue: 'Tuesday',
      wed: 'Wednesday',
      thu: 'Thursday',
      fri: 'Friday',
    };

    const titleAr = eventType === 'class_created' ? 'حصة تدريبية جديدة' : 'تم تعديل موعد حصة تدريبية';
    const titleEn = eventType === 'class_created' ? 'New training class added' : 'Training class schedule updated';
    const bodyAr =
      eventType === 'class_created'
        ? `تمت إضافة حصة "${cls.title}" مع المدرب ${cls.coach} يوم ${dayLabelAr[cls.dayOfWeek]} (${cls.startTime} – ${cls.endTime}).`
        : `تم تحديث موعد حصة "${cls.title}" مع المدرب ${cls.coach} إلى يوم ${dayLabelAr[cls.dayOfWeek]} (${cls.startTime} – ${cls.endTime}).`;
    const bodyEn =
      eventType === 'class_created'
        ? `Class "${cls.title}" with coach ${cls.coach} was added for ${dayLabelEn[cls.dayOfWeek]} (${cls.startTime} – ${cls.endTime}).`
        : `Class "${cls.title}" with coach ${cls.coach} was updated to ${dayLabelEn[cls.dayOfWeek]} (${cls.startTime} – ${cls.endTime}).`;

    const chunkSize = 400;
    for (let i = 0; i < recipients.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const m of recipients.slice(i, i + chunkSize)) {
        const notifId = makeDocId('ntf');
        batch.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
          id: notifId,
          recipientUid: m.userId,
          type: eventType,
          titleAr: titleAr.slice(0, 120),
          titleEn: titleEn.slice(0, 120),
          bodyAr: bodyAr.slice(0, 300),
          bodyEn: bodyEn.slice(0, 300),
          read: false,
          relatedId: cls.id,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    // Non-blocking best-effort broadcast so class creation/update always succeeds.
    console.warn('[VIGORA:notify] Could not broadcast class notification', error);
  }
}

// ----------------------------------------------------------------------
// Super Admin platform queries (enforced strictly by firestore.rules)
// ----------------------------------------------------------------------
export async function listAllGymsForAdmin(): Promise<GymRecord[]> {
  try {
    const q = query(collection(db, GYMS_COLLECTION), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((entry) => entry.data() as GymRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, GYMS_COLLECTION);
  }
}

export async function listUsersForAdmin(): Promise<UserProfileRecord[]> {
  try {
    const q = query(collection(db, USERS_COLLECTION), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((entry) => entry.data() as UserProfileRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, USERS_COLLECTION);
  }
}

export async function listRecentAuditLogsForAdmin(): Promise<AuditLogRecord[]> {
  try {
    const q = query(
      collection(db, AUDIT_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((entry) => entry.data() as AuditLogRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, AUDIT_COLLECTION);
  }
}

export async function setGymStatusByAdmin(
  adminUid: string,
  gym: GymRecord,
  status: GymStatus,
  options?: {
    suspensionSource?: GymSuspensionSource;
    suspensionReason?: string;
  }
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gym.id}`;
  const batch = writeBatch(db);
  const gymUpdate: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };

  if (status === 'suspended') {
    const source: GymSuspensionSource = options?.suspensionSource ?? 'admin';
    const cleanReason = (options?.suspensionReason ?? '').trim().slice(0, 300);
    gymUpdate.suspensionSource = source;
    gymUpdate.suspensionReason = cleanReason ? cleanReason : deleteField();
  } else {
    gymUpdate.suspensionSource = deleteField();
    gymUpdate.suspensionReason = deleteField();
  }

  batch.update(doc(db, GYMS_COLLECTION, gym.id), gymUpdate);
  batch.update(doc(db, INVITES_COLLECTION, gym.inviteCode), {
    active: status === 'active',
    updatedAt: serverTimestamp(),
  });
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: adminUid,
    actorRole: 'super_admin',
    action: `gym.${status}`,
    targetType: 'gym',
    targetId: gym.id,
    gymId: gym.id,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ----------------------------------------------------------------------
// Per-Gym Payment Methods Configuration (/gyms/{gymId}/settings/payments)
// ----------------------------------------------------------------------
export async function getGymPaymentConfig(gymId: string): Promise<GymPaymentConfig> {
  const path = `${GYMS_COLLECTION}/${gymId}/settings/payments`;
  try {
    const snap = await getDoc(doc(db, GYMS_COLLECTION, gymId, 'settings', 'payments'));
    if (!snap.exists()) {
      return normalizeGymPaymentConfig(gymId, null);
    }
    return normalizeGymPaymentConfig(gymId, snap.data() as Partial<GymPaymentConfig>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeToGymPaymentConfig(
  gymId: string,
  onChange: (config: GymPaymentConfig) => void
): Unsubscribe {
  const ref = doc(db, GYMS_COLLECTION, gymId, 'settings', 'payments');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onChange(normalizeGymPaymentConfig(gymId, null));
        return;
      }
      onChange(normalizeGymPaymentConfig(gymId, snap.data() as Partial<GymPaymentConfig>));
    },
    (error) => {
      console.error('subscribeToGymPaymentConfig error', error);
    }
  );
}

export async function saveGymPaymentConfig(
  actor: UserProfileRecord,
  gymId: string,
  draft: GymPaymentConfigDraft
): Promise<GymPaymentConfig> {
  const issue = validateGymPaymentConfigDraft(draft);
  if (issue) {
    throw new Error(issue);
  }

  const normalized = normalizeGymPaymentConfig(gymId, {
    ...draft,
    updatedByUid: actor.uid,
  });

  const payload: Record<string, unknown> = {
    id: 'payments',
    gymId,
    qrEnabled: normalized.qrEnabled,
    qrImageUrl: normalized.qrImageUrl ?? '',
    qrInstructions: normalized.qrInstructions ?? '',
    qiCardEnabled: normalized.qiCardEnabled,
    qiCardBeneficiary: normalized.qiCardBeneficiary ?? '',
    qiCardNumber: normalized.qiCardNumber ?? '',
    qiCardInstructions: normalized.qiCardInstructions ?? '',
    qiCardRequireReceipt: normalized.qiCardRequireReceipt,
    cashEnabled: normalized.cashEnabled,
    cashInstructions: normalized.cashInstructions ?? '',
    updatedByUid: actor.uid,
    updatedAt: serverTimestamp(),
  };

  const path = `${GYMS_COLLECTION}/${gymId}/settings/payments`;
  const batch = writeBatch(db);
  batch.set(doc(db, GYMS_COLLECTION, gymId, 'settings', 'payments'), payload);
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: actor.uid,
    actorRole: actor.role,
    action: 'gym_payment_config.updated',
    targetType: 'gym_payment_config',
    targetId: gymId,
    gymId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ----------------------------------------------------------------------
// Member <-> Gym Owner Private Conversations (/gyms/{gymId}/conversations)
// ----------------------------------------------------------------------
export async function listGymConversations(gymId: string): Promise<GymConversationRecord[]> {
  const path = `${GYMS_COLLECTION}/${gymId}/conversations`;
  try {
    const q = query(
      collection(db, GYMS_COLLECTION, gymId, 'conversations'),
      orderBy('lastMessageAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((entry) => entry.data() as GymConversationRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeToGymConversations(
  gymId: string,
  onChange: (items: GymConversationRecord[]) => void
): Unsubscribe {
  const q = query(
    collection(db, GYMS_COLLECTION, gymId, 'conversations'),
    orderBy('lastMessageAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((entry) => entry.data() as GymConversationRecord));
    },
    (error) => {
      console.error('subscribeToGymConversations error', error);
    }
  );
}

export function subscribeToConversation(
  gymId: string,
  memberUid: string,
  onChange: (item: GymConversationRecord | null) => void
): Unsubscribe {
  const ref = doc(db, GYMS_COLLECTION, gymId, 'conversations', memberUid);
  return onSnapshot(
    ref,
    (snap) => {
      onChange(snap.exists() ? (snap.data() as GymConversationRecord) : null);
    },
    (error) => {
      console.error('subscribeToConversation error', error);
    }
  );
}

export function subscribeToConversationMessages(
  gymId: string,
  memberUid: string,
  onChange: (messages: GymConversationMessageRecord[]) => void
): Unsubscribe {
  const q = query(
    collection(db, GYMS_COLLECTION, gymId, 'conversations', memberUid, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((entry) => entry.data() as GymConversationMessageRecord));
    },
    (error) => {
      console.error('subscribeToConversationMessages error', error);
    }
  );
}

export async function sendConversationMessage(
  actor: UserProfileRecord,
  gymId: string,
  memberUid: string,
  memberName: string,
  body: string,
  options?: {
    recommendedMethod?: RecommendedPaymentMethod;
    relatedPaymentId?: string;
    recipientUid?: string;
  }
): Promise<GymConversationMessageRecord> {
  const cleanBody = body.trim().slice(0, 1000);
  if (!cleanBody) {
    throw new Error('EMPTY_MESSAGE');
  }
  const cleanMemberName = (memberName || actor.displayName || 'Member').trim().slice(0, 80);
  const safeMemberName = cleanMemberName.length >= 2 ? cleanMemberName : 'Member';
  const cleanSenderName = (actor.displayName || safeMemberName).trim().slice(0, 80);
  const safeSenderName = cleanSenderName.length >= 2 ? cleanSenderName : 'User';
  const preview = cleanBody.slice(0, 240);
  const messageId = makeDocId('msg');
  const isMemberSender = actor.role === 'member';
  const recommendedMethod = !isMemberSender ? options?.recommendedMethod : undefined;
  const relatedPaymentId = (options?.relatedPaymentId ?? '').trim();

  let targetRecipientUid = (options?.recipientUid ?? '').trim();
  if (!targetRecipientUid) {
    if (isMemberSender) {
      try {
        const gymSnap = await getDoc(doc(db, GYMS_COLLECTION, gymId));
        if (gymSnap.exists()) {
          const gData = gymSnap.data() as Partial<GymRecord>;
          if (typeof gData.ownerId === 'string') targetRecipientUid = gData.ownerId;
        }
      } catch {
        // Non-fatal
      }
    } else {
      targetRecipientUid = memberUid;
    }
  }

  const convRef = doc(db, GYMS_COLLECTION, gymId, 'conversations', memberUid);
  const msgRef = doc(db, GYMS_COLLECTION, gymId, 'conversations', memberUid, 'messages', messageId);
  const path = `${GYMS_COLLECTION}/${gymId}/conversations/${memberUid}/messages/${messageId}`;

  try {
    await runTransaction(db, async (tx) => {
      const convSnap = await tx.get(convRef);
      const existingConv = convSnap.exists() ? (convSnap.data() as GymConversationRecord) : null;

      if (!existingConv) {
        const convPayload: Record<string, unknown> = {
          memberUid,
          gymId,
          memberName: safeMemberName,
          lastMessageText: preview,
          lastMessageSenderRole: actor.role,
          lastMessageAt: serverTimestamp(),
          unreadByOwner: isMemberSender ? 1 : 0,
          unreadByMember: isMemberSender ? 0 : 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (recommendedMethod) {
          convPayload.recommendedMethod = recommendedMethod;
        }
        tx.set(convRef, convPayload);
      } else {
        const updatePayload: Record<string, unknown> = {
          memberName: safeMemberName,
          lastMessageText: preview,
          lastMessageSenderRole: actor.role,
          lastMessageAt: serverTimestamp(),
          unreadByOwner: isMemberSender ? (existingConv.unreadByOwner || 0) + 1 : 0,
          unreadByMember: isMemberSender ? 0 : (existingConv.unreadByMember || 0) + 1,
          updatedAt: serverTimestamp(),
        };
        if (recommendedMethod) {
          updatePayload.recommendedMethod = recommendedMethod;
        }
        tx.update(convRef, updatePayload);
      }

      const msgPayload: Record<string, unknown> = {
        id: messageId,
        gymId,
        memberUid,
        senderUid: actor.uid,
        senderName: safeSenderName,
        senderRole: actor.role,
        body: cleanBody,
        createdAt: serverTimestamp(),
      };
      if (recommendedMethod) msgPayload.recommendedMethod = recommendedMethod;
      if (relatedPaymentId) msgPayload.relatedPaymentId = relatedPaymentId;
      tx.set(msgRef, msgPayload);

      if (targetRecipientUid && targetRecipientUid !== actor.uid) {
        const notifId = makeDocId('ntf');
        tx.set(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
          id: notifId,
          recipientUid: targetRecipientUid,
          gymId,
          type: 'payment_message',
          titleAr: isMemberSender ? `رسالة جديدة من ${safeMemberName}` : 'رد جديد من إدارة الصالة',
          titleEn: isMemberSender ? `New message from ${safeMemberName}` : 'New reply from gym management',
          bodyAr: preview.slice(0, 300),
          bodyEn: preview.slice(0, 300),
          read: false,
          relatedId: memberUid,
          createdAt: serverTimestamp(),
        });
      }
    });

    return {
      id: messageId,
      gymId,
      memberUid,
      senderUid: actor.uid,
      senderName: safeSenderName,
      senderRole: actor.role,
      body: cleanBody,
      ...(recommendedMethod ? { recommendedMethod } : {}),
      ...(relatedPaymentId ? { relatedPaymentId } : {}),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markConversationRead(
  gymId: string,
  memberUid: string,
  readerRole: 'gym_owner' | 'super_admin' | 'member'
): Promise<void> {
  const path = `${GYMS_COLLECTION}/${gymId}/conversations/${memberUid}`;
  try {
    const convRef = doc(db, GYMS_COLLECTION, gymId, 'conversations', memberUid);
    const snap = await getDoc(convRef);
    if (!snap.exists()) return;
    const data = snap.data() as GymConversationRecord;
    if (readerRole === 'member') {
      if ((data.unreadByMember || 0) === 0) return;
      await updateDoc(convRef, {
        unreadByMember: 0,
        updatedAt: serverTimestamp(),
      });
    } else {
      if ((data.unreadByOwner || 0) === 0) return;
      await updateDoc(convRef, {
        unreadByOwner: 0,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking read-receipt update
  }
}

