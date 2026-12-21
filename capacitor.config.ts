import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'iq.gymiraq.app',
  appName: 'VIGORA',
  webDir: 'dist',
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
};

export default config;
