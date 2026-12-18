import { addDays, tehranDay } from '../../shared/time.ts';
import { dayToJalali } from '../../shared/jalali.ts';
import { jdate } from '../../web/src/lib/fa.ts';
import type { E2E } from './types.ts';

export default function ({ step, a, b, base, shot }: E2E) {
  step('search finds things anywhere and opens the exact item', async () => {
    await a.goto(base);
    await a.getByRole('button', { name: 'جستجو' }).click();
    const box = a.getByRole('searchbox', { name: 'جستجو' });
    await box.fill('شام');
    await a.locator('.search-hit', { hasText: 'امشب شام با من' }).waitFor();
    await box.fill('قبض برق');
    await a.locator('.search-hit', { hasText: 'قبض برق رو بده' }).waitFor();
    await box.fill('سفر');
    await a.locator('.group-title', { hasText: 'خاطره‌ها' }).waitFor();
    await a.locator('.group-title', { hasText: 'کارها' }).waitFor();
    await shot(a, '40-search');
    // Typed with an Arabic «ي» and no half-space, it still finds «برنامه‌ی سفر شمال».
    await box.fill('برنامهي سفر');
    await a.locator('.search-hit', { hasText: 'برنامه‌ی سفر شمال' }).click();
    await a.locator('.sheet h2', { hasText: 'برنامه‌ی سفر شمال' }).waitFor();
    await a.locator('.sheet').getByRole('button', { name: 'ویرایش' }).click();
    await a.locator('.sheet').getByText('ویرایش کار').waitFor();
    await a.locator('.sheet input.input').first().evaluate((el) => {
      if ((el as HTMLInputElement).value !== 'برنامه‌ی سفر شمال') throw new Error('wrong to-do opened');
    });
  });

  step('calendar shows each day: hearts, moods, memories, and the birthday', async () => {
    await b.goto(`${base}/calendar`);
    const today = tehranDay();
    const detail = b.locator('.section');
    await detail.getByText('سفر شمال').waitFor();
    await detail.getByText('قلب‌ها:').waitFor();
    await detail.getByText('حال‌وهوا:').waitFor();
    await shot(b, '41-calendar');

    const birthday = addDays(today, 10);
    if (dayToJalali(birthday).jm !== dayToJalali(today).jm) await b.getByRole('button', { name: 'ماه بعد' }).click();
    await b.getByRole('button', { name: jdate(birthday, { weekday: true }), exact: true }).click();
    await detail.getByText('تولد سارا').waitFor();
  });

  step('monthly recap adds up the month', async () => {
    const j = dayToJalali(tehranDay());
    await a.goto(`${base}/recap?m=${j.jy}-${j.jm}`);
    await a.locator('.recap-tile.hearts b').waitFor();
    await a.getByText(/بار به هم گفتیم دوستت دارم/).waitFor();
    await a.locator('.recap-tile', { hasText: 'خاطره' }).getByText('۱').waitFor();
    await shot(a, '42-recap', true);
  });
}
