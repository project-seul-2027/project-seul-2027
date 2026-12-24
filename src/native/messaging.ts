import { FirebaseMessaging } from '@capacitor-firebase/messaging';
import { pushDeadline, PushSetupError } from '../utils/pushDeadline';

export const nativePushPermission = async () => (await FirebaseMessaging.checkPermissions()).receive;
export async function enableNativePush(): Promise<'on' | 'denied'> {
  const { receive } = await FirebaseMessaging.requestPermissions();
  if (receive !== 'granted') return 'denied';
  return 'on';
}
export async function nativePushToken(): Promise<string> {
  const { token } = await pushDeadline(FirebaseMessaging.getToken(), 25_000, 'Registrazione nativa non riuscita. Controlla connessione e configurazione Firebase.');
  if (!token) throw new PushSetupError('Firebase non ha restituito un token per questo dispositivo.');
  return token;
}
export const deleteNativePushToken = () => FirebaseMessaging.deleteToken();
