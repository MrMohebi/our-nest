import { useEffect, useMemo, useState } from 'react';
import { JALALI_MONTHS, dayToJalali, jalaliToDay } from '../../../shared/jalali.ts';
import { MOODS, type HeartStats } from '../../../shared/schema.ts';
import { tehranDay } from '../../../shared/time.ts';
import { api } from '../lib/api.ts';
import { fa, faDigits, jdate, tomanShort } from '../lib/fa.ts';
import { buildRecap } from '../lib/recap.ts';
import { navigate } from '../lib/router.ts';
import { useNest } from '../lib/store.ts';
import { Photo, Screen, usePeople } from '../ui/components.tsx';
import { E3D } from '../ui/e3d.tsx';
import { Icon } from '../ui/icons.tsx';
import './extras.css';

export const recapSeenKey = (jy: number, jm: number) => `recap-seen-${jy}-${jm}`;

/** During the first week of a month the recap shows last month; otherwise this month so far. */
export function defaultRecapMonth(today = tehranDay()) {
  const j = dayToJalali(today);
  if (j.jd > 7) return { jy: j.jy, jm: j.jm };
  return j.jm === 1 ? { jy: j.jy - 1, jm: 12 } : { jy: j.jy, jm: j.jm - 1 };
}

function parseMonth(param: string | null) {
  const m = param?.match(/^(\d{4})-(\d{1,2})$/);
  if (!m) return null;
  const jm = Number(m[2]);
  return jm >= 1 && jm <= 12 ? { jy: Number(m[1]), jm } : null;
}

export function Recap() {
  const s = useNest();
  const { people } = usePeople();
  const today = tehranDay();
  const now = dayToJalali(today);
  const [view, setView] = useState(() => parseMonth(new URLSearchParams(location.search).get('m')) ?? defaultRecapMonth(today));
  const [heartDays, setHeartDays] = useState<HeartStats['days']>([]);

  const anyDay = jalaliToDay(view.jy, view.jm, 1);
  const recap = useMemo(() => buildRecap(Object.values(s.items), heartDays, anyDay, s.session!.nest.startedOn), [s.items, heartDays, anyDay, s.session]);
  const isCurrent = view.jy === now.jy && view.jm === now.jm;

  useEffect(() => {
    api<HeartStats>('GET', `/api/hearts?from=${recap.start}&to=${recap.end}`)
      .then((h) => setHeartDays(h.days))
      .catch(() => setHeartDays([]));
    try {
      localStorage.setItem(recapSeenKey(view.jy, view.jm), '1');
    } catch {
      /* private mode */
    }
  }, [recap.start, recap.end, view.jy, view.jm]);

  const move = (delta: number) => {
    let { jy, jm } = view;
    jm += delta;
    if (jm < 1) (jm = 12), (jy -= 1);
    if (jm > 12) (jm = 1), (jy += 1);
    setView({ jy, jm });
  };

  const sum = (rec: Record<string, number>) => Object.values(rec).reduce((a, b) => a + b, 0);
  const perPerson = (rec: Record<string, number>, format: (n: number) => string = fa) =>
    people.length > 1 ? (
      <span className="recap-split">
        {people.map((p) => (
          <span key={p.id}>
            {p.avatar} {format(rec[p.id] ?? 0)}
          </span>
        ))}
      </span>
    ) : null;

  const heartsTotal = sum(recap.hearts);
  const photos = recap.memories.flatMap((m) => m.data.photos.slice(0, 1).map((id) => ({ id, memory: m.id }))).slice(0, 6);

  return (
    <Screen title="خلاصه‌ی ماه" back="/more">
      <div className="recap-hero">
        <button className="icon-btn flat" onClick={() => move(-1)} aria-label="ماه قبل">
          <Icon name="back" />
        </button>
        <div className="grow center">
          <span className="recap-kicker">ماه ما</span>
          <h2>
            {JALALI_MONTHS[view.jm - 1]} {faDigits(view.jy)}
          </h2>
          <p>
            {isCurrent ? 'تا امروز' : `${jdate(recap.start, { year: false })} تا ${jdate(recap.end, { year: false })}`}
            {recap.daysTogether !== null && ` · ${fa(recap.daysTogether)} روز با هم`}
          </p>
        </div>
        <button className="icon-btn flat" onClick={() => move(1)} disabled={isCurrent} aria-label="ماه بعد">
          <Icon name="next" />
        </button>
      </div>

      <div className="recap-grid">
        <div className="card recap-tile hearts">
          <span className="recap-emoji"><E3D name="red-heart" size={34} /></span>
          <b>{fa(heartsTotal)}</b>
          <small>قلب</small>
          {perPerson(recap.hearts)}
        </div>
        <div className="card recap-tile">
          <span className="recap-emoji"><E3D name="check-mark-button" size={34} /></span>
          <b>{fa(sum(recap.todosDone))}</b>
          <small>کار انجام شد</small>
          {perPerson(recap.todosDone)}
        </div>
        <div className="card recap-tile">
          <span className="recap-emoji"><E3D name="money-bag" size={34} /></span>
          <b>{tomanShort(recap.savedTotal)}</b>
          <small>تومان پس‌انداز</small>
          {perPerson(recap.saved, tomanShort)}
        </div>
        <div className="card recap-tile">
          <span className="recap-emoji"><E3D name="love-letter" size={34} /></span>
          <b>{fa(sum(recap.notes))}</b>
          <small>یادداشت</small>
          {perPerson(recap.notes)}
        </div>
        <div className="card recap-tile">
          <span className="recap-emoji"><E3D name="hammer-and-wrench" size={34} /></span>
          <b>{fa(recap.fixesDone)}</b>
          <small>{recap.fixesCost ? `تعمیر · ${tomanShort(recap.fixesCost)} تومان` : 'تعمیر'}</small>
        </div>
        <div className="card recap-tile">
          <span className="recap-emoji"><E3D name="camera-with-flash" size={34} /></span>
          <b>{fa(recap.memories.length)}</b>
          <small>خاطره</small>
        </div>
      </div>

      {Object.keys(recap.moods).length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>حال‌وهوای این ماه</h2>
          </div>
          <div className="card stack sm">
            {people.map((p) => {
              const m = recap.moods[p.id];
              if (!m?.top) return null;
              return (
                <div key={p.id} className="row gap">
                  <span className="recap-mood">{MOODS[m.top].emoji}</span>
                  <span className="grow">
                    <b>
                      {p.avatar} {p.name}
                    </b>{' '}
                    بیشتر <b>{MOODS[m.top].label}</b> بود
                  </span>
                  <span className="muted tiny">{fa(m.days)} روز</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {(recap.goalsReached.length > 0 || recap.dates.length > 0) && (
        <section className="section">
          <div className="section-head">
            <h2>لحظه‌های مهم</h2>
          </div>
          <div className="list">
            {recap.goalsReached.map((g) => (
              <div key={g.title} className="list-row">
                <span className="recap-mood">{g.emoji}</span>
                <span className="grow">
                  به هدف <b>«{g.title}»</b> رسیدیم 🎉
                </span>
              </div>
            ))}
            {recap.dates.map((d) => (
              <div key={d.title + d.day} className="list-row">
                <span className="recap-mood">{d.emoji}</span>
                <span className="grow">
                  <b>{d.title}</b>
                </span>
                <span className="muted tiny">{jdate(d.day)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {photos.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>عکس‌های این ماه</h2>
          </div>
          <div className="recap-photos">
            {photos.map((p) => (
              <Photo key={p.id} id={p.id} onClick={() => navigate(`/memories?open=${p.memory}`)} />
            ))}
          </div>
        </section>
      )}

      <p className="recap-closing">
        {heartsTotal > 0
          ? `این ماه ${fa(heartsTotal)} بار به هم گفتیم دوستت دارم`
          : isCurrent
            ? 'هنوز وقت هست؛ یه قلب بفرست'
            : 'ماه بعد بیشتر قلب بفرستیم'}
      </p>
    </Screen>
  );
}
