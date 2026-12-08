import { JALALI_MONTHS, WEEKDAYS, dayToJalali } from '../../../shared/jalali.ts';
import { TZ, addDays, dayDiff, tehranDay, weekdayIndex } from '../../../shared/time.ts';

const num = new Intl.NumberFormat('fa-IR');
const dec = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 });
const clockFmt = new Intl.DateTimeFormat('fa-IR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Number with Persian digits and thousands separators. */
export const fa = (n: number) => num.format(n);

/** Replaces Latin digits in a string with Persian ones. */
export const faDigits = (s: string | number) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

/** Persian/Arabic digits -> Latin, and drops separators. */
export function latinDigits(s: string): string {
  return s
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660));
}

export function parseAmount(s: string): number | undefined {
  const digits = latinDigits(s).replace(/[^\d]/g, '');
  return digits ? Number(digits) : undefined;
}

export const toman = (n: number) => `${fa(n)} تومان`;

/** Short money: ۱٫۲ میلیون */
export function tomanShort(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${dec.format(n / 1e9)} میلیارد`;
  if (abs >= 1e6) return `${dec.format(n / 1e6)} میلیون`;
  if (abs >= 1e3) return `${dec.format(n / 1e3)} هزار`;
  return fa(n);
}

/** '2025-12-08' -> '۱۷ آذر ۱۴۰۴' */
export function jdate(day: string, opts: { year?: boolean; weekday?: boolean } = {}): string {
  const j = dayToJalali(day);
  const showYear = opts.year ?? j.jy !== dayToJalali(tehranDay()).jy;
  const base = `${fa(j.jd)} ${JALALI_MONTHS[j.jm - 1]}${showYear ? ` ${faDigits(j.jy)}` : ''}`;
  return opts.weekday ? `${WEEKDAYS[weekdayIndex(day)]} ${base}` : base;
}

export function jmonth(day: string): string {
  const j = dayToJalali(day);
  return `${JALALI_MONTHS[j.jm - 1]} ${faDigits(j.jy)}`;
}

/** امروز / فردا / دیروز / weekday this week / date */
export function relDay(day: string): string {
  const today = tehranDay();
  const diff = dayDiff(today, day);
  if (diff === 0) return 'امروز';
  if (diff === 1) return 'فردا';
  if (diff === 2) return 'پس‌فردا';
  if (diff === -1) return 'دیروز';
  if (diff > 2 && diff < 7) return WEEKDAYS[weekdayIndex(day)];
  return jdate(day);
}

/** «۳ روز دیگه» / «امروز» */
export function inDays(day: string): string {
  const diff = dayDiff(tehranDay(), day);
  if (diff === 0) return 'امروز';
  if (diff === 1) return 'فردا';
  if (diff > 0) return `${fa(diff)} روز دیگه`;
  return `${fa(-diff)} روز پیش`;
}

export const clock = (ts: number) => clockFmt.format(ts);

export function timeAgo(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'همین الان';
  if (s < 3600) return `${fa(Math.floor(s / 60))} دقیقه پیش`;
  const today = tehranDay();
  const day = tehranDay(ts);
  if (day === today) return `${fa(Math.floor(s / 3600))} ساعت پیش`;
  if (day === addDays(today, -1)) return `دیروز ${clock(ts)}`;
  return jdate(day);
}

export function greeting(): string {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(Date.now()));
  if (h < 5) return 'شب بخیر';
  if (h < 12) return 'صبح بخیر';
  if (h < 16) return 'ظهر بخیر';
  if (h < 20) return 'عصر بخیر';
  return 'شب بخیر';
}

/** Tehran wall-clock 'YYYY-MM-DD' + 'HH:MM' -> timestamp (Iran is UTC+3:30, no DST). */
export function tehranTime(day: string, hm: string): number {
  return Date.parse(`${day}T${hm}:00+03:30`);
}

/** Timestamp -> Tehran 'HH:MM' with Latin digits (for <input type=time>). */
export function tehranHM(ts: number): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ts);
}
