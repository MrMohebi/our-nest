import { api } from './api.ts';
import { isNative, platform } from './native.ts';
import { navigate } from './router.ts';

export type PushState = 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on';

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () =>
  isNative || window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

// ---------- native apps (FCM on Android, APNs on iPhone) ----------

/**
 * Android needs Firebase config (google-services.json) compiled in, or registering crashes;
 * builds made with it set VITE_ANDROID_PUSH=1.
 */
const nativePushAvailable = () => platform === 'ios' || (platform === 'android' && import.meta.env.VITE_ANDROID_PUSH === '1');
const NATIVE_KEY = 'native-push-token';
let nativeReady: Promise<void> | null = null;
let waiting: { resolve: (t: string) => void; reject: (e: Error) => void } | null = null;

const getStored = () => {
  try {
    return localStorage.getItem(NATIVE_KEY);
  } catch {
    return null;
  }
};
const setStored = (t: string | null) => {
  try {
    if (t) localStorage.setItem(NATIVE_KEY, t);
    else localStorage.removeItem(NATIVE_KEY);
  } catch {
    /* ignore */
  }
};

/** Listeners for the native push plugin; set up once. */
function nativePush() {
  nativeReady ??= (async () => {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    if (platform === 'android') {
      await PushNotifications.createChannel({ id: 'nest', name: 'آشیونه ما', importance: 5, visibility: 1, sound: 'default' }).catch(() => {});
    }
    await PushNotifications.addListener('registration', ({ value }) => {
      setStored(value);
      void api('POST', '/api/push/native', { token: value, platform }).catch(() => {});
      waiting?.resolve(value);
      waiting = null;
    });
    await PushNotifications.addListener('registrationError', (e) => {
      waiting?.reject(new Error(e.error));
      waiting = null;
    });
    // Tapping a notification opens the screen it is about.
    await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
      const url = (notification.data as { url?: string } | undefined)?.url;
      if (url) navigate(url);
    });
  })();
  return nativeReady;
}

async function nativeState(): Promise<PushState> {
  if (!nativePushAvailable()) return 'unsupported';
  const { PushNotifications } = await import('@capacitor/push-notifications');
  const p = await PushNotifications.checkPermissions();
  if (p.receive === 'denied') return 'denied';
  return p.receive === 'granted' && getStored() ? 'on' : 'off';
}

async function nativeEnable(): Promise<PushState> {
  if (!nativePushAvailable()) return 'unsupported';
  await nativePush();
  const { PushNotifications } = await import('@capacitor/push-notifications');
  const p = await PushNotifications.requestPermissions();
  if (p.receive !== 'granted') return p.receive === 'denied' ? 'denied' : 'off';
  const token = new Promise<string>((resolve, reject) => {
    waiting = { resolve, reject };
    setTimeout(() => reject(new Error('timeout')), 20_000);
  });
  await PushNotifications.register();
  await token;
  return 'on';
}

async function nativeDisable(): Promise<PushState> {
  const t = getStored();
  if (t) await api('POST', '/api/push/native/unsubscribe', { token: t }).catch(() => {});
  setStored(null);
  if (nativePushAvailable()) {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    await PushNotifications.unregister().catch(() => {});
  }
  return 'off';
}

// ---------- web push ----------

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function pushState(): Promise<PushState> {
  if (isNative) return nativeState();
  if (isIOS() && !isStandalone()) return 'needs-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

/** Asks permission (must run from a tap) and registers this device for notifications. */
export async function enablePush(): Promise<PushState> {
  if (isNative) return nativeEnable();
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  const reg = await navigator.serviceWorker.ready;
  const { key } = await api<{ key: string }>('GET', '/api/push/key');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
  await api('POST', '/api/push/subscribe', sub.toJSON());
  return 'on';
}

export async function disablePush(): Promise<PushState> {
  if (isNative) return nativeDisable();
  const reg = await navigator.serviceWorker?.getRegistration();
  const sub = await reg?.pushManager?.getSubscription();
  if (sub) {
    await api('POST', '/api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }
  return 'off';
}

/** Re-sends an existing subscription (keeps the server in sync after reinstall or token rotation). */
export async function refreshPush() {
  try {
    if ((await pushState()) !== 'on') return;
    if (isNative) {
      await nativePush();
      const { PushNotifications } = await import('@capacitor/push-notifications');
      await PushNotifications.register();
      return;
    }
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await api('POST', '/api/push/subscribe', sub.toJSON());
  } catch {
    /* offline */
  }
}

/** Taps on notifications must work even before Settings is opened. */
export function setupNativePush() {
  if (isNative && nativePushAvailable()) void nativePush();
}
