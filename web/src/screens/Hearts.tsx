import { useEffect, useState } from 'react';
import type { HeartStats } from '../../../shared/schema.ts';
import { api } from '../lib/api.ts';
import { fa, jdate, relDay } from '../lib/fa.ts';
import { heartsToday, useNest } from '../lib/store.ts';
import { Avatar, Screen, Section, Segmented, usePeople } from '../ui/components.tsx';
import { HeartButton, HeartCounts } from '../ui/hearts.tsx';
import { E3D } from '../ui/e3d.tsx';
import { WEEKDAYS_SHORT } from '../../../shared/jalali.ts';
import { weekdayIndex } from '../../../shared/time.ts';

function HeartChart({ stats }: { stats: HeartStats }) {
  const { me, partner } = usePeople();
  const [picked, setPicked] = useState<string | null>(null);
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const max = Math.max(1, ...stats.days.flatMap((d) => Object.values(d.counts)));
  const sel = stats.days.find((d) => d.day === picked) ?? stats.days.at(-1)!;
  const series = [
    { id: me.id, name: 'من', cls: 'me' },
    ...(partner ? [{ id: partner.id, name: partner.name, cls: 'partner' }] : []),
  ];

  return (
    <div className="card">
      <div className="row between">
        <div className="chart-legend">
          {series.map((s) => (
            <span key={s.id}>
              <i className={`swatch ${s.cls}`} />
              {s.name}
            </span>
          ))}
        </div>
        <Segmented small value={view} onChange={setView} options={[{ value: 'chart', label: 'نمودار' }, { value: 'table', label: 'جدول' }]} />
      </div>

      {view === 'chart' ? (
        <>
          <div className="chart" role="img" aria-label="قلب‌های ۱۴ روز اخیر">
            {stats.days.map((d) => (
              <button key={d.day} className={`chart-col ${d.day === sel.day ? 'on' : ''}`} onClick={() => setPicked(d.day)} aria-label={jdate(d.day)}>
                <div className="bars">
                  {series.map((s) => (
                    <i key={s.id} className={s.cls} style={{ height: `${((d.counts[s.id] ?? 0) / max) * 100}%` }} />
                  ))}
                </div>
                <span className="chart-x">{WEEKDAYS_SHORT[weekdayIndex(d.day)]}</span>
              </button>
            ))}
          </div>
          <div className="chart-readout">
            <b>{relDay(sel.day)}</b>
            {series.map((s) => (
              <span key={s.id}>
                <i className={`swatch ${s.cls}`} />
                {s.name}: {fa(sel.counts[s.id] ?? 0)}
              </span>
            ))}
          </div>
        </>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>روز</th>
              {series.map((s) => (
                <th key={s.id}>{s.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...stats.days].reverse().map((d) => (
              <tr key={d.day}>
                <td>{relDay(d.day)}</td>
                {series.map((s) => (
                  <td key={s.id}>{fa(d.counts[s.id] ?? 0)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function Hearts() {
  const s = useNest();
  const { me, partner } = usePeople();
  const [stats, setStats] = useState<HeartStats | null>(null);
  const today = heartsToday(s);
  const key = JSON.stringify(today);

  useEffect(() => {
    const t = setTimeout(() => {
      api<HeartStats>('GET', '/api/hearts?days=14').then(setStats).catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [key]);

  return (
    <Screen title="قلب‌ها" subtitle="هر وقت دلت تنگ شد، یه قلب بفرست" back="/more">
      <div className="hearts-hero">
        <E3D name="sparkling-heart" size={96} />
        <HeartButton size={84} />
        <HeartCounts />
      </div>

      {stats && (
        <>
          <div className="list stat-list">
            <div className="list-row">
              <span className="stat-ico">
                <E3D name="fire" size={30} />
              </span>
              <span className="grow">روزهای پشت سر هم که قلب فرستادیم</span>
              <b>{fa(stats.streak)}</b>
            </div>
            <div className="list-row">
              <span className="stat-ico">
                <Avatar emoji={me.avatar} photo={me.photo} size={30} />
              </span>
              <span className="grow">کل قلب‌های من</span>
              <b>{fa(stats.total[me.id] ?? 0)}</b>
            </div>
            {partner && (
              <div className="list-row">
                <span className="stat-ico">
                  <Avatar emoji={partner.avatar} photo={partner.photo} size={30} />
                </span>
                <span className="grow">کل قلب‌های {partner.name}</span>
                <b>{fa(stats.total[partner.id] ?? 0)}</b>
              </div>
            )}
          </div>
          <Section title="دو هفته‌ی اخیر">
            <HeartChart stats={stats} />
          </Section>
        </>
      )}
    </Screen>
  );
}
