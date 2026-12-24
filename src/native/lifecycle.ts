import { receivePlaces } from './tripActions';
import { isNativeApp } from './platform';
import { rememberPage, requestOpenPage } from '../pageAddress';

export function openNativeLink(raw: unknown) {
  if (typeof raw !== 'string') return;
  try {
    const url = new URL(raw);
    if (!(url.protocol === 'seul2027:' && url.hostname === 'open') && !(url.origin === 'https://project-seul-2027.github.io' && url.pathname.startsWith('/project-seul-2027/'))) return;
    const page = url.searchParams.get('p');
    if (!page || !/^[a-z]+$/.test(page)) return;
    const destination=url.searchParams.get('destination');
    if(page==='map' && destination && /^[a-zA-Z0-9_-]{1,100}$/.test(destination)) sessionStorage.setItem('widget-route',destination);
    rememberPage(page);
    requestOpenPage(page);
  } catch { /* Invalid external URL. */ }
}

export async function initializeNative() {
  if (!isNativeApp()) return;
  await receivePlaces().catch(()=>{});
  const { App } = await import('@capacitor/app');
  const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
  await FirebaseMessaging.addListener('notificationActionPerformed', event => {
    openNativeLink((event.notification.data as { url?: string })?.url);
  });
  await App.addListener('appUrlOpen', event => openNativeLink(event.url));
  await App.addListener('appStateChange', state => {
    if (state.isActive) document.dispatchEvent(new Event('visibilitychange'));
  });
  const launch = await App.getLaunchUrl();
  if (launch) openNativeLink(launch.url);
}
