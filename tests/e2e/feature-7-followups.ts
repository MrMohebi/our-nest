import type { E2E } from './types.ts';

export default function ({ step, a, b, base, shot }: E2E) {
  step('Sara reports a blocker on her to-do, Ali sees it and helps, she closes it with a comment', async () => {
    await a.goto(`${base}/todos`);
    await a.getByRole('button', { name: 'کار جدید' }).click();
    const sheet = a.locator('.sheet');
    await sheet.getByPlaceholder('مثلاً قبض برق رو بدم').fill('تمدید بیمه‌ی ماشین');
    await sheet.getByRole('tab', { name: '🐰 سارا' }).click();
    await sheet.getByRole('button', { name: 'ذخیره' }).click();

    // Sara opens it, writes a progress note, then reports she's stuck.
    await b.goto(`${base}/todos`);
    await b.getByRole('button', { name: 'باز کردن: تمدید بیمه‌ی ماشین' }).click();
    const bs = b.locator('.sheet');
    await bs.getByText('هنوز پیگیری‌ای نیست', { exact: false }).waitFor();
    const box = bs.getByLabel('متن پیگیری');
    await box.fill('به نمایندگی زنگ زدم، گفتن فردا بیا');
    await bs.getByRole('button', { name: '💬 ثبت پیگیری' }).click();
    await bs.locator('.todo-fu', { hasText: 'گفتن فردا بیا' }).waitFor();
    await box.fill('کارت ماشین رو پیدا نمی‌کنم، بدون اون تمدید نمی‌کنن');
    await bs.getByRole('button', { name: '⚠️ گیر کردم' }).click();
    await bs.locator('.todo-fu.fu-blocked', { hasText: 'کارت ماشین' }).waitFor();
    await bs.getByText('⚠️ گیر کرده').first().waitFor();
    await shot(b, '17-todo-blocked-dark');

    // Ali sees the blocker on the list without opening anything.
    const row = a.locator('.todo-row', { hasText: 'تمدید بیمه‌ی ماشین' });
    await row.locator('.todo-blocker', { hasText: 'کارت ماشین' }).waitFor();
    await row.getByText('💬 ۲').waitFor();
    await shot(a, '18-todo-list-blocked');

    // He answers in the thread and marks the problem solved.
    await a.getByRole('button', { name: 'باز کردن: تمدید بیمه‌ی ماشین' }).click();
    const as = a.locator('.sheet');
    await as.getByLabel('متن پیگیری').fill('توی داشبورد ماشینه، کنار دفترچه');
    await as.getByRole('button', { name: '🔓 حل شد' }).click();
    await as.locator('.todo-fu.fu-unblocked', { hasText: 'داشبورد' }).waitFor();
    await as.getByRole('button', { name: '⚠️ گیر کردم' }).waitFor();
    await as.getByRole('button', { name: 'بستن', exact: true }).click();

    // Sara finishes it with a closing comment; it moves to the done list.
    await bs.locator('.todo-fu', { hasText: 'داشبورد' }).waitFor();
    await bs.getByLabel('متن پیگیری').fill('تمدید شد، تا سال بعد 🎉');
    await bs.getByRole('button', { name: '✅ انجام شد' }).click();
    await bs.getByRole('button', { name: '↩️ دوباره باز کن' }).waitFor();
    await bs.getByText('✅ انجام شد').first().waitFor();
    await shot(b, '19-todo-thread-dark', true);
    await bs.getByRole('button', { name: 'بستن', exact: true }).click();
    await b.getByRole('button', { name: 'انجام شد: تمدید بیمه‌ی ماشین' }).waitFor({ state: 'detached' });
  });

  step('a to-do can be closed without doing it, with a reason, and reopened', async () => {
    await a.getByRole('button', { name: 'کار جدید' }).click();
    const sheet = a.locator('.sheet');
    await sheet.getByPlaceholder('مثلاً قبض برق رو بدم').fill('خرید پرده‌ی جدید');
    await sheet.getByRole('button', { name: 'ذخیره' }).click();
    await a.getByRole('button', { name: 'باز کردن: خرید پرده‌ی جدید' }).click();
    await sheet.getByLabel('متن پیگیری').fill('همون قبلی رو شستیم، نو شد');
    await sheet.getByRole('button', { name: '🚫 بستن بدون انجام' }).click();
    await sheet.getByText('🚫 بسته شد، انجام نشد').waitFor();
    await sheet.getByRole('button', { name: 'بستن', exact: true }).click();

    const done = a.getByRole('button', { name: /انجام‌شده/ });
    await done.waitFor();
    if ((await done.getAttribute('aria-expanded')) !== 'true') await done.click();
    await a.locator('.todo-row', { hasText: 'خرید پرده‌ی جدید' }).getByText(/خودم بستمش، انجام نشد/).waitFor();

    // Sara can search the reason.
    await b.goto(`${base}/search`);
    await b.getByRole('searchbox', { name: 'جستجو' }).fill('شستیم');
    await b.locator('.search-hit', { hasText: 'خرید پرده‌ی جدید' }).waitFor();

    // Reopening brings it back to the open list.
    await a.getByRole('button', { name: 'باز کردن: خرید پرده‌ی جدید' }).click();
    await sheet.getByRole('button', { name: '↩️ دوباره باز کن' }).click();
    await sheet.getByText('⏳ در جریان').waitFor();
    await sheet.getByRole('button', { name: 'بستن', exact: true }).click();
    await a.getByRole('button', { name: 'انجام شد: خرید پرده‌ی جدید' }).waitFor();
  });
}
