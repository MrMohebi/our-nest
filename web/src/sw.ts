/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] };

self.addEventListener('install', () => void self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// The whole app is cached, so it opens without internet.
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }));

// Photos never change once uploaded.
registerRoute(
  ({ url }) => url.pathname.startsWith('/api/uploads/'),
  new CacheFirst({ cacheName: 'photos', plugins: [new ExpirationPlugin({ maxEntries: 500, purgeOnQuotaError: true })] }),
);

interface Payload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}

self.addEventListener('push', (event) => {
  let p: Payload = { title: 'آشیونه ما', body: '' };
  try {
    p = event.data?.json() ?? p;
  } catch {
    p.body = event.data?.text() ?? '';
  }
  const options: NotificationOptions & { renotify?: boolean } = {
    body: p.body,
    tag: p.tag,
    renotify: Boolean(p.tag),
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    lang: 'fa',
    dir: 'rtl',
    data: { url: p.url ?? '/' },
  };
  event.waitUntil(self.registration.showNotification(p.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url: string = event.notification.data?.url ?? '/';
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const client = all[0];
      if (client) {
        await client.focus();
        client.postMessage({ type: 'navigate', url });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
