import { useEffect, useState, type FormEvent } from 'react';
import { AVATARS, type Session } from '../../../shared/schema.ts';
import { api, errorText } from '../lib/api.ts';
import { signedIn } from '../lib/store.ts';
import { forgetServer, isNative, serverUrl } from '../lib/native.ts';
import { EmojiPicker, Field, Segmented } from '../ui/components.tsx';
import { DateField } from '../ui/DatePicker.tsx';
import { Icon } from '../ui/icons.tsx';
import { E3D } from '../ui/e3d.tsx';

type Mode = 'create' | 'join' | 'login' | 'recover';

export function Auth() {
  const invite = new URLSearchParams(location.search).get('invite')?.toUpperCase() ?? '';
  const [boot, setBoot] = useState<{ hasNest: boolean; canCreateNest: boolean } | null>(null);
  const [mode, setMode] = useState<Mode>(invite ? 'join' : 'login');
  const [form, setForm] = useState({ name: '', username: '', password: '', avatar: AVATARS[0] as string, inviteCode: invite, startedOn: undefined as string | undefined, code: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ hasNest: boolean; canCreateNest: boolean }>('GET', '/api/bootstrap')
      .then((b) => {
        setBoot(b);
        if (!b.hasNest && !invite) setMode('create');
      })
      .catch(() => setBoot({ hasNest: true, canCreateNest: false }));
  }, [invite]);

  const set = (k: keyof typeof form) => (v: string | undefined) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const session =
        mode === 'login'
          ? await api<Session>('POST', '/api/auth/login', { username: form.username, password: form.password })
          : mode === 'recover'
            ? await api<Session>('POST', '/api/recovery/reset', { username: form.username, code: form.code, password: form.password })
            : await api<Session>('POST', '/api/auth/register', {
              name: form.name,
              username: form.username,
              password: form.password,
              avatar: form.avatar,
              ...(mode === 'join' ? { inviteCode: form.inviteCode } : { startedOn: form.startedOn }),
            });
      history.replaceState(null, '', '/');
      signedIn(session);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const modes = [
    ...(boot?.canCreateNest ? [{ value: 'create' as Mode, label: 'ساختن آشیونه' }] : []),
    { value: 'join' as Mode, label: 'پیوستن با کد' },
    { value: 'login' as Mode, label: 'ورود' },
  ];

  return (
    <div className="auth">
      <div className="auth-hero">
        <E3D name="sparkling-heart" size={92} />
        <h1>آشیونه ما</h1>
        <p>خونه‌ی کوچیک و دونفره‌ی ما</p>
      </div>

      <form className="card auth-card stack" onSubmit={submit}>
        {mode === 'recover' ? (
          <>
            <div className="row between">
              <b>
                <Icon name="key" size={18} /> بازیابی رمز
              </b>
              <button type="button" className="link" onClick={() => (setMode('login'), setError(''))}>
                برگشت به ورود
              </button>
            </div>
            <p className="muted small">از همسرت بخواه توی «تنظیمات» دکمه‌ی «ساختن کد بازیابی» رو بزنه و کد ۶ رقمی رو بهت بده. کد فقط ۱۵ دقیقه و یک بار کار می‌کنه.</p>
          </>
        ) : (
          <Segmented value={mode} options={modes} onChange={(m) => (setMode(m), setError(''))} />
        )}

        {mode === 'create' && <p className="muted small">یکی از شما آشیونه رو می‌سازه و یه کد دعوت می‌گیره؛ اون یکی با همین کد وارد می‌شه.</p>}
        {mode === 'join' && (
          <Field label="کد دعوت">
            <input className="input ltr code-input" value={form.inviteCode} onChange={(e) => set('inviteCode')(e.target.value.toUpperCase())} placeholder="ABC123" maxLength={8} autoCapitalize="characters" required />
          </Field>
        )}

        {mode !== 'login' && mode !== 'recover' && (
          <>
            <Field label="اسمت (همونی که همسرت می‌بینه)">
              <input className="input" value={form.name} onChange={(e) => set('name')(e.target.value)} placeholder="مثلاً سارا" maxLength={40} required />
            </Field>
            <Field label="یه شکلک برای خودت">
              <EmojiPicker value={form.avatar} options={AVATARS} onChange={set('avatar')} />
            </Field>
          </>
        )}

        <Field label="نام کاربری" hint={mode === 'create' || mode === 'join' ? 'برای ورود لازمه؛ فارسی یا انگلیسی' : undefined}>
          <input className="input" value={form.username} onChange={(e) => set('username')(e.target.value)} autoCapitalize="none" autoCorrect="off" autoComplete="username" required minLength={2} maxLength={30} />
        </Field>
        {mode === 'recover' && (
          <Field label="کد بازیابی">
            <input className="input ltr code-input" aria-label="کد بازیابی" value={form.code} onChange={(e) => set('code')(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="۱۲۳۴۵۶" maxLength={12} required />
          </Field>
        )}
        <Field label={mode === 'recover' ? 'رمز جدید' : 'رمز'} hint={mode !== 'login' ? 'حداقل ۴ حرف یا عدد' : undefined}>
          <input className="input" type="password" value={form.password} onChange={(e) => set('password')(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={4} />
        </Field>

        {mode === 'create' && (
          <Field label="از کی با همیم؟ (اختیاری)" hint="برای شمارنده‌ی روزهای با هم">
            <DateField value={form.startedOn} onChange={set('startedOn')} placeholder="تاریخ آشنایی یا ازدواج" clearable minYear={1350} />
          </Field>
        )}

        {error && <div className="form-error">{error}</div>}
        <button className="btn block" disabled={busy}>
          {busy ? '…' : mode === 'login' ? 'ورود' : mode === 'recover' ? 'عوض کردن رمز و ورود' : mode === 'join' ? 'پیوستن به آشیونه' : 'آشیونه‌مون رو بساز'}
        </button>
        {mode === 'login' && (
          <button type="button" className="link auth-forgot" onClick={() => (setMode('recover'), setError(''))}>
            رمزم یادم رفته
          </button>
        )}
      </form>
      {isNative && (
        <p className="center muted tiny auth-server">
          سرور: <span className="ltr">{serverUrl().replace(/^https:\/\//, '')}</span> ·{' '}
          <button type="button" className="link" onClick={async () => (await forgetServer(), location.reload())}>
            تغییر
          </button>
        </p>
      )}
    </div>
  );
}
