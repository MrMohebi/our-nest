import { useMemo, useState } from 'react';
import type { FollowupType, Item, KindData } from '../../../shared/schema.ts';
import { addDays, jalaliMonthRange, tehranDay, weekRange } from '../../../shared/time.ts';
import { clock, fa, jdate, relDay, tehranHM, tehranTime, timeAgo } from '../lib/fa.ts';
import { BUCKET_LABELS, addFollowup, blockerOf, completeTodo, followupActions, followupsOf, reopenTodo, todoBucket, todoDue, type Bucket } from '../lib/logic.ts';
import { useOpenParam } from '../lib/router.ts';
import { itemsOf, patch, put, remove, toast, useNest } from '../lib/store.ts';
import { Check, Chip, DangerButton, Empty, Fab, Field, PersonPicker, Screen, Segmented, Sheet, Toggle, usePeople } from '../ui/components.tsx';
import { DateField } from '../ui/DatePicker.tsx';
import { Icon } from '../ui/icons.tsx';
import './lists.css';

type Todo = KindData['todo'];
/** Due-date presets. Every dated to-do has exactly one due date. */
type When = 'none' | 'today' | 'tomorrow' | 'week' | 'month' | 'day';
type Who = 'all' | 'me' | 'partner' | 'both';

const REPEAT_LABELS: Record<Todo['repeat'], string> = { none: 'بدون تکرار', daily: 'هر روز', weekly: 'هر هفته', monthly: 'هر ماه' };
const OPEN_BUCKETS: Bucket[] = ['overdue', 'today', 'tomorrow', 'week', 'later', 'someday'];
const WHEN_LABELS: Record<When, string> = {
  none: 'بدون موعد',
  today: 'امروز',
  tomorrow: 'فردا',
  week: 'آخر این هفته',
  month: 'آخر این ماه',
  day: 'تاریخ دلخواه',
};

const dueOf = todoDue;
const NONE: Item<'followup'>[] = [];
const followupsOfAll = (items: Record<string, Item>) => itemsOf(items, 'followup').sort((a, b) => a.createdAt - b.createdAt);

function dueLabel(d: Todo, today: string): string | null {
  const due = dueOf(d);
  if (!due) return null;
  return !d.done && due < today ? `موعدش گذشته: ${relDay(due)}` : `موعد: ${relDay(due)}`;
}

interface Form {
  title: string;
  note: string;
  assignee: string;
  when: When;
  day?: string;
  repeat: Todo['repeat'];
  remind: boolean;
  time: string;
}

function toForm(d: Todo | undefined, me: string, today: string): Form {
  if (!d) return { title: '', note: '', assignee: me, when: 'today', repeat: 'none', remind: false, time: '09:00' };
  const due = dueOf(d);
  const when: When = !due ? 'none' : due === today ? 'today' : due === addDays(today, 1) ? 'tomorrow' : 'day';
  return {
    title: d.title,
    note: d.note ?? '',
    assignee: d.assignee,
    when,
    day: due,
    repeat: d.repeat,
    remind: !!d.remindAt,
    time: d.remindAt ? tehranHM(d.remindAt) : '09:00',
  };
}

function fromForm(f: Form, base: Todo | undefined, today: string): Todo {
  const due: Record<When, string | undefined> = {
    none: undefined,
    today,
    tomorrow: addDays(today, 1),
    week: weekRange(today)[1],
    month: jalaliMonthRange(today)[1],
    day: f.day ?? today,
  };
  const date = due[f.when];
  const scope: Todo['scope'] = date ? 'day' : 'someday';
  const endDate = undefined;
  const repeat = date ? f.repeat : 'none';
  return {
    ...(base ?? { done: false }),
    title: f.title.trim(),
    note: f.note.trim() || undefined,
    assignee: f.assignee,
    scope,
    date,
    endDate,
    repeat,
    remindAt: f.remind ? tehranTime(date ?? today, f.time || '09:00') : undefined,
  };
}

function TodoSheet({ item, onClose }: { item?: Item<'todo'>; onClose: () => void }) {
  const { me } = usePeople();
  const today = tehranDay();
  const [f, setF] = useState<Form>(() => toForm(item?.data, me.id, today));
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const single = f.when !== 'none';

  const save = () => {
    if (!f.title.trim()) return toast('عنوان کار رو بنویس');
    put('todo', fromForm(f, item?.data, today), item?.id);
    if (!item) toast('اضافه شد ✨');
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={item ? 'ویرایش کار' : 'کار جدید'}
      footer={
        <button className="btn" onClick={save}>
          ذخیره
        </button>
      }
    >
      <Field label="چه کاری؟">
        <input className="input" value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="مثلاً قبض برق رو بدم" maxLength={200} autoFocus={!item} />
      </Field>
      <Field label="کی انجامش بده؟">
        <PersonPicker value={f.assignee} onChange={(v) => set('assignee', v)} />
      </Field>
      <Field label="موعد (تا کی؟)">
        <div className="todo-when">
          {(Object.keys(WHEN_LABELS) as When[]).map((w) => (
            <Chip key={w} active={f.when === w} onClick={() => set('when', w)}>
              {WHEN_LABELS[w]}
            </Chip>
          ))}
        </div>
      </Field>
      {f.when === 'day' && <DateField value={f.day} onChange={(v) => set('day', v)} placeholder="انتخاب موعد" />}
      {f.when !== 'none' && f.when !== 'day' && (
        <p className="muted small todo-due-preview">موعد: {jdate(fromForm(f, item?.data, today).date!, { weekday: true })}</p>
      )}
      {single && (
        <Field label="تکرار">
          <Segmented
            small
            value={f.repeat}
            onChange={(v) => set('repeat', v)}
            options={[
              { value: 'none', label: 'بدون' },
              { value: 'daily', label: 'روزانه' },
              { value: 'weekly', label: 'هفتگی' },
              { value: 'monthly', label: 'ماهانه' },
            ]}
          />
        </Field>
      )}
      <div className="card soft todo-remind">
        <Toggle label="⏰ یادآوری" hint="یه اعلان سر ساعت می‌آد" checked={f.remind} onChange={(v) => set('remind', v)} />
        {f.remind && (
          <input className="input ltr todo-time" type="time" value={f.time} onChange={(e) => set('time', e.target.value)} aria-label="ساعت یادآوری" />
        )}
      </div>
      <Field label="توضیح (اختیاری)">
        <textarea className="input" value={f.note} onChange={(e) => set('note', e.target.value)} maxLength={1000} placeholder="جزئیات، آدرس، شماره…" />
      </Field>
    </Sheet>
  );
}

const FOLLOWUP_LABELS: Record<FollowupType, string> = {
  note: '',
  blocked: '⚠️ گیر کرد',
  unblocked: '🔓 مشکل حل شد',
  done: '✅ انجامش داد',
  canceled: '🚫 بستش (انجام نشد)',
  reopened: '↩️ دوباره بازش کرد',
};
const ACTION_LABELS: Partial<Record<FollowupType, string>> = {
  blocked: '⚠️ گیر کردم',
  unblocked: '🔓 حل شد',
  done: '✅ انجام شد',
  canceled: '🚫 بستن بدون انجام',
  reopened: '↩️ دوباره باز کن',
};
const ACTION_TOASTS: Record<FollowupType, string> = {
  note: 'پیگیری ثبت شد 💬',
  blocked: 'ثبت شد؛ همسرت هم خبردار می‌شه',
  unblocked: 'عالی! مشکل حل شد 🔓',
  done: 'آفرین! ✅',
  canceled: 'کار بسته شد',
  reopened: 'کار دوباره باز شد',
};

function statusOf(d: Todo, today: string): { label: string; tone: string } {
  if (d.canceled) return { label: '🚫 بسته شد، انجام نشد', tone: '' };
  if (d.done) return { label: '✅ انجام شد', tone: 'mint' };
  if (d.blocked) return { label: '⚠️ گیر کرده', tone: 'danger' };
  if (todoBucket(d, today) === 'overdue') return { label: '⏰ موعدش گذشته', tone: 'gold' };
  return { label: '⏳ در جریان', tone: 'sky' };
}

/** A to-do with its follow-up thread: progress notes, blockers, closing and reopening. */
function TodoDetail({ item, onClose, onEdit }: { item: Item<'todo'>; onClose: () => void; onEdit: () => void }) {
  const { items } = useNest();
  const { me, who, whoAvatar, nameOf, avatarOf } = usePeople();
  const today = tehranDay();
  const [text, setText] = useState('');
  const d = item.data;
  const followups = followupsOf(items, item.id);
  const status = statusOf(d, today);
  const label = dueLabel(d, today);
  const blocker = d.blocked ? blockerOf(followups) : undefined;

  const act = (type: FollowupType) => {
    if (type === 'note' && !text.trim()) return toast('اول بنویس چی شد');
    if (type === 'blocked' && !text.trim()) return toast('بنویس چی شد که نشد، تا همسرت بدونه');
    const next = addFollowup(item, type, text, me.id, today);
    setText('');
    toast(type === 'done' && !next.done && next.date ? `دفعه‌ی بعد: ${relDay(next.date)} 🔁` : ACTION_TOASTS[type]);
  };

  const removeFollowup = (f: Item<'followup'>) => {
    // Taking back the report that blocked the to-do unblocks it.
    if (d.blocked && blocker?.id === f.id && !followups.some((x) => x.id !== f.id && x.data.type === 'blocked' && x.createdAt > f.createdAt))
      patch(item, { blocked: undefined });
    remove(f.id);
  };

  return (
    <Sheet open onClose={onClose} title={d.title}>
      <div className="card soft todo-summary">
        <div className="todo-summary-pills">
          <span className={`pill ${status.tone}`}>{status.label}</span>
          <span className="pill">
            {whoAvatar(d.assignee)} {who(d.assignee)}
          </span>
          {label && <span className="pill">{label}</span>}
          {d.repeat !== 'none' && <span className="pill">🔁 {REPEAT_LABELS[d.repeat]}</span>}
          {d.remindAt && !d.done && <span className="pill">⏰ {clock(d.remindAt)}</span>}
        </div>
        {d.note && <p className="todo-summary-note">{d.note}</p>}
        <div className="todo-history">
          <div>
            ✍️ <b>{nameOf(item.createdBy)}</b> نوشت · {jdate(tehranDay(item.createdAt), { weekday: true })} ساعت {clock(item.createdAt)}
          </div>
          {d.done && d.doneAt && d.doneBy && (
            <div>
              {d.canceled ? '🚫 بستش' : '✅ انجامش داد'}: <b>{nameOf(d.doneBy)}</b> · {timeAgo(d.doneAt)}
            </div>
          )}
          {!!d.doneCount && <div>🔁 تا حالا {fa(d.doneCount)} بار انجام شده</div>}
        </div>
      </div>

      <div>
        <div className="group-title">
          پیگیری‌ها
          {followups.length > 0 && <span className="badge todo-count">{fa(followups.length)}</span>}
        </div>
        {followups.length === 0 ? (
          <p className="muted small center todo-thread-empty">هنوز پیگیری‌ای نیست. اگه کاری کردی، گیر کردی یا می‌خوای کار رو با توضیح ببندی، همین پایین بنویس.</p>
        ) : (
          <div className="list todo-thread">
            {followups.map((f) => (
              <div key={f.id} className={`list-row todo-fu fu-${f.data.type}`}>
                <span className="avatar" style={{ width: 32, height: 32, fontSize: 18 }}>
                  {avatarOf(f.createdBy)}
                </span>
                <div className="grow">
                  <div className="todo-fu-head">
                    <b>{nameOf(f.createdBy)}</b>
                    {FOLLOWUP_LABELS[f.data.type] && <span className="todo-fu-type">{FOLLOWUP_LABELS[f.data.type]}</span>}
                    <span className="todo-fu-time">{timeAgo(f.createdAt)}</span>
                  </div>
                  {f.data.text && <div className="todo-fu-text">{f.data.text}</div>}
                </div>
                {f.createdBy === me.id && (
                  <button className="icon-btn small flat" onClick={() => removeFollowup(f)} aria-label="حذف پیگیری">
                    <Icon name="trash" size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card stack todo-compose">
        <textarea
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1000}
          rows={2}
          placeholder={d.done ? 'توضیح (اختیاری)…' : 'چی شد؟ پیشرفت، مشکل یا توضیح…'}
          aria-label="متن پیگیری"
        />
        <button className="btn" onClick={() => act('note')} disabled={!text.trim()}>
          💬 ثبت پیگیری
        </button>
        <div className="todo-actions">
          {followupActions(d).map((a) => (
            <button key={a} className={`btn soft small todo-act act-${a}`} onClick={() => act(a)}>
              {ACTION_LABELS[a]}
            </button>
          ))}
        </div>
        <p className="muted small todo-compose-hint">هر چی بالا بنویسی، به عنوان توضیح کنار این دکمه‌ها هم ثبت می‌شه.</p>
      </div>

      <div className="row gap">
        <button className="btn ghost grow" onClick={onEdit}>
          <Icon name="edit" size={18} /> ویرایش
        </button>
        <DangerButton onConfirm={() => (remove(item.id), onClose())} />
      </div>
    </Sheet>
  );
}

function TodoRow({ item, onOpen, today, followups }: { item: Item<'todo'>; onOpen: () => void; today: string; followups: Item<'followup'>[] }) {
  const { me, who, whoAvatar, nameOf } = usePeople();
  const blocker = item.data.blocked && !item.data.done ? blockerOf(followups) : undefined;
  const d = item.data;
  const bucket = todoBucket(d, today);
  const label = dueLabel(d, today);

  const toggle = () => {
    if (d.done) {
      put('todo', reopenTodo(d), item.id);
      return;
    }
    const next = completeTodo(d, me.id, today);
    put('todo', next, item.id);
    toast(next.done ? 'آفرین! ✅' : `دفعه‌ی بعد: ${relDay(next.date!)} 🔁`);
  };

  return (
    <div className={`list-row todo-row ${d.done ? 'done' : ''} ${blocker ? 'blocked' : ''}`}>
      <Check checked={d.done} onChange={toggle} label={`${d.done ? 'انجام نشده' : 'انجام شد'}: ${d.title}`} />
      <button type="button" className="grow list-edit" onClick={onOpen} aria-label={`باز کردن: ${d.title}`}>
        <span className="title">{d.title}</span>
        <span className="meta">
          <span className="todo-who">
            {whoAvatar(d.assignee)} {who(d.assignee)}
          </span>
          {label && <span className={bucket === 'overdue' ? 'todo-late' : ''}>{label}</span>}
          {d.repeat !== 'none' && (
            <span className="todo-icon">
              <Icon name="repeat" size={12} /> {REPEAT_LABELS[d.repeat]}
            </span>
          )}
          {d.remindAt && !d.done && (
            <span className="todo-icon">
              <Icon name="clock" size={12} /> {clock(d.remindAt)}
            </span>
          )}
          {!!d.doneCount && <span>✓ {fa(d.doneCount)} بار</span>}
          {d.blocked && !d.done && <span className="pill danger todo-blocked">⚠️ گیر کرده</span>}
          {followups.length > 0 && <span className="todo-icon">💬 {fa(followups.length)}</span>}
        </span>
        {blocker?.data.text && (
          <span className="todo-blocker">
            {nameOf(blocker.createdBy)}: {blocker.data.text}
          </span>
        )}
        <span className="todo-by">
          {d.done && d.doneBy && d.doneAt
            ? d.canceled
              ? `🚫 ${d.doneBy === me.id ? 'خودم بستمش' : `${nameOf(d.doneBy)} بستش`}، انجام نشد · ${timeAgo(d.doneAt)}`
              : `✅ ${d.doneBy === me.id ? 'خودم انجامش دادم' : `${nameOf(d.doneBy)} انجامش داد`} · ${timeAgo(d.doneAt)}`
            : `✍️ ${item.createdBy === me.id ? 'خودم نوشتم' : `${nameOf(item.createdBy)} نوشت`} · ${timeAgo(item.createdAt)}`}
        </span>
      </button>
    </div>
  );
}

export function Todos() {
  const s = useNest();
  const { me, partner } = usePeople();
  const today = tehranDay();
  const [whoFilter, setWho] = useState<Who>('all');
  /** The open sheet: a new to-do, or an existing one shown ('view') or being edited. */
  const [open, setOpen] = useState<{ id: string; mode: 'view' | 'edit' } | 'new' | null>(null);
  useOpenParam((id) => setOpen({ id, mode: 'view' }));
  const openItem = open && open !== 'new' && s.items[open.id]?.kind === 'todo' ? (s.items[open.id] as Item<'todo'>) : undefined;
  const followups = useMemo(() => {
    const by = new Map<string, Item<'followup'>[]>();
    for (const f of followupsOfAll(s.items)) by.set(f.data.todoId, [...(by.get(f.data.todoId) ?? []), f]);
    return by;
  }, [s.items]);
  const [showDone, setShowDone] = useState(false);

  const groups = useMemo(() => {
    const match = (a: string) =>
      whoFilter === 'all' ||
      a === 'both' ||
      (whoFilter === 'me' && a === me.id) ||
      (whoFilter === 'partner' && a === partner?.id);
    const list = itemsOf(s.items, 'todo').filter((t) => (whoFilter === 'both' ? t.data.assignee === 'both' : match(t.data.assignee)));
    const by = new Map<Bucket, Item<'todo'>[]>();
    for (const t of list) {
      const b = todoBucket(t.data, today);
      by.set(b, [...(by.get(b) ?? []), t]);
    }
    for (const arr of by.values()) arr.sort((x, y) => (x.data.date ?? '').localeCompare(y.data.date ?? '') || x.createdAt - y.createdAt);
    const weekAgo = Date.now() - 7 * 86_400_000;
    const done = (by.get('done') ?? []).filter((t) => (t.data.doneAt ?? t.updatedAt) >= weekAgo).sort((x, y) => (y.data.doneAt ?? 0) - (x.data.doneAt ?? 0));
    return { open: OPEN_BUCKETS.map((b) => ({ b, items: by.get(b) ?? [] })).filter((g) => g.items.length), done, openCount: list.filter((t) => !t.data.done).length };
  }, [s.items, whoFilter, today, me.id, partner?.id]);

  const options: { value: Who; label: string }[] = [
    { value: 'all', label: 'همه' },
    { value: 'me', label: 'من' },
    ...(partner ? [{ value: 'partner' as Who, label: partner.name }] : []),
    { value: 'both', label: 'هر دو' },
  ];

  return (
    <Screen title="کارها" subtitle={`لیست مشترک ما · ${groups.openCount ? `${fa(groups.openCount)} کار مونده` : 'همه‌چی مرتبه'}`}>
      <Segmented value={whoFilter} onChange={setWho} options={options} />

      {groups.open.length === 0 && groups.done.length === 0 ? (
        <Empty
          emoji="🌱"
          title="هیچ کاری نمونده"
          text="کارهای روزانه یا هفتگی رو اینجا بنویسید و بین خودتون تقسیم کنید."
          action={
            <button className="btn" onClick={() => setOpen('new')}>
              اولین کار رو بنویس
            </button>
          }
        />
      ) : (
        <>
          {groups.open.length === 0 && <div className="card soft center muted small todo-all-done">همه‌ی کارها انجام شده؛ وقت استراحته ☕</div>}
          {groups.open.map((g) => (
            <div key={g.b}>
              <div className={`group-title ${g.b === 'overdue' ? 'todo-late' : ''}`}>
                {BUCKET_LABELS[g.b]}
                <span className="badge todo-count">{fa(g.items.length)}</span>
              </div>
              <div className="list">
                {g.items.map((t) => (
                  <TodoRow key={t.id} item={t} today={today} followups={followups.get(t.id) ?? NONE} onOpen={() => setOpen({ id: t.id, mode: 'view' })} />
                ))}
              </div>
            </div>
          ))}
          {groups.done.length > 0 && (
            <>
              <button className="group-title todo-done-toggle" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
                <Icon name="chevronDown" size={16} className={showDone ? '' : 'todo-closed'} />
                {BUCKET_LABELS.done} ({fa(groups.done.length)})
              </button>
              {showDone && (
                <div className="list">
                  {groups.done.map((t) => (
                    <TodoRow key={t.id} item={t} today={today} followups={followups.get(t.id) ?? NONE} onOpen={() => setOpen({ id: t.id, mode: 'view' })} />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      <Fab onClick={() => setOpen('new')} label="کار جدید" />
      {open === 'new' && <TodoSheet key="new" onClose={() => setOpen(null)} />}
      {openItem && open !== 'new' && open?.mode === 'view' && (
        <TodoDetail key={openItem.id} item={openItem} onClose={() => setOpen(null)} onEdit={() => setOpen({ id: openItem.id, mode: 'edit' })} />
      )}
      {openItem && open !== 'new' && open?.mode === 'edit' && <TodoSheet key={`edit-${openItem.id}`} item={openItem} onClose={() => setOpen({ id: openItem.id, mode: 'view' })} />}
    </Screen>
  );
}
