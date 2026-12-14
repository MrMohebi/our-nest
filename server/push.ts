import * as webpush from 'web-push';
import { DEFAULT_PREFS, type PrefKey } from '../shared/schema.ts';
import type { Db } from './db.ts';
import type { NativeTransport, Platform } from './native-push.ts';

export interface PushPayload {
  title: string;
  body: string;
  /** Notifications with the same tag replace each other on the phone. */
  tag?: string;
  /** In-app path to open when the notification is tapped. */
  url?: string;
}

export interface Subscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Delivers one notification; throws an error with `statusCode` on failure. */
export type Transport = (sub: Subscription, payload: string) => Promise<void>;

export function createPush(db: Db, subject: string, transport?: Transport, native?: NativeTransport) {
  let vapid = db.getMeta('vapid');
  if (!vapid) {
    vapid = JSON.stringify(webpush.generateVAPIDKeys());
    db.setMeta('vapid', vapid);
  }
  const keys = JSON.parse(vapid) as { publicKey: string; privateKey: string };

  const send: Transport =
    transport ??
    (async (sub, payload) => {
      await webpush.sendNotification(sub, payload, {
        TTL: 60 * 60 * 24,
        urgency: 'high',
        vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
      });
    });

  const subsFor = db.raw.prepare('SELECT endpoint, keys FROM push_subs WHERE user_id = ?');
  const dropSub = db.raw.prepare('DELETE FROM push_subs WHERE endpoint = ?');
  const nativeFor = db.raw.prepare('SELECT token, platform FROM native_push WHERE user_id = ?');
  const dropNative = db.raw.prepare('DELETE FROM native_push WHERE token = ?');

  return {
    publicKey: keys.publicKey,

    subscribe(userId: string, sub: Subscription, now: number) {
      db.raw
        .prepare(
          `INSERT INTO push_subs (endpoint, user_id, keys, created_at) VALUES (?, ?, ?, ?)
           ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, keys = excluded.keys`,
        )
        .run(sub.endpoint, userId, JSON.stringify(sub.keys), now);
    },

    unsubscribe(endpoint: string) {
      dropSub.run(endpoint);
    },

    /** A phone running the native app (FCM token on Android, APNs token on iPhone). */
    subscribeNative(userId: string, token: string, platform: Platform, now: number) {
      db.raw
        .prepare(
          `INSERT INTO native_push (token, user_id, platform, created_at) VALUES (?, ?, ?, ?)
           ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform`,
        )
        .run(token, userId, platform, now);
    },

    unsubscribeNative(token: string) {
      dropNative.run(token);
    },

    hasSubscription(userId: string): boolean {
      return subsFor.all(userId).length > 0;
    },

    /** Sends to every device of a user, unless the user turned this kind of notification off. */
    async notify(userId: string, payload: PushPayload, pref?: PrefKey): Promise<number> {
      const user = db.userById(userId);
      if (!user) return 0;
      if (pref) {
        const prefs = { ...DEFAULT_PREFS, ...JSON.parse(user.prefs) };
        if (prefs[pref] === false) return 0;
      }
      const body = JSON.stringify(payload);
      const rows = subsFor.all(userId) as { endpoint: string; keys: string }[];
      let delivered = 0;
      await Promise.all(
        rows.map(async (r) => {
          try {
            await send({ endpoint: r.endpoint, keys: JSON.parse(r.keys) }, body);
            delivered += 1;
          } catch (err) {
            const status = (err as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) dropSub.run(r.endpoint);
            else console.warn('[push] delivery failed', status ?? '', (err as Error).message);
          }
        }),
      );
      if (native) {
        const phones = nativeFor.all(userId) as { token: string; platform: Platform }[];
        await Promise.all(
          phones.map(async (ph) => {
            try {
              await native(ph.platform, ph.token, payload);
              delivered += 1;
            } catch (err) {
              if ((err as { gone?: boolean }).gone) dropNative.run(ph.token);
              else console.warn(`[push] ${ph.platform} delivery failed`, (err as Error).message);
            }
          }),
        );
      }
      return delivered;
    },
  };
}

export type Push = ReturnType<typeof createPush>;
