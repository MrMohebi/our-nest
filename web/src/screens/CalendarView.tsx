import { useEffect, useMemo, useState } from 'react';
import { JALALI_MONTHS, WEEKDAYS_SHORT, dayToJalali, jalaliMonthLength, jalaliToDay } from '../../../shared/jalali.ts';
import { MOODS, type HeartStats, type Item, type MoodKey } from '../../../shared/schema.ts';
import { tehranDay, weekdayIndex } from '../../../shared/time.ts';
import { api } from '../lib/api.ts';
import { fa, faDigits, jdate } from '../lib/fa.ts';
import { completeTodo, todoDue } from '../lib/logic.ts';
import { navigate } from '../lib/router.ts';
import { heartsToday, itemsOf, put, toast, useNest } from '../lib/store.ts';
import { Check, Screen, usePeople } from '../ui/components.tsx';
import { E3D } from '../ui/e3d.tsx';
import { HeartGlyph, Icon } from '../ui/icons.tsx';
import './extras.css';

interface DayInfo {
  todos: Item<'todo'>[];
  dates: Item<'date'>[];
  memories: Item<'memory'>[];
  moods: Record<string, MoodKey>;
}

/** One Shamsi month with everything that falls on each day. */
export function CalendarView() {
  const s = useNest();
  const { me, partner, people, who } = usePeople();
  const today = tehranDay();
  const [view, setView] = useState(() => {
    const j = dayToJalali(today);
    return { jy: j.jy, jm: j.jm };
  });
  const [picked, setPicked] = useState(today);
  const [hearts, setHearts] = useState<Record<string, Record<string, number>>>({});

  const len = jalaliMonthLength(view.jy, view.jm);
  const start = jalaliToDay(view.jy, view.jm, 1);
  const end = jalaliToDay(view.jy, view.jm, len);
  const todayKey = JSON.stringify(heartsToday(s));

  useEffect(() => {
    api<HeartStats>('GET', `/api/hearts?from=${start}&to=${end}`)
      .then((h) => setHearts(Object.fromEntries(h.days.map((d) => [d.day, d.counts]))))
      .catch(() => {});
  }, [start, end, todayKey]);

  const byDay = useMemo(() => {
    const map = new Map<string, DayInfo>();
    const at = (day: string) => {
      let info = map.get(day);
      if (!info) map.set(day, (info = { todos: [], dates: [], memories: [], moods: {} }));
      return info;
    };
    for (const t of itemsOf(s.items, 'todo')) {
      const due = todoDue(t.data);
      if (due && due >= start && due <= end) at(due).todos.push(t);
    }
    for (const d of itemsOf(s.items, 'date')) {
      const day = jalaliToDay(d.data.yearly ? view.jy : d.data.jy, d.data.jm, d.data.jd);
      if (day >= start && day <= end && (d.data.yearly || d.data.jy === view.jy)) at(day).dates.push(d);
    }
    for (const m of itemsOf(s.items, 'memory')) if (m.data.day >= start && m.data.day <= end) at(m.data.day).memories.push(m);
    for (const m of itemsOf(s.items, 'mood')) if (m.data.day >= start && m.data.day <= end) at(m.data.day).moods[m.createdBy] = m.data.mood;
    return map;
  }, [s.items, start, end, view.jy]);

  const move = (delta: number) => {
    let { jy, jm } = view;
    jm += delta;
    if (jm < 1) (jm = 12), (jy -= 1);
    if (jm > 12) (jm = 1), (jy += 1);
    setView({ jy, jm });
    setPicked(jalaliToDay(jy, jm, 1));
  };
  const goToday = () => {
    const j = dayToJalali(today);
    setView({ jy: j.jy, jm: j.jm });
    setPicked(today);
  };

  const first = weekdayIndex(start);
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: len }, (_, i) => i + 1)];
  const info = byDay.get(picked);
  const dayHearts = hearts[picked] ?? {};
  const heartTotal = Object.values(dayHearts).reduce((a, b) => a + b, 0);
  const empty = !info || (!info.todos.length && !info.dates.length && !info.memories.length && !Object.keys(info.moods).length);

  return (
    <Screen title="تقویم ما" subtitle="کارها، روزهای خاص، خاطره‌ها و حال‌وهوا" back="/more">
      <div className="card month">
        <div className="month-head">
          <button className="icon-btn flat" onClick={() => move(-1)} aria-label="ماه قبل">
            <Icon name="back" />
          </button>
          <button className="month-title" onClick={goToday}>
            {JALALI_MONTHS[view.jm - 1]} {faDigits(view.jy)}
          </button>
          <button className="icon-btn flat" onClick={() => move(1)} aria-label="ماه بعد">
            <Icon name="next" />
          </button>
        </div>
        <div className="month-grid">
          {WEEKDAYS_SHORT.map((w, i) => (
            <span key={w} className={`month-wd ${i === 6 ? 'holiday' : ''}`}>
              {w}
            </span>
          ))}
          {cells.map((d, i) => {
            if (d === null) return <span key={`e${i}`} />;
            const day = jalaliToDay(view.jy, view.jm, d);
            const x = byDay.get(day);
            const openTodos = x?.todos.filter((t) => !t.data.done).length ?? 0;
            const cls = ['month-day', day === picked && 'on', day === today && 'today', (first + d - 1) % 7 === 6 && 'holiday'].filter(Boolean).join(' ');
            return (
              <button key={day} className={cls} onClick={() => setPicked(day)} aria-label={jdate(day, { weekday: true })}>
                <span className="month-num">{fa(d)}</span>
                <span className="month-marks">
                  {x?.dates[0] && <span>{x.dates[0].data.emoji}</span>}
                  {!!x?.memories.length && <i className="month-mem" />}
                  {openTodos > 0 && <i className="month-dot">{fa(openTodos)}</i>}
                  {(hearts[day] && Object.keys(hearts[day]).length > 0 && !x?.dates.length && <HeartGlyph size={10} className="month-heart" />) || null}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <section className="section">
        <div className="section-head">
          <h2>{jdate(picked, { weekday: true, year: true })}</h2>
          {picked !== today && (
            <button className="link" onClick={goToday}>
              امروز
            </button>
          )}
        </div>

        {empty && heartTotal === 0 ? (
          <div className="card soft center muted small">این روز چیزی ثبت نشده</div>
        ) : (
          <div className="stack">
            {info?.dates.map((d) => (
              <button key={d.id} className="card day-row" onClick={() => navigate(`/dates?open=${d.id}`)}>
                <span className="day-emoji">{d.data.emoji}</span>
                <b className="grow">{d.data.title}</b>
              </button>
            ))}

            {!!info?.todos.length && (
              <div className="list">
                {info.todos.map((t) => (
                  <div key={t.id} className={`list-row ${t.data.done ? 'done' : ''}`}>
                    <Check
                      checked={t.data.done}
                      label={`${t.data.done ? 'انجام نشده' : 'انجام شد'}: ${t.data.title}`}
                      onChange={() => {
                        if (t.data.done) put('todo', { ...t.data, done: false, doneAt: undefined, doneBy: undefined }, t.id);
                        else {
                          put('todo', completeTodo(t.data, me.id, today), t.id);
                          toast('آفرین! ✅');
                        }
                      }}
                    />
                    <button className="grow list-edit" onClick={() => navigate(`/todos?open=${t.id}`)}>
                      <span className="title">{t.data.title}</span>
                      <span className="meta">موعدش این روزه · {who(t.data.assignee)}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {info?.memories.map((m) => (
              <button key={m.id} className="card day-row" onClick={() => navigate(`/memories?open=${m.id}`)}>
                <span className="day-emoji">
                  <E3D name="camera-with-flash" size={30} />
                </span>
                <span className="grow">
                  <b>{m.data.title || 'خاطره'}</b>
                  {m.data.caption && <span className="muted small ellipsis day-caption">{m.data.caption}</span>}
                </span>
              </button>
            ))}

            {(heartTotal > 0 || (info && Object.keys(info.moods).length > 0)) && (
              <div className="card day-summary">
                {heartTotal > 0 && (
                  <div>
                    <HeartGlyph size={15} className="tone-accent" /> قلب‌ها:{' '}
                    {people.map((p) => (
                      <span key={p.id} className="day-person">
                        {p.avatar} {fa(dayHearts[p.id] ?? 0)}
                      </span>
                    ))}
                  </div>
                )}
                {info && Object.keys(info.moods).length > 0 && (
                  <div>
                    <Icon name="sun" size={15} className="tone-amber" /> حال‌وهوا:{' '}
                    {[me, ...(partner ? [partner] : [])].map((p) =>
                      info.moods[p.id] ? (
                        <span key={p.id} className="day-person">
                          {p.avatar} {MOODS[info.moods[p.id]].emoji} {MOODS[info.moods[p.id]].label}
                        </span>
                      ) : null,
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </Screen>
  );
}
