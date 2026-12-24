import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'it.seul2027.app',
  appName: 'Seul 2027',
  webDir: 'dist',
  backgroundColor: '#0a1119',
  plugins: {
    FirebaseAuthentication: { skipNativeAuth: true, providers: ['google.com'] }
  }
};
export default config;
