import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.freshprep.app',
  appName: 'FreshPrep',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#101211',
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
