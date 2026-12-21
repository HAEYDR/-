import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useAuth } from '../../app/AuthContext';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { GoogleIcon } from '../../components/ui/GoogleIcon';
import { getDefaultRouteForRole } from '../../core/auth/rbac';
import { mapFirebaseAuthError } from '../../core/firebase/firestoreErrors';
import {
  registerWithEmail,
  signInWithGoogleAccount,
} from '../../core/services/authService';
import {
  validateDisplayName,
  validateEmail,
  validatePassword,
  validatePhone,
} from '../../core/validation/auth';
import type { SelfRegistrationRole } from '../../types/auth';
import { AuthLayout } from './AuthLayout';

export function RegisterPage() {
  const { t, dir, navigate } = useApp();
  const {
    authReady,
    profileLoading,
    profile,
    needsRoleOnboarding,
    completeGoogleOnboarding,
    setProfile,
  } = useAuth();

  const [role, setRole] = useState<SelfRegistrationRole>('gym_owner');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState({
    displayName: false,
    phone: false,
    email: false,
    password: false,
  });
  const [busy, setBusy] = useState<'email' | 'google' | 'onboarding' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (authReady && !profileLoading && profile && !needsRoleOnboarding && busy === null) {
      navigate(getDefaultRouteForRole(profile.role));
    }
  }, [authReady, profileLoading, profile, needsRoleOnboarding, busy, navigate]);

  const nameIssue = touched.displayName ? validateDisplayName(displayName) : null;
  const phoneIssue = touched.phone ? validatePhone(phone) : null;
  const emailIssue = touched.email ? validateEmail(email) : null;
  const passwordIssue = touched.password ? validatePassword(password) : null;

  const inputClassName =
    'min-h-[42px] w-full rounded-lg border border-[#D4D9DC] bg-white px-3.5 py-2 text-sm text-[#0B120F] placeholder:text-[#84908C] ' +
    'focus:border-[#064E3B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] ' +
    'dark:border-[#2A3831] dark:bg-[#0B100E] dark:text-[#F4F7F5] dark:placeholder:text-[#66746F] dark:focus:border-emerald-400 dark:focus-visible:outline-emerald-400';

  const handleCompleteOnboarding = async () => {
    if (busy !== null) return;
    setFormError(null);
    setSuccessMsg(null);
    setBusy('onboarding');
    try {
      const created = await completeGoogleOnboarding(role);
      setSuccessMsg(t.auth.registerSuccess);
      navigate(getDefaultRouteForRole(created.role));
    } catch (error) {
      const key = mapFirebaseAuthError(error);
      setFormError(t.auth.errors[key]);
    } finally {
      setBusy(null);
    }
  };

  const handleEmailRegister = async (event: FormEvent) => {
    event.preventDefault();
    if (busy !== null) return;
    setTouched({ displayName: true, phone: true, email: true, password: true });
    setFormError(null);
    setSuccessMsg(null);

    if (
      validateDisplayName(displayName) ||
      validatePhone(phone) ||
      validateEmail(email) ||
      validatePassword(password)
    ) {
      return;
    }

    setBusy('email');
    try {
      const profile = await registerWithEmail({
        email,
        password,
        displayName,
        phone,
        role,
      });
      setSuccessMsg(t.auth.registerSuccess);
      setProfile(profile);
      navigate(getDefaultRouteForRole(profile.role));
    } catch (error) {
      const key = mapFirebaseAuthError(error);
      setFormError(t.auth.errors[key]);
    } finally {
      setBusy(null);
    }
  };

  const handleGoogleRegister = async () => {
    if (busy !== null) return;
    setFormError(null);
    setSuccessMsg(null);
    setBusy('google');
    try {
      const profile = await signInWithGoogleAccount(role);
      setSuccessMsg(t.auth.registerSuccess);
      setProfile(profile);
      navigate(getDefaultRouteForRole(profile.role));
    } catch (error) {
      const key = mapFirebaseAuthError(error);
      if (key !== 'popup_closed') {
        setFormError(t.auth.errors[key]);
      }
    } finally {
      setBusy(null);
    }
  };

  const roleSelector = (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
        {t.auth.rolePickerLabel}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          aria-pressed={role === 'gym_owner'}
          onClick={() => setRole('gym_owner')}
          className={[
            'rounded-xl border p-3 text-start transition-colors cursor-pointer',
            role === 'gym_owner'
              ? 'border-[#064E3B] bg-emerald-900/5 dark:border-emerald-400 dark:bg-emerald-500/10'
              : 'border-[#E3E6E8] bg-white hover:bg-[#F6F7F8] dark:border-[#232F29] dark:bg-[#0B100E] dark:hover:bg-[#18211D]',
          ].join(' ')}
        >
          <p className="text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
            {t.auth.roleOwnerTitle}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
            {t.auth.roleOwnerDesc}
          </p>
        </button>

        <button
          type="button"
          aria-pressed={role === 'member'}
          onClick={() => setRole('member')}
          className={[
            'rounded-xl border p-3 text-start transition-colors cursor-pointer',
            role === 'member'
              ? 'border-[#064E3B] bg-emerald-900/5 dark:border-emerald-400 dark:bg-emerald-500/10'
              : 'border-[#E3E6E8] bg-white hover:bg-[#F6F7F8] dark:border-[#232F29] dark:bg-[#0B100E] dark:hover:bg-[#18211D]',
          ].join(' ')}
        >
          <p className="text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
            {t.auth.roleMemberTitle}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
            {t.auth.roleMemberDesc}
          </p>
        </button>
      </div>
      <p className="text-[11px] leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
        {t.auth.roleSecurityNote}
      </p>
    </div>
  );

  if (needsRoleOnboarding) {
    return (
      <AuthLayout>
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[#064E3B] dark:text-emerald-400">
            {t.register.kicker}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[#0B120F] dark:text-[#F4F7F5]">
            {t.register.completeRoleTitle}
          </h1>
          <p className="text-sm leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
            {t.register.completeRoleDescription}
          </p>
        </div>

        {formError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-300/80 bg-red-50/90 p-3.5 text-xs font-medium text-red-800 dark:border-red-500/30 dark:bg-red-950/35 dark:text-red-300"
          >
            {formError}
          </div>
        ) : null}

        {roleSelector}

        <Button
          className="w-full min-h-[44px]"
          disabled={busy !== null}
          onClick={() => void handleCompleteOnboarding()}
        >
          {busy === 'onboarding' ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          ) : null}
          <span>
            {busy === 'onboarding' ? t.register.submittingButton : t.register.completeRoleSubmit}
          </span>
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-[#064E3B] dark:text-emerald-400">
          {t.register.kicker}
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-[#0B120F] dark:text-[#F4F7F5]">
          {t.register.title}
        </h1>
        <p className="text-sm leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
          {t.register.description}
        </p>
      </div>

      {formError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-300/80 bg-red-50/90 p-3.5 text-xs font-medium leading-relaxed text-red-800 dark:border-red-500/30 dark:bg-red-950/35 dark:text-red-300"
        >
          {formError}
        </div>
      ) : null}

      {successMsg ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-300/80 bg-emerald-50/90 p-3.5 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      ) : null}

      {roleSelector}

      <Button
        variant="outline"
        className="w-full min-h-[42px]"
        disabled={busy !== null}
        onClick={() => void handleGoogleRegister()}
      >
        {busy === 'google' ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
        ) : (
          <GoogleIcon />
        )}
        <span>{busy === 'google' ? t.auth.googleLoading : t.auth.googleButton}</span>
      </Button>

      <div className="flex items-center gap-3 text-xs text-[#596460] dark:text-[#9CA8A3]">
        <span className="h-px flex-1 bg-[#E3E6E8] dark:bg-[#232F29]" />
        <span>{t.auth.orDivider}</span>
        <span className="h-px flex-1 bg-[#E3E6E8] dark:bg-[#232F29]" />
      </div>

      <form onSubmit={(e) => void handleEmailRegister(e)} noValidate className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field
            id="reg-name"
            label={t.register.fullNameLabel}
            error={nameIssue ? t.login.validation[nameIssue] : null}
          >
            <input
              id="reg-name"
              type="text"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              onBlur={() => setTouched((prev) => ({ ...prev, displayName: true }))}
              placeholder={t.register.fullNamePlaceholder}
              aria-invalid={Boolean(nameIssue)}
              className={inputClassName}
            />
          </Field>

          <Field
            id="reg-phone"
            label={t.register.phoneLabel}
            error={phoneIssue ? t.login.validation[phoneIssue] : null}
          >
            <input
              id="reg-phone"
              type="tel"
              dir="ltr"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              onBlur={() => setTouched((prev) => ({ ...prev, phone: true }))}
              placeholder={t.register.phonePlaceholder}
              aria-invalid={Boolean(phoneIssue)}
              className={`${inputClassName} text-start`}
            />
          </Field>
        </div>

        <Field
          id="reg-email"
          label={t.login.emailLabel}
          error={emailIssue ? t.login.validation[emailIssue] : null}
        >
          <input
            id="reg-email"
            type="email"
            dir="ltr"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
            placeholder={t.login.emailPlaceholder}
            className={`${inputClassName} text-start`}
          />
        </Field>

        <Field
          id="reg-password"
          label={t.login.passwordLabel}
          error={passwordIssue ? t.login.validation[passwordIssue] : null}
        >
          <div className="relative">
            <input
              id="reg-password"
              type={showPassword ? 'text' : 'password'}
              dir={password ? 'ltr' : dir}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
              placeholder={t.login.passwordPlaceholder}
              className={`${inputClassName} ${dir === 'rtl' ? 'pl-11' : 'pr-11'} text-start`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? t.login.hidePassword : t.login.showPassword}
              className="absolute inset-y-0 end-0 flex w-11 items-center justify-center text-[#596460] hover:text-[#0B120F] dark:text-[#9CA8A3] dark:hover:text-[#F4F7F5] cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </Field>

        <Button
          type="submit"
          disabled={busy !== null}
          className="w-full min-h-[44px]"
        >
          {busy === 'email' ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          ) : null}
          <span>{busy === 'email' ? t.register.submittingButton : t.register.submitButton}</span>
        </Button>
      </form>

      <p className="text-center text-sm text-[#596460] dark:text-[#9CA8A3]">
        {t.register.hasAccountPrompt}{' '}
        <button
          type="button"
          onClick={() => navigate('login')}
          className="font-semibold text-[#064E3B] hover:underline dark:text-emerald-400 cursor-pointer"
        >
          {t.register.signInLink}
        </button>
      </p>
    </AuthLayout>
  );
}
