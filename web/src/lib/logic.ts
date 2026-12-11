import type { Item, KindData } from '../../../shared/schema.ts';
import { addDays, dayDiff, nextOccurrence, nextRepeat, weekRange } from '../../../shared/time.ts';
import { dayToJalali } from '../../../shared/jalali.ts';
import { itemsOf } from './store.ts';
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
  if (d.repeat === 'none' || !d.date) return { ...d, done: true, doneAt: Date.now(), doneBy: me };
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
  };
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
