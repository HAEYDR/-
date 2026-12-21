/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';
import { AppProvider, useApp } from './app/AppContext';
import { AuthProvider, useAuth } from './app/AuthContext';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { SignOutDialogProvider } from './components/auth/SignOutDialogProvider';
import { ErrorBoundary } from './components/feedback/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { logger } from './core/logger/logger';
import { getRuntimePlatform, isNativeContainer } from './core/platform/capacitor';
import { ForgotPasswordPage } from './features/auth/ForgotPasswordPage';
import { LoginPage } from './features/auth/LoginPage';
import { RegisterPage } from './features/auth/RegisterPage';
import { AdminDashboard } from './features/dashboards/AdminDashboard';
import { MemberDashboard } from './features/dashboards/MemberDashboard';
import { OwnerDashboard } from './features/dashboards/OwnerDashboard';
import { HomePage } from './features/home/HomePage';
import { SettingsPage } from './features/settings/SettingsPage';

function AppRouter() {
  const { activeRoute } = useApp();
  const { sessionEpoch } = useAuth();

  if (activeRoute === 'login') {
    return <LoginPage key={`login-${sessionEpoch}`} />;
  }
  if (activeRoute === 'register') {
    return <RegisterPage key={`register-${sessionEpoch}`} />;
  }
  if (activeRoute === 'forgot-password') {
    return <ForgotPasswordPage key={`forgot-${sessionEpoch}`} />;
  }

  let content = <HomePage />;
  if (activeRoute === 'settings') {
    content = <SettingsPage key={`settings-${sessionEpoch}`} />;
  } else if (activeRoute === 'admin-dashboard') {
    content = (
      <ProtectedRoute route="admin-dashboard">
        <AdminDashboard key={`admin-${sessionEpoch}`} />
      </ProtectedRoute>
    );
  } else if (activeRoute === 'owner-dashboard') {
    content = (
      <ProtectedRoute route="owner-dashboard">
        <OwnerDashboard key={`owner-${sessionEpoch}`} />
      </ProtectedRoute>
    );
  } else if (activeRoute === 'member-dashboard') {
    content = (
      <ProtectedRoute route="member-dashboard">
        <MemberDashboard key={`member-${sessionEpoch}`} />
      </ProtectedRoute>
    );
  }

  return <AppShell>{content}</AppShell>;
}

export default function App() {
  useEffect(() => {
    logger.info('bootstrap', 'VIGORA shell initialized', {
      platform: getRuntimePlatform(),
      nativeContainer: isNativeContainer(),
    });
  }, []);

  return (
    <ErrorBoundary>
      <AppProvider>
        <AuthProvider>
          <SignOutDialogProvider>
            <AppRouter />
          </SignOutDialogProvider>
        </AuthProvider>
      </AppProvider>
    </ErrorBoundary>
  );
}
