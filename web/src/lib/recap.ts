import { dayToJalali, jalaliToDay } from '../../../shared/jalali.ts';
import type { HeartDay, Item, KindData, MoodKey } from '../../../shared/schema.ts';
import { dayDiff, jalaliMonthRange, tehranDay } from '../../../shared/time.ts';

export interface Recap {
  start: string;
  end: string;
  hearts: Record<string, number>;
  todosDone: Record<string, number>;
  saved: Record<string, number>;
  savedTotal: number;
  goalsReached: { title: string; emoji: string }[];
  fixesDone: number;
  fixesCost: number;
  notes: Record<string, number>;
  memories: Item<'memory'>[];
  /** Each person's most common mood and how many days they logged one. */
  moods: Record<string, { top?: MoodKey; days: number }>;
  dates: { title: string; emoji: string; day: string }[];
  /** Days together on the month's last day (or today, for the current month). */
  daysTogether: number | null;
}

const add = (rec: Record<string, number>, key: string | undefined, n = 1) => {
  if (key) rec[key] = (rec[key] ?? 0) + n;
};

/** The month's start and end, given any day inside it ('YYYY-MM-DD', Gregorian). */
export const monthOf = (day: string) => jalaliMonthRange(day);

export function buildRecap(items: Item[], heartDays: HeartDay[], anyDayInMonth: string, startedOn: string | null): Recap {
  const [start, end] = monthOf(anyDayInMonth);
  const inMonth = (day: string) => day >= start && day <= end;
  const tsInMonth = (ts: number | undefined) => ts !== undefined && inMonth(tehranDay(ts));
  const of = <K extends Item['kind']>(kind: K) => items.filter((i): i is Item<K> => i.kind === kind && !i.deleted);

  const hearts: Record<string, number> = {};
  for (const d of heartDays) if (inMonth(d.day)) for (const [who, n] of Object.entries(d.counts)) add(hearts, who, n);

  const todosDone: Record<string, number> = {};
  for (const t of of('todo')) if (!t.data.canceled && tsInMonth(t.data.doneAt)) add(todosDone, t.data.doneBy);

  const saved: Record<string, number> = {};
  let savedTotal = 0;
  for (const c of of('contribution'))
    if (tsInMonth(c.createdAt)) {
      add(saved, c.createdBy, c.data.amount);
      savedTotal += c.data.amount;
    }

  const goalsReached = of('goal')
    .filter((g) => tsInMonth(g.data.achievedAt))
    .map((g) => ({ title: g.data.title, emoji: g.data.emoji || '🎯' }));

  const fixed = of('fix').filter((f) => f.data.status === 'fixed' && tsInMonth(f.data.fixedAt));

  const notes: Record<string, number> = {};
  for (const n of of('note')) if (tsInMonth(n.createdAt)) add(notes, n.createdBy);

  const memories = of('memory')
    .filter((m) => inMonth(m.data.day))
    .sort((a, b) => a.data.day.localeCompare(b.data.day));

  const tally: Record<string, Record<string, number>> = {};
  for (const m of of('mood')) if (inMonth(m.data.day)) add((tally[m.createdBy] ??= {}), m.data.mood);
  const moods: Recap['moods'] = {};
  for (const [who, counts] of Object.entries(tally)) {
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] as MoodKey | undefined;
    moods[who] = { top, days: Object.values(counts).reduce((s, n) => s + n, 0) };
  }

  const monthJy = dayToJalali(start).jy;
  const dates = of('date')
    .map((d) => {
      const data = d.data as KindData['date'];
      return { title: data.title, emoji: data.emoji, day: jalaliToDay(data.yearly ? monthJy : data.jy, data.jm, data.jd) };
    })
    .filter((d) => inMonth(d.day))
    .sort((a, b) => a.day.localeCompare(b.day));

  const today = tehranDay();
  const last = end < today ? end : today;
  const together = startedOn ? dayDiff(startedOn, last) : null;

  return {
    start,
    end,
    hearts,
    todosDone,
    saved,
    savedTotal,
    goalsReached,
    fixesDone: fixed.length,
    fixesCost: fixed.reduce((s, f) => s + (f.data.realCost ?? 0), 0),
    notes,
    memories,
    moods,
    dates,
    daysTogether: together !== null && together >= 0 ? together : null,
  };
}
