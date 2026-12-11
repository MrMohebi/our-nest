// Last-resort password reset for whoever runs the server, e.g. when both partners forgot:
//   npm run reset-password -- <username> [new-password]
//   docker compose exec nest npm run reset-password -- sara
// Without a new password, it prints a random 8-digit one. The user is signed out everywhere.
import crypto from 'node:crypto';
import path from 'node:path';
import { normalize } from '../app.ts';
import { loadConfig } from '../config.ts';
import { openDb } from '../db.ts';
import { setPassword } from '../recovery.ts';

export function resetPassword(dataDir: string, username: string, newPassword?: string) {
  const db = openDb(path.join(dataDir, 'nest.db'));
  try {
    const user = db.userByName(normalize(username).toLowerCase());
    if (!user) throw new Error(`No user named "${username}".`);
    const password = newPassword ? normalize(newPassword) : String(crypto.randomInt(10_000_000, 100_000_000));
    if (password.length < 4) throw new Error('The new password needs at least 4 characters.');
    setPassword(db, user.id, password);
    return { name: user.name, password };
  } finally {
    db.close();
  }
}

if (import.meta.main) {
  const [username, password] = process.argv.slice(2);
  if (!username) {
    console.error('Usage: npm run reset-password -- <username> [new-password]');
    process.exit(1);
  }
  try {
    const r = resetPassword(loadConfig().dataDir, username, password);
    console.log(`The password for ${r.name} (${username}) is now: ${r.password}\nThey were signed out on every device.`);
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
}
