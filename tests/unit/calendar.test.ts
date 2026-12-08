import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayToJalali, jalaliMonthLength, jalaliToDay, toGregorian, toJalali } from '../../shared/jalali.ts';
import { addDays, dayDiff, jalaliMonthRange, nextOccurrence, nextRepeat, tehranDay, weekRange } from '../../shared/time.ts';

const intl = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' });

test('Jalali conversion matches the platform Persian calendar for 1990-2045', () => {
  for (let t = Date.UTC(1990, 0, 1); t < Date.UTC(2045, 0, 1); t += 86_400_000 * 3) {
    const d = new Date(t);
    const parts = Object.fromEntries(intl.formatToParts(d).map((p) => [p.type, p.value]));
    const j = toJalali(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    assert.deepEqual([j.jy, j.jm, j.jd], [Number(parts.year), Number(parts.month), Number(parts.day)], d.toISOString());
    const g = toGregorian(j.jy, j.jm, j.jd);
    assert.deepEqual([g.gy, g.gm, g.gd], [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]);
  }
});

test('known dates', () => {
  assert.deepEqual(dayToJalali('2025-03-21'), { jy: 1404, jm: 1, jd: 1 });
  assert.equal(jalaliToDay(1403, 12, 30), '2025-03-20'); // 1403 is a leap year
  assert.equal(jalaliMonthLength(1403, 12), 30);
  assert.equal(jalaliMonthLength(1404, 12), 29);
});

test('Tehran day boundaries (UTC+3:30)', () => {
  assert.equal(tehranDay(Date.parse('2025-06-01T20:29:00Z')), '2025-06-01');
  assert.equal(tehranDay(Date.parse('2025-06-01T20:31:00Z')), '2025-06-02');
});

test('day arithmetic, weeks start on Saturday', () => {
  assert.equal(addDays('2025-12-31', 1), '2026-01-01');
  assert.equal(dayDiff('2025-01-01', '2025-03-01'), 59);
  assert.deepEqual(weekRange('2025-12-10'), ['2025-12-06', '2025-12-12']); // Wed -> Sat..Fri
  assert.deepEqual(jalaliMonthRange('2025-03-25'), ['2025-03-21', '2025-04-20']);
});

test('yearly occurrences and repeats', () => {
  const nowruz = { jy: 1400, jm: 1, jd: 1, yearly: true };
  assert.equal(nextOccurrence(nowruz, '2025-03-21'), '2025-03-21');
  assert.equal(nextOccurrence(nowruz, '2025-03-22'), '2026-03-21');
  assert.equal(nextOccurrence({ jy: 1404, jm: 1, jd: 1, yearly: false }, '2026-01-01'), null);
  // Esfand 30 falls back to Esfand 29 in a common year.
  assert.equal(nextOccurrence({ jy: 1403, jm: 12, jd: 30, yearly: true }, '2025-06-01'), jalaliToDay(1404, 12, 29));
  assert.equal(nextRepeat('2025-03-21', 'monthly'), '2025-04-21');
  assert.equal(nextRepeat('2025-03-21', 'weekly'), '2025-03-28');
});
