import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  KeyRound,
  QrCode,
  Shield,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, setInMemoryBearerToken } from '../lib/api';
import { signInWithGoogle } from '../lib/firebase';
import { compressImageFileToDataUrl } from '../lib/image-compression';
import { IRAQI_GOVERNORATES } from '../lib/iraqi-governorates';
import { extractInviteCodeFromInput } from '../lib/subscription-logic';
import type { AppLang } from '../i18n/translations';
import type { AuthUser, DemoAccountPreset } from '../types/auth';
import { BrandMark } from './BrandMark';
import { LegalModal } from './LegalModal';

interface AuthPortalProps {
  lang: AppLang;
  initialTab?: 'login' | 'register' | 'register_member' | 'demo';
  initialInviteCode?: string;
  onAuthenticated: (user: AuthUser) => void;
  onBackHome: () => void;
}

interface InvitedGymPreview {
  id: number;
  name: string;
  city: string;
  address: string | null;
  logoUrl: string | null;
  inviteCode: string;
  status: string;
}

export const AuthPortal: React.FC<AuthPortalProps> = ({
  lang,
  initialTab = 'login',
  initialInviteCode = '',
  onAuthenticated,
  onBackHome,
}) => {
  const [tab, setTab] = useState<'login' | 'register' | 'register_member' | 'forgot' | 'demo' | 'platform_owner'>(initialTab);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // Platform Owner access
  const [ownerStatus, setOwnerStatus] = useState<{
    hasSuperAdmin: boolean;
    passcodeEnabled: boolean;
    googleOwnerEmailConfigured: boolean;
  } | null>(null);
  const [ownerPasscode, setOwnerPasscode] = useState('');
  const [bootstrapFullName, setBootstrapFullName] = useState('');
  const [bootstrapEmail, setBootstrapEmail] = useState('');
  const [bootstrapPassword, setBootstrapPassword] = useState('');

  // Gym registration
  const [gymName, setGymName] = useState('');
  const [city, setCity] = useState('بغداد');
  const [gymAddress, setGymAddress] = useState('');
  const [gymLogoDataUrl, setGymLogoDataUrl] = useState<string | null>(null);
  const [gymLogoName, setGymLogoName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);
  const [pendingFirebaseToken, setPendingFirebaseToken] = useState<string | null>(null);

  // Member registration via invite code / QR
  const [inviteInput, setInviteInput] = useState(initialInviteCode);
  const [invitedGym, setInvitedGym] = useState<InvitedGymPreview | null>(null);
  const [inviteLookupError, setInviteLookupError] = useState<string | null>(null);
  const [lookingUpInvite, setLookingUpInvite] = useState(false);
  const [memberFullName, setMemberFullName] = useState('');
  const [memberPhone, setMemberPhone] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberPassword, setMemberPassword] = useState('');
  const [memberAvatarDataUrl, setMemberAvatarDataUrl] = useState<string | null>(null);
  const [memberAvatarName, setMemberAvatarName] = useState('');
  const [memberTermsAccepted, setMemberTermsAccepted] = useState(false);

  // Forgot & Reset password
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const [showResetCodeForm, setShowResetCodeForm] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [loginSuccessNote, setLoginSuccessNote] = useState<string | null>(null);

  // Demo accounts
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountPreset[]>([]);
  const [demoModeEnabled, setDemoModeEnabled] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ accounts: DemoAccountPreset[]; demoModeEnabled?: boolean }>('/api/auth/demo-accounts')
      .then((res) => {
        const enabled = res.demoModeEnabled !== false && (res.accounts || []).length > 0;
        setDemoAccounts(res.accounts || []);
        setDemoModeEnabled(enabled);
        if (!enabled && initialTab === 'demo') {
          setTab('login');
        }
      })
      .catch(() => {
        setDemoModeEnabled(false);
      });

    apiFetch<{
      hasSuperAdmin: boolean;
      passcodeEnabled: boolean;
      googleOwnerEmailConfigured: boolean;
    }>('/api/auth/platform-owner-status')
      .then(setOwnerStatus)
      .catch(() => {});
  }, [initialTab]);

  const lookupInviteCode = async (raw: string) => {
    const code = extractInviteCodeFromInput(raw);
    if (code.length < 4) {
      setInvitedGym(null);
      setInviteLookupError(null);
      return;
    }
    setLookingUpInvite(true);
    setInviteLookupError(null);
    try {
      const res = await apiFetch<{ gym: InvitedGymPreview }>(`/api/auth/gym-invite/${encodeURIComponent(code)}`);
      setInvitedGym(res.gym);
    } catch (err) {
      setInvitedGym(null);
      setInviteLookupError(
        err instanceof Error
          ? err.message
          : (lang === 'ar' ? 'تعذر العثور على الصالة بهذا الرمز.' : 'Gym invite code not found.'),
      );
    } finally {
      setLookingUpInvite(false);
    }
  };

  useEffect(() => {
    if (tab !== 'register_member') return;
    const code = extractInviteCodeFromInput(inviteInput);
    if (code.length < 6) {
      setInvitedGym(null);
      setInviteLookupError(null);
      return;
    }
    const timer = setTimeout(() => {
      void lookupInviteCode(inviteInput);
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inviteInput, tab]);

  const handleGymLogoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await compressImageFileToDataUrl(file, { maxDimension: 600, maxBytes: 500 * 1024 });
      setGymLogoDataUrl(res.dataUrl);
      setGymLogoName(res.fileName);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid logo image.');
    }
  };

  const handleMemberAvatarPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await compressImageFileToDataUrl(file, { maxDimension: 500, maxBytes: 400 * 1024 });
      setMemberAvatarDataUrl(res.dataUrl);
      setMemberAvatarName(res.fileName);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid profile photo.');
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setLoginSuccessNote(null);
    try {
      const res = await apiFetch<{ user: AuthUser; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password, rememberMe }),
      });
      setInMemoryBearerToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      const cred = await signInWithGoogle();
      const idToken = await cred.user.getIdToken();
      const res = await apiFetch<{
        user: AuthUser | null;
        token?: string;
        needsRegistration?: boolean;
        firebaseProfile?: { email: string; fullName: string };
      }>('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({ idToken, rememberMe }),
      });

      if (res.user) {
        if (res.token) setInMemoryBearerToken(res.token);
        onAuthenticated(res.user);
      } else if (res.needsRegistration && res.firebaseProfile) {
        setPendingFirebaseToken(idToken);
        setOwnerName(res.firebaseProfile.fullName || '');
        setRegEmail(res.firebaseProfile.email || '');
        setTab('register');
        setError(
          lang === 'ar'
            ? 'أكمل تسجيل صالتك الرياضية لربطها بحساب Google الخاص بك.'
            : 'Complete gym registration to link your Google account.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterGym = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ user: AuthUser; token: string }>('/api/auth/register-gym', {
        method: 'POST',
        body: JSON.stringify({
          gymName,
          city,
          address: gymAddress || undefined,
          logoDataUrl: gymLogoDataUrl || undefined,
          ownerName,
          email: regEmail,
          phone: regPhone,
          password: regPassword || undefined,
          firebaseIdToken: pendingFirebaseToken || undefined,
          termsAccepted,
          preferredLang: lang,
        }),
      });
      setInMemoryBearerToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const extractedCode = extractInviteCodeFromInput(inviteInput);
    if (extractedCode.length < 4) {
      setError(
        lang === 'ar'
          ? 'يرجى إدخال رمز دعوة الصالة أو لصق رابط الدعوة من QR.'
          : 'Please enter a valid gym invite code or QR link.',
      );
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ user: AuthUser; token: string }>('/api/auth/register-member', {
        method: 'POST',
        body: JSON.stringify({
          inviteCode: extractedCode,
          fullName: memberFullName,
          phone: memberPhone,
          email: memberEmail || undefined,
          password: memberPassword,
          avatarDataUrl: memberAvatarDataUrl || undefined,
          termsAccepted: memberTermsAccepted,
          preferredLang: lang,
        }),
      });
      setInMemoryBearerToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Member registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (userId: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ user: AuthUser; token: string }>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      setInMemoryBearerToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login unavailable.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ identifier: forgotIdentifier }),
      });
      setForgotMessage(res.message);
      setShowResetCodeForm(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          token: resetToken.trim().toUpperCase(),
          newPassword: resetNewPassword,
        }),
      });
      setResetToken('');
      setResetNewPassword('');
      setShowResetCodeForm(false);
      setForgotMessage(null);
      setTab('login');
      setLoginSuccessNote(
        lang === 'ar'
          ? 'تم تحديث كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن بكلمتك الجديدة.'
          : 'Password updated successfully. You can now sign in.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  const handlePlatformOwnerPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ user: AuthUser; token: string }>('/api/auth/platform-owner-login', {
        method: 'POST',
        body: JSON.stringify({ passcode: ownerPasscode, rememberMe: true }),
      });
      setInMemoryBearerToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Platform owner login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handlePlatformOwnerBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ user: AuthUser; token: string }>('/api/auth/platform-owner-bootstrap', {
        method: 'POST',
        body: JSON.stringify({
          fullName: bootstrapFullName,
          email: bootstrapEmail,
          password: bootstrapPassword,
          preferredLang: lang,
        }),
      });
      setInMemoryBearerToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Platform owner setup failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-center py-8 px-4">
      <div className="mx-auto w-full max-w-lg space-y-5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
          >
            {lang === 'ar' ? <ArrowRight className="h-4 w-4" /> : <ArrowLeft className="h-4 w-4" />}
            <span>{lang === 'ar' ? 'العودة للرئيسية' : 'Back Home'}</span>
          </button>
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <BrandMark className="h-7 w-7" />
            <span>Gym Manager</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-5">
          <div
            className={`grid ${demoModeEnabled ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-1 rounded-lg bg-slate-100 dark:bg-slate-950 p-1 text-xs font-semibold`}
          >
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError(null);
              }}
              className={`rounded-md py-2 px-1 transition ${
                tab === 'login' ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-white' : 'text-slate-500'
              }`}
            >
              {lang === 'ar' ? 'دخول' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setError(null);
              }}
              className={`rounded-md py-2 px-1 transition ${
                tab === 'register' ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-white' : 'text-slate-500'
              }`}
            >
              {lang === 'ar' ? 'تسجيل صالة' : 'Register Gym'}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register_member');
                setError(null);
              }}
              className={`rounded-md py-2 px-1 transition ${
                tab === 'register_member' ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-white' : 'text-slate-500'
              }`}
            >
              {lang === 'ar' ? 'انضمام عضو' : 'Join Gym'}
            </button>
            {demoModeEnabled && (
              <button
                type="button"
                onClick={() => {
                  setTab('demo');
                  setError(null);
                }}
                className={`rounded-md py-2 px-1 transition ${
                  tab === 'demo' ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-white' : 'text-slate-500'
                }`}
              >
                {lang === 'ar' ? 'حسابات التجربة' : 'Demo'}
              </button>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          {loginSuccessNote && tab === 'login' && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{loginSuccessNote}</span>
            </div>
          )}

          {tab === 'login' && (
            <div className="space-y-4">
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGoogleSignIn()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                <span>{lang === 'ar' ? 'المتابعة عبر حساب Google' : 'Continue with Google'}</span>
              </button>

              <div className="flex items-center gap-3 text-[11px] text-slate-400">
                <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span>{lang === 'ar' ? 'أو بالبريد / الهاتف' : 'OR'}</span>
                <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>

              <form onSubmit={handlePasswordLogin} className="space-y-3">
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={lang === 'ar' ? 'البريد الإلكتروني أو الهاتف أو اسم المستخدم' : 'Email, phone, or username'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={lang === 'ar' ? 'كلمة المرور' : 'Password'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
                <div className="flex items-center justify-between text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-4 w-4 accent-emerald-600"
                    />
                    <span>{lang === 'ar' ? 'تذكرني لمدة 30 يوماً' : 'Remember me'}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setTab('forgot');
                    }}
                    className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                  >
                    {lang === 'ar' ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {loading ? (lang === 'ar' ? 'جاري الدخول...' : 'Signing in...') : (lang === 'ar' ? 'دخول' : 'Sign In')}
                </button>
              </form>
            </div>
          )}

          {tab === 'register' && (
            <form onSubmit={handleRegisterGym} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={gymName}
                  onChange={(e) => setGymName(e.target.value)}
                  placeholder={lang === 'ar' ? 'اسم الصالة الرياضية' : 'Gym Name'}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
                <select
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  aria-label={lang === 'ar' ? 'المحافظة' : 'Governorate'}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {IRAQI_GOVERNORATES.map((g) => (
                    <option key={g.value} value={g.value}>
                      {lang === 'ar' ? g.labelAr : g.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                required
                value={gymAddress}
                onChange={(e) => setGymAddress(e.target.value)}
                placeholder={lang === 'ar' ? 'عنوان الصالة (المنطقة / الشارع / أقرب نقطة دالة)' : 'Gym Full Address'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder={lang === 'ar' ? 'اسم صاحب الصالة الكامل' : 'Owner Full Name'}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
                <input
                  type="tel"
                  required
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder={lang === 'ar' ? 'رقم الهاتف (077...)' : 'Phone'}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <input
                type="email"
                required
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder={lang === 'ar' ? 'البريد الإلكتروني' : 'Email'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
              />
              {!pendingFirebaseToken && (
                <input
                  type="password"
                  minLength={8}
                  required
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder={lang === 'ar' ? 'كلمة مرور (8 أحرف على الأقل)' : 'Password (8+ chars)'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              )}

              <div className="flex items-center gap-3">
                <label className="flex-1 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <Upload className="h-4 w-4 text-emerald-500" />
                  <span className="truncate">
                    {gymLogoName || (lang === 'ar' ? 'رفع شعار الصالة (اختياري)' : 'Upload Gym Logo (Optional)')}
                  </span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleGymLogoPick} className="hidden" />
                </label>
                {gymLogoDataUrl && (
                  <div className="relative h-10 w-10 shrink-0">
                    <img src={gymLogoDataUrl} alt="Gym logo preview" className="h-10 w-10 rounded-lg border object-cover bg-white" />
                    <button
                      type="button"
                      aria-label="Remove logo"
                      onClick={() => {
                        setGymLogoDataUrl(null);
                        setGymLogoName('');
                      }}
                      className="absolute -top-1.5 -end-1.5 rounded-full bg-rose-600 p-0.5 text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-emerald-600"
                />
                <span>
                  {lang === 'ar' ? 'أوافق على ' : 'I accept the '}
                  <button
                    type="button"
                    onClick={() => setLegalModal('terms')}
                    className="text-emerald-600 dark:text-emerald-400 underline"
                  >
                    {lang === 'ar' ? 'الشروط والأحكام' : 'Terms'}
                  </button>{' '}
                  {lang === 'ar' ? 'و' : 'and '}
                  <button
                    type="button"
                    onClick={() => setLegalModal('privacy')}
                    className="text-emerald-600 dark:text-emerald-400 underline"
                  >
                    {lang === 'ar' ? 'سياسة الخصوصية' : 'Privacy Policy'}
                  </button>
                </span>
              </label>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {loading ? (lang === 'ar' ? 'جاري التسجيل...' : 'Creating...') : (lang === 'ar' ? 'إنشاء حساب الصالة' : 'Create Gym Account')}
              </button>
            </form>
          )}

          {tab === 'register_member' && (
            <form onSubmit={handleRegisterMember} className="space-y-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  {lang === 'ar' ? 'رمز دعوة الصالة أو رابط QR' : 'Gym Invite Code or QR Link'}
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <QrCode className="h-4 w-4 text-emerald-500 absolute top-2.5 start-3" />
                    <input
                      type="text"
                      required
                      value={inviteInput}
                      onChange={(e) => setInviteInput(e.target.value)}
                      placeholder="GYM-XXXXXX"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 ps-9 pe-3 py-2 text-sm font-mono uppercase"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={lookingUpInvite}
                    onClick={() => void lookupInviteCode(inviteInput)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    {lookingUpInvite ? '...' : (lang === 'ar' ? 'تحقق' : 'Check')}
                  </button>
                </div>
                {inviteLookupError && (
                  <p className="text-xs text-rose-500">{inviteLookupError}</p>
                )}
                {invitedGym && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 flex items-center gap-3">
                    {invitedGym.logoUrl ? (
                      <img
                        src={invitedGym.logoUrl}
                        alt={invitedGym.name}
                        className="h-10 w-10 rounded-lg border object-cover bg-white shrink-0"
                      />
                    ) : (
                      <div className="h-10 w-10 rounded-lg bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <Building2 className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0 text-xs">
                      <p className="font-bold text-slate-900 dark:text-slate-100 truncate">{invitedGym.name}</p>
                      <p className="text-slate-500 dark:text-slate-400 truncate">
                        {invitedGym.city}{invitedGym.address ? ` · ${invitedGym.address}` : ''}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <input
                type="text"
                required
                minLength={2}
                value={memberFullName}
                onChange={(e) => setMemberFullName(e.target.value)}
                placeholder={lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="tel"
                  required
                  minLength={6}
                  value={memberPhone}
                  onChange={(e) => setMemberPhone(e.target.value)}
                  placeholder={lang === 'ar' ? 'رقم الهاتف (077...)' : 'Phone Number'}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                />
                <input
                  type="email"
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  placeholder={lang === 'ar' ? 'البريد الإلكتروني (اختياري)' : 'Email (Optional)'}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <input
                type="password"
                minLength={8}
                required
                value={memberPassword}
                onChange={(e) => setMemberPassword(e.target.value)}
                placeholder={lang === 'ar' ? 'كلمة المرور (8 أحرف على الأقل)' : 'Password (8+ chars)'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
              />

              <div className="flex items-center gap-3">
                <label className="flex-1 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <Upload className="h-4 w-4 text-emerald-500" />
                  <span className="truncate">
                    {memberAvatarName || (lang === 'ar' ? 'الصورة الشخصية (اختياري)' : 'Profile Photo (Optional)')}
                  </span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleMemberAvatarPick} className="hidden" />
                </label>
                {memberAvatarDataUrl && (
                  <img src={memberAvatarDataUrl} alt="Avatar preview" className="h-10 w-10 rounded-full border object-cover" />
                )}
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={memberTermsAccepted}
                  onChange={(e) => setMemberTermsAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-emerald-600"
                />
                <span>
                  {lang === 'ar' ? 'أوافق على ' : 'I accept the '}
                  <button
                    type="button"
                    onClick={() => setLegalModal('terms')}
                    className="text-emerald-600 dark:text-emerald-400 underline"
                  >
                    {lang === 'ar' ? 'الشروط والأحكام' : 'Terms'}
                  </button>
                </span>
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {loading
                  ? (lang === 'ar' ? 'جاري التسجيل...' : 'Joining Gym...')
                  : (lang === 'ar' ? 'إنشاء حساب العضو والانضمام' : 'Join Gym & Create Account')}
              </button>
            </form>
          )}

          {tab === 'forgot' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <KeyRound className="h-4 w-4 text-emerald-500" />
                  <span>{lang === 'ar' ? 'استعادة كلمة المرور' : 'Reset Password'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setTab('login');
                  }}
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  {lang === 'ar' ? 'العودة للدخول' : 'Back to Sign In'}
                </button>
              </div>

              <form onSubmit={handleForgotPassword} className="space-y-3">
                <input
                  type="text"
                  required
                  value={forgotIdentifier}
                  onChange={(e) => setForgotIdentifier(e.target.value)}
                  placeholder={lang === 'ar' ? 'أدخل بريدك الإلكتروني أو رقم هاتفك' : 'Email or phone'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
                {forgotMessage && (
                  <p className="text-xs leading-relaxed text-emerald-600 dark:text-emerald-400">{forgotMessage}</p>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {loading ? (lang === 'ar' ? 'جاري الطلب...' : 'Sending...') : (lang === 'ar' ? 'إرسال طلب الاستعادة' : 'Request Recovery Code')}
                </button>
              </form>

              {!showResetCodeForm ? (
                <button
                  type="button"
                  onClick={() => setShowResetCodeForm(true)}
                  className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 underline"
                >
                  {lang === 'ar' ? 'لدي رمز استعادة بالفعل' : 'I already have a recovery code'}
                </button>
              ) : (
                <form onSubmit={handleResetPassword} className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {lang === 'ar'
                      ? 'أدخل رمز الاستعادة وكلمة المرور الجديدة:'
                      : 'Enter recovery code and new password:'}
                  </p>
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder={lang === 'ar' ? 'رمز الاستعادة (مثال: A1B2C3D4)' : 'Recovery code'}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm font-mono uppercase"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    placeholder={lang === 'ar' ? 'كلمة المرور الجديدة (8+ أحرف)' : 'New password (8+ chars)'}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2.5 text-sm font-semibold text-white dark:text-slate-900 disabled:opacity-50"
                  >
                    {loading ? (lang === 'ar' ? 'جاري التحديث...' : 'Updating...') : (lang === 'ar' ? 'تعيين كلمة المرور الجديدة' : 'Reset Password')}
                  </button>
                </form>
              )}
            </div>
          )}

          {tab === 'demo' && (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'ar'
                  ? 'اختر دوراً لتجربة النظام مباشرة ببيانات معزولة:'
                  : 'Select a role to launch the interactive sandbox:'}
              </p>
              {demoAccounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  disabled={loading}
                  onClick={() => void handleDemoLogin(acc.id)}
                  className="w-full flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3 text-start hover:border-emerald-500 transition disabled:opacity-50"
                >
                  <div>
                    <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      {lang === 'ar' ? acc.roleNameAr : acc.roleNameEn}
                    </p>
                    <p className="text-sm font-semibold">{acc.fullName}</p>
                  </div>
                  <span className="text-xs font-semibold text-slate-500">
                    {lang === 'ar' ? 'دخول ←' : 'Enter →'}
                  </span>
                </button>
              ))}
            </div>
          )}

          {tab === 'platform_owner' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Shield className="h-4 w-4 text-emerald-500" />
                  <span>{lang === 'ar' ? 'بوابة المالك الرئيسي للمنصة' : 'Platform Owner Portal'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setTab('login');
                  }}
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  {lang === 'ar' ? 'العودة للدخول' : 'Back'}
                </button>
              </div>

              {ownerStatus?.passcodeEnabled ? (
                <form onSubmit={handlePlatformOwnerPasscode} className="space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'ar'
                      ? 'أدخل رمز الأمان الخاص بالمالك الرئيسي للدخول إلى لوحة السيطرة الكاملة على المنصة.'
                      : 'Enter the Platform Owner security passcode to access full platform controls.'}
                  </p>
                  <input
                    type="password"
                    required
                    value={ownerPasscode}
                    onChange={(e) => setOwnerPasscode(e.target.value)}
                    placeholder={lang === 'ar' ? 'رمز المالك الرئيسي' : 'Platform Owner Passcode'}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {loading
                      ? (lang === 'ar' ? 'جاري التحقق...' : 'Verifying...')
                      : (lang === 'ar' ? 'دخول لوحة المالك الرئيسي' : 'Enter Platform Owner Console')}
                  </button>
                </form>
              ) : ownerStatus && !ownerStatus.hasSuperAdmin ? (
                <form onSubmit={handlePlatformOwnerBootstrap} className="space-y-3">
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {lang === 'ar'
                      ? 'إعداد لمرة واحدة: لم يتم تعيين حساب المالك الرئيسي للمنصة بعد. أنشئ حساب المالك الرئيسي الآن دون التأثير على أي حساب صالة حالي.'
                      : 'One-time setup: Claim the single Platform Owner root account without modifying existing gym accounts.'}
                  </p>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={bootstrapFullName}
                    onChange={(e) => setBootstrapFullName(e.target.value)}
                    placeholder={lang === 'ar' ? 'الاسم الكامل للمالك الرئيسي' : 'Owner Full Name'}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="email"
                    required
                    value={bootstrapEmail}
                    onChange={(e) => setBootstrapEmail(e.target.value)}
                    placeholder={lang === 'ar' ? 'بريد المالك الرئيسي' : 'Platform Owner Email'}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={bootstrapPassword}
                    onChange={(e) => setBootstrapPassword(e.target.value)}
                    placeholder={lang === 'ar' ? 'كلمة مرور قوية (10 أحرف على الأقل)' : 'Strong Password (10+ chars)'}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {loading
                      ? (lang === 'ar' ? 'جاري التفعيل...' : 'Setting Up...')
                      : (lang === 'ar' ? 'تعيين حساب المالك الرئيسي والدخول' : 'Claim Platform Owner & Enter')}
                  </button>
                </form>
              ) : (
                <div className="space-y-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  <p>
                    {lang === 'ar'
                      ? 'حساب المالك الرئيسي مفعل على المنصة. يرجى تسجيل الدخول ببريد المالك الرئيسي وكلمة المرور من شاشة الدخول، أو عبر حساب Google المعتمد.'
                      : 'A Platform Owner account is already active. Please sign in with the owner email/password or approved Google account.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setTab('login');
                    }}
                    className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
                  >
                    {lang === 'ar' ? 'الانتقال لشاشة تسجيل الدخول' : 'Go to Sign In'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="text-center">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setTab(tab === 'platform_owner' ? 'login' : 'platform_owner');
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition"
          >
            <Shield className="h-3.5 w-3.5" />
            <span>
              {tab === 'platform_owner'
                ? (lang === 'ar' ? 'العودة لدخول الصالات والأعضاء' : 'Back to Gym & Member Sign In')
                : (lang === 'ar' ? 'دخول المالك الرئيسي للمنصة' : 'Platform Owner Access')}
            </span>
          </button>
        </div>
      </div>

      <LegalModal
        open={legalModal !== null}
        mode={legalModal || 'terms'}
        lang={lang}
        onClose={() => setLegalModal(null)}
      />
    </div>
  );
};

