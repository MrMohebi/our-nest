import { useMemo, useState } from 'react';
import { BUILTIN_CATEGORIES, FIX_PLACES, type Item, type KindData, type Kind } from '../../../shared/schema.ts';
import { jalaliToDay } from '../../../shared/jalali.ts';
import { jdate, relDay, timeAgo, tomanShort } from '../lib/fa.ts';
import { todoDue } from '../lib/logic.ts';
import { navigate } from '../lib/router.ts';
import { buildIndex, search, type Describe } from '../lib/search.ts';
import { useNest } from '../lib/store.ts';
import { Empty, Screen, usePeople } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import './extras.css';

export const SECTIONS: { kind: Kind; emoji: string; label: string; path: string }[] = [
  { kind: 'todo', emoji: '📝', label: 'کارها', path: '/todos' },
  { kind: 'shopping', emoji: '🛒', label: 'خرید', path: '/shopping' },
  { kind: 'note', emoji: '💌', label: 'یادداشت‌ها', path: '/notes' },
  { kind: 'fix', emoji: '🔧', label: 'تعمیرات', path: '/fixes' },
  { kind: 'goal', emoji: '🎯', label: 'هدف‌ها', path: '/goals' },
  { kind: 'date', emoji: '🎂', label: 'روزهای خاص', path: '/dates' },
  { kind: 'memory', emoji: '📸', label: 'خاطره‌ها', path: '/memories' },
];

const FIX_STATUS = { open: 'باز', progress: 'در حال انجام', fixed: 'تعمیرشده' } as const;
const clip = (s: string, n = 70) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export function Search() {
  const { items } = useNest();
  const { who, nameOf } = usePeople();
  const [query, setQuery] = useState('');

  const index = useMemo(() => {
    const categoryName = (id: string) => {
      const own = items[id] ?? items[`builtin-${id}`];
      if (own?.kind === 'category') return (own.data as KindData['category']).name;
      return BUILTIN_CATEGORIES.find((c) => c.id === id)?.name ?? '';
    };
    // Follow-up comments make their to-do findable.
    const notes = new Map<string, string[]>();
    for (const f of Object.values(items))
      if (f.kind === 'followup') {
        const x = f.data as KindData['followup'];
        notes.set(x.todoId, [...(notes.get(x.todoId) ?? []), x.text]);
      }
    const describe: Describe = (item: Item) => {
      const d = item.data as never;
      switch (item.kind) {
        case 'shopping': {
          const s = d as KindData['shopping'];
          return { title: s.title, detail: [categoryName(s.category), s.qty, s.done ? 'خریده شده' : ''].filter(Boolean).join(' · '), extra: [s.note ?? ''] };
        }
        case 'todo': {
          const t = d as KindData['todo'];
          const due = todoDue(t);
          const status = t.canceled ? 'بسته شد' : t.done ? 'انجام‌شده' : t.blocked ? 'گیر کرده' : due ? `موعد: ${relDay(due)}` : 'بدون موعد';
          return { title: t.title, detail: [status, who(t.assignee)].join(' · '), extra: [t.note ?? '', ...(notes.get(item.id) ?? [])] };
        }
        case 'fix': {
          const f = d as KindData['fix'];
          const place = FIX_PLACES.find((p) => p.id === f.place)?.name ?? '';
          return { title: f.title, detail: [place, FIX_STATUS[f.status]].filter(Boolean).join(' · '), extra: [f.note ?? '', f.proName ?? '', f.proPhone ?? ''] };
        }
        case 'goal': {
          const g = d as KindData['goal'];
          return { title: `${g.emoji ?? '🎯'} ${g.title}`, detail: `هدف: ${tomanShort(g.target)} تومان`, extra: [g.note ?? ''] };
        }
        case 'note': {
          const n = d as KindData['note'];
          return { title: clip(n.text.replace(/\s+/g, ' ')), detail: `${nameOf(item.createdBy)} · ${timeAgo(item.createdAt)}`, extra: [n.text] };
        }
        case 'date': {
          const x = d as KindData['date'];
          return { title: `${x.emoji} ${x.title}`, detail: jdate(jalaliToDay(x.jy, x.jm, x.jd), { year: true }) };
        }
        case 'memory': {
          const m = d as KindData['memory'];
          return { title: m.title || clip(m.caption || 'خاطره'), detail: jdate(m.day, { year: true }), extra: [m.caption] };
        }
        default:
          return null;
      }
    };
    return buildIndex(Object.values(items), describe);
  }, [items, who, nameOf]);

  const results = useMemo(() => search(index, query), [index, query]);
  const groups = SECTIONS.map((s) => ({ ...s, hits: results.filter((r) => r.kind === s.kind).slice(0, 20) })).filter((g) => g.hits.length);

  return (
    <Screen title="جستجو" back={true}>
      <div className="search-box">
        <Icon name="search" size={20} />
        <input
          className="input"
          type="search"
          autoFocus
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="خرید، کار، یادداشت، خاطره…"
          aria-label="جستجو"
        />
      </div>

      {!query.trim() ? (
        <Empty emoji="🔍" title="دنبال چی می‌گردی؟" text="همه‌جای آشیونه رو می‌گردم: خرید، کارها، یادداشت‌ها، تعمیرات، هدف‌ها، روزهای خاص و خاطره‌ها." />
      ) : groups.length === 0 ? (
        <Empty emoji="🤷" title="چیزی پیدا نشد" text="یه کلمه‌ی دیگه رو امتحان کن." />
      ) : (
        groups.map((g) => (
          <div key={g.kind}>
            <div className="group-title">
              {g.emoji} {g.label}
            </div>
            <div className="list">
              {g.hits.map((h) => (
                <button key={h.id} type="button" className="list-row search-hit" onClick={() => navigate(`${g.path}?open=${h.id}`)}>
                  <span className="grow">
                    <span className="title">{h.title}</span>
                    {h.detail && <span className="meta">{h.detail}</span>}
                  </span>
                  <Icon name="next" size={18} />
                </button>
              ))}
            </div>
          </div>
        ))
      )}
    </Screen>
  );
}
