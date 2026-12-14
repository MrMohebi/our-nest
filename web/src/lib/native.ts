import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

/**
 * Running inside the Android/iPhone app instead of a browser. The app ships its own copy of
 * the web app, so it talks to the server by its full address and signs in with a bearer
 * token (a WebView can't rely on the server's cookies across origins).
 */
/** Test builds (VITE_NATIVE_SIM=1) run the app's code paths in a normal browser; see tests/e2e/native-sim.ts. */
const SIM = import.meta.env.VITE_NATIVE_SIM === '1';
export const isNative = SIM || Capacitor.isNativePlatform();
export const platform = (SIM ? 'android' : Capacitor.getPlatform()) as 'ios' | 'android' | 'web';

/** Server baked into a build (VITE_SERVER_URL); can be changed in the app. */
const BUILT_IN_SERVER = ((import.meta.env.VITE_SERVER_URL as string | undefined) ?? '').replace(/\/+$/, '');

let server = '';
let token: string | null = null;

export async function loadNative() {
  if (!isNative) return;
  const [s, t] = await Promise.all([Preferences.get({ key: 'server' }), Preferences.get({ key: 'token' })]);
  server = s.value ?? BUILT_IN_SERVER;
  token = t.value;
}

export const serverUrl = () => server;
export const needsServer = () => isNative && !server;

export async function setServer(url: string) {
  server = url.replace(/\/+$/, '');
  await Preferences.set({ key: 'server', value: server });
}

export async function setToken(t: string | null) {
  token = t;
  if (!isNative) return;
  if (t) await Preferences.set({ key: 'token', value: t });
  else await Preferences.remove({ key: 'token' });
}

/** '/api/x' -> the URL to fetch. */
export const apiUrl = (path: string) => (isNative ? server + path : path);

export function apiHeaders(): Record<string, string> {
  if (!isNative) return {};
  return token ? { 'x-nest-client': 'native', authorization: `Bearer ${token}` } : { 'x-nest-client': 'native' };
}

export function wsUrl(): string {
  const base = isNative ? new URL(server) : location;
  const proto = base.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${base.host}/api/ws${isNative && token ? `?token=${encodeURIComponent(token)}` : ''}`;
}

/** For <img src>: it can't send headers, so the app adds its token to the URL. */
export const mediaUrl = (path: string) => (isNative ? `${server}${path}?token=${encodeURIComponent(token ?? '')}` : path);

/** The address to share in invite links. */
export const publicUrl = () => (isNative ? server : location.origin);

/** Checks that an address really is an آشیونه server before saving it. */
export async function checkServer(input: string): Promise<string> {
  let url = input.trim();
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  const u = new URL(url);
  if (u.protocol !== 'https:' && !SIM) throw new Error('https');
  const clean = `${u.protocol}//${u.host}`;
  const res = await fetch(`${clean}/api/health`, { headers: { 'x-nest-client': 'native' } });
  const body = (await res.json()) as { ok?: boolean };
  if (!body.ok) throw new Error('not-nest');
  return clean;
}

/** A light tap on the phone (iPhones have no navigator.vibrate). */
export function tapFeedback() {
  if (isNative) {
    void import('@capacitor/haptics').then(({ Haptics, ImpactStyle }) => Haptics.impact({ style: ImpactStyle.Light })).catch(() => {});
  } else navigator.vibrate?.(25);
}

/** Android back button, status bar colours and splash screen. */
export async function setupNativeShell() {
  if (!isNative) return;
  const { App } = await import('@capacitor/app');
  void App.addListener('backButton', ({ canGoBack }) => (canGoBack ? history.back() : void App.exitApp())).catch(() => {});
  const { SplashScreen } = await import('@capacitor/splash-screen');
  void SplashScreen.hide().catch(() => {});
}

/** Light or dark status-bar text to match the theme. */
export function setStatusBar(dark: boolean) {
  if (!isNative) return;
  void import('@capacitor/status-bar').then(({ StatusBar, Style }) => StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light })).catch(() => {});
}

/** Opens the share sheet (native share in the apps), or copies when sharing isn't possible. */
export async function shareText(text: string, copyInstead: string = text): Promise<'shared' | 'copied'> {
  if (isNative) {
    const { Share } = await import('@capacitor/share');
    await Share.share({ text });
    return 'shared';
  }
  if (navigator.share) {
    await navigator.share({ text });
    return 'shared';
  }
  await navigator.clipboard.writeText(copyInstead);
  return 'copied';
}

/** Saves the backup JSON on the phone and offers it in the share sheet. */
export async function saveBackupFile(name: string, json: unknown) {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const file = await Filesystem.writeFile({ path: name, data: JSON.stringify(json, null, 1), directory: Directory.Cache, encoding: Encoding.UTF8 });
  await Share.share({ title: name, url: file.uri });
}

/** Forgets the server address; the app asks for one again. */
export async function forgetServer() {
  await setServer('');
}
