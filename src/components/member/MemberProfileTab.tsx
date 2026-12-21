import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  KeyRound,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useAuth } from '../../app/AuthContext';
import { useSignOutDialog } from '../auth/SignOutDialogProvider';
import { ProfilePhotoControl } from '../profile/ProfilePhotoControl';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Surface } from '../ui/Surface';
import { getPrimaryAuthProvider } from '../../core/auth/verification';
import { AppError } from '../../core/errors/AppError';
import {
  changeCurrentUserPassword,
  updateOwnUserProfile,
} from '../../core/services/authService';
import {
  MIN_PASSWORD_LENGTH,
  validateDisplayName,
  validatePassword,
  validatePhone,
} from '../../core/validation/auth';
import { StatusText, inputClassName } from '../../features/dashboards/DashboardUI';
import type { GymMembershipRecord, GymRecord } from '../../types/auth';

export interface MemberProfileTabProps {
  gym: GymRecord | null;
  membership: GymMembershipRecord | null;
  onGoToGym: () => void;
}

export function MemberProfileTab({ gym, membership, onGoToGym }: MemberProfileTabProps) {
  const { t, locale } = useApp();
  const { profile, firebaseUser, emailVerified, providerIds, refreshProfile } = useAuth();
  const { requestSignOut } = useSignOutDialog();

  const isAr = locale === 'ar';
  const primaryProvider = getPrimaryAuthProvider(providerIds);
  const hasPasswordProvider = providerIds.includes('password');
  const providerLabel =
    primaryProvider === 'google'
      ? t.settings.providerGoogle
      : primaryProvider === 'password'
        ? t.settings.providerPassword
        : t.settings.providerOther;

  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setDisplayName(profile?.displayName ?? '');
    setPhone(profile?.phone ?? '');
  }, [profile?.displayName, profile?.phone]);

  if (!profile) return null;

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setProfileMsg(null);
    const err = validateDisplayName(displayName) || validatePhone(phone);
    if (err) {
      setProfileMsg({ type: 'err', text: t.login.validation[err] });
      return;
    }

    setProfileBusy(true);
    try {
      await updateOwnUserProfile(profile.uid, { displayName, phone });
      await refreshProfile();
      setProfileMsg({ type: 'ok', text: t.settings.profileSavedNote });
    } catch {
      setProfileMsg({ type: 'err', text: t.settings.profileErrorNote });
    } finally {
      setProfileBusy(false);
    }
  };

  const handleChangePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPwMsg(null);

    if (!currentPassword) {
      setPwMsg({
        type: 'err',
        text: isAr ? 'أدخل كلمة المرور الحالية أولاً.' : 'Please enter your current password.',
      });
      return;
    }
    const newPwErr = validatePassword(newPassword);
    if (newPwErr) {
      setPwMsg({ type: 'err', text: t.login.validation[newPwErr] });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMsg({
        type: 'err',
        text: isAr ? 'كلمتا المرور الجديدتان غير متطابقتين.' : 'New passwords do not match.',
      });
      return;
    }
    if (newPassword === currentPassword) {
      setPwMsg({
        type: 'err',
        text: isAr
          ? 'اختر كلمة مرور جديدة مختلفة عن الحالية.'
          : 'Choose a new password different from the current one.',
      });
      return;
    }

    setPwBusy(true);
    try {
      await changeCurrentUserPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwMsg({
        type: 'ok',
        text: isAr
          ? 'تم تغيير كلمة المرور بنجاح.'
          : 'Your password has been updated successfully.',
      });
    } catch (error) {
      const code = error instanceof AppError ? error.message : 'unknown';
      const errorText =
        code === 'wrong_password'
          ? isAr
            ? 'كلمة المرور الحالية غير صحيحة.'
            : 'Current password is incorrect.'
          : code === 'weak_password'
            ? isAr
              ? `كلمة المرور الجديدة ضعيفة. يجب ألا تقل عن ${MIN_PASSWORD_LENGTH} أحرف.`
              : `New password is too weak. Use at least ${MIN_PASSWORD_LENGTH} characters.`
            : code === 'requires_recent_login'
              ? isAr
                ? 'يرجى تسجيل الخروج والدخول مرة أخرى ثم إعادة المحاولة.'
                : 'Please sign out and sign in again before changing your password.'
              : code === 'too_many_requests'
                ? isAr
                  ? 'محاولات كثيرة جداً. انتظر قليلاً ثم أعد المحاولة.'
                  : 'Too many attempts. Please wait a moment and try again.'
                : isAr
                  ? 'تعذّر تغيير كلمة المرور. يرجى المحاولة مرة أخرى.'
                  : 'Unable to update password. Please try again.';
      setPwMsg({ type: 'err', text: errorText });
    } finally {
      setPwBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <Surface className="space-y-6">
        <div className="space-y-4 border-b border-[#E3E6E8] pb-5 dark:border-[#232F29]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-0.5">
              <h2 className="truncate text-lg font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {profile.displayName}
              </h2>
              <p className="truncate text-xs font-mono-tabular text-[#596460] dark:text-[#9CA8A3]" dir="ltr">
                {profile.email}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={requestSignOut}>
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.settings.signOutButton}</span>
            </Button>
          </div>
          <ProfilePhotoControl
            displayName={profile.displayName}
            currentPhotoUrl={firebaseUser?.photoURL}
          />
        </div>

        <dl className="grid grid-cols-1 gap-4 rounded-xl border border-[#E3E6E8] bg-[#F6F7F8] p-4 sm:grid-cols-2 dark:border-[#232F29] dark:bg-[#0B100E] text-sm">
          <div>
            <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">{t.settings.roleLabel}</dt>
            <dd className="mt-1 font-medium text-[#0B120F] dark:text-[#F4F7F5]">
              {t.roles[profile.role]}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
              {t.settings.emailStatusLabel}
            </dt>
            <dd className="mt-1 flex items-center gap-1.5 font-semibold">
              {emailVerified ? (
                <>
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-[#064E3B] dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span className="text-[#064E3B] dark:text-emerald-400">
                    {t.statuses.verified}
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle
                    className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
                    aria-hidden="true"
                  />
                  <span className="text-amber-700 dark:text-amber-400">
                    {t.statuses.unverified}
                  </span>
                </>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
              {t.settings.providerLabel}
            </dt>
            <dd className="mt-1 font-medium text-[#0B120F] dark:text-[#F4F7F5]">{providerLabel}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
              {t.memberDashboard.linkedGymLabel}
            </dt>
            <dd className="mt-1 flex flex-wrap items-center gap-2">
              {gym ? (
                <>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-[#064E3B] dark:text-emerald-400" aria-hidden="true" />
                    <span>{gym.name}</span>
                  </span>
                  {membership ? <StatusText status={membership.status} /> : null}
                </>
              ) : (
                <button
                  type="button"
                  onClick={onGoToGym}
                  className="text-xs font-semibold text-[#064E3B] underline underline-offset-4 dark:text-emerald-400 cursor-pointer"
                >
                  {t.memberDashboard.notLinkedGymLabel}
                </button>
              )}
            </dd>
          </div>
        </dl>

        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="space-y-4 border-t border-[#E3E6E8] pt-5 dark:border-[#232F29]"
        >
          <div className="space-y-0.5">
            <h3 className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {t.memberDashboard.editProfileTitle}
            </h3>
            <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
              {t.memberDashboard.editProfileSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="member-profile-name" label={t.settings.displayNameLabel}>
              <input
                id="member-profile-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className={inputClassName}
              />
            </Field>
            <Field id="member-profile-phone" label={t.settings.phoneLabel}>
              <input
                id="member-profile-phone"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={t.settings.phonePlaceholder}
                className={`${inputClassName} text-start`}
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={profileBusy}>
              {profileBusy ? t.common.saving : t.settings.saveProfileButton}
            </Button>
            {profileMsg ? (
              <span
                role="status"
                className={
                  profileMsg.type === 'ok'
                    ? 'text-xs font-medium text-[#064E3B] dark:text-emerald-400'
                    : 'text-xs font-medium text-red-700 dark:text-red-400'
                }
              >
                {profileMsg.text}
              </span>
            ) : null}
          </div>
        </form>
      </Surface>

      <Surface className="space-y-4">
        <div className="flex items-start gap-3 border-b border-[#E3E6E8] pb-3 dark:border-[#232F29]">
          <KeyRound
            className="mt-0.5 h-5 w-5 shrink-0 text-[#064E3B] dark:text-emerald-400"
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {t.memberDashboard.passwordSectionTitle}
            </h3>
            <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
              {t.memberDashboard.passwordSectionSubtitle}
            </p>
          </div>
        </div>

        {hasPasswordProvider ? (
          <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field id="member-pw-current" label={t.memberDashboard.currentPasswordLabel}>
                <input
                  id="member-pw-current"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={inputClassName}
                />
              </Field>
              <Field id="member-pw-new" label={t.memberDashboard.newPasswordLabel}>
                <input
                  id="member-pw-new"
                  type="password"
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD_LENGTH}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={inputClassName}
                />
              </Field>
              <Field id="member-pw-confirm" label={t.memberDashboard.confirmPasswordLabel}>
                <input
                  id="member-pw-confirm"
                  type="password"
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD_LENGTH}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClassName}
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={pwBusy}>
                {pwBusy ? t.common.saving : t.memberDashboard.updatePasswordButton}
              </Button>
              {pwMsg ? (
                <span
                  role="status"
                  className={
                    pwMsg.type === 'ok'
                      ? 'text-xs font-medium text-[#064E3B] dark:text-emerald-400'
                      : 'text-xs font-medium text-red-700 dark:text-red-400'
                  }
                >
                  {pwMsg.text}
                </span>
              ) : null}
            </div>
          </form>
        ) : (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs leading-relaxed text-[#064E3B] dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-300">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.memberDashboard.googlePasswordNotice}</span>
          </div>
        )}
      </Surface>

      <Surface className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1 max-w-md">
          <h3 className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
            {t.settings.sessionSection}
          </h3>
          <p className="text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
            {t.settings.sessionDescription}
          </p>
        </div>
        <Button variant="outline" onClick={requestSignOut}>
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.settings.signOutButton}</span>
        </Button>
      </Surface>
    </div>
  );
}
