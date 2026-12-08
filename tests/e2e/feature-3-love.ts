// Notes, special dates and memories, checked on both phones.
import sharp from 'sharp';
import { dayToJalali } from '../../shared/jalali.ts';
import { addDays, tehranDay } from '../../shared/time.ts';
import type { E2E } from './types.ts';

const fa = (n: number) => new Intl.NumberFormat('fa-IR').format(n);

async function photo(from: string, to: string): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>
    <rect width="800" height="600" fill="url(#g)"/>
    <path d="M400 470c-10 0-170-100-196-205-16-64 26-133 95-133 46 0 79 26 101 62 22-36 55-62 101-62 69 0 111 69 95 133-26 105-186 205-196 205z" fill="#fff" fill-opacity=".85"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

export default function ({ step, a, b, base, shot }: E2E) {
  const noteText = 'امشب شام با من 🍝 دوستت دارم';

  step('notes: Ali writes a pinned note', async () => {
    await a.goto(`${base}/notes`);
    await a.getByText('هنوز یادداشتی نیست').waitFor();
    await a.getByRole('button', { name: 'یادداشت جدید' }).click();
    await a.getByPlaceholder('یه چیز قشنگ بنویس…').fill(noteText);
    await a.getByRole('button', { name: 'کره‌ای' }).click();
    await a.locator('.sheet .switch').check();
    await shot(a, '31-note-compose');
    await a.getByRole('button', { name: 'بفرست 💌' }).click();
    await a.locator('.notes-card', { hasText: noteText }).waitFor();
  });

  step('notes: Sara sees the badge, opens notes, and the badge clears', async () => {
    await b.goto(`${base}/`);
    // App.tsx renders the badge number as-is (Latin digit), so accept either form.
    await b.locator('.nav .badge', { hasText: /^(1|۱)$/ }).waitFor();
    await b.locator('.nav a', { hasText: 'یادداشت' }).click();
    await b.locator('.notes-card', { hasText: noteText }).waitFor();
    await b.locator('.notes-new').waitFor();
    await b.locator('.nav .badge').waitFor({ state: 'detached' });
    await shot(b, '30-notes');
    // Sara's view of Ali's note is read-only.
    await b.locator('.notes-card', { hasText: noteText }).click();
    await b.getByText('یادداشت علی').waitFor();
    await b.locator('.sheet-head .icon-btn').click();
  });

  step('notes: the pinned note is on Sara’s home', async () => {
    await b.locator('.nav a', { hasText: 'خانه' }).click();
    await b.locator('.pinned-note', { hasText: noteText }).waitFor();
  });

  step('dates: Ali adds Sara’s birthday, both see the countdown', async () => {
    const target = addDays(tehranDay(), 10);
    const j = dayToJalali(target);
    await a.goto(`${base}/dates`);
    await a.getByRole('button', { name: 'روز خاص جدید' }).click();
    await a.getByPlaceholder('مثلاً تولد سارا').fill('تولد سارا');
    await a.locator('.sheet .date-input').click();
    await a.locator('.cal-head select').nth(1).selectOption(String(1375));
    await a.locator('.cal-head select').nth(0).selectOption(String(j.jm));
    await a.locator('.cal-day', { hasText: new RegExp(`^${fa(j.jd)}$`) }).click();
    await a.getByRole('button', { name: 'ذخیره', exact: true }).click();
    const row = a.locator('.date-row', { hasText: 'تولد سارا' });
    await row.getByText(`${fa(10)} روز دیگه`).waitFor();
    await row.getByText(`${fa(j.jy - 1375)} ساله می‌شه`).waitFor();
    await shot(a, '32-dates');
    await b.goto(`${base}/dates`);
    await b.locator('.date-row', { hasText: 'تولد سارا' }).getByText(`${fa(10)} روز دیگه`).waitFor();
  });

  step('memories: Ali adds a memory with two photos', async () => {
    await a.goto(`${base}/memories`);
    await a.getByRole('button', { name: 'خاطره‌ی جدید' }).click();
    await a.locator('.sheet input[type=file]').setInputFiles([
      { name: 'sea.jpg', mimeType: 'image/jpeg', buffer: await photo('#7fb2ec', '#e5566f') },
      { name: 'sunset.jpg', mimeType: 'image/jpeg', buffer: await photo('#f0bd66', '#c8436a') },
    ]);
    await a.locator('.mem-thumb').nth(1).waitFor();
    await a.getByPlaceholder('مثلاً سفر شمال').fill('سفر شمال');
    await a.getByPlaceholder('از اون روز بنویس…').fill('دریا، بارون و چای کنار ساحل ☕️');
    await a.getByRole('button', { name: 'ثبت خاطره 📸' }).click();
    const card = a.locator('.mem-card', { hasText: 'سفر شمال' });
    await card.waitFor();
    await card.locator('.mem-strip .photo').waitFor();
    await a.waitForFunction("[...document.querySelectorAll('.mem-card img')].every((i) => i.complete && i.naturalWidth > 0)");
    await shot(a, '33-memories');
  });

  step('memories: Sara sees it and opens the photo viewer', async () => {
    await b.goto(`${base}/memories`);
    const card = b.locator('.mem-card', { hasText: 'سفر شمال' });
    await card.waitFor();
    await card.locator('.mem-hero').click();
    await b.locator('.viewer img').first().waitFor();
    await b.locator('.viewer').click();
    await b.locator('.viewer').waitFor({ state: 'detached' });
  });
}
