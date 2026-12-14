import crypto from 'node:crypto';
import fs from 'node:fs';
import http2 from 'node:http2';

/**
 * Notifications for the native apps: Firebase Cloud Messaging (Android) and APNs (iPhone).
 * Both are optional and switch on when their credentials are configured:
 *   FCM_SERVICE_ACCOUNT   Firebase service-account JSON (the text, or a path to the file)
 *   APNS_KEY              Apple .p8 auth key (the text, or a path), with APNS_KEY_ID, APNS_TEAM_ID
 *   APNS_BUNDLE_ID        the iOS app id (default com.mrmohebi.ournest)
 *   APNS_SANDBOX=true     for development builds installed from Xcode
 */

export type Platform = 'android' | 'ios';

export interface NativePayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}

/** Thrown when the store says the device token is no longer valid; the caller forgets it. */
export class GoneError extends Error {
  gone = true;
}

export type NativeTransport = (platform: Platform, token: string, payload: NativePayload) => Promise<void>;

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const readSecret = (v: string) => (v.trim().startsWith('{') || v.includes('-----BEGIN') ? v : fs.readFileSync(v, 'utf8'));

// ---------- FCM (HTTP v1) ----------

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

/** The OAuth assertion Google exchanges for an access token (RS256-signed JWT). */
export function fcmAssertion(sa: ServiceAccount, now = Date.now()): string {
  const iat = Math.floor(now / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(
    JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 }),
  );
  const sig = crypto.createSign('RSA-SHA256').update(`${head}.${claims}`).sign(sa.private_key);
  return `${head}.${claims}.${b64url(sig)}`;
}

export function fcmMessage(token: string, p: NativePayload) {
  return {
    message: {
      token,
      notification: { title: p.title, body: p.body },
      data: { url: p.url ?? '/', tag: p.tag ?? '' },
      android: { priority: 'HIGH', notification: { channel_id: 'nest', tag: p.tag, sound: 'default' } },
    },
  };
}

function createFcm(sa: ServiceAccount, fetchImpl: typeof fetch) {
  let cached: { token: string; until: number } | undefined;
  async function accessToken() {
    if (cached && Date.now() < cached.until) return cached.token;
    const res = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: fcmAssertion(sa) }),
    });
    if (!res.ok) throw new Error(`FCM auth failed: ${res.status}`);
    const j = (await res.json()) as { access_token: string; expires_in: number };
    cached = { token: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 };
    return cached.token;
  }
  return async (token: string, p: NativePayload) => {
    const res = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
      body: JSON.stringify(fcmMessage(token, p)),
    });
    if (res.ok) return;
    const text = await res.text();
    if (res.status === 404 || /UNREGISTERED|registration-token-not-registered|INVALID_ARGUMENT/.test(text)) throw new GoneError(text);
    throw new Error(`FCM ${res.status}: ${text.slice(0, 200)}`);
  };
}

// ---------- APNs ----------

/** The provider token APNs expects (ES256-signed JWT). */
export function apnsJwt(key: string, keyId: string, teamId: string, now = Date.now()): string {
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: keyId }));
  const claims = b64url(JSON.stringify({ iss: teamId, iat: Math.floor(now / 1000) }));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' });
  return `${head}.${claims}.${b64url(sig)}`;
}

export function apnsBody(p: NativePayload) {
  return { aps: { alert: { title: p.title, body: p.body }, sound: 'default', 'thread-id': p.tag ?? 'nest' }, url: p.url ?? '/' };
}

function createApns(cfg: { key: string; keyId: string; teamId: string; bundleId: string; sandbox: boolean }) {
  const host = cfg.sandbox ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
  let jwt: { value: string; until: number } | undefined;
  const providerToken = () => {
    if (!jwt || Date.now() > jwt.until) jwt = { value: apnsJwt(cfg.key, cfg.keyId, cfg.teamId), until: Date.now() + 40 * 60_000 };
    return jwt.value;
  };
  return (token: string, p: NativePayload) =>
    new Promise<void>((resolve, reject) => {
      const session = http2.connect(host);
      session.on('error', reject);
      const req = session.request({
        ':method': 'POST',
        ':path': `/3/device/${token}`,
        authorization: `bearer ${providerToken()}`,
        'apns-topic': cfg.bundleId,
        'apns-push-type': 'alert',
        'apns-priority': '10',
        ...(p.tag ? { 'apns-collapse-id': p.tag.slice(0, 64) } : {}),
      });
      let status = 0;
      let text = '';
      req.on('response', (h) => (status = Number(h[':status'])));
      req.on('data', (c) => (text += c));
      req.on('end', () => {
        session.close();
        if (status === 200) resolve();
        else if (status === 410 || /BadDeviceToken|Unregistered|DeviceTokenNotForTopic/.test(text)) reject(new GoneError(text));
        else reject(new Error(`APNs ${status}: ${text}`));
      });
      req.on('error', reject);
      req.end(JSON.stringify(apnsBody(p)));
    });
}

/** A transport for whichever stores are configured, or undefined when none is. */
export function createNativeTransport(env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): NativeTransport | undefined {
  const fcm = env.FCM_SERVICE_ACCOUNT ? createFcm(JSON.parse(readSecret(env.FCM_SERVICE_ACCOUNT)) as ServiceAccount, fetchImpl) : undefined;
  const apns =
    env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID
      ? createApns({
          key: readSecret(env.APNS_KEY),
          keyId: env.APNS_KEY_ID,
          teamId: env.APNS_TEAM_ID,
          bundleId: env.APNS_BUNDLE_ID ?? 'com.mrmohebi.ournest',
          sandbox: env.APNS_SANDBOX === 'true',
        })
      : undefined;
  if (!fcm && !apns) return undefined;
  return async (platform, token, payload) => {
    const send = platform === 'android' ? fcm : apns;
    if (!send) return; // that store isn't configured on this server
    await send(token, payload);
  };
}
