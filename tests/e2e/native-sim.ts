// Runs the native apps' code paths in two browsers: the web app is built as if it were the
// Android app (VITE_NATIVE_SIM=1), served from http://localhost like the app's WebView, and
// talks to the API server on another origin with bearer tokens, WebSocket tokens and photo tokens.
// Run: npm run test:native   (needs port 80)
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import sharp from 'sharp';
import { chromium, webkit, type Page } from 'playwright';
import { createApp } from '../../server/app.ts';

const root = path.resolve(import.meta.dirname, '../..');
const webDir = path.join(root, 'dist-native-sim');
execSync('npx vite build --outDir ../dist-native-sim', { cwd: root, stdio: 'ignore', env: { ...process.env, VITE_NATIVE_SIM: '1' } });

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nest-native-'));
const api = createApp({
  config: { port: 0, dataDir, publicUrl: null, allowNewNests: false, webDir: path.join(dataDir, 'none'), scheduler: false },
  pushTransport: async () => {},
  nativeTransport: async () => {},
});
await new Promise<void>((r) => api.server.listen(0, '127.0.0.1', r));
const apiBase = `http://127.0.0.1:${(api.server.address() as AddressInfo).port}`;

// The "WebView": the built app on http://localhost (port 80), a different origin from the API.
const shell = express();
shell.use(express.static(webDir, { index: false }));
shell.get('/{*path}', (_req, res) => res.sendFile('index.html', { root: webDir }));
const shellServer = http.createServer(shell);
await new Promise<void>((r) => shellServer.listen(80, '127.0.0.1', r));
const appUrl = 'http://localhost';

const browser = process.env.BROWSER === 'webkit' ? await webkit.launch() : await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] }).catch(() => chromium.launch());
const errors: string[] = [];
async function phone(name: string) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('401') && errors.push(`${name} console: ${m.text()}`));
  return page;
}

async function connect(page: Page) {
  await page.goto(appUrl);
  await page.getByRole('textbox', { name: 'آدرس سرور' }).fill(apiBase);
  await page.getByRole('button', { name: 'اتصال' }).click();
}

let failed = false;
const step = async (name: string, fn: () => Promise<void>) => {
  if (failed) return;
  try {
    await fn();
    console.log(`✔ ${name}`);
  } catch (err) {
    failed = true;
    console.log(`✘ ${name}\n  ${(err as Error).message.split('\n').slice(0, 5).join('\n  ')}`);
  }
};

const a = await phone('ali');
const b = await phone('sara');
let invite = '';

await step('first launch asks for the server, then signs up with a token (no cookie)', async () => {
  await connect(a);
  await a.getByRole('tab', { name: 'ساختن آشیونه' }).click();
  await a.getByPlaceholder('مثلاً سارا').fill('علی');
  await a.locator('input[autocomplete="username"]').fill('ali');
  await a.locator('input[type="password"]').fill('1234');
  await a.getByRole('button', { name: 'ساختن آشیونه 🏡' }).click();
  invite = (await a.locator('.invite-code').first().textContent())!.trim();
  const cookies = await a.context().cookies(apiBase);
  assert.equal(cookies.length, 0, 'the app must not depend on cookies');
  const stored = await a.evaluate(() => localStorage.getItem('CapacitorStorage.token'));
  assert.ok(stored && stored.length > 30, 'the token is kept in app storage');
});

await step('the second phone joins, and the session survives a restart', async () => {
  await connect(b);
  await b.getByRole('tab', { name: 'پیوستن با کد' }).click();
  await b.locator('input.code-input').fill(invite);
  await b.getByPlaceholder('مثلاً سارا').fill('سارا');
  await b.locator('input[autocomplete="username"]').fill('sara');
  await b.locator('input[type="password"]').fill('1234');
  await b.getByRole('button', { name: 'پیوستن به آشیونه 💞' }).click();
  await b.locator('.home').waitFor();
  await b.reload();
  await b.locator('.home').waitFor();
});

await step('hearts arrive live over the token-authenticated WebSocket', async () => {
  await a.reload();
  await a.locator('.home').waitFor();
  await b.getByRole('button', { name: 'فرستادن قلب' }).click();
  await a.getByText('سارا برات قلب فرستاد').waitFor();
});

await step('photos upload and display with the photo token', async () => {
  const jpeg = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#e5566f' } }).jpeg().toBuffer();
  await a.goto(`${appUrl}/memories`);
  await a.getByRole('button', { name: 'خاطره‌ی جدید' }).click();
  await a.locator('.sheet input[type=file]').setInputFiles([{ name: 'a.jpg', mimeType: 'image/jpeg', buffer: jpeg }]);
  await a.locator('.mem-thumb').first().waitFor();
  await a.getByPlaceholder('مثلاً سفر شمال').fill('اولین خاطره از گوشی');
  await a.getByRole('button', { name: 'ثبت خاطره 📸' }).click();
  await b.goto(`${appUrl}/memories`);
  const img = b.locator('img.photo').first();
  await img.waitFor();
  await b.waitForFunction(() => {
    const el = document.querySelector('img.photo') as HTMLImageElement | null;
    return !!el && el.complete && el.naturalWidth > 0;
  });
  assert.match((await img.getAttribute('src'))!, /^http:\/\/127\.0\.0\.1:\d+\/api\/uploads\/.+\?token=/);
});

await step('signing out clears the token, and the server address can be changed', async () => {
  await b.goto(`${appUrl}/settings`);
  await b.getByText(apiBase).waitFor();
  await b.getByRole('button', { name: 'خروج از حساب' }).click();
  await b.getByRole('button', { name: 'رمزم یادم رفته' }).waitFor();
  assert.equal(await b.evaluate(() => localStorage.getItem('CapacitorStorage.token')), null);
  await b.getByRole('button', { name: 'تغییر' }).click();
  await b.getByRole('textbox', { name: 'آدرس سرور' }).waitFor();
});

if (errors.length) {
  failed = true;
  console.log('Browser errors:\n  ' + errors.join('\n  '));
}
await browser.close();
api.close();
shellServer.close();
fs.rmSync(dataDir, { recursive: true, force: true });
fs.rmSync(webDir, { recursive: true, force: true });
console.log(failed ? 'NATIVE SIM FAILED' : 'NATIVE SIM PASSED');
process.exit(failed ? 1 : 0);
