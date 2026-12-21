import { useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Globe, Moon, Sun } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { BrandMark } from '../../components/ui/BrandMark';

const VIGORA_HERO_IMAGE = '/src/assets/images/vigora_auth_hero_1797673191010.jpg';

export interface AuthLayoutProps {
  children: ReactNode;
}

export function AuthLayout({ children }: AuthLayoutProps) {
  const { t, locale, dir, resolvedTheme, toggleLocale, setTheme, navigate } = useApp();
  const [imageFailed, setImageFailed] = useState(false);

  const BackIcon = dir === 'rtl' ? ArrowRight : ArrowLeft;

  return (
    <div className="min-h-dvh w-full bg-[#F6F7F8] text-[#0B120F] dark:bg-[#0B100E] dark:text-[#F4F7F5] lg:grid lg:h-dvh lg:grid-cols-12 lg:overflow-hidden">
      <div className="flex min-h-dvh flex-col justify-between lg:col-span-7 lg:min-h-0 lg:overflow-y-auto xl:col-span-6 pt-safe pb-safe">
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 px-5 sm:px-8 border-b border-[#E3E6E8] dark:border-[#232F29] bg-white/90 dark:bg-[#121916]/90 backdrop-blur-sm">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="inline-flex min-h-[38px] items-center gap-2 text-sm font-medium text-[#3F4A46] hover:text-[#0B120F] dark:text-[#C7D0CC] dark:hover:text-[#F4F7F5] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BackIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.login.backToHome}</span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLocale}
              aria-label={t.header.languageLabel}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E3E6E8] bg-white px-3 py-1.5 text-xs font-medium text-[#3F4A46] hover:bg-[#EFF1F2] dark:border-[#2A3831] dark:bg-[#121916] dark:text-[#C7D0CC] dark:hover:bg-[#18211D] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{locale === 'ar' ? t.header.switchToEnglish : t.header.switchToArabic}</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              aria-label={resolvedTheme === 'dark' ? t.header.themeLight : t.header.themeDark}
              className="inline-flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-lg border border-[#E3E6E8] bg-white text-[#3F4A46] hover:bg-[#EFF1F2] dark:border-[#2A3831] dark:bg-[#121916] dark:text-[#C7D0CC] dark:hover:bg-[#18211D] cursor-pointer"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        <main className="flex flex-1 items-center justify-center px-5 py-6 sm:px-8">
          <div className="w-full max-w-md rounded-2xl border border-[#E3E6E8] bg-white p-6 sm:p-8 shadow-xs dark:border-[#232F29] dark:bg-[#121916] space-y-5">
            <div className="flex items-center gap-3">
              <BrandMark className="h-10 w-10" />
              <div>
                <span className="block text-lg font-bold tracking-tight text-[#0B120F] dark:text-[#F4F7F5] leading-tight">
                  {t.brand.name}
                </span>
                <span className="block text-xs font-medium text-[#596460] dark:text-[#9CA8A3] leading-tight">
                  {dir === 'rtl' ? t.brand.arabicName : t.brand.subtitle}
                </span>
              </div>
            </div>
            {children}
          </div>
        </main>

        <footer className="shrink-0 px-5 py-4 sm:px-8 border-t border-[#E3E6E8] dark:border-[#232F29] text-xs text-[#596460] dark:text-[#9CA8A3]">
          {t.brand.name} · {t.brand.subtitle}
        </footer>
      </div>

      <aside className="relative hidden overflow-hidden bg-[#064E3B] lg:col-span-5 lg:block xl:col-span-6">
        {!imageFailed ? (
          <img
            src={VIGORA_HERO_IMAGE}
            alt={t.login.imageAlt}
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
            className="h-full w-full object-cover object-center"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-[#064E3B] via-[#043D2E] to-[#0B120F]" />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#04231A]/90 via-[#04231A]/35 to-[#04231A]/15"
          aria-hidden="true"
        />
        <div className="absolute inset-x-0 bottom-0 p-10 text-white space-y-2.5">
          <div className="flex items-center gap-2.5 text-emerald-200 text-xs font-semibold">
            <span>{t.brand.name}</span>
            <span aria-hidden="true">·</span>
            <span>{t.brand.arabicName}</span>
          </div>
          <h2 className="text-2xl font-bold leading-snug max-w-md">
            {t.login.panelCaptionTitle}
          </h2>
          <p className="text-sm leading-relaxed text-emerald-50/85 max-w-md">
            {t.login.panelCaptionBody}
          </p>
        </div>
      </aside>
    </div>
  );
}
