import { useMemo, useState } from 'react';
import type { Item, KindData } from '../../../shared/schema.ts';
import { addDays, jalaliMonthRange, tehranDay, weekRange } from '../../../shared/time.ts';
import { clock, fa, jdate, relDay, tehranHM, tehranTime, timeAgo } from '../lib/fa.ts';
import { BUCKET_LABELS, completeTodo, todoBucket, todoDue, type Bucket } from '../lib/logic.ts';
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
  const { me, nameOf } = usePeople();
  const today = tehranDay();
  const [f, setF] = useState<Form>(() => toForm(item?.data, me.id, today));
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const single = f.when !== 'none';

  const save = () => {
    if (!f.title.trim()) return toast('عنوان کار رو بنویس');
    put('todo', fromForm(f, item?.data, today), item?.id);
    if (!item) toast('اضافه شد');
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
        <Toggle
          label={
            <>
              <Icon name="clock" size={18} className="pref-ico" /> یادآوری
            </>
          } hint="یه اعلان سر ساعت می‌آد" checked={f.remind} onChange={(v) => set('remind', v)} />
        {f.remind && (
          <input className="input ltr todo-time" type="time" value={f.time} onChange={(e) => set('time', e.target.value)} aria-label="ساعت یادآوری" />
        )}
      </div>
      <Field label="توضیح (اختیاری)">
        <textarea className="input" value={f.note} onChange={(e) => set('note', e.target.value)} maxLength={1000} placeholder="جزئیات، آدرس، شماره…" />
      </Field>
      {item && (
        <div className="card soft todo-history">
          <div>
            ساخته‌شده توسط <b>{nameOf(item.createdBy)}</b> · {jdate(tehranDay(item.createdAt), { weekday: true })} ساعت {clock(item.createdAt)}
          </div>
          {item.updatedAt - item.createdAt > 60_000 && (
            <div>
              آخرین تغییر: <b>{nameOf(item.updatedBy)}</b> · {timeAgo(item.updatedAt)}
            </div>
          )}
          {item.data.done && item.data.doneAt && item.data.doneBy && (
            <div>
              انجامش داد: <b>{nameOf(item.data.doneBy)}</b> · {timeAgo(item.data.doneAt)}
            </div>
          )}
        </div>
      )}
      {item && <DangerButton onConfirm={() => (remove(item.id), onClose())} />}
    </Sheet>
  );
}

function TodoRow({ item, onEdit, today }: { item: Item<'todo'>; onEdit: () => void; today: string }) {
  const { me, who, whoAvatar, nameOf } = usePeople();
  const d = item.data;
  const bucket = todoBucket(d, today);
  const label = dueLabel(d, today);

  const toggle = () => {
    if (d.done) {
      patch(item, { done: false, doneAt: undefined, doneBy: undefined });
      return;
    }
    const next = completeTodo(d, me.id, today);
    put('todo', next, item.id);
    toast(next.done ? 'آفرین! ✅' : `دفعه‌ی بعد: ${relDay(next.date!)}`);
  };

  return (
    <div className={`list-row todo-row ${d.done ? 'done' : ''}`}>
      <Check checked={d.done} onChange={toggle} label={`${d.done ? 'انجام نشده' : 'انجام شد'}: ${d.title}`} />
      <button type="button" className="grow list-edit" onClick={onEdit} aria-label={`ویرایش: ${d.title}`}>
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
        </span>
        <span className="todo-by">
          {d.done && d.doneBy && d.doneAt
            ? `${d.doneBy === me.id ? 'خودم انجامش دادم' : `${nameOf(d.doneBy)} انجامش داد`} · ${timeAgo(d.doneAt)}`
            : `${item.createdBy === me.id ? 'خودم نوشتم' : `${nameOf(item.createdBy)} نوشت`} · ${timeAgo(item.createdAt)}`}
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
  const [editing, setEditing] = useState<Item<'todo'> | 'new' | null>(null);
  useOpenParam((id) => s.items[id]?.kind === 'todo' && setEditing(s.items[id] as Item<'todo'>));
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
          art="check-mark-button"
          title="هیچ کاری نمونده"
          text="کارهای روزانه یا هفتگی رو اینجا بنویسید و بین خودتون تقسیم کنید."
          action={
            <button className="btn" onClick={() => setEditing('new')}>
              اولین کار رو بنویس
            </button>
          }
        />
      ) : (
        <>
          {groups.open.length === 0 && <div className="calm-line todo-all-done">
              <Icon name="cup" size={18} /> همه‌ی کارها انجام شده؛ وقت استراحته
            </div>}
          {groups.open.map((g) => (
            <div key={g.b}>
              <div className={`group-title ${g.b === 'overdue' ? 'todo-late' : ''}`}>
                {BUCKET_LABELS[g.b]}
                <span className="badge todo-count">{fa(g.items.length)}</span>
              </div>
              <div className="list">
                {g.items.map((t) => (
                  <TodoRow key={t.id} item={t} today={today} onEdit={() => setEditing(t)} />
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
                    <TodoRow key={t.id} item={t} today={today} onEdit={() => setEditing(t)} />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      <Fab onClick={() => setEditing('new')} label="کار جدید" />
      {editing && <TodoSheet key={editing === 'new' ? 'new' : editing.id} item={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Screen>
  );
}
