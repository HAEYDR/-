import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, LogOut, RotateCcw } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useAuth } from '../../app/AuthContext';
import { useSignOutDialog } from '../../components/auth/SignOutDialogProvider';
import { VerifyEmailBanner } from '../../components/auth/VerifyEmailBanner';
import { ProfilePhotoControl } from '../../components/profile/ProfilePhotoControl';
import { BrandMark } from '../../components/ui/BrandMark';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Surface } from '../../components/ui/Surface';
import { getPrimaryAuthProvider, isGoogleSignInProvider } from '../../core/auth/verification';
import { updateOwnUserProfile } from '../../core/services/authService';
import { validateDisplayName, validatePhone } from '../../core/validation/auth';
import type { CurrencyCode, Locale, ThemeMode } from '../../types/app';

export function SettingsPage() {
  const {
    t,
    locale,
    dir,
    theme,
    currency,
    timezone,
    sidebarCollapsed,
    setLocale,
    setTheme,
    setCurrency,
    setTimezone,
    setSidebarCollapsed,
    resetPreferences,
  } = useApp();
  const { profile, firebaseUser, emailVerified, providerIds, refreshProfile } = useAuth();
  const { requestSignOut } = useSignOutDialog();

  const primaryProvider = getPrimaryAuthProvider(providerIds);
  const isGoogleVerified = isGoogleSignInProvider(providerIds) && emailVerified;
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
  const [resetMessageVisible, setResetMessageVisible] = useState(false);

  useEffect(() => {
    setDisplayName(profile?.displayName ?? '');
    setPhone(profile?.phone ?? '');
  }, [profile?.displayName, profile?.phone]);

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile) return;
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

  const handleReset = () => {
    resetPreferences();
    setResetMessageVisible(true);
    window.setTimeout(() => setResetMessageVisible(false), 4000);
  };

  const selectClassName =
    'min-h-[42px] w-full max-w-sm rounded-lg border border-[#D4D9DC] bg-white px-3.5 py-2 text-sm text-[#0B120F] ' +
    'focus:border-[#064E3B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] ' +
    'dark:border-[#2A3831] dark:bg-[#0B100E] dark:text-[#F4F7F5] dark:focus:border-emerald-400 dark:focus-visible:outline-emerald-400';

  const inputClassName =
    'min-h-[42px] w-full rounded-lg border border-[#D4D9DC] bg-white px-3.5 py-2 text-sm text-[#0B120F] ' +
    'focus:border-[#064E3B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] ' +
    'dark:border-[#2A3831] dark:bg-[#0B100E] dark:text-[#F4F7F5] dark:focus:border-emerald-400';

  return (
    <div className="space-y-8 max-w-4xl">
      <header className="space-y-2 pb-6 border-b border-[#E3E6E8] dark:border-[#232F29]">
        <p className="text-xs font-semibold text-[#064E3B] dark:text-emerald-400">
          {t.settings.kicker}
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-[#0B120F] dark:text-[#F4F7F5]">
          {t.settings.title}
        </h1>
        <p className="text-sm leading-relaxed text-[#596460] dark:text-[#9CA8A3] max-w-3xl">
          {t.settings.description}
        </p>
      </header>

      <div className="rounded-xl border border-[#E3E6E8] bg-[#EFF1F2]/70 p-4 sm:p-5 dark:border-[#232F29] dark:bg-[#121916]">
        <p className="text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
          {t.settings.localNoticeTitle}
        </p>
        <p className="mt-1 text-sm leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
          {t.settings.localNoticeBody}
        </p>
      </div>

      {profile ? (
        <Surface className="space-y-6">
          <div className="space-y-4 border-b border-[#E3E6E8] pb-5 dark:border-[#232F29]">
            <div className="space-y-1 min-w-0">
              <h2 className="text-lg font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {t.settings.accountSection}
              </h2>
              <p className="text-sm text-[#596460] dark:text-[#9CA8A3]">
                {firebaseUser?.photoURL
                  ? t.settings.accountDescription
                  : t.settings.profilePhotoMissing}
              </p>
            </div>
            <ProfilePhotoControl
              displayName={profile.displayName}
              currentPhotoUrl={firebaseUser?.photoURL}
            />
          </div>

          <dl className="grid grid-cols-1 gap-4 rounded-xl border border-[#E3E6E8] bg-[#F6F7F8] p-4 sm:grid-cols-2 dark:border-[#232F29] dark:bg-[#0B100E] text-sm">
            <div>
              <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                {t.settings.emailLabel}
              </dt>
              <dd
                className="mt-1 font-mono-tabular text-xs font-medium text-[#0B120F] dark:text-[#F4F7F5] break-all"
                dir="ltr"
              >
                {profile.email}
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
                {t.settings.roleLabel}
              </dt>
              <dd className="mt-1 font-medium text-[#0B120F] dark:text-[#F4F7F5]">
                {t.roles[profile.role]}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                {t.settings.providerLabel}
              </dt>
              <dd className="mt-1 font-medium text-[#0B120F] dark:text-[#F4F7F5]">
                {providerLabel}
              </dd>
            </div>
          </dl>

          {isGoogleVerified ? (
            <p className="text-xs font-medium text-[#064E3B] dark:text-emerald-400">
              {t.verification.googleVerifiedNote}
            </p>
          ) : (
            <VerifyEmailBanner showSignOut />
          )}

          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            className="space-y-4 border-t border-[#E3E6E8] pt-5 dark:border-[#232F29]"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field id="profile-name" label={t.settings.displayNameLabel}>
                <input
                  id="profile-name"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  className={inputClassName}
                />
              </Field>
              <Field id="profile-phone" label={t.settings.phoneLabel}>
                <input
                  id="profile-phone"
                  dir="ltr"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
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

          <div className="flex flex-col gap-3 border-t border-[#E3E6E8] pt-5 sm:flex-row sm:items-center sm:justify-between dark:border-[#232F29]">
            <div className="space-y-1 max-w-md">
              <p className="text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                {t.settings.sessionSection}
              </p>
              <p className="text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
                {t.settings.sessionDescription}
              </p>
            </div>
            <Button variant="outline" onClick={requestSignOut}>
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.settings.signOutButton}</span>
            </Button>
          </div>
        </Surface>
      ) : null}

      <Surface className="space-y-6">
        <div className="space-y-1 border-b border-[#E3E6E8] pb-4 dark:border-[#232F29]">
          <h2 className="text-lg font-bold text-[#0B120F] dark:text-[#F4F7F5]">
            {t.settings.appearanceSection}
          </h2>
          <p className="text-sm text-[#596460] dark:text-[#9CA8A3]">
            {t.settings.appearanceDescription}
          </p>
        </div>

        <div className="space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1 max-w-md">
              <p className="text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                {t.settings.languageField}
              </p>
              <p className="text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
                {t.settings.languageDescription}
              </p>
              <p className="text-xs text-[#596460] dark:text-[#9CA8A3] pt-0.5">
                {t.settings.currentDirectionLabel}:{' '}
                <span className="font-medium text-[#0B120F] dark:text-[#F4F7F5]">
                  {dir === 'rtl' ? t.settings.directionRtl : t.settings.directionLtr}
                </span>
              </p>
            </div>
            <SegmentedControl<Locale>
              ariaLabel={t.settings.languageField}
              value={locale}
              onChange={setLocale}
              options={[
                { value: 'ar', label: t.settings.arabicOption },
                { value: 'en', label: t.settings.englishOption },
              ]}
            />
          </div>

          <div className="border-t border-[#E3E6E8] pt-6 dark:border-[#232F29] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1 max-w-md">
              <p className="text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                {t.settings.themeField}
              </p>
              <p className="text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
                {t.settings.themeDescription}
              </p>
            </div>
            <SegmentedControl<ThemeMode>
              ariaLabel={t.settings.themeField}
              value={theme}
              onChange={setTheme}
              options={[
                { value: 'light', label: t.header.themeLight },
                { value: 'dark', label: t.header.themeDark },
                { value: 'system', label: t.header.themeSystem },
              ]}
            />
          </div>
        </div>
      </Surface>

      <Surface className="space-y-6">
        <div className="space-y-1 border-b border-[#E3E6E8] pb-4 dark:border-[#232F29]">
          <h2 className="text-lg font-bold text-[#0B120F] dark:text-[#F4F7F5]">
            {t.settings.regionalSection}
          </h2>
          <p className="text-sm text-[#596460] dark:text-[#9CA8A3]">
            {t.settings.regionalDescription}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Field
            id="settings-currency"
            label={t.settings.currencyField}
            description={t.settings.currencyDescription}
          >
            <select
              id="settings-currency"
              value={currency}
              onChange={(event) => setCurrency(event.target.value as CurrencyCode)}
              className={selectClassName}
            >
              <option value="IQD">{t.settings.currencyIqd}</option>
              <option value="USD">{t.settings.currencyUsd}</option>
            </select>
          </Field>

          <Field
            id="settings-timezone"
            label={t.settings.timezoneField}
            description={t.settings.timezoneDescription}
          >
            <select
              id="settings-timezone"
              value={timezone}
              onChange={(event) => setTimezone(event.target.value)}
              className={selectClassName}
            >
              <option value="Asia/Baghdad">{t.settings.timezoneBaghdad}</option>
              <option value="UTC">{t.settings.timezoneUtc}</option>
            </select>
          </Field>
        </div>
      </Surface>

      <Surface className="space-y-6">
        <div className="space-y-1 border-b border-[#E3E6E8] pb-4 dark:border-[#232F29]">
          <h2 className="text-lg font-bold text-[#0B120F] dark:text-[#F4F7F5]">
            {t.settings.layoutSection}
          </h2>
          <p className="text-sm text-[#596460] dark:text-[#9CA8A3]">
            {t.settings.layoutDescription}
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1 max-w-md">
            <p className="text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
              {t.settings.sidebarDefaultField}
            </p>
            <p className="text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
              {t.settings.sidebarDefaultDescription}
            </p>
          </div>
          <SegmentedControl<'expanded' | 'collapsed'>
            ariaLabel={t.settings.sidebarDefaultField}
            value={sidebarCollapsed ? 'collapsed' : 'expanded'}
            onChange={(val) => setSidebarCollapsed(val === 'collapsed')}
            options={[
              { value: 'expanded', label: t.settings.sidebarExpanded },
              { value: 'collapsed', label: t.settings.sidebarCollapsed },
            ]}
          />
        </div>
      </Surface>

      <Surface className="space-y-4">
        <div className="flex items-center gap-3">
          <BrandMark className="h-10 w-10" />
          <div>
            <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {t.settings.appInfoSection}
            </h2>
            <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
              {t.settings.appInfoDescription}
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-1 gap-3 border-t border-[#E3E6E8] pt-4 sm:grid-cols-2 dark:border-[#232F29] text-sm">
          <div>
            <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
              {t.settings.appPlatformLabel}
            </dt>
            <dd className="mt-0.5 font-medium text-[#0B120F] dark:text-[#F4F7F5]">
              {t.settings.appPlatformValue}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
              {t.settings.appVersionLabel}
            </dt>
            <dd className="mt-0.5 font-mono-tabular font-medium text-[#0B120F] dark:text-[#F4F7F5]" dir="ltr">
              v{t.brand.version}
            </dd>
          </div>
        </dl>
      </Surface>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E3E6E8] pt-6 dark:border-[#232F29]">
        <div className="flex items-center gap-3 text-xs text-[#596460] dark:text-[#9CA8A3]">
          <span>{t.settings.savedLocallyLabel}</span>
          {resetMessageVisible ? (
            <>
              <span aria-hidden="true">·</span>
              <span
                role="status"
                className="font-medium text-[#064E3B] dark:text-emerald-400"
              >
                {t.settings.resetSuccessNote}
              </span>
            </>
          ) : null}
        </div>

        <Button variant="outline" size="sm" onClick={handleReset}>
          <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.settings.resetButton}</span>
        </Button>
      </div>
    </div>
  );
}
