import crypto from 'node:crypto';
import { hashPassword } from './auth.ts';
import type { Db } from './db.ts';

/**
 * Password recovery between partners: the signed-in partner issues a one-time
 * 6-digit code for the other, who redeems it with a new password.
 */
export const CODE_TTL_MS = 15 * 60_000;
export const MAX_ATTEMPTS = 5;

const hashCode = (userId: string, code: string) => crypto.createHash('sha256').update(`${userId}:${code}`).digest();

/** A new code for `forUserId`; it replaces any earlier one. Only the hash is stored. */
export function issueCode(db: Db, forUserId: string, byUserId: string, now: number) {
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const expiresAt = now + CODE_TTL_MS;
  db.raw
    .prepare(
      `INSERT INTO recovery_codes (user_id, code_hash, created_by, expires_at, attempts) VALUES (?, ?, ?, ?, 0)
       ON CONFLICT(user_id) DO UPDATE SET code_hash = excluded.code_hash, created_by = excluded.created_by,
         expires_at = excluded.expires_at, attempts = 0`,
    )
    .run(forUserId, hashCode(forUserId, code).toString('hex'), byUserId, expiresAt);
  return { code, expiresAt };
}

/** True once for the right, unexpired code. Five wrong tries cancel the code. */
export function redeemCode(db: Db, userId: string, code: string, now: number): boolean {
  const row = db.raw.prepare('SELECT code_hash, expires_at, attempts FROM recovery_codes WHERE user_id = ?').get(userId) as
    | { code_hash: string; expires_at: number; attempts: number }
    | undefined;
  if (!row) return false;
  const drop = () => db.raw.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(userId);
  if (now > row.expires_at) {
    drop();
    return false;
  }
  if (crypto.timingSafeEqual(Buffer.from(row.code_hash, 'hex'), hashCode(userId, code))) {
    drop();
    return true;
  }
  if (row.attempts + 1 >= MAX_ATTEMPTS) drop();
  else db.raw.prepare('UPDATE recovery_codes SET attempts = attempts + 1 WHERE user_id = ?').run(userId);
  return false;
}

/** Sets a new password and signs the user out everywhere (devices also stop getting notifications). */
export function setPassword(db: Db, userId: string, password: string) {
  db.tx(() => {
    db.raw.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(hashPassword(password), userId);
    db.raw.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    db.raw.prepare('DELETE FROM push_subs WHERE user_id = ?').run(userId);
    db.raw.prepare('DELETE FROM native_push WHERE user_id = ?').run(userId);
    db.raw.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(userId);
  });
}
