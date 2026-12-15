import { useMemo, useState } from 'react';
import type { Item, KindData } from '../../../shared/schema.ts';
import { dayDiff, tehranDay } from '../../../shared/time.ts';
import { fa, inDays, jdate, timeAgo, tomanShort, toman } from '../lib/fa.ts';
import { goalSaved } from '../lib/logic.ts';
import { useOpenParam } from '../lib/router.ts';
import { itemsOf, put, remove, toast, useNest } from '../lib/store.ts';
import { DangerButton, EmojiPicker, Empty, Fab, Field, MoneyInput, Photo, PhotoPicker, Progress, Screen, Section, Segmented, Sheet, usePeople } from '../ui/components.tsx';
import { DateField } from '../ui/DatePicker.tsx';
import { Icon } from '../ui/icons.tsx';
import './home-money.css';

type Goal = KindData['goal'];
const EMOJIS = ['🎯', '🚗', '🏠', '🛋️', '📺', '💻', '📱', '✈️', '💍', '🧊', '🎁', '🏖️'] as const;

const percent = (saved: number, target: number) => (target > 0 ? Math.max(0, Math.min(100, Math.floor((saved / target) * 100))) : 0);

/** Money still needed per month to reach the target by its date. */
function perMonth(g: Goal, saved: number, today: string): number | null {
  const left = g.target - saved;
  if (!g.targetDate || left <= 0) return null;
  const months = Math.max(1, Math.ceil(dayDiff(today, g.targetDate) / 30.44));
  return Math.ceil(left / months);
}

function GoalCard({ item, saved, onOpen }: { item: Item<'goal'>; saved: number; onOpen: () => void }) {
  const g = item.data;
  const today = tehranDay();
  const monthly = perMonth(g, saved, today);
  const done = !!g.achievedAt;
  return (
    <button className={`card goal-card ${done ? 'goal-done' : ''}`} onClick={onOpen}>
      {g.photo ? <Photo id={g.photo} className="goal-cover" /> : <div className="goal-emoji">{g.emoji || '🎯'}</div>}
      <div className="goal-body">
        <div className="row between gap">
          <b className="goal-title ellipsis">{g.title}</b>
          <span className={`pill ${done ? 'mint' : 'rose'}`}>{done ? 'رسیدیم' : `${fa(percent(saved, g.target))}٪`}</span>
        </div>
        <Progress value={g.target > 0 ? saved / g.target : 0} tone={done ? 'mint' : undefined} />
        <div className="row between small">
          <span>
            <b>{tomanShort(saved)}</b> <span className="muted">از {tomanShort(g.target)} تومان</span>
          </span>
          {g.targetDate && !done && <span className="muted tiny">{inDays(g.targetDate)}</span>}
        </div>
        {monthly !== null && <span className="goal-monthly">ماهی {tomanShort(monthly)} تومان تا موعد</span>}
        {done && g.achievedAt && <span className="muted tiny">{jdate(tehranDay(g.achievedAt))} کامل شد</span>}
      </div>
    </button>
  );
}

function GoalEditSheet({ item, onClose }: { item?: Item<'goal'>; onClose: () => void }) {
  const { items } = useNest();
  const [draft, setDraft] = useState<Goal>(() => item?.data ?? { title: '', emoji: '🎯', target: 0 });
  const set = <K extends keyof Goal>(k: K, v: Goal[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const save = () => {
    const title = draft.title.trim();
    if (!title) return toast('اسم هدف رو بنویس');
    const target = draft.target ?? 0;
    let achievedAt = item?.data.achievedAt;
    // Raising the target above what's saved reopens the goal.
    if (achievedAt && item && goalSaved(items, item.id) < target) achievedAt = undefined;
    put('goal', { title, emoji: draft.emoji, target, targetDate: draft.targetDate, photo: draft.photo, note: draft.note?.trim() || undefined, achievedAt }, item?.id);
    toast(item ? 'ذخیره شد' : 'هدف جدید ثبت شد');
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={item ? 'ویرایش هدف' : 'هدف جدید'}
      footer={
        <>
          <button className="btn" onClick={save}>
            ذخیره
          </button>
          <button className="btn ghost" onClick={onClose}>
            انصراف
          </button>
        </>
      }
    >
      <Field label="برای چی پس‌انداز می‌کنیم؟">
        <input className="input" value={draft.title} onChange={(e) => set('title', e.target.value)} placeholder="مثلاً یخچال نو" maxLength={200} />
      </Field>
      <Field label="شکلک">
        <EmojiPicker value={draft.emoji ?? '🎯'} options={EMOJIS} onChange={(v) => set('emoji', v)} />
      </Field>
      <Field label="چقدر لازمه؟">
        <MoneyInput value={draft.target || undefined} onChange={(v) => set('target', v ?? 0)} />
      </Field>
      <Field label="تا کی؟ (اختیاری)" hint="اگه تاریخ بذاری، می‌گیم ماهی چقدر باید کنار بذاریم">
        <DateField value={draft.targetDate} onChange={(v) => set('targetDate', v)} clearable placeholder="بدون موعد" />
      </Field>
      <Field label="عکس">
        <PhotoPicker value={draft.photo} onChange={(v) => set('photo', v)} />
      </Field>
      <Field label="یادداشت">
        <textarea className="input" value={draft.note ?? ''} onChange={(e) => set('note', e.target.value)} placeholder="مدل، فروشگاه، لینک…" maxLength={1000} />
      </Field>
    </Sheet>
  );
}

function GoalDetail({ item, onClose, onEdit }: { item: Item<'goal'>; onClose: () => void; onEdit: () => void }) {
  const { items } = useNest();
  const { whoAvatar, nameOf } = usePeople();
  const [dir, setDir] = useState<'in' | 'out'>('in');
  const [amount, setAmount] = useState<number | undefined>();
  const [note, setNote] = useState('');
  const g = item.data;
  const contributions = itemsOf(items, 'contribution')
    .filter((c) => c.data.goalId === item.id)
    .sort((a, b) => b.createdAt - a.createdAt);
  const saved = contributions.reduce((s, c) => s + c.data.amount, 0);
  const monthly = perMonth(g, saved, tehranDay());

  const add = () => {
    if (!amount) return toast('مبلغ رو بنویس');
    put('contribution', { goalId: item.id, amount: dir === 'in' ? amount : -amount, note: note.trim() || undefined });
    setAmount(undefined);
    setNote('');
    toast(dir === 'in' ? 'آفرین! یه قدم نزدیک‌تر 💰' : 'برداشت ثبت شد');
  };

  return (
    <Sheet open onClose={onClose} title={`${g.emoji || '🎯'} ${g.title}`}>
      {g.photo && <Photo id={g.photo} className="goal-detail-cover" />}
      <div className="goal-hero">
        <b>{fa(percent(saved, g.target))}٪</b>
        <Progress value={g.target > 0 ? saved / g.target : 0} tone={g.achievedAt ? 'mint' : undefined} />
        <div className="row between small">
          <span>{toman(saved)}</span>
          <span className="muted">هدف: {toman(g.target)}</span>
        </div>
        {g.achievedAt ? (
          <span className="pill mint">
            <Icon name="check" size={13} stroke={2.6} /> به هدف رسیدیم!
          </span>
        ) : (
          <span className="muted small">
            {g.target - saved > 0 ? `${toman(g.target - saved)} مونده` : ''}
            {g.targetDate ? ` · موعد: ${jdate(g.targetDate)} (${inDays(g.targetDate)})` : ''}
          </span>
        )}
        {monthly !== null && <span className="goal-monthly">ماهی {toman(monthly)} تا موعد</span>}
        {g.note && <p className="small goal-note">{g.note}</p>}
      </div>

      <div className="card stack goal-add">
        <Segmented
          small
          value={dir}
          onChange={setDir}
          options={[
            { value: 'in', label: 'واریز' },
            { value: 'out', label: 'برداشت' },
          ]}
        />
        <MoneyInput value={amount} onChange={setAmount} />
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="یادداشت (اختیاری)" maxLength={200} />
        <button className="btn" onClick={add} disabled={!amount}>
          ثبت
        </button>
      </div>

      <div>
        <div className="group-title">واریزها</div>
        {contributions.length === 0 ? (
          <p className="muted small center">هنوز چیزی کنار نذاشتیم</p>
        ) : (
          <div className="list">
            {contributions.map((c) => (
              <div key={c.id} className="list-row goal-contribution">
                <span className="avatar" style={{ width: 34, height: 34, fontSize: 19 }}>
                  {whoAvatar(c.createdBy)}
                </span>
                <div className="grow">
                  <div className={`title ${c.data.amount < 0 ? 'goal-out' : 'goal-in'}`}>
                    {c.data.amount < 0 ? '−' : '+'}
                    {toman(Math.abs(c.data.amount))}
                  </div>
                  <div className="meta">
                    <span>{nameOf(c.createdBy)}</span>
                    <span>{timeAgo(c.createdAt)}</span>
                    {c.data.note && <span>{c.data.note}</span>}
                  </div>
                </div>
                <button className="icon-btn small flat" onClick={() => remove(c.id)} aria-label="حذف واریز">
                  <Icon name="trash" size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="row gap">
        <button className="btn ghost grow" onClick={onEdit}>
          <Icon name="edit" size={18} /> ویرایش
        </button>
        <DangerButton
          onConfirm={() => {
            for (const c of contributions) remove(c.id);
            remove(item.id);
            onClose();
          }}
        />
      </div>
    </Sheet>
  );
}

export function Goals() {
  const { items } = useNest();
  const [openId, setOpenId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  useOpenParam((id) => items[id]?.kind === 'goal' && setOpenId(id));
  const [adding, setAdding] = useState(0);

  const goals = useMemo(
    () =>
      itemsOf(items, 'goal').map((g) => ({ g, saved: goalSaved(items, g.id) })),
    [items],
  );
  const active = goals
    .filter((x) => !x.g.data.achievedAt)
    .sort((a, b) => (a.g.data.targetDate ?? '9999').localeCompare(b.g.data.targetDate ?? '9999') || b.g.createdAt - a.g.createdAt);
  const achieved = goals.filter((x) => x.g.data.achievedAt).sort((a, b) => (b.g.data.achievedAt ?? 0) - (a.g.data.achievedAt ?? 0));
  const totalSaved = active.reduce((s, x) => s + Math.max(0, x.saved), 0);

  const openItem = openId ? (items[openId] as Item<'goal'> | undefined) : undefined;
  const editItem = editId ? (items[editId] as Item<'goal'> | undefined) : undefined;

  return (
    <Screen title="هدف‌ها" subtitle={active.length ? `${tomanShort(totalSaved)} تومان کنار گذاشتیم` : 'پس‌انداز برای خریدهای بزرگ'} back="/more">
      {goals.length === 0 && (
        <Empty art="money-bag" title="یه هدف بزرگ بذاریم؟" text="ماشین، سفر، یخچال نو… هر چی که با هم براش پس‌انداز می‌کنیم." action={<button className="btn" onClick={() => setAdding((n) => n + 1)}>اولین هدف</button>} />
      )}

      <div className="goal-list">
        {active.map(({ g, saved }) => (
          <GoalCard key={g.id} item={g} saved={saved} onOpen={() => setOpenId(g.id)} />
        ))}
      </div>

      {achieved.length > 0 && (
        <Section title="به‌دست اومده">
          <div className="goal-list">
            {achieved.map(({ g, saved }) => (
              <GoalCard key={g.id} item={g} saved={saved} onOpen={() => setOpenId(g.id)} />
            ))}
          </div>
        </Section>
      )}

      <Fab label="افزودن هدف" onClick={() => setAdding((n) => n + 1)} />
      {openItem && !editItem && <GoalDetail key={openItem.id} item={openItem} onClose={() => setOpenId(null)} onEdit={() => setEditId(openItem.id)} />}
      {editItem && <GoalEditSheet key={`edit-${editItem.id}`} item={editItem} onClose={() => setEditId(null)} />}
      {adding > 0 && <GoalEditSheet key={`new-${adding}`} onClose={() => setAdding(0)} />}
    </Screen>
  );
}
