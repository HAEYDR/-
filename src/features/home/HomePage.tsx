import { ArrowLeft, ArrowRight, Building2, Check, ShieldCheck, UserCheck } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useAuth } from '../../app/AuthContext';
import { BrandMark } from '../../components/ui/BrandMark';
import { Button } from '../../components/ui/Button';
import { Surface } from '../../components/ui/Surface';
import { PlatformPricingCards } from '../../components/subscriptions/PlatformPricingCards';
import { getDefaultRouteForRole } from '../../core/auth/rbac';
import { getIntegrationStates } from '../../core/services/readiness';
import type { IntegrationState } from '../../types/app';

export function HomePage() {
  const { t, dir, navigate } = useApp();
  const { profile } = useAuth();
  const integrationStates = getIntegrationStates();
  const ForwardArrow = dir === 'rtl' ? ArrowLeft : ArrowRight;

  const roleCards = [
    {
      key: 'superAdmin',
      icon: ShieldCheck,
      ...t.home.roleCards.superAdmin,
    },
    {
      key: 'gymOwner',
      icon: Building2,
      ...t.home.roleCards.gymOwner,
    },
    {
      key: 'member',
      icon: UserCheck,
      ...t.home.roleCards.member,
    },
  ];

  const pillars = [
    { index: '01.', ...t.home.layers.presentation },
    { index: '02.', ...t.home.layers.i18n },
    { index: '03.', ...t.home.layers.observability },
    { index: '04.', ...t.home.layers.integrations },
    { index: '05.', ...t.home.layers.mobile },
    { index: '06.', ...t.home.layers.security },
  ];

  const getIntegrationMeta = (state: IntegrationState) => {
    switch (state.id) {
      case 'firebase-auth':
        return {
          ...t.home.integrationItems.firebaseAuth,
          statusText: state.configured
            ? t.home.statusConfigured
            : t.home.statusAwaitingSetup,
        };
      case 'firestore':
        return {
          ...t.home.integrationItems.firestore,
          statusText: state.configured
            ? t.home.statusConfigured
            : t.home.statusAwaitingSetup,
        };
      case 'backend-api':
        return {
          ...t.home.integrationItems.backendApi,
          statusText: state.configured
            ? t.home.statusConfigured
            : t.home.statusAwaitingSetup,
        };
      case 'capacitor':
        return {
          ...t.home.integrationItems.capacitor,
          statusText: t.home.statusPrepared,
        };
    }
  };

  return (
    <div className="space-y-10 sm:space-y-12">
      <section className="rounded-2xl border border-[#E3E6E8] bg-white p-6 sm:p-8 dark:border-[#232F29] dark:bg-[#121916]">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-4 max-w-3xl">
            <div className="flex items-center gap-3">
              <BrandMark className="h-11 w-11" />
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-[#064E3B] dark:text-emerald-400">
                  {t.home.kicker}
                </p>
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {t.brand.subtitle}
                </p>
              </div>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0B120F] dark:text-[#F4F7F5] leading-tight">
              {t.home.title}
            </h1>
            <p className="text-base leading-relaxed text-[#596460] dark:text-[#9CA8A3] max-w-2xl">
              {t.home.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {profile ? (
              <Button onClick={() => navigate(getDefaultRouteForRole(profile.role))}>
                <span>{t.home.dashboardAction}</span>
                <ForwardArrow className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Button>
            ) : (
              <>
                <Button onClick={() => navigate('register')}>
                  <span>{t.home.primaryAction}</span>
                  <ForwardArrow className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Button>
                <Button variant="outline" onClick={() => navigate('login')}>
                  {t.home.secondaryAction}
                </Button>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="space-y-5">
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold text-[#0B120F] dark:text-[#F4F7F5]">
            {t.home.rolesHeading}
          </h2>
          <p className="text-sm text-[#596460] dark:text-[#9CA8A3] max-w-2xl">
            {t.home.rolesSubheading}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {roleCards.map((card) => {
            const Icon = card.icon;
            return (
              <Surface key={card.key} className="flex flex-col gap-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-900/10 text-[#064E3B] dark:bg-emerald-500/15 dark:text-emerald-300">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                    {card.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
                    {card.detail}
                  </p>
                </div>
                <ul className="mt-auto space-y-2 border-t border-[#E3E6E8] pt-4 text-xs text-[#3F4A46] dark:border-[#232F29] dark:text-[#C7D0CC]">
                  {[card.point1, card.point2, card.point3].map((point) => (
                    <li key={point} className="flex items-start gap-2">
                      <Check
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#064E3B] dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <span className="leading-relaxed">{point}</span>
                    </li>
                  ))}
                </ul>
              </Surface>
            );
          })}
        </div>
      </section>

      <section className="space-y-5">
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold text-[#0B120F] dark:text-[#F4F7F5]">
            {t.pricing.sectionTitle}
          </h2>
          <p className="text-sm text-[#596460] dark:text-[#9CA8A3] max-w-2xl">
            {t.pricing.sectionSubtitle}
          </p>
        </div>

        <PlatformPricingCards readOnly />
      </section>

      <section className="space-y-5">
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold text-[#0B120F] dark:text-[#F4F7F5]">
            {t.home.capabilitiesHeading}
          </h2>
          <p className="text-sm text-[#596460] dark:text-[#9CA8A3] max-w-2xl">
            {t.home.capabilitiesSubheading}
          </p>
        </div>

        <Surface padded={false} className="overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 divide-[#E3E6E8] dark:divide-[#232F29]">
            {pillars.map((pillar, idx) => {
              const borderClasses = [
                'p-6 space-y-2',
                'md:border-b md:border-[#E3E6E8] md:dark:border-[#232F29]',
                idx >= 4 ? 'md:border-b-0' : '',
                idx >= 3
                  ? 'lg:border-b-0'
                  : 'lg:border-b lg:border-[#E3E6E8] lg:dark:border-[#232F29]',
                idx % 2 === 0
                  ? 'md:border-e md:border-[#E3E6E8] md:dark:border-[#232F29]'
                  : 'md:border-e-0',
                idx % 3 !== 2
                  ? 'lg:border-e lg:border-[#E3E6E8] lg:dark:border-[#232F29]'
                  : 'lg:border-e-0',
              ].join(' ');

              return (
                <article key={pillar.index} className={borderClasses}>
                  <p className="font-mono-tabular text-xs font-semibold text-[#064E3B] dark:text-emerald-400">
                    <span dir="ltr" className="inline-block">
                      {pillar.index}
                    </span>
                  </p>
                  <h3 className="text-base font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                    {pillar.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
                    {pillar.detail}
                  </p>
                </article>
              );
            })}
          </div>
        </Surface>
      </section>

      <section className="space-y-5">
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold text-[#0B120F] dark:text-[#F4F7F5]">
            {t.home.integrationsHeading}
          </h2>
          <p className="text-sm text-[#596460] dark:text-[#9CA8A3] max-w-2xl">
            {t.home.integrationsSubheading}
          </p>
        </div>

        <Surface padded={false} className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-start">
              <thead>
                <tr className="border-b border-[#E3E6E8] bg-[#EFF1F2]/70 dark:border-[#232F29] dark:bg-[#18211D]">
                  <th className="px-5 py-3 text-start text-xs font-semibold text-[#3F4A46] dark:text-[#C7D0CC]">
                    {t.home.integrationTable.service}
                  </th>
                  <th className="px-5 py-3 text-start text-xs font-semibold text-[#3F4A46] dark:text-[#C7D0CC]">
                    {t.home.integrationTable.status}
                  </th>
                  <th className="px-5 py-3 text-start text-xs font-semibold text-[#3F4A46] dark:text-[#C7D0CC]">
                    {t.home.integrationTable.note}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                {integrationStates.map((state) => {
                  const meta = getIntegrationMeta(state);
                  return (
                    <tr
                      key={state.id}
                      className="transition-colors hover:bg-[#F6F7F8] dark:hover:bg-[#18211D]/60"
                    >
                      <td className="px-5 py-4 text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5] whitespace-nowrap">
                        {meta.label}
                      </td>
                      <td className="px-5 py-4 text-sm whitespace-nowrap">
                        <span
                          className={
                            state.configured || state.id === 'capacitor'
                              ? 'font-medium text-[#064E3B] dark:text-emerald-400'
                              : 'font-medium text-[#596460] dark:text-[#9CA8A3]'
                          }
                        >
                          {meta.statusText}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-sm leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
                        {meta.note}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Surface>
      </section>

      <footer className="border-t border-[#E3E6E8] pt-6 text-xs text-[#596460] dark:border-[#232F29] dark:text-[#9CA8A3]">
        {t.home.footerNote}
      </footer>
    </div>
  );
}
