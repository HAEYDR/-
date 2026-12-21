import { useState } from 'react';
import { LogOut, MailWarning, RefreshCw, Send } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useAuth } from '../../app/AuthContext';
import { requiresEmailVerification } from '../../core/auth/verification';
import { mapFirebaseAuthError } from '../../core/firebase/firestoreErrors';
import { resendVerificationEmail } from '../../core/services/authService';
import { Button } from '../ui/Button';
import { useSignOutDialog } from './SignOutDialogProvider';

export interface VerifyEmailBannerProps {
  showSignOut?: boolean;
  title?: string;
  body?: string;
}

export function VerifyEmailBanner({
  showSignOut = false,
  title,
  body,
}: VerifyEmailBannerProps) {
  const { t } = useApp();
  const { profile, firebaseUser, emailVerified, providerIds, refreshVerification } = useAuth();
  const { requestSignOut } = useSignOutDialog();
  const [busy, setBusy] = useState<'resend' | 'refresh' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'info' | 'ok' | 'err'; text: string } | null>(
    null
  );

  if (
    !firebaseUser ||
    !profile ||
    !requiresEmailVerification({ emailVerified, providerIds, role: profile.role })
  ) {
    return null;
  }

  const handleResend = async () => {
    setBusy('resend');
    setFeedback(null);
    try {
      await resendVerificationEmail();
      setFeedback({ type: 'ok', text: t.verification.resentMessage });
    } catch (error) {
      const key = mapFirebaseAuthError(error);
      setFeedback({ type: 'err', text: t.auth.errors[key] });
    } finally {
      setBusy(null);
    }
  };

  const handleRefresh = async () => {
    setBusy('refresh');
    setFeedback(null);
    try {
      const verified = await refreshVerification();
      setFeedback({
        type: verified ? 'ok' : 'info',
        text: verified ? t.verification.verifiedMessage : t.verification.stillUnverifiedMessage,
      });
    } catch (error) {
      const key = mapFirebaseAuthError(error);
      setFeedback({ type: 'err', text: t.auth.errors[key] });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      role="status"
      className="rounded-xl border border-amber-300/80 bg-amber-50/85 p-4 sm:p-5 dark:border-amber-500/35 dark:bg-amber-950/30 space-y-3.5"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
          <MailWarning className="h-4.5 w-4.5" aria-hidden="true" />
        </div>
        <div className="space-y-1 min-w-0">
          <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">
            {title ?? t.verification.bannerTitle}
          </p>
          <p className="text-xs leading-relaxed text-amber-900/90 dark:text-amber-200/85">
            {body ?? t.verification.bannerBody}
          </p>
          <p className="text-[11px] leading-relaxed text-amber-800/85 dark:text-amber-300/80">
            {t.verification.autoRefreshHint}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <Button
          size="sm"
          variant="outline"
          disabled={busy !== null}
          onClick={() => void handleResend()}
        >
          <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {busy === 'resend' ? t.verification.resendingButton : t.verification.resendButton}
          </span>
        </Button>
        <Button size="sm" disabled={busy !== null} onClick={() => void handleRefresh()}>
          <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {busy === 'refresh' ? t.verification.refreshingButton : t.verification.refreshButton}
          </span>
        </Button>
        {showSignOut ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy !== null}
            onClick={requestSignOut}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.nav.signOut}</span>
          </Button>
        ) : null}
      </div>

      {feedback ? (
        <p
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={[
            'text-xs font-medium',
            feedback.type === 'ok'
              ? 'text-emerald-800 dark:text-emerald-300'
              : feedback.type === 'err'
                ? 'text-red-800 dark:text-red-300'
                : 'text-amber-950 dark:text-amber-100',
          ].join(' ')}
        >
          {feedback.text}
        </p>
      ) : null}
    </div>
  );
}
