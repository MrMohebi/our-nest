import { useMemo, useState } from 'react';
import type { Item, KindData } from '../../../shared/schema.ts';
import { dayToJalali, jalaliMonthLength, jalaliToDay } from '../../../shared/jalali.ts';
import { tehranDay } from '../../../shared/time.ts';
import { api, errorText } from '../lib/api.ts';
import { fa, inDays, jdate } from '../lib/fa.ts';
import { daysTogether, upcomingDates } from '../lib/logic.ts';
import { navigate, useOpenParam } from '../lib/router.ts';
import { itemsOf, put, remove, setSession, toast, useNest } from '../lib/store.ts';
import type { Session } from '../../../shared/schema.ts';
import { DangerButton, Empty, EmojiPicker, Fab, Field, Screen, Section, Segmented, Sheet, Toggle } from '../ui/components.tsx';
import { DateField } from '../ui/DatePicker.tsx';
import { E3D } from '../ui/e3d.tsx';
import './love.css';

type DateType = KindData['date']['type'];
const EMOJIS = ['🎂', '💍', '💞', '🌹', '🎉', '🌱', '✈️', '🏡', '⭐', '🎓'] as const;
const TYPE_EMOJI: Record<DateType, string> = { anniversary: '💍', birthday: '🎂', other: '⭐' };

/** Years, months and days between two days, counted on the Shamsi calendar. */
function breakdown(from: string, to: string) {
  const a = dayToJalali(from);
  const b = dayToJalali(to);
  let years = b.jy - a.jy;
  let months = b.jm - a.jm;
  let days = b.jd - a.jd;
  if (days < 0) {
    months -= 1;
    const pm = b.jm === 1 ? 12 : b.jm - 1;
    days += jalaliMonthLength(b.jm === 1 ? b.jy - 1 : b.jy, pm);
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years, months, days };
}

function Together() {
  const { session } = useNest();
  const today = tehranDay();
  const startedOn = session!.nest.startedOn;
  const total = daysTogether(startedOn, today);

  const save = async (day: string | undefined) => {
    try {
      setSession(await api<Session>('PATCH', '/api/nest', { startedOn: day ?? null }));
    } catch (err) {
      toast(errorText(err));
    }
  };

  if (!startedOn || total === null)
    return (
      <div className="card date-together">
        <div className="date-together-emoji">
          <E3D name="sparkling-heart" size={64} />
        </div>
        <b>از کی با همیم؟</b>
        <p className="muted small">تاریخ آشنایی یا ازدواج رو بزن تا روزهای با هم شمرده بشه.</p>
        <DateField value={undefined} onChange={(d) => void save(d)} placeholder="انتخاب تاریخ" minYear={1350} />
      </div>
    );

  const b = breakdown(startedOn, today);
  const parts = [b.years && `${fa(b.years)} سال`, b.months && `${fa(b.months)} ماه`, b.days && `${fa(b.days)} روز`].filter(Boolean);
  return (
    <div className="card date-together">
      <div className="date-together-emoji">
          <E3D name="sparkling-heart" size={64} />
        </div>
      <span className="muted small">روزهای با هم</span>
      <div className="date-together-num">{fa(total)}</div>
      <span className="small">{parts.length ? parts.join(' و ') : 'از همین امروز'}</span>
      <span className="muted tiny">
        از {jdate(startedOn, { year: true })} ·{' '}
        <button className="link tiny" onClick={() => navigate('/settings')}>
          تغییر
        </button>
      </span>
    </div>
  );
}

function DateForm({ item, onDone }: { item?: Item<'date'>; onDone: () => void }) {
  const d = item?.data;
  const [title, setTitle] = useState(d?.title ?? '');
  const [type, setType] = useState<DateType>(d?.type ?? 'birthday');
  const [emoji, setEmoji] = useState(d?.emoji ?? TYPE_EMOJI.birthday);
  const [day, setDay] = useState<string | undefined>(d ? jalaliToDay(d.jy, d.jm, d.jd) : undefined);
  const [yearly, setYearly] = useState(d?.yearly ?? true);

  const changeType = (t: DateType) => {
    if (emoji === TYPE_EMOJI[type]) setEmoji(TYPE_EMOJI[t]);
    setType(t);
  };
  const save = () => {
    if (!title.trim() || !day) return;
    const j = dayToJalali(day);
    put('date', { title: title.trim(), emoji, type, jy: j.jy, jm: j.jm, jd: j.jd, yearly }, item?.id);
    onDone();
  };

  return (
    <>
      <Field label="چه روزی؟">
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً تولد سارا" maxLength={100} />
      </Field>
      <Segmented
        value={type}
        onChange={changeType}
        options={[
          { value: 'anniversary', label: 'سالگرد' },
          { value: 'birthday', label: 'تولد' },
          { value: 'other', label: 'دیگر' },
        ]}
      />
      <Field label="شکلک">
        <EmojiPicker value={emoji} options={EMOJIS} onChange={setEmoji} />
      </Field>
      <Field label={type === 'birthday' ? 'تاریخ تولد' : 'تاریخ'} hint={type === 'birthday' ? 'با سال تولد، سنش رو هم حساب می‌کنیم' : undefined}>
        <DateField value={day} onChange={setDay} minYear={1320} />
      </Field>
      <Toggle label="هر سال تکرار بشه" checked={yearly} onChange={setYearly} />
      <button className="btn block" disabled={!title.trim() || !day} onClick={save}>
        ذخیره
      </button>
      {item && (
        <DangerButton
          onConfirm={() => {
            remove(item.id);
            onDone();
          }}
        />
      )}
    </>
  );
}

export function Dates() {
  const s = useNest();
  const today = tehranDay();
  const [open, setOpen] = useState<Item<'date'> | 'new' | null>(null);
  useOpenParam((id) => s.items[id]?.kind === 'date' && setOpen(s.items[id] as Item<'date'>));

  const { upcoming, past } = useMemo(() => {
    const upcoming = upcomingDates(s.items, today);
    const past = itemsOf(s.items, 'date')
      .filter((i) => !i.data.yearly && jalaliToDay(i.data.jy, i.data.jm, i.data.jd) < today)
      .map((item) => ({ item, day: jalaliToDay(item.data.jy, item.data.jm, item.data.jd) }))
      .sort((a, b) => b.day.localeCompare(a.day));
    return { upcoming, past };
  }, [s.items, today]);

  const current = open && open !== 'new' ? (s.items[open.id] as Item<'date'> | undefined) : undefined;
  const yearsText = (type: DateType, years: number) => (years <= 0 ? null : type === 'birthday' ? `${fa(years)} ساله می‌شه` : type === 'anniversary' ? `${fa(years)} سال` : null);

  return (
    <Screen title="روزهای خاص" subtitle="تولدها، سالگردها و روزهایی که نباید یادمون بره" back="/more">
      <Together />

      <Section title="پیش رو">
        {upcoming.length === 0 ? (
          <Empty art="birthday-cake" title="هنوز روزی ثبت نشده" text="تولد، سالگرد ازدواج یا هر روزی که برامون مهمه" action={<button className="btn" onClick={() => setOpen('new')}>افزودن روز خاص</button>} />
        ) : (
          <div className="list">
            {upcoming.map((u) => (
              <button key={u.item.id} className={`list-row date-row ${u.diff === 0 ? 'today' : ''}`} onClick={() => setOpen(u.item)}>
                <span className="date-emoji">{u.item.data.emoji}</span>
                <span className="grow">
                  <span className="title">{u.item.data.title}</span>
                  <span className="meta">
                    <span>{jdate(u.day, { weekday: true })}</span>
                    {u.item.data.yearly && yearsText(u.item.data.type, u.years) && <span>· {yearsText(u.item.data.type, u.years)}</span>}
                  </span>
                </span>
                <span className={`pill ${u.diff === 0 ? 'rose' : u.diff <= 7 ? 'gold' : ''}`}>{u.diff === 0 ? 'امروز' : inDays(u.day)}</span>
              </button>
            ))}
          </div>
        )}
      </Section>

      {past.length > 0 && (
        <Section title="گذشته">
          <div className="list">
            {past.map((p) => (
              <button key={p.item.id} className="list-row date-row past" onClick={() => setOpen(p.item)}>
                <span className="date-emoji">{p.item.data.emoji}</span>
                <span className="grow">
                  <span className="title">{p.item.data.title}</span>
                  <span className="meta">{jdate(p.day, { year: true })}</span>
                </span>
                <span className="pill">{inDays(p.day)}</span>
              </button>
            ))}
          </div>
        </Section>
      )}

      <Fab onClick={() => setOpen('new')} label="روز خاص جدید" />
      <Sheet open={open === 'new' || !!current} onClose={() => setOpen(null)} title={open === 'new' ? 'روز خاص تازه' : 'ویرایش روز خاص'}>
        {open === 'new' && <DateForm onDone={() => setOpen(null)} />}
        {current && <DateForm key={current.id} item={current} onDone={() => setOpen(null)} />}
      </Sheet>
    </Screen>
  );
}
