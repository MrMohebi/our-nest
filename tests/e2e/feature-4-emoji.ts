import type { E2E } from './types.ts';

export default function ({ step, a, b, base, shot }: E2E) {
  step('profile: any emoji from the keyboard as the avatar', async () => {
    await a.goto(`${base}/settings`);
    await a.getByRole('button', { name: 'ایموجی دلخواه' }).click();
    await a.getByRole('textbox', { name: 'ایموجی دلخواه' }).fill('👨🏽‍🍳');
    await a.getByText('ذخیره شد').waitFor();
    // Sara's phone shows Ali's new avatar.
    await b.goto(base);
    await b.locator('.couple-avatars').getByText('👨🏽‍🍳').waitFor();
  });

  step('shopping: edit, delete and restore the default categories', async () => {
    await a.goto(`${base}/shopping`);
    await a.getByRole('button', { name: 'دسته‌ها' }).click();
    await a.getByRole('button', { name: 'ویرایش دسته‌ی خواربار' }).click();
    const editor = a.locator('.sheet').last();
    await editor.locator('input.input').first().fill('سوپرمارکت');
    await editor.getByRole('button', { name: 'ایموجی دلخواه' }).click();
    await editor.getByRole('textbox', { name: 'ایموجی دلخواه' }).fill('🏪');
    await shot(a, '14-category-edit');
    await editor.getByRole('button', { name: 'ذخیره' }).click();

    // Delete «پوشاک».
    await a.getByRole('button', { name: 'ویرایش دسته‌ی پوشاک' }).click();
    await a.locator('.sheet').last().getByRole('button', { name: 'حذف دسته' }).click();
    await a.locator('.sheet').last().getByRole('button', { name: 'مطمئنی؟ دوباره بزن' }).click();
    await a.getByText('دسته‌های حذف‌شده').waitFor();

    // Sara sees both changes live.
    await b.goto(`${base}/shopping`);
    await b.locator('.chips').getByText('🏪 سوپرمارکت').waitFor();
    await b.locator('.chips').getByText('پوشاک').waitFor({ state: 'detached' });

    // Bring «پوشاک» back.
    await a.getByRole('button', { name: 'برگردون' }).click();
    await b.locator('.chips').getByText('👗 پوشاک').waitFor();
  });
}
