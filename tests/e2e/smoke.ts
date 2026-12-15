// End-to-end check with two real browsers, one per partner, on phone-sized screens.
// Needs a build first: npm run build && npm run test:e2e
// Screenshots go to docs/screenshots/.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { chromium, webkit, type Browser, type BrowserContext, type Page } from 'playwright';
import { createApp } from '../../server/app.ts';

const root = path.resolve(import.meta.dirname, '../..');
const shots = process.env.SHOTS_DIR ? path.resolve(process.env.SHOTS_DIR) : path.join(root, 'docs/screenshots');
fs.mkdirSync(shots, { recursive: true });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nest-e2e-'));
const nest = createApp({
  config: { port: 0, dataDir, publicUrl: null, allowNewNests: false, webDir: process.env.WEB_DIR ? path.resolve(process.env.WEB_DIR) : path.join(root, 'dist'), scheduler: false },
  pushTransport: async () => {},
});
await new Promise<void>((r) => nest.server.listen(0, r));
const base = `http://localhost:${(nest.server.address() as AddressInfo).port}`;

// BROWSER=webkit runs everything in Safari's engine.
async function launch(): Promise<Browser> {
  if (process.env.BROWSER === 'webkit') return webkit.launch();
  try {
    return await chromium.launch();
  } catch {
    return chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  }
}

const browser = await launch();
const errors: string[] = [];
// Console errors a step expects on purpose (see E2E.allowError).
const allowed = new Set<string>();

async function phone(name: string, scheme: 'light' | 'dark' = 'light'): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    colorScheme: scheme,
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('401') && ![...allowed].some((a) => m.text().includes(a))) errors.push(`${name} console: ${m.text()}`);
  });
  return { ctx, page };
}

const shot = async (page: Page, name: string, fullPage = false) => {
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage });
};

const steps: [string, () => Promise<void>][] = [];
const step = (name: string, fn: () => Promise<void>) => steps.push([name, fn]);

const A = await phone('ali');
const B = await phone('sara', 'dark');
const a = A.page;
const b = B.page;
let invite = '';

step('first partner creates the nest', async () => {
  await a.goto(base);
  await a.getByRole('tab', { name: 'ساختن آشیونه' }).waitFor();
  await shot(a, '01-welcome');
  await a.getByPlaceholder('مثلاً سارا').fill('علی');
  await a.getByRole('button', { name: '🦊', exact: true }).click();
  await a.locator('input[autocomplete="username"]').fill('ali');
  await a.locator('input[type="password"]').fill('1234');
  await a.getByRole('button', { name: 'آشیونه‌مون رو بساز' }).click();
  await a.locator('.invite-code').first().waitFor();
  invite = (await a.locator('.invite-code').first().textContent())!.trim();
  assert.match(invite, /^[A-Z2-9]{6}$/);
  await shot(a, '02-home-waiting');
});

step('second partner joins with the invite link', async () => {
  await b.goto(`${base}/?invite=${invite}`);
  await b.getByPlaceholder('مثلاً سارا').fill('سارا');
  await b.getByRole('button', { name: '🐰', exact: true }).click();
  await b.locator('input[autocomplete="username"]').fill('sara');
  await b.locator('input[type="password"]').fill('1234');
  await b.getByRole('button', { name: 'پیوستن به آشیونه' }).click();
  await b.locator('.home').waitFor();
  // The first partner's app learns about the join live.
  await a.locator('.invite-code').first().waitFor({ state: 'detached' });
});

step('set the day we met', async () => {
  await a.getByRole('button', { name: 'تنظیمات' }).click();
  await a.locator('.date-input').first().click();
  await a.locator('.cal-head select').nth(1).selectOption('1401');
  await a.locator('.cal-head select').nth(0).selectOption('2');
  await a.getByRole('button', { name: '۱۴', exact: true }).click();
  await a.getByText('همسرم:').waitFor();
  await a.goBack();
  await a.getByText('روز با هم').waitFor();
});

step('hearts arrive live with a counter', async () => {
  for (let i = 0; i < 3; i++) await b.getByRole('button', { name: 'فرستادن قلب' }).click();
  await a.getByText('سارا برات قلب فرستاد').waitFor();
  await shot(a, '03-heart-arrived');
  await a.getByText('سارا برات قلب فرستاد').click();
  await a.locator('.heart-counts').getByText('۳').waitFor();
  await a.getByRole('button', { name: 'فرستادن قلب' }).click();
  await b.locator('.heart-counts').getByText('۱').first().waitFor();
});

step('floating hearts are visible, also with Reduce Motion on', async () => {
  const visible = (page: Page, selector: string) =>
    page.$$eval(selector, (els) => Math.max(0, ...els.map((e) => Number(getComputedStyle(e).opacity))));
  for (const motion of ['no-preference', 'reduce'] as const) {
    await a.emulateMedia({ reducedMotion: motion });
    await b.emulateMedia({ reducedMotion: motion });
    await a.getByRole('button', { name: 'فرستادن قلب' }).click();
    await a.waitForTimeout(300);
    const sent = await visible(a, '.floater');
    assert.ok(sent > 0.2, `sender's floating hearts are invisible (${motion}, opacity ${sent})`);
    await b.locator('.heart-rain').waitFor();
    await b.waitForTimeout(500);
    const received = await visible(b, '.heart-rain > span');
    assert.ok(received > 0.2, `receiver's heart shower is invisible (${motion}, opacity ${received})`);
    await b.locator('.heart-rain').click();
  }
  await a.emulateMedia({ reducedMotion: 'no-preference' });
  await b.emulateMedia({ reducedMotion: 'no-preference' });
});

step('moods are shared', async () => {
  await b.getByRole('button', { name: 'عاشق' }).click();
  await a.getByText('سارا امروز:').waitFor();
  await a.getByRole('button', { name: 'خوشحال' }).click();
  await shot(a, '04-home', true);
  await shot(b, '05-home-dark');
});

step('hearts screen', async () => {
  await a.goto(`${base}/hearts`);
  await a.getByText('دو هفته‌ی اخیر').waitFor();
  await shot(a, '06-hearts');
});

// Each feature screen adds its steps in tests/e2e/feature-*.ts (E2E_ONLY=feature-x runs just one).
const only = process.env.E2E_ONLY;
for (const f of fs.readdirSync(import.meta.dirname).filter((f) => /^feature-.*\.ts$/.test(f)).sort()) {
  if (only && !f.startsWith(only)) continue;
  (await import(path.join(import.meta.dirname, f))).default({
    step,
    a,
    b,
    base,
    shot,
    allowError: (text: string) => {
      allowed.add(text);
      return () => void allowed.delete(text);
    },
  });
}

let failed = false;
for (const [name, fn] of steps) {
  try {
    await fn();
    console.log(`✔ ${name}`);
  } catch (err) {
    failed = true;
    console.log(`✘ ${name}\n  ${(err as Error).message.split('\n').slice(0, 6).join('\n  ')}`);
    await a.screenshot({ path: path.join(shots, `fail-a.png`) }).catch(() => {});
    await b.screenshot({ path: path.join(shots, `fail-b.png`) }).catch(() => {});
    break;
  }
}

if (errors.length) {
  failed = true;
  console.log('Browser errors:\n  ' + errors.join('\n  '));
}
await browser.close();
nest.close();
fs.rmSync(dataDir, { recursive: true, force: true });
console.log(failed ? 'E2E FAILED' : 'E2E PASSED');
process.exit(failed ? 1 : 0);
