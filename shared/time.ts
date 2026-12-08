import { dayToJalali, jalaliToDay } from './jalali.ts';

// Every "day" in the app is a calendar day in Tehran time (the Persian calendar's home time zone).
export const TZ = 'Asia/Tehran';

const dayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });

/** Tehran calendar day of a timestamp as 'YYYY-MM-DD' (Gregorian). */
export function tehranDay(ts: number = Date.now()): string {
  return dayFmt.format(ts);
}

/** Hour of day (0-23) in Tehran. */
export function tehranHour(ts: number = Date.now()): number {
  return Number(hourFmt.format(ts));
}

function toUtc(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(day: string, n: number): string {
  return new Date(toUtc(day) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). */
export function dayDiff(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

/** 0 = Saturday ... 6 = Friday (Iranian week). */
export function weekdayIndex(day: string): number {
  return (new Date(toUtc(day)).getUTCDay() + 1) % 7;
}

/** First and last day (inclusive) of the Saturday-first week containing `day`. */
export function weekRange(day: string): [string, string] {
  const start = addDays(day, -weekdayIndex(day));
  return [start, addDays(start, 6)];
}

/** First and last day of the Jalali month containing `day`. */
export function jalaliMonthRange(day: string): [string, string] {
  const j = dayToJalali(day);
  const start = jalaliToDay(j.jy, j.jm, 1);
  const next = j.jm === 12 ? jalaliToDay(j.jy + 1, 1, 1) : jalaliToDay(j.jy, j.jm + 1, 1);
  return [start, addDays(next, -1)];
}

/**
 * Next Gregorian day (>= fromDay) on which a Jalali date falls.
 * Yearly dates repeat on the same Jalali month/day; Esfand 30 falls back to Esfand 29 in common years.
 */
export function nextOccurrence(
  d: { jy: number; jm: number; jd: number; yearly: boolean },
  fromDay: string,
): string | null {
  if (!d.yearly) {
    const day = jalaliToDay(d.jy, d.jm, d.jd);
    return day >= fromDay ? day : null;
  }
  const { jy } = dayToJalali(fromDay);
  for (const y of [jy, jy + 1]) {
    const day = jalaliToDay(y, d.jm, d.jd);
    if (day >= fromDay) return day;
  }
  return null;
}

/** Next occurrence of a repeating to-do after `day`. */
export function nextRepeat(day: string, repeat: 'daily' | 'weekly' | 'monthly'): string {
  if (repeat === 'daily') return addDays(day, 1);
  if (repeat === 'weekly') return addDays(day, 7);
  const j = dayToJalali(day);
  return j.jm === 12 ? jalaliToDay(j.jy + 1, 1, j.jd) : jalaliToDay(j.jy, j.jm + 1, j.jd);
}
