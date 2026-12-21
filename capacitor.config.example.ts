/**
 * Capacitor configuration blueprint for future Android (APK) and iOS builds.
 * When Capacitor packages are installed in a later phase, rename this file to
 * `capacitor.config.ts` and import `type { CapacitorConfig } from '@capacitor/cli'`.
 */

export const capacitorConfigBlueprint = {
  appId: 'iq.gymiraq.app',
  appName: 'VIGORA',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#064E3B',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DEFAULT',
    },
  },
} as const;
