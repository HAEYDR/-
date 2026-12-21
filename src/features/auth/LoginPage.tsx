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
  signInWithEmailAccount,
  signInWithGoogleAccount,
} from '../../core/services/authService';
import {
  validateEmail,
  validatePassword,
  type AuthValidationIssue,
} from '../../core/validation/auth';
import { AuthLayout } from './AuthLayout';

function formatErrorDetails(error: unknown): string {
  if (error instanceof Error) {
    const code =
      'code' in error && (error as { code?: unknown }).code !== undefined
        ? String((error as { code?: unknown }).code)
        : '';
    return code ? `${code}: ${error.message}` : error.message || error.name;
  }
  if (typeof error === 'object' && error !== null) {
    try {
      const json = JSON.stringify(error);
      if (json && json !== '{}') return json;
    } catch {
      // ignore
    }
    const keys = Object.getOwnPropertyNames(error);
    if (keys.length > 0) {
      return keys
        .map((k) => `${k}=${String((error as Record<string, unknown>)[k])}`)
        .join(', ');
    }
  }
  return String(error);
}

export function LoginPage() {
  const { t, dir, navigate } = useApp();
  const { authReady, profileLoading, profile, needsRoleOnboarding, setProfile, refreshProfile } =
    useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState({ email: false, password: false });
  const [busy, setBusy] = useState<'email' | 'google' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (authReady && !profileLoading && profile && !needsRoleOnboarding && busy === null) {
      navigate(getDefaultRouteForRole(profile.role));
    }
  }, [authReady, profileLoading, profile, needsRoleOnboarding, busy, navigate]);

  const emailIssue: AuthValidationIssue | null = touched.email
    ? validateEmail(email)
    : null;
  const passwordIssue: AuthValidationIssue | null = touched.password
    ? validatePassword(password)
    : null;

  const inputClassName =
    'min-h-[44px] w-full rounded-lg border border-[#D4D9DC] bg-white px-3.5 py-2 text-sm text-[#0B120F] placeholder:text-[#84908C] ' +
    'focus:border-[#064E3B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] ' +
    'dark:border-[#2A3831] dark:bg-[#0B100E] dark:text-[#F4F7F5] dark:placeholder:text-[#66746F] dark:focus:border-emerald-400 dark:focus-visible:outline-emerald-400';

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy !== null) return;
    setTouched({ email: true, password: true });
    setFormError(null);
    setSuccessMsg(null);

    const eErr = validateEmail(email);
    const pErr = validatePassword(password);
    if (eErr || pErr) {
      return;
    }

    setBusy('email');
    try {
      const profile = await signInWithEmailAccount(email, password);
      if (profile) {
        setSuccessMsg(t.auth.loginSuccess);
        setProfile(profile);
        navigate(getDefaultRouteForRole(profile.role));
      } else {
        await refreshProfile();
        navigate('register');
      }
    } catch (error) {
      const key = mapFirebaseAuthError(error);
      setFormError(t.auth.errors[key]);
    } finally {
      setBusy(null);
    }
  };

  const handleGoogleSignIn = async () => {
    if (busy !== null) return;
    setFormError(null);
    setSuccessMsg(null);
    setBusy('google');
    try {
      const profile = await signInWithGoogleAccount('member');
      setSuccessMsg(t.auth.loginSuccess);
      setProfile(profile);
      navigate(getDefaultRouteForRole(profile.role));
    } catch (error) {
      const key = mapFirebaseAuthError(error);
      const details = formatErrorDetails(error);
      if (key !== 'popup_closed') {
        setFormError(`${t.auth.errors[key]} [${details}]`);
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <AuthLayout>
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-[#064E3B] dark:text-emerald-400">
          {t.login.kicker}
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-[#0B120F] dark:text-[#F4F7F5]">
          {t.login.title}
        </h1>
        <p className="text-sm leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
          {t.login.description}
        </p>
      </div>

      {formError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-300/80 bg-red-50/90 p-3.5 text-xs font-medium leading-relaxed text-red-800 dark:border-red-500/30 dark:bg-red-950/35 dark:text-red-300 break-all"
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

      <Button
        variant="outline"
        className="w-full min-h-[44px]"
        disabled={busy !== null}
        onClick={() => void handleGoogleSignIn()}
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

      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
        <Field
          id="login-email"
          label={t.login.emailLabel}
          error={emailIssue ? t.login.validation[emailIssue] : null}
        >
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            dir="ltr"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
            placeholder={t.login.emailPlaceholder}
            aria-invalid={Boolean(emailIssue)}
            className={`${inputClassName} text-start`}
          />
        </Field>

        <Field
          id="login-password"
          label={t.login.passwordLabel}
          error={passwordIssue ? t.login.validation[passwordIssue] : null}
        >
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              dir={password ? 'ltr' : dir}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
              placeholder={t.login.passwordPlaceholder}
              aria-invalid={Boolean(passwordIssue)}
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

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => navigate('forgot-password')}
            className="text-xs font-medium text-[#064E3B] hover:underline dark:text-emerald-400 cursor-pointer"
          >
            {t.login.forgotPasswordLink}
          </button>
        </div>

        <Button
          type="submit"
          disabled={busy !== null}
          className="w-full min-h-[44px]"
        >
          {busy === 'email' ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          ) : null}
          <span>{busy === 'email' ? t.login.submittingButton : t.login.submitButton}</span>
        </Button>
      </form>

      <p className="text-center text-sm text-[#596460] dark:text-[#9CA8A3]">
        {t.login.noAccountPrompt}{' '}
        <button
          type="button"
          onClick={() => navigate('register')}
          className="font-semibold text-[#064E3B] hover:underline dark:text-emerald-400 cursor-pointer"
        >
          {t.login.createAccountLink}
        </button>
      </p>

      <p className="text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
        {t.login.securityNote}
      </p>
    </AuthLayout>
  );
}
