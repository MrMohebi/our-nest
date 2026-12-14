import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Db, UserRow } from './db.ts';

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const COOKIE = 'nest_session';
const SESSION_DAYS = 400;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password.normalize('NFKC'), salt, 32, SCRYPT);
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  const actual = crypto.scryptSync(password.normalize('NFKC'), Buffer.from(salt, 'base64url'), expected.length, SCRYPT);
  return crypto.timingSafeEqual(expected, actual);
}

export const newId = () => crypto.randomUUID();
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

/** Six-character invite code without look-alike characters. */
export function newInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.randomBytes(6), (b) => alphabet[b % alphabet.length]).join('');
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function createSession(db: Db, userId: string, now: number): string {
  const token = crypto.randomBytes(32).toString('base64url');
  db.raw.prepare('INSERT INTO sessions (token_hash, user_id, created_at, last_seen) VALUES (?, ?, ?, ?)').run(sha256(token), userId, now, now);
  return token;
}

export function destroySession(db: Db, token: string) {
  db.raw.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

export function userFromToken(db: Db, token: string | undefined, now: number): UserRow | undefined {
  if (!token) return undefined;
  const row = db.raw.prepare('SELECT user_id, last_seen FROM sessions WHERE token_hash = ?').get(sha256(token)) as
    | { user_id: string; last_seen: number }
    | undefined;
  if (!row) return undefined;
  if (now - row.last_seen > SESSION_DAYS * 86_400_000) {
    destroySession(db, token);
    return undefined;
  }
  if (now - row.last_seen > 3_600_000) {
    db.raw.prepare('UPDATE sessions SET last_seen = ? WHERE token_hash = ?').run(now, sha256(token));
  }
  return db.userById(row.user_id);
}

export function setSessionCookie(res: Response, token: string, secure: boolean) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: SESSION_DAYS * 86_400_000,
  });
}

/**
 * The session token of a request. The web app uses the cookie; the native apps send
 * `Authorization: Bearer <token>` (their WebView origin differs from the server's).
 * `?token=` is accepted only where headers can't be set (photos in <img>, the WebSocket).
 */
export function requestToken(req: Pick<Request, 'headers'> & { query?: unknown }, allowQuery = false): string | undefined {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) return auth.slice(7).trim() || undefined;
  if (allowQuery) {
    const q = (req.query as Record<string, unknown> | undefined)?.token;
    if (typeof q === 'string' && q) return q;
  }
  return parseCookies(req.headers.cookie)[COOKIE];
}

export function requireUser(db: Db, opts: { allowQueryToken?: boolean } = {}) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = userFromToken(db, requestToken(req, opts.allowQueryToken), Date.now());
    if (!user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    res.locals.user = user;
    next();
  };
}

/** Simple in-memory limiter for failed sign-ins. */
export class FailureLimiter {
  private fails = new Map<string, { count: number; until: number }>();
  private max: number;
  private windowMs: number;
  constructor(max = 10, windowMs = 15 * 60_000) {
    this.max = max;
    this.windowMs = windowMs;
  }
  blocked(key: string, now: number): boolean {
    const f = this.fails.get(key);
    if (!f) return false;
    if (now > f.until) {
      this.fails.delete(key);
      return false;
    }
    return f.count >= this.max;
  }
  fail(key: string, now: number) {
    const f = this.fails.get(key);
    if (!f || now > f.until) this.fails.set(key, { count: 1, until: now + this.windowMs });
    else f.count += 1;
  }
  reset(key: string) {
    this.fails.delete(key);
  }
}
