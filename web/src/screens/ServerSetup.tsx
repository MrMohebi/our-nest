import { useState, type FormEvent } from 'react';
import { checkServer, serverUrl, setServer } from '../lib/native.ts';
import { init } from '../lib/store.ts';
import { Field } from '../ui/components.tsx';

/** First launch of the app: which آشیونه server to use. */
export function ServerSetup() {
  const [url, setUrl] = useState(serverUrl());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await setServer(await checkServer(url));
      await init();
    } catch (err) {
      setError((err as Error).message === 'https' ? 'آدرس باید با https شروع بشه.' : 'این آدرس جواب نداد. اینترنت و آدرس رو چک کن.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-hero">
        <img src="/icons/icon-192.png" alt="" width="88" height="88" />
        <h1>آشیونه ما</h1>
        <p>خونه‌ی کوچیک و دونفره‌ی ما</p>
      </div>
      <form className="card auth-card stack" onSubmit={submit}>
        <b>آدرس آشیونه‌تون رو بنویس</b>
        <p className="muted small">همون آدرسی که توی مرورگر بازش می‌کنید؛ مثلاً nest.example.com</p>
        <Field label="آدرس سرور">
          <input
            className="input ltr"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            placeholder="nest.example.com"
            aria-label="آدرس سرور"
            required
          />
        </Field>
        {error && <div className="form-error">{error}</div>}
        <button className="btn block" disabled={busy}>
          {busy ? '…' : 'اتصال'}
        </button>
      </form>
    </div>
  );
}
