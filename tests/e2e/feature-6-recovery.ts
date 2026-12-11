import type { E2E } from './types.ts';

export default function ({ step, a, b, base, shot, allowError }: E2E) {
  step('password recovery: Ali makes a code, Sara uses it to set a new password', async () => {
    await a.goto(`${base}/settings`);
    await a.getByRole('button', { name: 'ساختن کد بازیابی' }).click();
    const code = (await a.locator('.recovery-code').textContent())!.trim();
    if (!/^\d{6}$/.test(code)) throw new Error(`unexpected code "${code}"`);
    await a.locator('.recovery-code').scrollIntoViewIfNeeded();
    await shot(a, '15-recovery-code');

    // Sara is signed out (as on a new phone) and forgot her password.
    await b.goto(`${base}/settings`);
    await b.getByRole('button', { name: 'خروج از حساب' }).click();
    await b.getByRole('button', { name: 'رمزم یادم رفته' }).click();
    await b.locator('input[autocomplete="username"]').fill('sara');
    await b.locator('input[autocomplete="new-password"]').fill('5678');

    // A wrong code is refused with a clear message (the browser logs the 400 on purpose).
    const stopAllowing = allowError('status of 400');
    await b.getByRole('textbox', { name: 'کد بازیابی' }).fill(code === '000000' ? '111111' : '000000');
    await b.getByRole('button', { name: 'عوض کردن رمز و ورود 🔑' }).click();
    await b.locator('.form-error').getByText('کد درست نیست').waitFor();
    stopAllowing();
    await shot(b, '16-recover');

    await b.getByRole('textbox', { name: 'کد بازیابی' }).fill(code);
    await b.getByRole('button', { name: 'عوض کردن رمز و ورود 🔑' }).click();
    await b.locator('.home').waitFor();

    // The new password works for signing in.
    await b.goto(`${base}/settings`);
    await b.getByRole('button', { name: 'خروج از حساب' }).click();
    await b.locator('input[autocomplete="username"]').fill('sara');
    await b.locator('input[autocomplete="current-password"]').fill('5678');
    await b.getByRole('button', { name: 'ورود', exact: true }).click();
    await b.locator('.home').waitFor();
  });
}
