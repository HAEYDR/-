import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useAuth } from '../../app/AuthContext';
import { Button } from '../ui/Button';
import { Surface } from '../ui/Surface';
import { canAccessRoute, getDefaultRouteForRole } from '../../core/auth/rbac';
import type { RouteId } from '../../types/app';

export interface ProtectedRouteProps {
  route: RouteId;
  children: ReactNode;
}

export function ProtectedRoute({ route, children }: ProtectedRouteProps) {
  const { t, navigate } = useApp();
  const { authReady, profileLoading, profile } = useAuth();

  if (!authReady || profileLoading) {
    return (
      <Surface className="py-12 text-center">
        <p className="text-sm font-medium text-[#596460] dark:text-[#9CA8A3]">
          {t.guards.loading}
        </p>
      </Surface>
    );
  }

  const decision = canAccessRoute(route, profile);
  if (decision.allowed) {
    return <>{children}</>;
  }

  if (decision.reason === 'unauthenticated') {
    return (
      <Surface className="mx-auto max-w-lg space-y-5 py-10 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#EFF1F2] text-[#064E3B] dark:bg-[#18211D] dark:text-emerald-400">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-bold text-[#0B120F] dark:text-[#F4F7F5]">
            {t.guards.unauthenticatedTitle}
          </h1>
          <p className="text-sm text-[#596460] dark:text-[#9CA8A3]">
            {t.guards.unauthenticatedBody}
          </p>
        </div>
        <div className="flex justify-center">
          <Button onClick={() => navigate('login')}>{t.guards.goToLogin}</Button>
        </div>
      </Surface>
    );
  }

  if (decision.reason === 'suspended') {
    return (
      <Surface className="mx-auto max-w-lg space-y-4 py-10 text-center">
        <h1 className="text-xl font-bold text-red-700 dark:text-red-400">
          {t.guards.suspendedTitle}
        </h1>
        <p className="text-sm text-[#596460] dark:text-[#9CA8A3]">
          {t.guards.suspendedBody}
        </p>
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => navigate('home')}>
            {t.login.backToHome}
          </Button>
        </div>
      </Surface>
    );
  }

  return (
    <Surface className="mx-auto max-w-lg space-y-5 py-10 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400">
        <Lock className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="space-y-1.5">
        <h1 className="text-xl font-bold text-[#0B120F] dark:text-[#F4F7F5]">
          {t.guards.forbiddenTitle}
        </h1>
        <p className="text-sm text-[#596460] dark:text-[#9CA8A3]">
          {t.guards.forbiddenBody}
        </p>
      </div>
      {profile ? (
        <div className="flex justify-center">
          <Button onClick={() => navigate(getDefaultRouteForRole(profile.role))}>
            {t.guards.goToMyDashboard}
          </Button>
        </div>
      ) : null}
    </Surface>
  );
}
