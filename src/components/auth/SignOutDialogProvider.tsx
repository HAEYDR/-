import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { LogOut } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useAuth } from '../../app/AuthContext';
import { logger } from '../../core/logger/logger';
import { Button } from '../ui/Button';

interface SignOutDialogContextValue {
  requestSignOut: () => void;
  isOpen: boolean;
}

const SignOutDialogContext = createContext<SignOutDialogContextValue | null>(null);

export function SignOutDialogProvider({ children }: { children: ReactNode }) {
  const { t, navigate, setMobileMenuOpen } = useApp();
  const { signOut, signingOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  const requestSignOut = useCallback(() => {
    setErrorMsg(null);
    setMobileMenuOpen(false);
    setOpen(true);
  }, [setMobileMenuOpen]);

  const handleClose = useCallback(() => {
    if (signingOut) return;
    setErrorMsg(null);
    setOpen(false);
  }, [signingOut]);

  const handleConfirm = useCallback(async () => {
    setErrorMsg(null);
    try {
      await signOut();
      setOpen(false);
      navigate('login');
    } catch (error) {
      logger.error('auth', 'Sign-out failed', { error });
      setErrorMsg(t.signOutDialog.errorMessage);
    }
  }, [signOut, navigate, t.signOutDialog.errorMessage]);

  useEffect(() => {
    if (!open) return;
    cancelBtnRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !signingOut) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, signingOut]);

  const value = useMemo<SignOutDialogContextValue>(
    () => ({ requestSignOut, isOpen: open }),
    [requestSignOut, open]
  );

  return (
    <SignOutDialogContext.Provider value={value}>
      {children}
      {open ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="signout-dialog-title"
          aria-describedby="signout-dialog-desc"
        >
          <div
            className="absolute inset-0 bg-slate-950/55 backdrop-blur-[1px]"
            onClick={handleClose}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700 dark:bg-red-950/45 dark:text-red-400">
                <LogOut className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <h2
                  id="signout-dialog-title"
                  className="text-lg font-bold text-slate-900 dark:text-slate-50"
                >
                  {t.signOutDialog.title}
                </h2>
                <p
                  id="signout-dialog-desc"
                  className="text-sm leading-relaxed text-slate-600 dark:text-slate-400"
                >
                  {t.signOutDialog.description}
                </p>
              </div>
            </div>

            {errorMsg ? (
              <div
                role="alert"
                className="rounded-lg border border-red-300/80 bg-red-50/90 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-500/30 dark:bg-red-950/35 dark:text-red-300"
              >
                {errorMsg}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <Button
                ref={cancelBtnRef}
                variant="outline"
                disabled={signingOut}
                onClick={handleClose}
              >
                {t.signOutDialog.cancelButton}
              </Button>
              <Button
                variant="danger"
                disabled={signingOut}
                onClick={() => void handleConfirm()}
              >
                {signingOut ? t.signOutDialog.confirmingButton : t.signOutDialog.confirmButton}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </SignOutDialogContext.Provider>
  );
}

export function useSignOutDialog(): SignOutDialogContextValue {
  const ctx = useContext(SignOutDialogContext);
  if (!ctx) {
    throw new Error('useSignOutDialog must be used within SignOutDialogProvider');
  }
  return ctx;
}
