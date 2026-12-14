import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { WebSocket } from 'ws';
import { apnsBody, apnsJwt, createNativeTransport, fcmAssertion, fcmMessage } from '../../server/native-push.ts';
import { pair, startServer, wait } from './helpers.ts';

type Srv = Awaited<ReturnType<typeof startServer>>;
const NATIVE = { 'x-nest-client': 'native', origin: 'capacitor://localhost' };

describe('native apps', () => {
  let srv: Srv;
  let p: Awaited<ReturnType<typeof pair>>;
  let token = '';
  const bearer = () => ({ ...NATIVE, authorization: `Bearer ${token}` });
  before(async () => {
    srv = await startServer();
    p = await pair(srv);
  });
  after(() => srv.stop());

  test('signing in from the app returns a token instead of a cookie', async () => {
    const c = srv.client();
    const r = await c.req('POST', '/api/auth/login', { username: 'sara', password: '1234' }, NATIVE);
    assert.equal(r.status, 200);
    assert.match(r.body.token, /^[\w-]{40,}$/);
    assert.equal(c.cookie, '', 'no cookie for the app');
    token = r.body.token;
    const me = await srv.client().req('GET', '/api/me', undefined, bearer());
    assert.equal(me.body.me.name, 'سارا');
  });

  test('the app origin may call the API with its token, but gets no cookies', async () => {
    const pre = await fetch(`${srv.base}/api/items/x`, { method: 'OPTIONS', headers: { origin: 'capacitor://localhost', 'access-control-request-method': 'PUT' } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), 'capacitor://localhost');
    assert.equal(pre.headers.get('access-control-allow-credentials'), null);
    const put = await srv.client().req('PUT', '/api/items/note-native1', { kind: 'note', data: { text: 'از گوشی', color: 'rose', pinned: false } }, bearer());
    assert.equal(put.status, 200);
    const evil = await fetch(`${srv.base}/api/me`, { headers: { origin: 'https://evil.example', authorization: `Bearer ${token}` } });
    assert.equal(evil.headers.get('access-control-allow-origin'), null, 'other sites get no CORS access');
  });

  test('photos and live updates accept the token in the URL', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1]);
    const up = await srv.client().req('POST', '/api/uploads', jpeg, { ...bearer(), 'content-type': 'image/jpeg' });
    assert.equal(up.status, 201);
    assert.equal((await fetch(`${srv.base}/api/uploads/${up.body.id}?token=${token}`)).status, 200);
    assert.equal((await fetch(`${srv.base}/api/uploads/${up.body.id}`)).status, 401);
    assert.equal((await fetch(`${srv.base}/api/me?token=${token}`)).status, 401, 'other endpoints ignore ?token=');

    const ws = new WebSocket(`${srv.base.replace('http', 'ws')}/api/ws?token=${token}`, { headers: { origin: 'capacitor://localhost' } });
    const got: any[] = [];
    ws.on('message', (m) => got.push(JSON.parse(m.toString())));
    await new Promise((r) => ws.on('open', r));
    await p.a.put('/api/items/note-native2', { kind: 'note', data: { text: 'سلام گوشی', color: 'sky', pinned: false } });
    await wait(50);
    ws.close();
    assert.ok(got.some((m) => m.type === 'items' && m.items[0].data.text === 'سلام گوشی'));
  });

  test('phones get notifications, and uninstalled apps are forgotten', async () => {
    const h = bearer();
    await srv.client().req('POST', '/api/push/native', { token: 'fcm-token-123456', platform: 'android' }, h);
    await srv.client().req('POST', '/api/push/native', { token: 'gone-token-123456', platform: 'ios' }, h);
    srv.sent.length = 0;
    await p.a.post('/api/hearts', { id: 'heart-native-1' });
    await wait(30);
    assert.ok(srv.sent.some((s) => s.endpoint === 'native:android:fcm-token-123456' && s.payload.tag === 'heart'));
    const left = srv.nest.db.raw.prepare('SELECT token FROM native_push').all() as { token: string }[];
    assert.deepEqual(left.map((r) => r.token), ['fcm-token-123456']);
  });

  test('signing out from the app ends that session', async () => {
    assert.equal((await srv.client().req('POST', '/api/auth/logout', {}, bearer())).status, 200);
    assert.equal((await srv.client().req('GET', '/api/me', undefined, bearer())).status, 401);
  });
});

describe('FCM and APNs signing', () => {
  test('the FCM assertion is a valid RS256 JWT for the service account', () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const sa = { project_id: 'p', client_email: 'nest@p.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() };
    const [h, c, s] = fcmAssertion(sa, 1_700_000_000_000).split('.');
    assert.ok(crypto.createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(s, 'base64url')));
    const claims = JSON.parse(Buffer.from(c, 'base64url').toString());
    assert.equal(claims.iss, sa.client_email);
    assert.equal(claims.exp - claims.iat, 3600);
    const msg = fcmMessage('tok', { title: 't', body: 'b', tag: 'heart', url: '/hearts' });
    assert.equal(msg.message.android.notification.channel_id, 'nest');
    assert.equal(msg.message.data.url, '/hearts');
  });

  test('the APNs provider token is a valid ES256 JWT', () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const [h, c, s] = apnsJwt(pem, 'KEY123', 'TEAM456').split('.');
    assert.ok(crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));
    assert.equal(JSON.parse(Buffer.from(h, 'base64url').toString()).kid, 'KEY123');
    assert.equal(apnsBody({ title: 't', body: 'b', url: '/notes' }).url, '/notes');
  });

  test('FCM delivery: gets an access token, sends, and flags unregistered tokens', async () => {
    const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const sa = JSON.stringify({ project_id: 'nest-app', client_email: 'x@nest-app.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() });
    const calls: string[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push(url);
      if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'at', expires_in: 3600 }));
      const body = JSON.parse(String(init.body));
      if (body.message.token === 'dead') return new Response('{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}', { status: 404 });
      return new Response('{}');
    }) as unknown as typeof fetch;
    const send = createNativeTransport({ FCM_SERVICE_ACCOUNT: sa }, fakeFetch)!;
    await send('android', 'alive', { title: 't', body: 'b' });
    await assert.rejects(send('android', 'dead', { title: 't', body: 'b' }), (e: { gone?: boolean }) => e.gone === true);
    assert.equal(calls.filter((u) => u.includes('oauth2')).length, 1, 'the access token is reused');
    assert.ok(calls.includes('https://fcm.googleapis.com/v1/projects/nest-app/messages:send'));
    await send('ios', 'no-apns-configured', { title: 't', body: 'b' }); // silently skipped
    assert.equal(createNativeTransport({}), undefined);
  });
});
