import type { FollowupType, Item, KindData } from '../../../shared/schema.ts';
import { addDays, dayDiff, nextOccurrence, nextRepeat, weekRange } from '../../../shared/time.ts';
import { dayToJalali } from '../../../shared/jalali.ts';
import { itemsOf, put } from './store.ts';
import { tehranHM, tehranTime } from './fa.ts';

export type Bucket = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'someday' | 'done';

export const BUCKET_LABELS: Record<Bucket, string> = {
  overdue: 'موعدش گذشته',
  today: 'امروز',
  tomorrow: 'فردا',
  week: 'همین هفته',
  later: 'بعداً',
  someday: 'بدون موعد',
  done: 'انجام‌شده',
};

/** Which group a to-do belongs in, by its due date. (Older range to-dos count as "today" while running.) */
export function todoBucket(d: KindData['todo'], today: string): Bucket {
  if (d.done) return 'done';
  if (d.scope === 'someday' || !d.date) return 'someday';
  const end = d.scope === 'range' ? (d.endDate ?? d.date) : d.date;
  if (end < today) return 'overdue';
  if (d.date <= today) return 'today';
  if (d.date === addDays(today, 1)) return 'tomorrow';
  if (d.date <= weekRange(today)[1]) return 'week';
  return 'later';
}

/**
 * Ticking a to-do. One-off tasks become done; repeating tasks move to their next
 * date after today (keeping the reminder's time of day) and count the completion.
 */
export function completeTodo(d: KindData['todo'], me: string, today: string): KindData['todo'] {
  if (d.repeat === 'none' || !d.date) return { ...d, done: true, doneAt: Date.now(), doneBy: me, blocked: undefined, canceled: undefined };
  let next = nextRepeat(d.date, d.repeat);
  while (next <= today) next = nextRepeat(next, d.repeat);
  const shift = dayDiff(d.date, next);
  return {
    ...d,
    date: next,
    endDate: d.endDate ? addDays(d.endDate, shift) : undefined,
    remindAt: d.remindAt ? tehranTime(next, tehranHM(d.remindAt)) : undefined,
    doneCount: (d.doneCount ?? 0) + 1,
    doneAt: Date.now(),
    doneBy: me,
    blocked: undefined,
  };
}

/** Un-ticking a to-do (or reopening a closed one). */
export function reopenTodo(d: KindData['todo']): KindData['todo'] {
  return { ...d, done: false, doneAt: undefined, doneBy: undefined, canceled: undefined };
}

/** A to-do's follow-ups, oldest first. */
export function followupsOf(items: Record<string, Item>, todoId: string): Item<'followup'>[] {
  return itemsOf(items, 'followup')
    .filter((f) => f.data.todoId === todoId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

/** The reason of an unresolved blocker: the newest "blocked" follow-up. */
export function blockerOf(followups: Item<'followup'>[]): Item<'followup'> | undefined {
  return followups.findLast((f) => f.data.type === 'blocked');
}

/** Which follow-up actions make sense for a to-do in its current state. */
export function followupActions(d: KindData['todo']): FollowupType[] {
  if (d.done) return ['reopened'];
  return [d.blocked ? 'unblocked' : 'blocked', 'done', 'canceled'];
}

/**
 * Adds a follow-up and applies what it means to the to-do: a blocker marks it blocked,
 * "done" completes it (a repeating one moves to its next date), "canceled" closes it
 * without doing it, "reopened" opens it again. The to-do is written first, so the
 * follow-up's notification (which carries the comment) is the one that stays on the phone.
 */
export function addFollowup(todo: Item<'todo'>, type: FollowupType, text: string, me: string, today: string) {
  const d = todo.data;
  const next: Record<FollowupType, KindData['todo'] | null> = {
    note: null,
    blocked: { ...d, blocked: true },
    unblocked: { ...d, blocked: undefined },
    done: completeTodo(d, me, today),
    canceled: { ...d, done: true, canceled: true, blocked: undefined, doneAt: Date.now(), doneBy: me },
    reopened: reopenTodo(d),
  };
  const updated = next[type];
  if (updated) put('todo', updated, todo.id);
  put('followup', { todoId: todo.id, type, text: text.trim() });
  return updated ?? d;
}

export function goalSaved(items: Record<string, Item>, goalId: string): number {
  return itemsOf(items, 'contribution')
    .filter((c) => c.data.goalId === goalId)
    .reduce((s, c) => s + c.data.amount, 0);
}

export interface Upcoming {
  item: Item<'date'>;
  day: string;
  diff: number;
  /** Years since the original date on this occurrence (anniversaries, birthdays). */
  years: number;
}

export function upcomingDates(items: Record<string, Item>, today: string): Upcoming[] {
  const out: Upcoming[] = [];
  for (const item of itemsOf(items, 'date')) {
    const day = nextOccurrence(item.data, today);
    if (!day) continue;
    out.push({ item, day, diff: dayDiff(today, day), years: dayToJalali(day).jy - item.data.jy });
  }
  return out.sort((a, b) => a.diff - b.diff);
}

export function daysTogether(startedOn: string | null | undefined, today: string): number | null {
  if (!startedOn) return null;
  const d = dayDiff(startedOn, today);
  return d >= 0 ? d : null;
}

/** A to-do's due date: `date` for single-day to-dos, `endDate` for older ranges, none for 'someday'. */
export function todoDue(d: KindData['todo']): string | undefined {
  if (d.scope === 'someday') return undefined;
  return d.scope === 'range' ? (d.endDate ?? d.date) : d.date;
}

export const moodId = (userId: string, day: string) => `mood-${userId}-${day}`;
