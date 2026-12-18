import { and, desc, eq, gt, isNotNull, isNull, lte, ne } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  gymMemberSubscriptions,
  gymMembers,
  gymMembershipPlans,
  gyms,
  notifications,
  users,
} from '../../db/schema.ts';

async function writeAuditLog(params: {
  gymId?: number | null;
  actorUserId?: number | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: string;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      gymId: params.gymId ?? null,
      actorUserId: params.actorUserId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId !== undefined && params.entityId !== null ? String(params.entityId) : null,
      details: params.details ?? null,
    });
  } catch (error) {
    console.error('Audit log insert failed:', error);
  }
}

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
const SCHEDULER_INTERVAL_MS = 60 * 60 * 1000; // Check every hour

const inFlightByScope = new Map<string, Promise<number>>();
let schedulerStarted = false;

function formatArabicDaysPhrase(daysLeft: number): string {
  if (daysLeft <= 1) return 'خلال 24 ساعة';
  if (daysLeft === 2) return 'خلال يومين';
  return `خلال ${daysLeft} أيام`;
}

function formatBaghdadDate(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function allowsExpiryReminder(rawPrefs: string | null | undefined): boolean {
  if (!rawPrefs) return true;
  try {
    const parsed = JSON.parse(rawPrefs);
    return !(parsed && parsed.expiryReminders === false);
  } catch {
    return true;
  }
}

/**
 * Automatically sends:
 * 1) 3-day expiry warning notifications (to member + gym admins) for active subscriptions
 *    expiring within <= 3 days, claimed atomically via `expiry_reminder_3d_sent_at`.
 * 2) Expired-subscription notifications (to member + gym admins) when an active subscription
 *    passes `end_date` and the member has no newer active subscription, claimed atomically
 *    by transitioning `status` from `'active'` to `'expired'` and syncing `gymMembers.status`.
 */
export async function dispatchExpiringMemberSubscriptionReminders(options?: {
  gymId?: number;
}): Promise<number> {
  const scopeKey = options?.gymId ? `gym:${options.gymId}` : 'global';
  const existingRun = inFlightByScope.get(scopeKey);
  if (existingRun) {
    return existingRun;
  }

  const runPromise = (async () => {
    try {
      const now = new Date();
      const threeDaysAhead = new Date(now.getTime() + THREE_DAYS_MS);

      const activeConditions = [
        eq(gymMemberSubscriptions.status, 'active'),
        isNotNull(gymMemberSubscriptions.endDate),
        ne(gymMembers.status, 'archived'),
      ];

      if (options?.gymId) {
        activeConditions.push(eq(gymMemberSubscriptions.gymId, options.gymId));
      }

      const activeSubs = await db
        .select({
          id: gymMemberSubscriptions.id,
          gymId: gymMemberSubscriptions.gymId,
          gymName: gyms.name,
          gymMemberId: gymMemberSubscriptions.gymMemberId,
          memberUserId: gymMembers.userId,
          memberName: gymMembers.fullName,
          memberCode: gymMembers.memberCode,
          memberNotificationPrefs: users.notificationPrefs,
          planNameAr: gymMembershipPlans.nameAr,
          endDate: gymMemberSubscriptions.endDate,
          expiryReminder3dSentAt: gymMemberSubscriptions.expiryReminder3dSentAt,
        })
        .from(gymMemberSubscriptions)
        .innerJoin(gymMembers, eq(gymMemberSubscriptions.gymMemberId, gymMembers.id))
        .innerJoin(gyms, eq(gymMemberSubscriptions.gymId, gyms.id))
        .leftJoin(users, eq(gymMembers.userId, users.id))
        .leftJoin(gymMembershipPlans, eq(gymMemberSubscriptions.planId, gymMembershipPlans.id))
        .where(and(...activeConditions))
        .orderBy(desc(gymMemberSubscriptions.endDate), desc(gymMemberSubscriptions.id));

      // Keep only the furthest active subscription per member so early renewals don't trigger stale alerts
      const furthestByMember = new Map<number, (typeof activeSubs)[number]>();
      const membersWithFutureActive = new Set<number>();

      for (const row of activeSubs) {
        if (!row.endDate) continue;
        const endD = new Date(row.endDate);
        if (endD > now) {
          membersWithFutureActive.add(row.gymMemberId);
        }
        const prev = furthestByMember.get(row.gymMemberId);
        if (!prev || !prev.endDate || endD > new Date(prev.endDate)) {
          furthestByMember.set(row.gymMemberId, row);
        }
      }

      let sentCount = 0;

      // 1. 3-day expiring warnings
      for (const sub of furthestByMember.values()) {
        if (!sub.endDate) continue;
        const endDate = new Date(sub.endDate);
        if (endDate <= now || endDate > threeDaysAhead) continue;
        if (sub.expiryReminder3dSentAt) continue;

        const daysLeft = Math.max(
          1,
          Math.ceil((endDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)),
        );
        const daysPhrase = formatArabicDaysPhrase(daysLeft);
        const formattedEnd = formatBaghdadDate(endDate);
        const planLabel = sub.planNameAr ? ` (${sub.planNameAr})` : '';
        const notifyMember = Boolean(sub.memberUserId) && allowsExpiryReminder(sub.memberNotificationPrefs);

        const didSend = await db.transaction(async (tx) => {
          const claimed = await tx
            .update(gymMemberSubscriptions)
            .set({ expiryReminder3dSentAt: now })
            .where(
              and(
                eq(gymMemberSubscriptions.id, sub.id),
                eq(gymMemberSubscriptions.gymId, sub.gymId),
                eq(gymMemberSubscriptions.status, 'active'),
                gt(gymMemberSubscriptions.endDate, now),
                lte(gymMemberSubscriptions.endDate, threeDaysAhead),
                isNull(gymMemberSubscriptions.expiryReminder3dSentAt),
              ),
            )
            .returning({ id: gymMemberSubscriptions.id });

          if (claimed.length === 0) return false;

          if (notifyMember && sub.memberUserId) {
            await tx.insert(notifications).values({
              gymId: sub.gymId,
              recipientUserId: sub.memberUserId,
              targetScope: 'member',
              title: `تنبيه: ينتهي اشتراكك في ${sub.gymName} ${daysPhrase}`,
              message: `مرحباً ${sub.memberName}، ينتهي اشتراكك${planLabel} بتاريخ ${formattedEnd}. يمكنك إرسال طلب تجديد من تبويب الباقات في تطبيق العضو لضمان استمرار دخولك للصالة دون انقطاع.`,
              type: 'warning',
            });
          }

          await tx.insert(notifications).values({
            gymId: sub.gymId,
            recipientUserId: null,
            targetScope: 'gym_admins',
            title: `اقتراب انتهاء اشتراك العضو ${sub.memberName}`,
            message: `ينتهي اشتراك العضو ${sub.memberName} (${sub.memberCode})${planLabel} بتاريخ ${formattedEnd} (${daysPhrase}).`,
            type: 'warning',
          });

          return true;
        });

        if (didSend) {
          sentCount++;
          await writeAuditLog({
            gymId: sub.gymId,
            actorUserId: null,
            action: 'MEMBER_EXPIRY_3D_REMINDER_SENT',
            entityType: 'gym_member_subscription',
            entityId: sub.id,
            details: `Auto 3-day expiry reminder sent for member #${sub.gymMemberId} (ends ${formattedEnd})`,
          });
        }
      }

      // 2. Newly expired active subscriptions (atomic active -> expired transition)
      for (const sub of activeSubs) {
        if (!sub.endDate) continue;
        const endDate = new Date(sub.endDate);
        if (endDate > now) continue;

        const formattedEnd = formatBaghdadDate(endDate);
        const planLabel = sub.planNameAr ? ` (${sub.planNameAr})` : '';
        const shouldNotifyExpiration = !membersWithFutureActive.has(sub.gymMemberId);
        const notifyMember = Boolean(sub.memberUserId) && allowsExpiryReminder(sub.memberNotificationPrefs);

        const didExpire = await db.transaction(async (tx) => {
          const transitioned = await tx
            .update(gymMemberSubscriptions)
            .set({
              status: 'expired',
              ...(shouldNotifyExpiration ? { expiryNoticeSentAt: now } : {}),
            })
            .where(
              and(
                eq(gymMemberSubscriptions.id, sub.id),
                eq(gymMemberSubscriptions.gymId, sub.gymId),
                eq(gymMemberSubscriptions.status, 'active'),
                lte(gymMemberSubscriptions.endDate, now),
              ),
            )
            .returning({ id: gymMemberSubscriptions.id });

          if (transitioned.length === 0) return false;

          if (shouldNotifyExpiration) {
            await tx
              .update(gymMembers)
              .set({ status: 'expired' })
              .where(
                and(
                  eq(gymMembers.id, sub.gymMemberId),
                  eq(gymMembers.gymId, sub.gymId),
                  eq(gymMembers.status, 'active'),
                ),
              );

            if (notifyMember && sub.memberUserId) {
              await tx.insert(notifications).values({
                gymId: sub.gymId,
                recipientUserId: sub.memberUserId,
                targetScope: 'member',
                title: `انتهى اشتراكك في ${sub.gymName}`,
                message: `مرحباً ${sub.memberName}، انتهى اشتراكك${planLabel} بتاريخ ${formattedEnd}. يرجى طلب التجديد من تبويب الباقات لاستعادة الدخول وحجز الحصص.`,
                type: 'warning',
              });
            }

            await tx.insert(notifications).values({
              gymId: sub.gymId,
              recipientUserId: null,
              targetScope: 'gym_admins',
              title: `انتهاء اشتراك العضو ${sub.memberName}`,
              message: `انتهى اشتراك العضو ${sub.memberName} (${sub.memberCode})${planLabel} بتاريخ ${formattedEnd}. يرجى متابعة التجديد.`,
              type: 'warning',
            });
          }

          return true;
        });

        if (didExpire && shouldNotifyExpiration) {
          sentCount++;
          await writeAuditLog({
            gymId: sub.gymId,
            actorUserId: null,
            action: 'MEMBER_SUBSCRIPTION_EXPIRED',
            entityType: 'gym_member_subscription',
            entityId: sub.id,
            details: `Subscription #${sub.id} for member #${sub.gymMemberId} marked expired (ended ${formattedEnd})`,
          });
        }
      }

      return sentCount;
    } catch (error) {
      console.error('Expiring member subscription reminder dispatch failed:', error);
      return 0;
    } finally {
      inFlightByScope.delete(scopeKey);
    }
  })();

  inFlightByScope.set(scopeKey, runPromise);
  return runPromise;
}

export function startExpiringSubscriptionReminderScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  const initialTimer = setTimeout(() => {
    void dispatchExpiringMemberSubscriptionReminders();
  }, 6000);
  if (typeof initialTimer.unref === 'function') {
    initialTimer.unref();
  }

  const intervalTimer = setInterval(() => {
    void dispatchExpiringMemberSubscriptionReminders();
  }, SCHEDULER_INTERVAL_MS);
  if (typeof intervalTimer.unref === 'function') {
    intervalTimer.unref();
  }
}
