import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
const devRoot = process.env.SEUL_DEV_ROOT || 'F:/Seul2027-Dev';
const props = existsSync('android/local.properties') ? readFileSync('android/local.properties', 'utf8') : '';
const sdk = process.env.ANDROID_HOME || props.match(/^sdk.dir=(.+)$/m)?.[1]?.trim() || (process.platform === 'win32' ? `${devRoot}/sdk` : `${process.env.HOME}/Library/Android/sdk`);
const checks = [
  ['Firebase Android', 'android/app/google-services.json'],
  ['Android SDK 36', path.join(sdk, 'platforms/android-36/android.jar')],
  ['Android build-tools 35 (Gradle)', path.join(sdk, 'build-tools/35.0.0/aapt2.exe')],
  ['Android build-tools 36', path.join(sdk, 'build-tools/36.0.0')],
];
for (const [name, file] of checks) console.log(`${existsSync(file) ? 'OK' : 'MANCANTE'}: ${name} - ${file}`);
console.log('Android su Windows: npm run android:apk (cache e SDK su F:).');
