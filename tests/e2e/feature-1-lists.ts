import type { E2E } from './types.ts';

export default function ({ step, a, b, base, shot }: E2E) {
  step('shopping list syncs between partners', async () => {
    await a.goto(`${base}/shopping`);
    const input = a.getByPlaceholder('چی باید بخریم؟');
    await input.fill('نان سنگک');
    await input.press('Enter');
    await input.fill('شیر کم‌چرب');
    await input.press('Enter');
    await a.getByRole('combobox', { name: 'دسته' }).selectOption('home');
    await input.fill('مایع ظرفشویی');
    await input.press('Enter');
    await a.locator('.shop-row', { hasText: 'مایع ظرفشویی' }).waitFor();

    await b.goto(`${base}/shopping`);
    await b.getByText('مایع ظرفشویی').waitFor();
    await b.getByText('نان سنگک').waitFor();
    await b.getByRole('button', { name: 'خریدم: نان سنگک', exact: true }).click();

    // Ali sees it move to the bought section.
    const toggle = a.getByRole('button', { name: /خریده شده/ });
    await toggle.waitFor();
    await toggle.click();
    await a.getByRole('button', { name: 'نخریدم: نان سنگک', exact: true }).waitFor();
    await shot(a, '10-shopping');
    await shot(b, '11-shopping-dark');
  });

  step('a to-do for Sara with a reminder shows on her home and can be completed', async () => {
    await a.goto(`${base}/todos`);
    await a.getByRole('button', { name: 'کار جدید' }).click();
    const sheet = a.locator('.sheet');
    await sheet.getByPlaceholder('مثلاً قبض برق رو بدم').fill('قبض برق رو بده');
    await sheet.getByRole('tab', { name: '🐰 سارا' }).click();
    await sheet.getByRole('button', { name: 'امروز', exact: true }).click();
    await sheet.getByLabel('یادآوری', { exact: false }).check();
    await sheet.getByLabel('ساعت یادآوری').fill('22:30');
    await shot(a, '13-todo-sheet');
    await sheet.getByRole('button', { name: 'ذخیره' }).click();
    await a.locator('.todo-row', { hasText: 'قبض برق رو بده' }).getByText('موعد: امروز').waitFor();

    // The list is shared: Sara sees Ali's task and who wrote it.
    await b.goto(`${base}/todos`);
    await b.locator('.todo-row', { hasText: 'قبض برق رو بده' }).getByText(/علی نوشت/).waitFor();

    await b.goto(base);
    await b.locator('.list-row', { hasText: 'قبض برق رو بده' }).waitFor();
    await b.getByRole('button', { name: 'انجام شد: قبض برق رو بده' }).click();
    await b.locator('.list-row', { hasText: 'قبض برق رو بده' }).waitFor({ state: 'detached' });

    // Ali sees it done.
    const done = a.getByRole('button', { name: /انجام‌شده/ });
    await done.waitFor();
    await done.click();
    await a.getByRole('button', { name: 'انجام نشده: قبض برق رو بده' }).waitFor();
    await a.locator('.todo-row', { hasText: 'قبض برق رو بده' }).getByText(/سارا انجامش داد/).waitFor();
    // The edit sheet shows the full history.
    await a.getByRole('button', { name: 'ویرایش: قبض برق رو بده' }).click();
    await a.locator('.todo-history').getByText('ساخته‌شده توسط').waitFor();
    await a.locator('.todo-history').getByText(/انجامش داد/).waitFor();
    await a.locator('.sheet').getByRole('button', { name: 'بستن' }).click();
  });

  step('a daily task moves to tomorrow when completed', async () => {
    await a.getByRole('button', { name: 'کار جدید' }).click();
    const sheet = a.locator('.sheet');
    await sheet.getByPlaceholder('مثلاً قبض برق رو بدم').fill('آب دادن گلدون‌ها');
    await sheet.getByRole('tab', { name: 'روزانه' }).click();
    await sheet.getByRole('button', { name: 'ذخیره' }).click();
    await a.getByRole('button', { name: 'انجام شد: آب دادن گلدون‌ها' }).click();
    await a.getByText('دفعه‌ی بعد: فردا').waitFor();
    const tomorrow = a.locator('.group-title', { hasText: 'فردا' });
    await tomorrow.waitFor();
    await a.locator('.todo-row', { hasText: 'آب دادن گلدون‌ها' }).getByText('هر روز').waitFor();
    // Add one more open task so the screenshot shows several groups.
    await a.getByRole('button', { name: 'کار جدید' }).click();
    await sheet.getByPlaceholder('مثلاً قبض برق رو بدم').fill('برنامه‌ی سفر شمال');
    await sheet.getByRole('tab', { name: '💞 هر دو' }).click();
    await sheet.getByRole('button', { name: 'آخر این ماه' }).click();
    await sheet.getByRole('button', { name: 'ذخیره' }).click();
    await a.locator('.todo-row', { hasText: 'برنامه‌ی سفر شمال' }).waitFor();
    await shot(a, '12-todos');
  });
}
