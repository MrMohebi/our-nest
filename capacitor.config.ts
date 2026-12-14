import type { CapacitorConfig } from '@capacitor/cli';

// The Android and iPhone apps wrap the same web app (built into dist/).
const config: CapacitorConfig = {
  appId: 'com.mrmohebi.ournest',
  appName: 'آشیونه ما',
  webDir: 'dist',
  plugins: {
    SplashScreen: {
      launchShowDuration: 800,
      launchAutoHide: true,
      backgroundColor: '#fff8f3',
      showSpinner: false,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'banner', 'list'],
    },
    // Edge-to-edge on Android: the WebView honours viewport-fit=cover and env(safe-area-inset-*).
    SystemBars: {
      insetsHandling: 'native',
    },
  },
};

export default config;
