import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Clock,
  Crown,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import type { UnifiedGymPlatformStatus } from '../../core/gym/ownerDashboardHelpers';

export interface OwnerPlatformSubBannerProps {
  unifiedStatus: UnifiedGymPlatformStatus;
  hasGym: boolean;
  onNavigateToSubscribe: () => void;
  onReviewGymStatus?: () => void;
}

/**
 * Single unified, non-dismissible status banner coordinating gym operational
 * status and VIGORA platform subscription status so contradictory notices
 * never appear simultaneously.
 */
export function OwnerPlatformSubBanner({
  unifiedStatus,
  hasGym,
  onNavigateToSubscribe,
  onReviewGymStatus,
}: OwnerPlatformSubBannerProps) {
  const { t, dir } = useApp();
  const ArrowIcon = dir === 'rtl' ? ArrowLeft : ArrowRight;
  const { bannerKind, subState, suspensionSource, suspensionReason, hasActivePaidSubscription } =
    unifiedStatus;

  // 1. Independent administrative suspension takes top priority — never masked by a green "active" message.
  if (bannerKind === 'suspended_admin') {
    const paidNote =
      hasActivePaidSubscription && subState.endDate
        ? t.ownerDashboard.subBannerAdminSuspendedPaidNote.replace('{endDate}', subState.endDate)
        : null;

    return (
      <button
        type="button"
        data-testid="owner-sub-banner-admin-suspended"
        onClick={onReviewGymStatus ?? onNavigateToSubscribe}
        className="group flex w-full flex-col gap-3 rounded-2xl border border-red-400/80 bg-red-50 p-4 sm:p-5 text-start transition-all duration-150 hover:border-red-600 hover:shadow-md active:scale-[0.995] sm:flex-row sm:items-center sm:justify-between dark:border-red-500/40 dark:bg-red-950/35 cursor-pointer"
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-700 text-white dark:bg-red-500">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-sm sm:text-base font-bold text-red-950 dark:text-red-200">
              {t.ownerDashboard.subBannerAdminSuspendedTitle}
            </p>
            <p className="text-xs leading-relaxed text-red-900/90 dark:text-red-200/85">
              {t.ownerDashboard.subBannerAdminSuspendedBody}
            </p>
            {suspensionReason ? (
              <p className="text-xs font-semibold text-red-950 dark:text-red-300">
                {t.ownerDashboard.subBannerAdminSuspendedReasonPrefix} {suspensionReason}
              </p>
            ) : null}
            {paidNote ? (
              <p className="pt-0.5 text-xs font-medium text-red-800 dark:text-red-200/90">
                {paidNote}
              </p>
            ) : null}
          </div>
        </div>
        <span className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-red-300 bg-white px-4 text-xs font-bold text-red-800 transition-colors group-hover:bg-red-700 group-hover:text-white dark:border-red-500/40 dark:bg-[#121916] dark:text-red-300 dark:group-hover:bg-red-500 dark:group-hover:text-white">
          <span>{t.ownerDashboard.subBannerAdminReviewCta}</span>
          <ArrowIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </span>
      </button>
    );
  }

  // 2. Legacy suspended gym (no suspensionSource stored) that already has a paid active subscription.
  if (bannerKind === 'suspended_legacy_paid') {
    const body = t.ownerDashboard.subBannerLegacyPaidSuspendedBody.replace(
      '{endDate}',
      subState.endDate ?? '—'
    );

    return (
      <button
        type="button"
        data-testid="owner-sub-banner-legacy-paid-suspended"
        onClick={onNavigateToSubscribe}
        className="group flex w-full flex-col gap-3 rounded-2xl border border-amber-500/80 bg-amber-50 p-4 sm:p-5 text-start transition-all duration-150 hover:border-amber-600 hover:shadow-md active:scale-[0.995] sm:flex-row sm:items-center sm:justify-between dark:border-amber-400/50 dark:bg-amber-950/40 cursor-pointer"
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white dark:bg-amber-400 dark:text-[#0B120F]">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-sm sm:text-base font-bold text-amber-950 dark:text-amber-200">
              {t.ownerDashboard.subBannerLegacyPaidSuspendedTitle}
            </p>
            <p className="text-xs leading-relaxed text-amber-900/90 dark:text-amber-200/85">
              {body}
            </p>
          </div>
        </div>
        <span className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-400/80 bg-white px-4 text-xs font-bold text-amber-900 transition-colors group-hover:bg-amber-600 group-hover:text-white dark:border-amber-400/50 dark:bg-[#121916] dark:text-amber-300 dark:group-hover:bg-amber-400 dark:group-hover:text-[#0B120F]">
          <span>{t.ownerDashboard.subBannerViewSubCta}</span>
          <ArrowIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </span>
      </button>
    );
  }

  // 3. Active subscription & non-suspended gym.
  if (bannerKind === 'active') {
    const body = t.ownerDashboard.subBannerActiveBody
      .replace('{endDate}', subState.endDate ?? '—')
      .replace('{days}', String(Math.max(0, subState.daysRemaining ?? 0)));

    return (
      <button
        type="button"
        data-testid="owner-sub-banner-active"
        onClick={onNavigateToSubscribe}
        className="group flex w-full flex-col gap-3 rounded-2xl border border-[#064E3B]/25 bg-emerald-50/90 p-4 text-start transition-all duration-150 hover:border-[#064E3B]/50 hover:shadow-sm active:scale-[0.995] sm:flex-row sm:items-center sm:justify-between dark:border-emerald-500/30 dark:bg-emerald-950/35 cursor-pointer"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#064E3B] text-white dark:bg-emerald-500 dark:text-[#0B120F]">
            <BadgeCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-bold text-[#064E3B] dark:text-emerald-300">
              {t.ownerDashboard.subBannerActiveTitle}
            </p>
            <p className="text-xs text-[#3F4A46] dark:text-[#C7D0CC]">{body}</p>
          </div>
        </div>
        <span className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#064E3B]/30 bg-white px-3.5 text-xs font-bold text-[#064E3B] transition-colors group-hover:bg-[#064E3B] group-hover:text-white dark:border-emerald-500/40 dark:bg-[#121916] dark:text-emerald-300 dark:group-hover:bg-emerald-500 dark:group-hover:text-[#0B120F]">
          <span>{t.ownerDashboard.subBannerActiveCta}</span>
          <ArrowIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </span>
      </button>
    );
  }

  // 4. Pending payment request under review.
  if (bannerKind === 'pending') {
    return (
      <button
        type="button"
        data-testid="owner-sub-banner-pending"
        onClick={onNavigateToSubscribe}
        className="group flex w-full flex-col gap-3 rounded-2xl border border-amber-400/70 bg-amber-50 p-4 sm:p-5 text-start transition-all duration-150 hover:border-amber-500 hover:shadow-md active:scale-[0.995] sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/40 dark:bg-amber-950/35 cursor-pointer"
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white dark:bg-amber-400 dark:text-[#0B120F]">
            <Clock className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-sm sm:text-base font-bold text-amber-950 dark:text-amber-200">
              {t.ownerDashboard.subBannerPendingTitle}
            </p>
            <p className="text-xs leading-relaxed text-amber-900/90 dark:text-amber-200/85">
              {t.ownerDashboard.subBannerPendingBody}
            </p>
            {suspensionSource === 'subscription' ? (
              <p className="text-xs font-semibold text-amber-950 dark:text-amber-300">
                {t.ownerDashboard.subBannerPendingAutoReactivateHint}
              </p>
            ) : null}
          </div>
        </div>
        <span className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-xs sm:text-sm font-bold text-white shadow-sm transition-colors group-hover:bg-amber-700 dark:bg-amber-400 dark:text-[#0B120F] dark:group-hover:bg-amber-300">
          <span>{t.ownerDashboard.subBannerPendingCta}</span>
          <ArrowIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        </span>
      </button>
    );
  }

  // 5. Latest payment request rejected.
  if (bannerKind === 'rejected') {
    return (
      <button
        type="button"
        data-testid="owner-sub-banner-rejected"
        onClick={onNavigateToSubscribe}
        className="group flex w-full flex-col gap-3 rounded-2xl border border-red-400/75 bg-red-50 p-4 sm:p-5 text-start transition-all duration-150 hover:border-red-600 hover:shadow-md active:scale-[0.995] sm:flex-row sm:items-center sm:justify-between dark:border-red-500/40 dark:bg-red-950/35 cursor-pointer"
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white dark:bg-red-500">
            <XCircle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-sm sm:text-base font-bold text-red-900 dark:text-red-200">
              {t.ownerDashboard.subBannerRejectedTitle}
            </p>
            <p className="text-xs leading-relaxed text-red-800/90 dark:text-red-200/85">
              {t.ownerDashboard.subBannerRejectedBody}
            </p>
            {subState.rejectionReason ? (
              <p className="text-xs font-semibold text-red-900 dark:text-red-300">
                {t.ownerDashboard.subBannerRejectedReasonPrefix} {subState.rejectionReason}
              </p>
            ) : null}
          </div>
        </div>
        <span className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-xl bg-red-700 px-4 text-xs sm:text-sm font-bold text-white shadow-sm transition-colors group-hover:bg-red-800 dark:bg-red-500 dark:hover:bg-red-400">
          <span>{t.ownerDashboard.subBannerRejectedCta}</span>
          <ArrowIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        </span>
      </button>
    );
  }

  // 6. Active subscription expiring within 7 days.
  if (bannerKind === 'expiring_soon') {
    const body = t.ownerDashboard.subBannerExpiringBody
      .replace('{endDate}', subState.endDate ?? '—')
      .replace('{days}', String(Math.max(0, subState.daysRemaining ?? 0)));

    return (
      <button
        type="button"
        data-testid="owner-sub-banner-expiring"
        onClick={onNavigateToSubscribe}
        className="group flex w-full flex-col gap-3 rounded-2xl border border-amber-500/80 bg-amber-50 p-4 sm:p-5 text-start transition-all duration-150 hover:border-amber-600 hover:shadow-md active:scale-[0.995] sm:flex-row sm:items-center sm:justify-between dark:border-amber-400/50 dark:bg-amber-950/40 cursor-pointer"
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white dark:bg-amber-400 dark:text-[#0B120F]">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-sm sm:text-base font-bold text-amber-950 dark:text-amber-200">
              {t.ownerDashboard.subBannerExpiringTitle}
            </p>
            <p className="text-xs leading-relaxed text-amber-900/90 dark:text-amber-200/85">
              {body}
            </p>
          </div>
        </div>
        <span className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-5 text-xs sm:text-sm font-bold text-white shadow-sm transition-colors group-hover:bg-[#053E2F] dark:bg-emerald-500 dark:text-[#0B120F] dark:group-hover:bg-emerald-400">
          <span>{t.ownerDashboard.subBannerExpiringCta}</span>
          <ArrowIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        </span>
      </button>
    );
  }

  // 7. Unsubscribed or expired (including subscription-suspended gyms).
  const showExpiredCopy = bannerKind === 'expired' || suspensionSource === 'subscription';
  return (
    <button
      type="button"
      data-testid="owner-sub-banner-promo"
      onClick={onNavigateToSubscribe}
      className="group relative flex w-full flex-col gap-4 overflow-hidden rounded-2xl border border-[#053E2F] bg-[#064E3B] p-5 sm:p-6 text-start text-white shadow-md transition-all duration-150 hover:bg-[#054232] hover:shadow-lg active:scale-[0.995] sm:flex-row sm:items-center sm:justify-between focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] dark:border-emerald-500/40 dark:bg-emerald-950 dark:hover:bg-emerald-900/90 dark:focus-visible:outline-emerald-400 cursor-pointer"
    >
      <div className="flex items-start gap-3.5 min-w-0">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 text-emerald-200 ring-1 ring-white/25">
          <Crown className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-base sm:text-lg font-extrabold tracking-tight text-white">
            {showExpiredCopy
              ? t.ownerDashboard.subBannerExpiredTitle
              : t.ownerDashboard.subBannerPromoTitle}
          </p>
          <p className="max-w-2xl text-xs sm:text-sm leading-relaxed text-emerald-50/90">
            {showExpiredCopy
              ? suspensionSource === 'subscription'
                ? t.ownerDashboard.gymSuspendedSubscriptionNotice
                : t.ownerDashboard.subBannerExpiredBody
              : t.ownerDashboard.subBannerPromoBody}
          </p>
          {!hasGym ? (
            <p className="pt-0.5 text-[11px] font-semibold text-emerald-200">
              {t.ownerDashboard.subBannerRegisterHint}
            </p>
          ) : null}
        </div>
      </div>

      <span className="inline-flex min-h-[44px] w-full sm:w-auto shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-extrabold text-[#064E3B] shadow-sm transition-transform duration-150 group-hover:scale-[1.02] group-hover:bg-emerald-50 dark:bg-emerald-400 dark:text-[#0B120F] dark:group-hover:bg-emerald-300">
        <span>{t.ownerDashboard.subBannerPromoCta}</span>
        <ArrowIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
      </span>
    </button>
  );
}
