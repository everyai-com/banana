import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Banana's iOS app: the apps/web build bundled into a native shell (see vite.config.ts),
 * so the web and the app stay one codebase. The app's origin is capacitor://localhost,
 * which the API allows in ALLOWED_ORIGINS.
 */
const config: CapacitorConfig = {
  appId: 'com.everyai.banana',
  appName: 'Banana',
  webDir: 'dist',
  backgroundColor: '#FBF8F1',
  ios: {
    contentInset: 'never', // the web app pads itself with env(safe-area-inset-*)
    limitsNavigationsToAppBoundDomains: false,
  },
  plugins: {
    SplashScreen: { launchAutoHide: false, backgroundColor: '#FBF8F1', showSpinner: false, launchFadeOutDuration: 200 },
  },
};

export default config;
