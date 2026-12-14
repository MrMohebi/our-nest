import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../server/app.ts';
import type { Subscription } from '../../server/push.ts';

export interface Sent {
  endpoint: string;
  payload: { title: string; body: string; tag?: string; url?: string };
}

export async function startServer(opts: { allowNewNests?: boolean } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nest-test-'));
  const sent: Sent[] = [];
  const nest = createApp({
    config: { port: 0, dataDir, publicUrl: null, allowNewNests: opts.allowNewNests ?? false, webDir: path.join(dataDir, 'no-web'), scheduler: false },
    pushTransport: async (sub: Subscription, payload: string) => {
      sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
    },
    // Phones: a token starting with "gone" behaves like an uninstalled app.
    nativeTransport: async (platform, token, payload) => {
      if (token.startsWith('gone')) throw Object.assign(new Error('unregistered'), { gone: true });
      sent.push({ endpoint: `native:${platform}:${token}`, payload });
    },
  });
  await new Promise<void>((r) => nest.server.listen(0, r));
  const base = `http://127.0.0.1:${(nest.server.address() as AddressInfo).port}`;
  return {
    base,
    nest,
    sent,
    dataDir,
    client: () => new Client(base),
    async stop() {
      nest.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

/** Minimal cookie-keeping API client. */
export class Client {
  cookie = '';
  base: string;
  constructor(base: string) {
    this.base = base;
  }
  async req(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
    const isBuf = body instanceof Uint8Array;
    const res = await fetch(this.base + url, {
      method,
      headers: {
        ...(body !== undefined && !isBuf ? { 'content-type': 'application/json' } : {}),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : isBuf ? (body as unknown as BodyInit) : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, body: json };
  }
  get = (url: string) => this.req('GET', url);
  post = (url: string, body?: unknown) => this.req('POST', url, body ?? {});
  put = (url: string, body: unknown) => this.req('PUT', url, body);
  patch = (url: string, body: unknown) => this.req('PATCH', url, body);
  del = (url: string) => this.req('DELETE', url);
}

/** Two partners sharing one nest, both with a push subscription. */
export async function pair(srv: Awaited<ReturnType<typeof startServer>>) {
  const a = srv.client();
  const b = srv.client();
  const ra = await a.post('/api/auth/register', { name: 'علی', username: 'ali', password: '1234', startedOn: '2024-03-20' });
  const rb = await b.post('/api/auth/register', { name: 'سارا', username: 'sara', password: '۱۲۳۴', inviteCode: ra.body.nest.inviteCode });
  await a.post('/api/push/subscribe', { endpoint: 'https://push.example/a', keys: { p256dh: 'x', auth: 'y' } });
  await b.post('/api/push/subscribe', { endpoint: 'https://push.example/b', keys: { p256dh: 'x', auth: 'y' } });
  return { a, b, aId: ra.body.me.id as string, bId: rb.body.me.id as string, invite: ra.body.nest.inviteCode as string };
}

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
