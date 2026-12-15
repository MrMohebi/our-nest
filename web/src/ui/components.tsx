import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { PublicUser } from '../../../shared/schema.ts';
import { errorText } from '../lib/api.ts';
import { firstEmoji } from '../../../shared/emoji.ts';
import { fa, latinDigits, parseAmount } from '../lib/fa.ts';
import { photoUrl, uploadPhoto } from '../lib/image.ts';
import { navigate } from '../lib/router.ts';
import { onToast, toast, useNest } from '../lib/store.ts';
import { E3D, type Art } from './e3d.tsx';
import { Icon } from './icons.tsx';

// ---------- layout ----------

export function Screen(props: { title: string; subtitle?: ReactNode; action?: ReactNode; back?: string | true; children: ReactNode; className?: string }) {
  const goBack = () => (history.length > 1 && props.back === true ? history.back() : navigate(typeof props.back === 'string' ? props.back : '/'));
  return (
    <div className={`screen ${props.className ?? ''}`}>
      <header className="screen-head">
        {props.back && (
          <button className="icon-btn" onClick={goBack} aria-label="برگشت">
            <Icon name="back" />
          </button>
        )}
        <div className="screen-title">
          <h1>{props.title}</h1>
          {props.subtitle && <p>{props.subtitle}</p>}
        </div>
        {props.action}
      </header>
      {props.children}
    </div>
  );
}

export function Empty({ art, title, text, action }: { art: Art; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-art">
        <E3D name={art} size={88} />
      </div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Fab({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button className="fab" onClick={onClick} aria-label={label}>
      <Icon name="plus" size={26} stroke={2.4} />
    </button>
  );
}

export function Section({ title, extra, children }: { title: ReactNode; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

// ---------- sheets ----------

// Sheets add a history entry so the phone's back gesture closes the top sheet instead of leaving the screen.
const sheetStack: { id: string; close: () => void }[] = [];
let ignorePops = 0;
window.addEventListener('popstate', () => {
  if (ignorePops > 0) {
    ignorePops -= 1;
    return;
  }
  sheetStack.pop()?.close();
});

export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const id = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    history.pushState({ sheet: id }, '');
    const entry = { id, close: () => closeRef.current() };
    sheetStack.push(entry);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      const i = sheetStack.indexOf(entry);
      if (i >= 0) {
        // Closed from the app, not by the back gesture: drop our history entry.
        sheetStack.splice(i, 1);
        if (history.state?.sheet === id) {
          ignorePops += 1;
          history.back();
        }
      }
    };
  }, [open, id]);

  if (!open) return null;
  return createPortal(
    <div className="sheet-wrap" role="dialog" aria-modal="true">
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet">
        <div className="sheet-grip" />
        {title && (
          <div className="sheet-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="بستن">
              <Icon name="x" />
            </button>
          </div>
        )}
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ---------- form controls ----------

/** A labelled form group. A div rather than <label>, so tapping the title never presses a button inside it. */
export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <div className="field" role="group" aria-labelledby={id}>
      <span className="field-label" id={id}>
        {label}
      </span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, small }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; small?: boolean }) {
  return (
    <div className={`segmented ${small ? 'small' : ''}`} role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chips({ children }: { children: ReactNode }) {
  return <div className="chips">{children}</div>;
}

export function Chip({ active, onClick, children, tone }: { active?: boolean; onClick?: () => void; children: ReactNode; tone?: string }) {
  return (
    <button type="button" className={`chip ${active ? 'on' : ''} ${tone ?? ''}`} onClick={onClick}>
      {children}
    </button>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  return (
    <label className="toggle-row">
      <span>
        <span className="toggle-label">{label}</span>
        {hint && <span className="field-hint">{hint}</span>}
      </span>
      <input type="checkbox" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" className={`check ${checked ? 'on' : ''}`} onClick={(e) => (e.stopPropagation(), onChange(!checked))} aria-pressed={checked} aria-label={label}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </button>
  );
}

export function MoneyInput({ value, onChange, placeholder = '۰' }: { value: number | undefined; onChange: (v: number | undefined) => void; placeholder?: string }) {
  return (
    <div className="money">
      <input className="input" inputMode="numeric" placeholder={placeholder} value={value === undefined ? '' : fa(value)} onChange={(e) => onChange(parseAmount(e.target.value))} />
      <span>تومان</span>
    </div>
  );
}

export function NumberInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input className="input" inputMode="tel" dir="ltr" placeholder={placeholder} value={value} onChange={(e) => onChange(latinDigits(e.target.value))} />;
}

/**
 * Suggested emojis plus a ➕ button that opens the phone's emoji keyboard, so any emoji
 * (skin tones, flags, families…) can be picked. A custom pick shows first, selected.
 */
export function EmojiPicker({ value, options, onChange }: { value: string; options: readonly string[]; onChange: (v: string) => void }) {
  const [typing, setTyping] = useState(false);
  const [hint, setHint] = useState('');
  const shown = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <div className="emoji-field">
      <div className="emoji-picker">
        {shown.map((e) => (
          <button key={e} type="button" className={e === value ? 'on' : ''} onClick={() => onChange(e)} aria-label={e}>
            {e}
          </button>
        ))}
        <button type="button" className={`emoji-more ${typing ? 'on' : ''}`} onClick={() => (setTyping((t) => !t), setHint(''))} aria-label="ایموجی دلخواه">
          <Icon name="plus" size={20} stroke={2.2} />
        </button>
      </div>
      {typing && (
        <div className="emoji-custom">
          <input
            className="input"
            autoFocus
            enterKeyHint="done"
            placeholder="یه ایموجی از کیبورد گوشیت بزن 😊"
            aria-label="ایموجی دلخواه"
            onChange={(e) => {
              const picked = firstEmoji(e.target.value);
              if (picked) {
                onChange(picked);
                setTyping(false);
              } else if (e.target.value.trim()) setHint('فقط ایموجی قبوله');
            }}
          />
          <span className="field-hint">{hint || 'روی کیبورد، دکمه‌ی 🌐 یا 😀 رو بزن تا ایموجی‌ها بیان.'}</span>
        </div>
      )}
    </div>
  );
}

/** Delete button that asks once more before acting. */
export function DangerButton({ onConfirm, children = 'حذف' }: { onConfirm: () => void; children?: ReactNode }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button type="button" className={`btn danger ${armed ? 'armed' : ''}`} onClick={() => (armed ? onConfirm() : setArmed(true))}>
      <Icon name="trash" size={18} />
      {armed ? 'مطمئنی؟ دوباره بزن' : children}
    </button>
  );
}

// ---------- people ----------

export function usePeople() {
  const { session } = useNest();
  const me = session!.me;
  const partner = session!.partner;
  const people: PublicUser[] = partner ? [me, partner] : [me];
  const byId = (id: string) => people.find((p) => p.id === id);
  return {
    me,
    partner,
    people,
    nameOf: (id: string) => (id === me.id ? 'من' : (byId(id)?.name ?? 'همسرم')),
    avatarOf: (id: string) => byId(id)?.avatar ?? '💞',
    photoOf: (id: string) => byId(id)?.photo ?? null,
    /** Label for an assignee value: a user id, 'both' or 'pro'. */
    who: (v: string) => (v === 'both' ? 'هر دو' : v === 'pro' ? 'تعمیرکار' : v === me.id ? 'من' : (byId(v)?.name ?? '—')),
    whoAvatar: (v: string) => (v === 'both' ? '💞' : v === 'pro' ? '👷' : (byId(v)?.avatar ?? '❔')),
  };
}

/** A person's profile photo, or their emoji when they have none. */
export function Avatar({ emoji, photo, size = 36, online }: { emoji: string; photo?: string | null; size?: number; online?: boolean }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.56 }}>
      {photo ? <img src={photoUrl(photo)} alt="" /> : emoji}
      {online !== undefined && <i className={`presence ${online ? 'on' : ''}`} />}
    </span>
  );
}

export function PersonPicker({ value, onChange, allowBoth = true, allowPro = false }: { value: string; onChange: (v: string) => void; allowBoth?: boolean; allowPro?: boolean }) {
  const { me, partner } = usePeople();
  const options = [
    { value: me.id, label: `${me.avatar} من` },
    ...(partner ? [{ value: partner.id, label: `${partner.avatar} ${partner.name}` }] : []),
    ...(allowBoth ? [{ value: 'both', label: '💞 هر دو' }] : []),
    ...(allowPro ? [{ value: 'pro', label: '👷 تعمیرکار' }] : []),
  ];
  return <Segmented value={value} options={options} onChange={onChange} />;
}

// ---------- progress ----------

export function Progress({ value, tone }: { value: number; tone?: string }) {
  return (
    <div className={`progress ${tone ?? ''}`}>
      <div style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

// ---------- photos ----------

export function Photo({ id, className, onClick }: { id: string; className?: string; onClick?: () => void }) {
  return <img className={`photo ${className ?? ''}`} src={photoUrl(id)} alt="" loading="lazy" decoding="async" onClick={onClick} />;
}

/** Picks and uploads photos; calls back with the new ids. */
export function usePhotoUpload(onUploaded: (ids: string[]) => void, multiple = false) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const input = (
    <input
      ref={inputRef}
      type="file"
      accept="image/*"
      multiple={multiple}
      hidden
      onChange={async (e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = '';
        if (!files.length) return;
        if (!navigator.onLine) return toast('برای اضافه کردن عکس باید آنلاین باشی');
        setBusy(files.length);
        const ids: string[] = [];
        for (const f of files) {
          try {
            ids.push(await uploadPhoto(f));
          } catch (err) {
            toast(errorText(err));
          }
          setBusy((b) => b - 1);
        }
        if (ids.length) onUploaded(ids);
      }}
    />
  );
  return { input, busy, pick: () => inputRef.current?.click() };
}

export function PhotoPicker({ value, onChange }: { value?: string; onChange: (id: string | undefined) => void }) {
  const { input, busy, pick } = usePhotoUpload((ids) => onChange(ids[0]));
  return (
    <div className="photo-picker">
      {input}
      {value ? (
        <div className="photo-picked">
          <Photo id={value} />
          <button type="button" className="icon-btn small" onClick={() => onChange(undefined)} aria-label="حذف عکس">
            <Icon name="x" size={16} />
          </button>
        </div>
      ) : (
        <button type="button" className="btn ghost" onClick={pick} disabled={busy > 0}>
          <Icon name="camera" size={18} />
          {busy ? 'در حال آپلود…' : 'افزودن عکس'}
        </button>
      )}
    </div>
  );
}

export function PhotoViewer({ ids, start, onClose }: { ids: string[]; start: number; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollLeft = -start * el.clientWidth;
  }, [start]);
  return createPortal(
    <div className="viewer" onClick={onClose}>
      <div className="viewer-track" ref={ref}>
        {ids.map((id) => (
          <img key={id} src={photoUrl(id)} alt="" />
        ))}
      </div>
      <button className="icon-btn viewer-close" aria-label="بستن">
        <Icon name="x" />
      </button>
    </div>,
    document.body,
  );
}

// ---------- toasts ----------

export function Toaster() {
  const [msgs, setMsgs] = useState<{ id: number; text: string }[]>([]);
  useEffect(
    () =>
      onToast((text) => {
        const id = Date.now() + Math.random();
        setMsgs((m) => [...m.slice(-2), { id, text }]);
        setTimeout(() => setMsgs((m) => m.filter((x) => x.id !== id)), 2800);
      }),
    [],
  );
  return createPortal(
    <div className="toasts" aria-live="polite">
      {msgs.map((m) => (
        <div key={m.id} className="toast">
          {m.text}
        </div>
      ))}
    </div>,
    document.body,
  );
}
