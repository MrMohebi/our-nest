// Fix-it list and savings goals, shared live between both partners.
import type { E2E } from './types.ts';

export default function ({ step, a, b, base, shot }: E2E) {
  step('fix-it: add an urgent repair with a repair person', async () => {
    await a.goto(`${base}/fixes`);
    await a.getByText('همه چی سالمه!').waitFor();
    await a.getByRole('button', { name: 'افزودن تعمیر' }).click();
    await a.getByPlaceholder('مثلاً شیر آب آشپزخونه چکه می‌کنه').fill('شیر آب آشپزخونه چکه می‌کنه');
    await a.getByRole('button', { name: '🍳 آشپزخانه' }).click();
    await a.getByRole('tab', { name: '🔴 فوری' }).click();
    await a.getByRole('tab', { name: '👷 تعمیرکار' }).click();
    await a.getByPlaceholder('اسم تعمیرکار').fill('آقا رضا');
    await a.getByPlaceholder('شماره تماس').fill('09121234567');
    await a.locator('.sheet .money input').fill('1500000');
    await a.getByRole('button', { name: 'ذخیره', exact: true }).click();
    await a.locator('.fix-card', { hasText: 'شیر آب' }).waitFor();

    await a.getByRole('button', { name: 'افزودن تعمیر' }).click();
    await a.getByPlaceholder('مثلاً شیر آب آشپزخونه چکه می‌کنه').fill('لامپ راهرو سوخته');
    await a.getByRole('button', { name: '💡 برق و روشنایی' }).click();
    await a.getByRole('button', { name: 'ذخیره', exact: true }).click();
    await a.locator('.fix-card', { hasText: 'لامپ راهرو' }).waitFor();
    await a.locator('.fix-card', { hasText: 'شیر آب' }).locator('a[href="tel:09121234567"]').waitFor();
    await a.waitForTimeout(2600); // let toasts fade
    await shot(a, '20-fixes');

    await a.locator('.fix-card', { hasText: 'شیر آب' }).click();
    await a.getByText('ویرایش تعمیر').waitFor();
    await a.waitForTimeout(2600); // let toasts fade
    await shot(a, '21-fix-sheet');
    await a.getByRole('button', { name: 'بستن' }).click();
  });

  step('fix-it: partner starts and finishes the repair live', async () => {
    await b.goto(`${base}/fixes`);
    const card = b.locator('.fix-card', { hasText: 'شیر آب' });
    await card.getByRole('button', { name: 'شروع کردم' }).click();
    await b.getByRole('tab', { name: /در حال انجام/ }).click();
    await b.locator('.fix-card', { hasText: 'شیر آب' }).getByRole('button', { name: 'درست شد ✓' }).click();
    await a.getByRole('tab', { name: /تعمیرشده/ }).click();
    await a.locator('.fix-card', { hasText: 'شیر آب' }).waitFor();
    await a.getByText('خرج تعمیرات شده').waitFor();
  });

  step('goals: save together until the goal is reached', async () => {
    await a.goto(`${base}/goals`);
    await a.getByRole('button', { name: 'افزودن هدف' }).click();
    await a.getByPlaceholder('مثلاً یخچال نو').fill('یخچال نو');
    await a.getByRole('button', { name: '🧊', exact: true }).click();
    await a.locator('.sheet .money input').fill('10000000');
    await a.getByRole('button', { name: 'ذخیره', exact: true }).click();
    await a.locator('.goal-card', { hasText: 'یخچال نو' }).click();
    await a.locator('.sheet .goal-add .money input').fill('4000000');
    await a.getByRole('button', { name: 'ثبت', exact: true }).click();
    await a.locator('.goal-hero').getByText('۴۰٪').waitFor();
    await a.getByRole('button', { name: 'بستن' }).click();

    await a.getByRole('button', { name: 'افزودن هدف' }).click();
    await a.getByPlaceholder('مثلاً یخچال نو').fill('سفر شمال');
    await a.getByRole('button', { name: '✈️', exact: true }).click();
    await a.locator('.sheet .money input').fill('30000000');
    await a.getByRole('button', { name: 'ذخیره', exact: true }).click();
    await a.locator('.goal-card', { hasText: 'سفر شمال' }).click();
    await a.locator('.sheet .goal-add .money input').fill('7500000');
    await a.getByPlaceholder('یادداشت (اختیاری)').fill('عیدی');
    await a.getByRole('button', { name: 'ثبت', exact: true }).click();
    await a.locator('.goal-hero').getByText('۲۵٪').waitFor();
    await a.getByRole('button', { name: 'بستن' }).click();

    await b.goto(`${base}/goals`);
    await b.locator('.goal-card', { hasText: 'یخچال نو' }).click();
    await b.locator('.sheet .goal-add .money input').fill('6000000');
    await b.getByRole('button', { name: 'ثبت', exact: true }).click();
    await b.getByText('🎉 به هدف رسیدیم!').waitFor();
    await b.waitForTimeout(2600); // let toasts fade
    await shot(b, '23-goal-detail');

    await a.getByText('🎉 به‌دست اومده').waitFor();
    await a.waitForTimeout(2600); // let toasts fade
    await shot(a, '22-goals');
  });
}
