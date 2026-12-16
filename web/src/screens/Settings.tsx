import { useEffect, useState } from 'react';
import { AVATARS, PREF_KEYS, type PrefKey, type Session } from '../../../shared/schema.ts';
import { api, errorText } from '../lib/api.ts';
import { forgetServer, isNative, publicUrl, saveBackupFile, serverUrl, shareText } from '../lib/native.ts';
import { tehranDay } from '../../../shared/time.ts';
import { fa, faDigits } from '../lib/fa.ts';
import { disablePush, enablePush, pushState, type PushState } from '../lib/push.ts';
import { getTheme, setTheme, type Theme } from '../lib/theme.ts';
import { logout, setSession, toast, useNest } from '../lib/store.ts';
import { Avatar, EmojiPicker, Field, Screen, Section, Segmented, Toggle, usePhotoUpload } from '../ui/components.tsx';
import { DateField } from '../ui/DatePicker.tsx';
import { E3D } from '../ui/e3d.tsx';
import { Icon } from '../ui/icons.tsx';
import { photoUrl } from '../lib/image.ts';

const PREF_LABELS: Record<PrefKey, [icon: string, label: string]> = {
  hearts: ['heart', 'قلب‌ها'],
  notes: ['note', 'یادداشت‌ها'],
  todos: ['todo', 'کارهای جدید و انجام‌شده'],
  reminders: ['clock', 'یادآوری کارها'],
  fixes: ['wrench', 'تعمیرات'],
  shopping: ['cart', 'قلم جدید در لیست خرید'],
  goals: ['coins', 'پس‌انداز و هدف‌ها'],
  memories: ['camera', 'خاطره‌های جدید'],
  moods: ['sun', 'حال‌وهوای همسرم'],
  dates: ['cake', 'روزهای خاص'],
  recap: ['book', 'خلاصه‌ی ماهانه'],
};

export function InviteCard() {
  const { session } = useNest();
  const code = session!.nest.inviteCode;
  if (!code) return null;
  const link = `${publicUrl()}/?invite=${code}`;
  const share = async () => {
    const text = `بیا به آشیونه‌مون 💞\nکد دعوت: ${code}\n${link}`;
    try {
      if ((await shareText(text)) === 'copied') toast('کپی شد');
    } catch {
      /* cancelled */
    }
  };
  return (
    <div className="card invite-card">
      <E3D name="love-letter" size={44} />
      <div className="grow">
        <b>همسرت رو دعوت کن</b>
        <p className="muted small">این کد رو بهش بده تا با «پیوستن با کد» وارد آشیونه بشه.</p>
        <div className="invite-code ltr">{code}</div>
        <button className="btn small" onClick={share}>
          <Icon name="share" size={16} /> فرستادن دعوت
        </button>
      </div>
    </div>
  );
}

/** The signed-in partner makes a one-time code so the other can set a new password. */
function PartnerRecovery() {
  const { session } = useNest();
  const partner = session!.partner;
  const [issued, setIssued] = useState<{ code: string; expiresAt: number } | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!issued) return;
    const t = setInterval(() => tick((x) => x + 1), 15_000);
    return () => clearInterval(t);
  }, [issued]);
  if (!partner) return null;

  const minutesLeft = issued ? Math.ceil((issued.expiresAt - Date.now()) / 60_000) : 0;
  const expired = issued !== null && minutesLeft <= 0;
  const issue = async () => {
    try {
      setIssued(await api<{ code: string; expiresAt: number }>('POST', '/api/recovery/issue'));
    } catch (err) {
      toast(errorText(err));
    }
  };
  const share = async () => {
    if (!issued) return;
    const text = `کد بازیابی رمز آشیونه: ${issued.code}`;
    try {
      if ((await shareText(text, issued.code)) === 'copied') toast('کپی شد');
    } catch {
      /* cancelled */
    }
  };

  return (
    <Section title={`رمز ${partner.name} یادش رفته؟`}>
      <div className="card stack">
        {!issued || expired ? (
          <>
            <p className="muted small">
              یه کد ۶ رقمی بساز و به {partner.name} بده تا توی صفحه‌ی ورود «رمزم یادم رفته» رو بزنه و یه رمز تازه بذاره. کد ۱۵ دقیقه و فقط یک بار کار می‌کنه.
            </p>
            {expired && <p className="small">کد قبلی منقضی شد.</p>}
            <button className="btn ghost" onClick={() => void issue()}>
              ساختن کد بازیابی
            </button>
          </>
        ) : (
          <>
            <div className="recovery-code ltr" aria-label="کد بازیابی">
              {issued.code}
            </div>
            <p className="muted small center">تا {fa(minutesLeft)} دقیقه‌ی دیگه معتبره. فقط به خود {partner.name} بده.</p>
            <div className="row gap">
              <button className="btn small grow" onClick={() => void share()}>
                <Icon name="share" size={16} /> فرستادن کد
              </button>
              <button className="btn small ghost grow" onClick={() => void issue()}>
                یه کد تازه
              </button>
            </div>
          </>
        )}
      </div>
    </Section>
  );
}

function Notifications() {
  const { session } = useNest();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void pushState().then(setState);
  }, []);

  const savePref = async (k: PrefKey, v: boolean) => {
    try {
      setSession(await api<Session>('PATCH', '/api/me', { prefs: { [k]: v } }));
    } catch (err) {
      toast(errorText(err));
    }
  };

  const run = async (fn: () => Promise<PushState>) => {
    setBusy(true);
    try {
      setState(await fn());
    } catch {
      toast('نشد؛ دوباره امتحان کن');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="اعلان‌ها">
      <div className="card stack">
        {state === 'needs-install' && <p className="small">روی آیفون اعلان‌ها فقط وقتی کار می‌کنن که آشیونه رو از Safari با «Add to Home Screen» نصب کرده باشی و از همون آیکون بازش کنی.</p>}
        {state === 'unsupported' && <p className="small">این مرورگر اعلان پشتیبانی نمی‌کنه.</p>}
        {state === 'denied' && <p className="small">اعلان‌ها برای آشیونه ما بسته شده. از تنظیمات گوشی (Notifications) اجازه بده و دوباره بیا.</p>}
        {state === 'off' && (
          <button className="btn block" disabled={busy} onClick={() => run(enablePush)}>
            <Icon name="bell" size={18} /> روشن کردن اعلان‌ها روی این گوشی
          </button>
        )}
        {state === 'on' && (
          <div className="row gap">
            <span className="pill mint">
              <Icon name="check" size={13} stroke={2.6} /> روی این گوشی روشنه
            </span>
            <span className="grow" />
            <button
              className="btn small ghost"
              onClick={async () => {
                const r = await api<{ delivered: number }>('POST', '/api/push/test').catch(() => ({ delivered: 0 }));
                toast(r.delivered ? 'اعلان آزمایشی فرستاده شد' : 'اعلان نرسید؛ اینترنت یا اجازه‌ها رو چک کن');
              }}
            >
              آزمایش
            </button>
            <button className="btn small ghost" disabled={busy} onClick={() => run(disablePush)}>
              خاموش
            </button>
          </div>
        )}
        <div>
          {PREF_KEYS.map((k) => (
            <Toggle
              key={k}
              label={
                <>
                  <Icon name={PREF_LABELS[k][0]} size={18} className="pref-ico" /> {PREF_LABELS[k][1]}
                </>
              } checked={session!.me.prefs[k]} onChange={(v) => void savePref(k, v)} />
          ))}
        </div>
      </div>
    </Section>
  );
}

/** The couple photo on the home screen's card. */
function CoverPicker() {
  const { session } = useNest();
  const cover = session!.nest.cover;
  const save = async (value: string | null) => {
    try {
      setSession(await api<Session>('PATCH', '/api/nest', { cover: value }));
      toast('ذخیره شد');
    } catch (err) {
      toast(errorText(err));
    }
  };
  const { input, busy, pick } = usePhotoUpload(([id]) => void save(id));
  return (
    <Field label="عکس دونفره‌مون" hint="روی کارت صفحه‌ی خانه نشون داده می‌شه.">
      <div className="photo-row">
        {input}
        {cover ? <img className="cover-thumb" src={photoUrl(cover)} alt="" /> : <span className="cover-thumb" />}
        <button type="button" className="btn small ghost" onClick={pick} disabled={busy > 0}>
          <Icon name="camera" size={16} /> {busy ? 'در حال آپلود…' : cover ? 'عوض کردن' : 'انتخاب عکس'}
        </button>
        {cover && (
          <button type="button" className="btn small ghost" onClick={() => void save(null)}>
            برداشتن
          </button>
        )}
      </div>
    </Field>
  );
}

function Profile() {
  const { session } = useNest();
  const me = session!.me;
  const [name, setName] = useState(me.name);
  const save = async (fields: { name?: string; avatar?: string; photo?: string | null }) => {
    try {
      setSession(await api<Session>('PATCH', '/api/me', fields));
      toast('ذخیره شد');
    } catch (err) {
      toast(errorText(err));
    }
  };
  const { input, busy, pick } = usePhotoUpload(([photo]) => void save({ photo }));
  return (
    <Section title="پروفایل من">
      <div className="card stack">
        <Field label="عکس پروفایل" hint="همسرت این عکس رو کنار اسمت می‌بینه. اگه عکس نذاری، شکلکت نشون داده می‌شه.">
          <div className="photo-row">
            {input}
            <Avatar emoji={me.avatar} photo={me.photo} size={56} />
            <button type="button" className="btn small ghost" onClick={pick} disabled={busy > 0}>
              <Icon name="camera" size={16} /> {busy ? 'در حال آپلود…' : me.photo ? 'عوض کردن عکس' : 'گذاشتن عکس'}
            </button>
            {me.photo && (
              <button type="button" className="btn small ghost" onClick={() => void save({ photo: null })}>
                برداشتن
              </button>
            )}
          </div>
        </Field>
        <Field label="شکلک">
          <EmojiPicker value={me.avatar} options={AVATARS} onChange={(avatar) => void save({ avatar })} />
        </Field>
        <Field label="اسم">
          <div className="row gap">
            <input className="input grow" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
            <button className="btn small" disabled={!name.trim() || name === me.name} onClick={() => void save({ name: name.trim() })}>
              ذخیره
            </button>
          </div>
        </Field>
        <p className="muted tiny">
          نام کاربری: <span className="ltr">{me.username}</span>
        </p>
      </div>
    </Section>
  );
}

function Password() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  return (
    <Section title="تغییر رمز">
      <form
        className="card stack"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api('POST', '/api/me/password', { current, next });
            setCurrent('');
            setNext('');
            toast('رمز عوض شد');
          } catch (err) {
            toast(errorText(err));
          }
        }}
      >
        <input className="input" type="password" placeholder="رمز فعلی" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
        <input className="input" type="password" placeholder="رمز جدید (حداقل ۴ حرف)" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={4} required />
        <button className="btn ghost">عوض کن</button>
      </form>
    </Section>
  );
}

export function Settings() {
  const { session } = useNest();
  const [theme, setThemeState] = useState<Theme>(getTheme());

  return (
    <Screen title="تنظیمات" back="/more">
      <InviteCard />
      <Profile />

      <Section title="آشیونه‌مون">
        <div className="card stack">
          <CoverPicker />
          <Field label="از کی با همیم؟" hint="شمارنده‌ی روزهای با هم و جشن هر صد روز از همین تاریخه">
            <DateField
              value={session!.nest.startedOn ?? undefined}
              clearable
              minYear={1350}
              onChange={async (startedOn) => {
                try {
                  setSession(await api<Session>('PATCH', '/api/nest', { startedOn: startedOn ?? null }));
                } catch (err) {
                  toast(errorText(err));
                }
              }}
            />
          </Field>
          {session!.partner && (
            <p className="small">
              {session!.partner.avatar} همسرم: <b>{session!.partner.name}</b>
            </p>
          )}
        </div>
      </Section>

      <Notifications />

      <PartnerRecovery />

      <Section title="ظاهر">
        <Segmented
          value={theme}
          onChange={(t) => (setTheme(t), setThemeState(t))}
          options={[
            { value: 'system', label: 'خودکار' },
            { value: 'light', label: 'روشن' },
            { value: 'dark', label: 'تیره' },
          ]}
        />
      </Section>

      <Password />

      <Section title="پشتیبان">
        <div className="card stack">
          <p className="muted small">سرور هر روز خودش یه نسخه‌ی پشتیبان نگه می‌داره. اینجا هم می‌تونی یه نسخه از همه‌ی نوشته‌ها روی گوشیت بگیری.</p>
          {isNative ? (
            <button
              className="btn ghost"
              onClick={async () => {
                try {
                  await saveBackupFile(`our-nest-${tehranDay()}.json`, await api('GET', '/api/export'));
                } catch (err) {
                  toast(errorText(err));
                }
              }}
            >
              <Icon name="download" size={18} /> دریافت فایل پشتیبان
            </button>
          ) : (
            <a className="btn ghost" href="/api/export" download>
              <Icon name="download" size={18} /> دریافت فایل پشتیبان
            </a>
          )}
        </div>
      </Section>

      {isNative && (
        <Section title="سرور">
          <div className="card stack">
            <p className="small ltr server-url">{serverUrl()}</p>
            <button
              className="btn ghost"
              onClick={async () => {
                await logout();
                await forgetServer();
                location.reload();
              }}
            >
              تغییر آدرس سرور
            </button>
          </div>
        </Section>
      )}

      <div className="spacer" />
      <button className="btn block danger" onClick={() => void logout()} aria-label="خروج از حساب">
        <Icon name="logout" size={18} /> خروج از حساب
      </button>
      <p className="center muted tiny" style={{ marginTop: 16 }}>
        آشیونه ما · نسخه‌ی {faDigits(import.meta.env.VITE_APP_VERSION ?? '')} · ساخته‌شده برای ما دو تا
      </p>
    </Screen>
  );
}
