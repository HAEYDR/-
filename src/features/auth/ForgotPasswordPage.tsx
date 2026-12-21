import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { mapFirebaseAuthError } from '../../core/firebase/firestoreErrors';
import { requestPasswordReset } from '../../core/services/authService';
import { validateEmail } from '../../core/validation/auth';
import { AuthLayout } from './AuthLayout';

export function ForgotPasswordPage() {
  const { t, navigate } = useApp();
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const emailIssue = touched ? validateEmail(email) : null;

  const inputClassName =
    'min-h-[44px] w-full rounded-lg border border-[#D4D9DC] bg-white px-3.5 py-2 text-sm text-[#0B120F] placeholder:text-[#84908C] ' +
    'focus:border-[#064E3B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] ' +
    'dark:border-[#2A3831] dark:bg-[#0B100E] dark:text-[#F4F7F5] dark:placeholder:text-[#66746F] dark:focus:border-emerald-400 dark:focus-visible:outline-emerald-400';

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setTouched(true);
    setErrorMessage(null);
    if (validateEmail(email)) {
      return;
    }

    setBusy(true);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (error) {
      const key = mapFirebaseAuthError(error);
      setErrorMessage(t.auth.errors[key]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-[#064E3B] dark:text-emerald-400">
          {t.forgotPassword.kicker}
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-[#0B120F] dark:text-[#F4F7F5]">
          {t.forgotPassword.title}
        </h1>
        <p className="text-sm leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
          {t.forgotPassword.description}
        </p>
      </div>

      {sent ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-300/70 bg-emerald-50/80 p-4 space-y-1.5 dark:border-emerald-500/30 dark:bg-emerald-950/35"
        >
          <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-200">
            {t.forgotPassword.successTitle}
          </p>
          <p className="text-xs leading-relaxed text-emerald-900 dark:text-emerald-200/85">
            {t.forgotPassword.successBody}
          </p>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
          {errorMessage ? (
            <div
              role="alert"
              className="rounded-xl border border-red-300/80 bg-red-50/90 p-3.5 text-xs font-medium text-red-800 dark:border-red-500/30 dark:bg-red-950/35 dark:text-red-300"
            >
              {errorMessage}
            </div>
          ) : null}

          <Field
            id="reset-email"
            label={t.login.emailLabel}
            error={emailIssue ? t.login.validation[emailIssue] : null}
          >
            <input
              id="reset-email"
              type="email"
              dir="ltr"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              onBlur={() => setTouched(true)}
              placeholder={t.login.emailPlaceholder}
              className={`${inputClassName} text-start`}
            />
          </Field>

          <Button type="submit" disabled={busy} className="w-full min-h-[44px]">
            {busy ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : null}
            <span>{busy ? t.forgotPassword.submittingButton : t.forgotPassword.submitButton}</span>
          </Button>
        </form>
      )}

      <p className="text-center text-sm text-[#596460] dark:text-[#9CA8A3]">
        <button
          type="button"
          onClick={() => navigate('login')}
          className="font-semibold text-[#064E3B] hover:underline dark:text-emerald-400 cursor-pointer"
        >
          {t.forgotPassword.backToLogin}
        </button>
      </p>
    </AuthLayout>
  );
}
