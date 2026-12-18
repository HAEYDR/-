import React, { useEffect, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { AuthPortal } from './components/AuthPortal';
import { MarketingWebsite } from './components/MarketingWebsite';
import { OfflineIndicator } from './components/OfflineIndicator';
import { RoleDashboard } from './components/RoleDashboard';
import {
  apiFetch,
  hydrateNativeBearerToken,
  isNativeCapacitorApp,
  setInMemoryBearerToken,
} from './lib/api';
import { logOutFirebase } from './lib/firebase';
import type { AppLang } from './i18n/translations';
import type { AuthUser } from './types/auth';

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [booting, setBooting] = useState(true);
  const [inviteCodeParam] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('invite')?.trim() || '';
  });
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'register_member' | 'demo' | null>(() => {
    if (typeof window === 'undefined') return null;
    const inv = new URLSearchParams(window.location.search).get('invite');
    return inv && inv.trim() ? 'register_member' : null;
  });
  const [lang, setLang] = useState<AppLang>('ar');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  // Sync HTML dir, lang, and .dark class cleanly
  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === 'ar' ? 'rtl' : 'ltr';
    html.classList.toggle('dark', theme === 'dark');
  }, [lang, theme]);

  // Restore session (cookie on Web, Preferences Bearer token on Capacitor native)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await hydrateNativeBearerToken();
        const res = await apiFetch<{ user: AuthUser | null }>('/api/auth/session');
        if (!active) return;
        if (res.user) {
          setUser(res.user);
          setLang(res.user.preferredLang);
          setTheme(res.user.themePreference);
        } else if (isNativeCapacitorApp()) {
          setInMemoryBearerToken(null);
        }
      } catch {
        // Ignore boot network errors; user can log in once connected
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Android hardware back button handling inside Capacitor
  useEffect(() => {
    if (!isNativeCapacitorApp()) return;
    let removeListener: (() => Promise<void>) | undefined;
    try {
      void CapApp.addListener('backButton', ({ canGoBack }) => {
        if (!user && authTab !== null) {
          setAuthTab(null);
        } else if (canGoBack) {
          window.history.back();
        } else {
          void CapApp.minimizeApp().catch(() => {});
        }
      })
        .then((handle) => {
          removeListener = () => handle.remove();
        })
        .catch(() => {});
    } catch {
      // Ignore if native App plugin bridge is unavailable
    }
    return () => {
      if (removeListener) void removeListener().catch(() => {});
    };
  }, [user, authTab]);

  const handleAuthenticated = (nextUser: AuthUser) => {
    setUser(nextUser);
    setLang(nextUser.preferredLang);
    setTheme(nextUser.themePreference);
    setAuthTab(null);
  };

  const handleThemeChange = async (nextTheme: 'dark' | 'light') => {
    setTheme(nextTheme);
    if (user) {
      setUser({ ...user, themePreference: nextTheme });
      try {
        const res = await apiFetch<{ user: AuthUser }>('/api/account/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ themePreference: nextTheme }),
        });
        setUser(res.user);
      } catch {
        // local preference applied immediately; DB sync error non-fatal
      }
    }
  };

  const handleLangChange = async (nextLang: AppLang) => {
    setLang(nextLang);
    if (user) {
      setUser({ ...user, preferredLang: nextLang });
      try {
        const res = await apiFetch<{ user: AuthUser }>('/api/account/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ preferredLang: nextLang }),
        });
        setUser(res.user);
      } catch {
        // non-fatal
      }
    }
  };

  const handleLogout = async (allDevices: boolean) => {
    try {
      await apiFetch(allDevices ? '/api/auth/logout-all' : '/api/auth/logout', {
        method: 'POST',
      });
    } catch {
      // clear client state regardless
    }
    try {
      await logOutFirebase();
    } catch {
      // ignore
    }
    setInMemoryBearerToken(null);
    setUser(null);
    setAuthTab(null);
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center">
        <p className="text-sm font-semibold text-slate-500">
          {lang === 'ar' ? 'جاري تحميل Gym Manager...' : 'Loading Gym Manager...'}
        </p>
      </div>
    );
  }

  return (
    <>
      {user ? (
        <RoleDashboard
          user={user}
          lang={lang}
          theme={theme}
          onThemeChange={handleThemeChange}
          onLangChange={handleLangChange}
          onUserUpdated={(updated) => {
            setUser(updated);
            setLang(updated.preferredLang);
            setTheme(updated.themePreference);
          }}
          onLogout={handleLogout}
        />
      ) : authTab ? (
        <AuthPortal
          lang={lang}
          initialTab={authTab}
          initialInviteCode={inviteCodeParam}
          onAuthenticated={handleAuthenticated}
          onBackHome={() => setAuthTab(null)}
        />
      ) : (
        <MarketingWebsite
          lang={lang}
          theme={theme}
          onToggleTheme={() => void handleThemeChange(theme === 'dark' ? 'light' : 'dark')}
          onToggleLang={() => void handleLangChange(lang === 'ar' ? 'en' : 'ar')}
          onOpenAuth={(tab) => setAuthTab(tab)}
        />
      )}
      <OfflineIndicator lang={lang} />
    </>
  );
}

export default App;
