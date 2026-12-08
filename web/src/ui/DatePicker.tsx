import { useState } from 'react';
import { JALALI_MONTHS, WEEKDAYS_SHORT, dayToJalali, jalaliMonthLength, jalaliToDay } from '../../../shared/jalali.ts';
import { tehranDay, weekdayIndex } from '../../../shared/time.ts';
import { fa, faDigits, jdate } from '../lib/fa.ts';
import { Sheet } from './components.tsx';
import { Icon } from './icons.tsx';

/** A Shamsi month calendar (Saturday-first). Values are Gregorian 'YYYY-MM-DD'. */
export function Calendar({ value, onPick, minYear = 1330 }: { value?: string; onPick: (day: string) => void; minYear?: number }) {
  const today = tehranDay();
  const start = dayToJalali(value ?? today);
  const [view, setView] = useState({ jy: start.jy, jm: start.jm });
  const thisYear = dayToJalali(today).jy;
  const first = weekdayIndex(jalaliToDay(view.jy, view.jm, 1));
  const len = jalaliMonthLength(view.jy, view.jm);
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: len }, (_, i) => i + 1)];

  const move = (delta: number) => {
    let { jy, jm } = view;
    jm += delta;
    if (jm < 1) (jm = 12), (jy -= 1);
    if (jm > 12) (jm = 1), (jy += 1);
    setView({ jy, jm });
  };

  return (
    <div className="calendar">
      <div className="cal-head">
        <button type="button" className="icon-btn" onClick={() => move(-1)} aria-label="ماه قبل">
          <Icon name="back" />
        </button>
        <select value={view.jm} onChange={(e) => setView({ ...view, jm: Number(e.target.value) })}>
          {JALALI_MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <select value={view.jy} onChange={(e) => setView({ ...view, jy: Number(e.target.value) })}>
          {Array.from({ length: thisYear + 6 - minYear }, (_, i) => thisYear + 5 - i).map((y) => (
            <option key={y} value={y}>
              {faDigits(y)}
            </option>
          ))}
        </select>
        <button type="button" className="icon-btn" onClick={() => move(1)} aria-label="ماه بعد">
          <Icon name="next" />
        </button>
      </div>
      <div className="cal-grid">
        {WEEKDAYS_SHORT.map((w, i) => (
          <span key={w} className={`cal-wd ${i === 6 ? 'holiday' : ''}`}>
            {w}
          </span>
        ))}
        {cells.map((d, i) => {
          if (d === null) return <span key={`e${i}`} />;
          const day = jalaliToDay(view.jy, view.jm, d);
          const cls = ['cal-day', day === value && 'on', day === today && 'today', (first + d - 1) % 7 === 6 && 'holiday'].filter(Boolean).join(' ');
          return (
            <button type="button" key={day} className={cls} onClick={() => onPick(day)}>
              {fa(d)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A button showing the picked Shamsi date that opens a calendar sheet. */
export function DateField({ value, onChange, placeholder = 'انتخاب تاریخ', clearable, minYear }: { value?: string; onChange: (day: string | undefined) => void; placeholder?: string; clearable?: boolean; minYear?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="input date-input" onClick={() => setOpen(true)}>
        <Icon name="calendar" size={18} />
        <span className={value ? '' : 'placeholder'}>{value ? jdate(value, { weekday: true, year: true }) : placeholder}</span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="انتخاب تاریخ">
        <Calendar
          value={value}
          minYear={minYear}
          onPick={(d) => {
            onChange(d);
            setOpen(false);
          }}
        />
        <div className="row gap">
          <button type="button" className="btn ghost grow" onClick={() => (onChange(tehranDay()), setOpen(false))}>
            امروز
          </button>
          {clearable && value && (
            <button type="button" className="btn ghost grow" onClick={() => (onChange(undefined), setOpen(false))}>
              بدون تاریخ
            </button>
          )}
        </div>
      </Sheet>
    </>
  );
}
