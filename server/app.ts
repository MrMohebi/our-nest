import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z, ZodError } from 'zod';
import {
  AVATARS, DEFAULT_PREFS, KINDS, kindSchemas, photoRefs, prefsSchema,
  type HeartStats, type Item, type Kind, type KindData, type PublicUser, type Session,
} from '../shared/schema.ts';
import { addDays, dayDiff, tehranDay } from '../shared/time.ts';
import { isEmoji } from '../shared/emoji.ts';
import {
  COOKIE, FailureLimiter, createSession, destroySession, hashPassword, newId, newInviteCode,
  requestToken, requireUser, setSessionCookie, verifyPassword,
} from './auth.ts';
import type { Config } from './config.ts';
import { openDb, type Db, type UserRow } from './db.ts';
import { createHeartNotifier, onItemWritten, partnerOf } from './events.ts';
import { createHub } from './hub.ts';
import { createPush, type Transport } from './push.ts';
import { createNativeTransport, type NativeTransport } from './native-push.ts';
import { createScheduler } from './scheduler.ts';
import { issueCode, redeemCode, setPassword } from './recovery.ts';

/** Persian/Arabic digits and letters -> one canonical form, so "۱۲۳۴" and "1234" match. */
export function normalize(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .trim();
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const username = z.string().transform((s) => normalize(s).toLowerCase()).pipe(z.string().regex(/^[\p{L}\p{N}_.-]{2,30}$/u));
const password = z.string().transform(normalize).pipe(z.string().min(4).max(200));
const itemId = z.string().regex(/^[A-Za-z0-9_-]{6,80}$/);

const registerBody = z.object({
  name: z.string().trim().min(1).max(40),
  username,
  password,
  avatar: z.string().max(32).optional(),
  inviteCode: z.string().trim().toUpperCase().max(12).optional(),
  startedOn: day.optional(),
});
const loginBody = z.object({ username, password });
const profileBody = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  avatar: z.string().max(32).optional(),
  photo: itemId.nullable().optional(),
  prefs: prefsSchema.optional(),
});
const passwordBody = z.object({ current: password, next: password });
const nestBody = z.object({ startedOn: day.nullable().optional(), cover: itemId.nullable().optional() });
const recoveryBody = z.object({
  username,
  code: z.string().transform((s) => normalize(s).replace(/\s/g, '')).pipe(z.string().regex(/^\d{6}$/)),
  password,
});
const itemBody = z.object({ kind: z.enum(KINDS as [Kind, ...Kind[]]), data: z.unknown() });
const subscriptionBody = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});

/** WebView origins of the Android (https://localhost) and iOS (capacitor://localhost) apps. */
const NATIVE_ORIGINS = new Set(['capacitor://localhost', 'https://localhost', 'http://localhost']);

class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

const IMAGE_TYPES: Record<string, (b: Buffer) => boolean> = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8,
  'image/png': (b) => b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG',
  'image/webp': (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
};

export interface AppOptions {
  config: Config;
  /** Replaces real push delivery (tests). */
  pushTransport?: Transport;
  /** Replaces FCM/APNs delivery (tests); by default it comes from the environment. */
  nativeTransport?: NativeTransport;
}

export function createApp({ config, pushTransport, nativeTransport }: AppOptions) {
  fs.mkdirSync(path.join(config.dataDir, 'uploads'), { recursive: true });
  const db: Db = openDb(path.join(config.dataDir, 'nest.db'));
  const push = createPush(db, config.publicUrl ?? 'mailto:nest@our-nest.app', pushTransport, nativeTransport ?? createNativeTransport());
  const hub = createHub(db);
  const hearts = createHeartNotifier(push);
  const scheduler = createScheduler(db, push, config.dataDir);
  const limiter = new FailureLimiter();
  const secureCookies = config.publicUrl?.startsWith('https://') ?? false;

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=()');
    next();
  });

  // The native apps run in a WebView whose origin is the app itself. They authenticate with a
  // bearer token (never cookies), so allowing these origins exposes nothing to other sites.
  app.use('/api', (req, res, next) => {
    const origin = req.get('origin');
    if (origin && NATIVE_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type, x-nest-client');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '86400');
      if (req.method === 'OPTIONS') return void res.status(204).end();
    }
    next();
  });

  // Requests that change data must come from the app itself. A bearer token can't be
  // attached by another site, so those requests don't need the origin check.
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
    if (req.headers.authorization?.startsWith('Bearer ')) return next();
    // The apps' own origins can't be claimed by a website, and their requests carry no cookies.
    if (NATIVE_ORIGINS.has(req.get('origin') ?? '')) return next();
    const origin = req.get('origin');
    const host = req.get('x-forwarded-host') ?? req.get('host');
    if (origin) {
      try {
        if (new URL(origin).host !== host) return res.status(403).json({ error: 'bad_origin' });
      } catch {
        return res.status(403).json({ error: 'bad_origin' });
      }
    }
    next();
  });

  const json = express.json({ limit: '256kb' });
  const auth = requireUser(db);
  const isNative = (req: Request) => req.get('x-nest-client') === 'native';
  /** Web: a session cookie. Native: the token in the response body (they send it as a bearer token). */
  const startSession = (req: Request, res: Response, userId: string, now: number) => {
    const token = createSession(db, userId, now);
    if (isNative(req)) return { token };
    setSessionCookie(res, token, secureCookies);
    return {};
  };
  const me = (res: Response) => res.locals.user as UserRow;
  /** A photo reference must be an upload of the same nest. */
  const ownUpload = (id: string, nestId: string) => {
    const up = db.raw.prepare('SELECT nest_id FROM uploads WHERE id = ?').get(id) as { nest_id: string } | undefined;
    if (!up || up.nest_id !== nestId) throw new HttpError(400, 'unknown_photo');
  };

  const pub = (u: UserRow): PublicUser => ({ id: u.id, name: u.name, avatar: u.avatar, photo: u.photo ?? null, username: u.username });
  function session(user: UserRow): Session {
    const nest = db.nestById(user.nest_id)!;
    const partner = partnerOf(db, user);
    return {
      me: { ...pub(user), prefs: { ...DEFAULT_PREFS, ...JSON.parse(user.prefs) } },
      partner: partner ? pub(partner) : null,
      nest: { id: nest.id, startedOn: nest.started_on, cover: nest.cover ?? null, inviteCode: partner ? null : nest.invite_code },
    };
  }

  function heartsToday(nestId: string): Record<string, number> {
    const rows = db.raw
      .prepare('SELECT from_user, COUNT(*) AS n FROM hearts WHERE nest_id = ? AND day = ? GROUP BY from_user')
      .all(nestId, tehranDay()) as { from_user: string; n: number }[];
    return Object.fromEntries(rows.map((r) => [r.from_user, r.n]));
  }

  // ---------- status & auth ----------

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  app.get('/api/bootstrap', (_req, res) => {
    const nests = db.nestCount();
    res.json({ hasNest: nests > 0, canCreateNest: nests === 0 || config.allowNewNests });
  });

  app.post('/api/auth/register', json, (req, res) => {
    const body = registerBody.parse(req.body);
    const now = Date.now();
    if (db.userByName(body.username)) throw new HttpError(409, 'username_taken');
    const avatar = body.avatar && isEmoji(body.avatar) ? body.avatar : AVATARS[0];

    const user = db.tx(() => {
      let nestId: string;
      if (body.inviteCode) {
        const nest = db.nestByInvite(body.inviteCode);
        if (!nest) throw new HttpError(404, 'invalid_invite');
        if (db.usersInNest(nest.id).length >= 2) throw new HttpError(409, 'nest_full');
        nestId = nest.id;
      } else {
        if (db.nestCount() > 0 && !config.allowNewNests) throw new HttpError(403, 'nest_creation_closed');
        nestId = newId();
        db.raw.prepare('INSERT INTO nests (id, invite_code, started_on, created_at) VALUES (?, ?, ?, ?)').run(nestId, newInviteCode(), body.startedOn ?? null, now);
      }
      const id = newId();
      db.raw
        .prepare('INSERT INTO users (id, nest_id, username, name, avatar, pass_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, nestId, body.username, body.name, avatar, hashPassword(body.password), now);
      if (db.usersInNest(nestId).length >= 2) db.raw.prepare('UPDATE nests SET invite_code = NULL WHERE id = ?').run(nestId);
      return db.userById(id)!;
    });

    const issued = startSession(req, res, user.id, now);
    if (body.inviteCode) hub.broadcast(user.nest_id, { type: 'session' });
    res.status(201).json({ ...session(user), ...issued });
  });

  app.post('/api/auth/login', json, (req, res) => {
    const body = loginBody.parse(req.body);
    const now = Date.now();
    const key = `${req.ip}|${body.username}`;
    if (limiter.blocked(key, now)) throw new HttpError(429, 'too_many_attempts');
    const user = db.userByName(body.username);
    if (!user || !verifyPassword(body.password, user.pass_hash)) {
      limiter.fail(key, now);
      throw new HttpError(401, 'wrong_credentials');
    }
    limiter.reset(key);
    res.json({ ...session(user), ...startSession(req, res, user.id, now) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = requestToken(req);
    if (token) destroySession(db, token);
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  app.get('/api/me', auth, (_req, res) => res.json(session(me(res))));

  app.patch('/api/me', auth, json, (req, res) => {
    const body = profileBody.parse(req.body);
    const user = me(res);
    const prefs = { ...JSON.parse(user.prefs), ...body.prefs };
    if (body.avatar !== undefined && !isEmoji(body.avatar)) throw new HttpError(400, 'invalid');
    const avatar = body.avatar ?? user.avatar;
    if (body.photo) ownUpload(body.photo, user.nest_id);
    const photo = body.photo === undefined ? user.photo : body.photo;
    db.raw.prepare('UPDATE users SET name = ?, avatar = ?, photo = ?, prefs = ? WHERE id = ?').run(body.name ?? user.name, avatar, photo, JSON.stringify(prefs), user.id);
    hub.broadcast(user.nest_id, { type: 'session' });
    res.json(session(db.userById(user.id)!));
  });

  app.post('/api/me/password', auth, json, (req, res) => {
    const body = passwordBody.parse(req.body);
    const user = me(res);
    if (!verifyPassword(body.current, user.pass_hash)) throw new HttpError(401, 'wrong_credentials');
    db.raw.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(hashPassword(body.next), user.id);
    res.json({ ok: true });
  });

  // ---------- password recovery (the partner vouches) ----------

  app.post('/api/recovery/issue', auth, (_req, res) => {
    const user = me(res);
    const partner = partnerOf(db, user);
    if (!partner) throw new HttpError(404, 'no_partner');
    const { code, expiresAt } = issueCode(db, partner.id, user.id, Date.now());
    res.json({ code, expiresAt, for: pub(partner) });
  });

  app.post('/api/recovery/reset', json, (req, res) => {
    const now = Date.now();
    const key = `recovery|${req.ip}`;
    if (limiter.blocked(key, now)) throw new HttpError(429, 'too_many_attempts');
    const body = recoveryBody.safeParse(req.body);
    if (!body.success) throw new HttpError(400, 'invalid_code');
    const user = db.userByName(body.data.username);
    if (!user || !redeemCode(db, user.id, body.data.code, now)) {
      limiter.fail(key, now);
      throw new HttpError(400, 'invalid_code');
    }
    setPassword(db, user.id, body.data.password);
    const issued = startSession(req, res, user.id, now);
    const partner = partnerOf(db, user);
    // Security notice: always sent, whatever the notification settings.
    if (partner) void push.notify(partner.id, { title: '🔑 رمز عوض شد', body: `${user.name} با کد بازیابی رمزش رو عوض کرد`, tag: 'recovery', url: '/settings' });
    res.json({ ...session(db.userById(user.id)!), ...issued });
  });

  app.patch('/api/nest', auth, json, (req, res) => {
    const body = nestBody.parse(req.body);
    const user = me(res);
    if (body.startedOn !== undefined) db.raw.prepare('UPDATE nests SET started_on = ? WHERE id = ?').run(body.startedOn, user.nest_id);
    if (body.cover) ownUpload(body.cover, user.nest_id);
    if (body.cover !== undefined) db.raw.prepare('UPDATE nests SET cover = ? WHERE id = ?').run(body.cover, user.nest_id);
    hub.broadcast(user.nest_id, { type: 'session' });
    res.json(session(user));
  });

  // ---------- shared items ----------

  app.get('/api/sync', auth, (req, res) => {
    const since = Math.max(0, Number(req.query.since) || 0);
    // A client that is ahead of the server (e.g. after a restore) starts over.
    const from = since > db.seq ? 0 : since;
    res.json({ seq: db.seq, items: db.itemsSince(me(res).nest_id, from), full: from === 0 });
  });

  function checkReferences(user: UserRow, kind: Kind, data: KindData[Kind]) {
    for (const id of photoRefs({ kind, data })) {
      const up = db.raw.prepare('SELECT nest_id FROM uploads WHERE id = ?').get(id) as { nest_id: string } | undefined;
      if (!up || up.nest_id !== user.nest_id) throw new HttpError(400, 'unknown_photo');
    }
    if (kind === 'contribution') {
      const goal = db.item((data as KindData['contribution']).goalId);
      if (!goal || goal.nestId !== user.nest_id || goal.kind !== 'goal') throw new HttpError(400, 'unknown_goal');
    }
  }

  /** Marks a goal achieved once its contributions reach the target. */
  function checkGoal(user: UserRow, goalId: string, now: number) {
    const goal = db.item(goalId);
    if (!goal || goal.deleted) return;
    const g = goal.data as KindData['goal'];
    if (g.achievedAt || g.target <= 0) return;
    const saved = db.itemsSince(user.nest_id, 0)
      .filter((i) => i.kind === 'contribution' && (i.data as KindData['contribution']).goalId === goalId)
      .reduce((s, i) => s + (i.data as KindData['contribution']).amount, 0);
    if (saved < g.target) return;
    const updated = db.putItem(user.nest_id, goal.id, 'goal', { ...g, achievedAt: now }, user.id, now);
    hub.broadcast(user.nest_id, { type: 'items', items: [updated], seq: db.seq });
    for (const u of db.usersInNest(user.nest_id))
      void push.notify(u.id, { title: '🎉 به هدفمون رسیدیم!', body: `«${g.title}» کامل شد`, tag: `goal-${goal.id}`, url: '/goals' }, 'goals');
  }

  app.put('/api/items/:id', auth, json, (req, res) => {
    const id = itemId.parse(req.params.id);
    const { kind, data: raw } = itemBody.parse(req.body);
    const data = kindSchemas[kind].parse(raw) as KindData[Kind];
    const user = me(res);
    const now = Date.now();
    const prev = db.item(id);

    if (prev && prev.nestId !== user.nest_id) throw new HttpError(404, 'not_found');
    if (prev && prev.kind !== kind) throw new HttpError(409, 'kind_mismatch');
    if (prev?.deleted) return void res.json(prev);
    if (kind === 'mood') {
      if (prev ? prev.createdBy !== user.id : !id.startsWith(`mood-${user.id}-`)) throw new HttpError(403, 'not_your_mood');
    }
    checkReferences(user, kind, data);

    const item = db.putItem(user.nest_id, id, kind, data, user.id, now);
    hub.broadcast(user.nest_id, { type: 'items', items: [item], seq: db.seq });
    void onItemWritten(db, push, prev, item, user);
    if (kind === 'contribution') checkGoal(user, (data as KindData['contribution']).goalId, now);
    res.json(item);
  });

  app.delete('/api/items/:id', auth, (req, res) => {
    const id = itemId.parse(req.params.id);
    const user = me(res);
    const prev = db.item(id);
    if (!prev || prev.nestId !== user.nest_id) return void res.json({ ok: true });
    if (prev.kind === 'mood' && prev.createdBy !== user.id) throw new HttpError(403, 'not_your_mood');
    if (prev.deleted) return void res.json(prev);
    const item = db.deleteItem(id, user.id, Date.now());
    hub.broadcast(user.nest_id, { type: 'items', items: [item], seq: db.seq });
    res.json(item);
  });

  // ---------- hearts ----------

  app.post('/api/hearts', auth, json, (req, res) => {
    const { id } = z.object({ id: itemId }).parse(req.body);
    const user = me(res);
    const now = Date.now();
    const inserted = db.raw
      .prepare('INSERT OR IGNORE INTO hearts (id, nest_id, from_user, day, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, user.nest_id, user.id, tehranDay(now), now).changes > 0;
    const today = heartsToday(user.nest_id);
    if (inserted) {
      hub.broadcast(user.nest_id, { type: 'heart', from: user.id, today });
      const partner = partnerOf(db, user);
      if (partner) hearts.heart(partner.id, user.name, today[user.id] ?? 0);
    }
    res.json({ today });
  });

  app.get('/api/hearts', auth, (req, res) => {
    const user = me(res);
    const today = tehranDay();
    // Either ?from=YYYY-MM-DD&to=YYYY-MM-DD (a calendar month, at most 400 days) or the last ?days=N days.
    const range = z.object({ from: day, to: day }).safeParse(req.query);
    let from: string;
    let days: number;
    if (range.success && range.data.from <= range.data.to && dayDiff(range.data.from, range.data.to) < 400) {
      from = range.data.from;
      days = dayDiff(from, range.data.to) + 1;
    } else {
      days = Math.min(366, Math.max(1, Number(req.query.days) || 30));
      from = addDays(today, -(days - 1));
    }
    const rows = db.raw
      .prepare('SELECT day, from_user, COUNT(*) AS n FROM hearts WHERE nest_id = ? AND day >= ? AND day <= ? GROUP BY day, from_user ORDER BY day')
      .all(user.nest_id, from, addDays(from, days - 1)) as { day: string; from_user: string; n: number }[];
    const byDay = new Map<string, Record<string, number>>();
    for (const r of rows) byDay.set(r.day, { ...byDay.get(r.day), [r.from_user]: r.n });
    const totals = db.raw
      .prepare('SELECT from_user, COUNT(*) AS n FROM hearts WHERE nest_id = ? GROUP BY from_user')
      .all(user.nest_id) as { from_user: string; n: number }[];

    // Consecutive days (ending today, or yesterday if none yet today) with at least one heart.
    const allDays = new Set(
      (db.raw.prepare('SELECT DISTINCT day FROM hearts WHERE nest_id = ? AND day >= ?').all(user.nest_id, addDays(today, -400)) as { day: string }[]).map((r) => r.day),
    );
    let streak = 0;
    let cursor = allDays.has(today) ? today : addDays(today, -1);
    while (allDays.has(cursor)) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }

    const stats: HeartStats = {
      today: heartsToday(user.nest_id),
      days: Array.from({ length: days }, (_, i) => {
        const d = addDays(from, i);
        return { day: d, counts: byDay.get(d) ?? {} };
      }),
      total: Object.fromEntries(totals.map((t) => [t.from_user, t.n])),
      streak,
    };
    res.json(stats);
  });

  // ---------- photos ----------

  app.post('/api/uploads', auth, express.raw({ type: Object.keys(IMAGE_TYPES), limit: '12mb' }), (req, res) => {
    const mime = (req.get('content-type') ?? '').split(';')[0];
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length < 12 || !IMAGE_TYPES[mime]?.(body)) throw new HttpError(400, 'not_an_image');
    const user = me(res);
    const id = newId();
    fs.writeFileSync(path.join(config.dataDir, 'uploads', id), body);
    db.raw.prepare('INSERT INTO uploads (id, nest_id, mime, size, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, user.nest_id, mime, body.length, user.id, Date.now());
    res.status(201).json({ id });
  });

  // <img> tags can't send headers, so the native apps pass ?token= here.
  app.get('/api/uploads/:id', requireUser(db, { allowQueryToken: true }), (req, res) => {
    const id = itemId.parse(req.params.id);
    const up = db.raw.prepare('SELECT nest_id, mime FROM uploads WHERE id = ?').get(id) as { nest_id: string; mime: string } | undefined;
    if (!up || up.nest_id !== me(res).nest_id) throw new HttpError(404, 'not_found');
    res.setHeader('Content-Type', up.mime);
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    fs.createReadStream(path.join(config.dataDir, 'uploads', id)).on('error', () => res.status(404).end()).pipe(res);
  });

  // ---------- push ----------

  app.get('/api/push/key', auth, (_req, res) => res.json({ key: push.publicKey }));
  app.post('/api/push/subscribe', auth, json, (req, res) => {
    push.subscribe(me(res).id, subscriptionBody.parse(req.body), Date.now());
    res.json({ ok: true });
  });
  app.post('/api/push/native', auth, json, (req, res) => {
    const body = z.object({ token: z.string().min(8).max(4096), platform: z.enum(['android', 'ios']) }).parse(req.body);
    push.subscribeNative(me(res).id, body.token, body.platform, Date.now());
    res.json({ ok: true });
  });
  app.post('/api/push/native/unsubscribe', auth, json, (req, res) => {
    push.unsubscribeNative(z.object({ token: z.string().max(4096) }).parse(req.body).token);
    res.json({ ok: true });
  });
  app.post('/api/push/unsubscribe', auth, json, (req, res) => {
    const { endpoint } = z.object({ endpoint: z.string().max(1000) }).parse(req.body);
    push.unsubscribe(endpoint);
    res.json({ ok: true });
  });
  app.post('/api/push/test', auth, async (_req, res) => {
    const delivered = await push.notify(me(res).id, { title: '🔔 آشیونه ما', body: 'اعلان‌ها درست کار می‌کنن ❤️', tag: 'test', url: '/settings' });
    res.json({ delivered });
  });

  // ---------- export ----------

  app.get('/api/export', auth, (_req, res) => {
    const user = me(res);
    const items: Item[] = db.itemsSince(user.nest_id, 0);
    const heartsRows = db.raw.prepare('SELECT from_user, day, created_at FROM hearts WHERE nest_id = ? ORDER BY created_at').all(user.nest_id);
    res.setHeader('Content-Disposition', `attachment; filename="our-nest-${tehranDay()}.json"`);
    res.json({ exportedAt: new Date().toISOString(), session: session(user), items, hearts: heartsRows });
  });

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'not_found')));

  // ---------- web app ----------

  if (fs.existsSync(config.webDir)) {
    app.use(
      express.static(config.webDir, {
        index: false,
        setHeaders(res, file) {
          res.setHeader('Cache-Control', file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache');
        },
      }),
    );
    app.get('/{*path}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile('index.html', { root: config.webDir });
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) return void res.status(400).json({ error: 'invalid', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    if (err instanceof HttpError) return void res.status(err.status).json({ error: err.code });
    const status = (err as { status?: number }).status;
    if (status === 413) return void res.status(413).json({ error: 'too_large' });
    if (status && status >= 400 && status < 500) return void res.status(status).json({ error: 'bad_request' });
    console.error(err);
    res.status(500).json({ error: 'server_error' });
  });

  const server = http.createServer(app);
  hub.attach(server);

  return {
    app,
    server,
    db,
    push,
    scheduler,
    close() {
      scheduler.stop();
      hearts.close();
      hub.close();
      server.close();
      db.close();
    },
  };
}
