import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.freshprep.app',
  appName: 'FreshPrep',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#101211',
  },
  plugins: {
    // SystemBars.java keeps the page clear of the bars and the keyboard.
    SystemBars: { insetsHandling: 'disable' },
    // The app's own mark in the status bar, instead of the plugin's info symbol.
    LocalNotifications: { smallIcon: 'ic_brand', iconColor: '#30A46C' },
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
