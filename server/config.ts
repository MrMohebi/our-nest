import path from 'node:path';

export interface Config {
  port: number;
  dataDir: string;
  /** Public https address, e.g. https://nest.example.com. Used for push (VAPID subject) and secure cookies. */
  publicUrl: string | null;
  /** Allow creating additional nests after the first one exists. Off by default: the app is for one couple. */
  allowNewNests: boolean;
  /** Directory with the built web app. */
  webDir: string;
  /** Run the background scheduler (reminders, backups). */
  scheduler: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const root = path.resolve(import.meta.dirname, '..');
  return {
    port: Number(env.PORT ?? 8080),
    dataDir: path.resolve(env.DATA_DIR ?? path.join(root, 'data')),
    publicUrl: env.PUBLIC_URL ? env.PUBLIC_URL.replace(/\/$/, '') : null,
    allowNewNests: env.ALLOW_NEW_NESTS === 'true',
    webDir: path.resolve(env.WEB_DIR ?? path.join(root, 'dist')),
    scheduler: env.SCHEDULER !== 'false',
  };
}
