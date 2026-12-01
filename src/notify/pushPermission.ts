import { PushSetupError } from '../utils/pushDeadline';

let pending: Promise<NotificationPermission> | null = null;

/** Must be called directly from the user gesture, before any asynchronous work. */
export function requestPushPermission(): Promise<NotificationPermission> {
  if (Notification.permission !== 'default') return Promise.resolve(Notification.permission);
  // Reuse a still-open native prompt: a timeout cannot dismiss it.
  if (!pending) {
    try {
      pending = Notification.requestPermission();
      const current = pending;
      void current.then(() => { if (pending === current) pending = null; }, () => { if (pending === current) pending = null; });
    } catch (error) { return Promise.reject(error); }
  }
  const prompt = pending;
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (permission?: NotificationPermission, error?: unknown) => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      clearInterval(poll);
      if (error) reject(error);
      else resolve(permission!);
    };
    const poll = setInterval(() => {
      if (Notification.permission !== 'default') finish(Notification.permission);
    }, 250);
    const timeout = setTimeout(() => {
      if (Notification.permission !== 'default') finish(Notification.permission);
      else finish(undefined, new PushSetupError('Il browser non ha completato il permesso. Su Android apri il sito nel browser usato per installare l’app, controlla Impostazioni sito → Notifiche, poi torna qui e riprova.'));
    }, 30_000);
    void prompt.then((permission) => finish(permission), (error) => finish(undefined, error));
  });
}
