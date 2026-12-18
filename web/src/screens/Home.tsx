import { useEffect, useMemo, useState } from 'react';
import { MOODS } from '../../../shared/schema.ts';
import { JALALI_MONTHS, dayToJalali } from '../../../shared/jalali.ts';
import { defaultRecapMonth, recapSeenKey } from './Recap.tsx';
import './extras.css';
import { tehranDay } from '../../../shared/time.ts';
import { fa, greeting, inDays, jdate, tomanShort } from '../lib/fa.ts';
import { completeTodo, daysTogether, goalSaved, todoBucket, upcomingDates } from '../lib/logic.ts';
import { enablePush, isIOS, isStandalone, pushState, type PushState } from '../lib/push.ts';
import { navigate } from '../lib/router.ts';
import { itemsOf, put, toast, useNest } from '../lib/store.ts';
import { Avatar, Check, Progress, usePeople } from '../ui/components.tsx';
import { HeartButton, HeartCounts } from '../ui/hearts.tsx';
import { Icon } from '../ui/icons.tsx';
import { MoodPicker, useMood } from '../ui/mood.tsx';
import { InviteCard } from './Settings.tsx';

type InstallEvent = Event & { prompt: () => Promise<void> };
let deferredInstall: InstallEvent | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e as InstallEvent;
});

function dismissed(key: string) {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
function dismiss(key: string) {
  try {
    localStorage.setItem(key, '1');
  } catch {
    /* ignore */
  }
}

function SetupCards() {
  const { session } = useNest();
  const [push, setPush] = useState<PushState | null>(null);
  const [, rerender] = useState(0);
  useEffect(() => {
    void pushState().then(setPush);
  }, []);

  const cards = [];
  if (!session!.partner) cards.push(<InviteCard key="invite" />);

  if (!isStandalone() && !dismissed('hide-install')) {
    cards.push(
      <div key="install" className="card setup-card">
        <div className="setup-emoji">📲</div>
        <div className="grow">
          <b>آشیونه ما رو روی گوشیت نصب کن</b>
          {isIOS() ? (
            <p className="muted small">
              توی Safari دکمه‌ی اشتراک‌گذاری <Icon name="share" size={15} /> رو بزن و «Add to Home Screen» رو انتخاب کن. اعلان‌ها روی آیفون فقط بعد از نصب کار می‌کنن.
            </p>
          ) : (
            <p className="muted small">مثل یه برنامه‌ی واقعی با آیکون خودش باز می‌شه.</p>
          )}
          <div className="row gap" style={{ marginTop: 8 }}>
            {!isIOS() && deferredInstall && (
              <button className="btn small" onClick={() => void deferredInstall?.prompt()}>
                نصب
              </button>
            )}
            <button className="btn small ghost" onClick={() => (dismiss('hide-install'), rerender((x) => x + 1))}>
              بعداً
            </button>
          </div>
        </div>
      </div>,
    );
  }

  if (push === 'off' && !dismissed('hide-push')) {
    cards.push(
      <div key="push" className="card setup-card">
        <div className="setup-emoji">🔔</div>
        <div className="grow">
          <b>اعلان‌ها رو روشن کن</b>
          <p className="muted small">تا قلب‌ها و یادداشت‌ها همون لحظه بهت برسن.</p>
          <div className="row gap" style={{ marginTop: 8 }}>
            <button
              className="btn small"
              onClick={async () => {
                try {
                  const s = await enablePush();
                  setPush(s);
                  if (s === 'on') toast('اعلان‌ها روشن شد 🔔');
                } catch {
                  toast('روشن کردن اعلان‌ها نشد');
                }
              }}
            >
              روشن کن
            </button>
            <button className="btn small ghost" onClick={() => (dismiss('hide-push'), rerender((x) => x + 1))}>
              بعداً
            </button>
          </div>
        </div>
      </div>,
    );
  }
  return cards.length ? <div className="stack setup">{cards}</div> : null;
}

/** In the first week of a Shamsi month, offers last month's recap until it has been opened. */
function RecapCard() {
  const today = tehranDay();
  if (dayToJalali(today).jd > 7) return null;
  const { jy, jm } = defaultRecapMonth(today);
  if (dismissed(recapSeenKey(jy, jm))) return null;
  return (
    <button className="card recap-card" onClick={() => navigate(`/recap?m=${jy}-${jm}`)}>
      <span>📖</span>
      <div className="grow">
        <b>خلاصه‌ی {JALALI_MONTHS[jm - 1]} ما آماده‌ست</b>
        <p className="muted small">ببین این ماه چقدر قلب، کار و خاطره داشتیم 💝</p>
      </div>
      <Icon name="next" />
    </button>
  );
}

export function Home() {
  const s = useNest();
  const { me, partner, whoAvatar } = usePeople();
  const today = tehranDay();
  const together = daysTogether(s.session!.nest.startedOn, today);
  const partnerMood = useMood(partner?.id, today);
  const partnerOnline = !!partner && s.online.includes(partner.id);

  const data = useMemo(() => {
    const todos = itemsOf(s.items, 'todo')
      .filter((t) => (t.data.assignee === me.id || t.data.assignee === 'both') && ['overdue', 'today'].includes(todoBucket(t.data, today)))
      .sort((a, b) => (a.data.date ?? '').localeCompare(b.data.date ?? ''));
    const shopping = itemsOf(s.items, 'shopping').filter((i) => !i.data.done);
    const fixes = itemsOf(s.items, 'fix').filter((f) => f.data.status !== 'fixed');
    const goals = itemsOf(s.items, 'goal')
      .filter((g) => !g.data.achievedAt)
      .map((g) => ({ g, saved: goalSaved(s.items, g.id) }))
      .sort((a, b) => b.saved / (b.g.data.target || 1) - a.saved / (a.g.data.target || 1));
    const pinned = itemsOf(s.items, 'note')
      .filter((n) => n.data.pinned)
      .sort((a, b) => b.createdAt - a.createdAt);
    const next = upcomingDates(s.items, today)[0];
    return { todos, shopping, fixes, urgent: fixes.filter((f) => f.data.urgency === 'urgent').length, goal: goals[0], pinned, next };
  }, [s.items, me.id, today]);

  return (
    <div className="home">
      <header className="home-head">
        <div className="grow">
          <p className="muted small">{jdate(today, { weekday: true, year: true })}</p>
          <h1>
            {greeting()}، {me.name}
          </h1>
        </div>
        <button className="icon-btn" onClick={() => navigate('/search')} aria-label="جستجو">
          <Icon name="search" />
        </button>
        <button className="icon-btn" onClick={() => navigate('/settings')} aria-label="تنظیمات">
          <Icon name="settings" />
        </button>
      </header>

      <RecapCard />
      <SetupCards />

      <section className="card couple">
        <div className="couple-avatars">
          <Avatar emoji={me.avatar} size={52} />
          <span className="couple-heart">❤</span>
          <Avatar emoji={partner?.avatar ?? '❔'} size={52} online={partner ? partnerOnline : undefined} />
        </div>
        {together !== null ? (
          <button className="couple-days" onClick={() => navigate('/dates')}>
            <b>{fa(together)}</b> روز با هم
          </button>
        ) : (
          <button className="link" onClick={() => navigate('/settings')}>
            تاریخ شروع آشنایی رو ثبت کن ←
          </button>
        )}

        <div className="home-heart">
          <HeartButton />
          <HeartCounts />
          <button className="link small" onClick={() => navigate('/hearts')}>
            آمار قلب‌ها
          </button>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>حالت امروز چطوره؟</h2>
          <button className="link" onClick={() => navigate('/moods')}>
            تاریخچه
          </button>
        </div>
        <MoodPicker />
        {partner && (
          <p className="partner-mood">
            {partnerMood ? (
              <>
                {partner.name} امروز: <span className="mood-emoji">{MOODS[partnerMood.mood].emoji}</span> <b>{MOODS[partnerMood.mood].label}</b>
              </>
            ) : (
              <span className="muted">{partner.name} هنوز حالش رو ثبت نکرده</span>
            )}
          </p>
        )}
      </section>

      {data.pinned.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>📌 یادداشت‌های سنجاق‌شده</h2>
            <button className="link" onClick={() => navigate('/notes')}>
              همه
            </button>
          </div>
          <div className="pinned-row">
            {data.pinned.slice(0, 6).map((n) => (
              <button key={n.id} className={`pinned-note note-${n.data.color}`} onClick={() => navigate('/notes')}>
                <p>{n.data.text}</p>
                <span>{whoAvatar(n.createdBy)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <h2>کارهای امروزم</h2>
          <button className="link" onClick={() => navigate('/todos')}>
            همه‌ی کارها
          </button>
        </div>
        {data.todos.length === 0 ? (
          <div className="card soft center muted small">امروز کاری نداری ✨</div>
        ) : (
          <div className="list">
            {data.todos.slice(0, 5).map((t) => (
              <div key={t.id} className="list-row">
                <Check
                  checked={false}
                  label={`انجام شد: ${t.data.title}`}
                  onChange={() => {
                    put('todo', completeTodo(t.data, me.id, today), t.id);
                    toast('آفرین! ✅');
                  }}
                />
                <button type="button" className="grow list-edit" onClick={() => navigate(`/todos?open=${t.id}`)}>
                  <div className="title">{t.data.title}</div>
                  <div className="meta">
                    {t.data.blocked && <span className="pill danger">⚠️ گیر کرده</span>}
                    {todoBucket(t.data, today) === 'overdue' && <span className="pill danger">موعدش گذشته</span>}
                    {t.data.assignee === 'both' && <span>💞 هر دو</span>}
                    {t.data.repeat !== 'none' && <Icon name="repeat" size={13} />}
                  </div>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="tiles">
        <button className="tile" onClick={() => navigate('/shopping')}>
          <span className="tile-emoji">🛒</span>
          <b>خرید</b>
          <span className="muted small">{data.shopping.length ? `${fa(data.shopping.length)} قلم مونده` : 'لیست خالیه'}</span>
        </button>
        <button className="tile" onClick={() => navigate('/fixes')}>
          <span className="tile-emoji">🔧</span>
          <b>تعمیرات</b>
          <span className="muted small">
            {data.fixes.length ? `${fa(data.fixes.length)} مورد باز` : 'همه چی سالمه'}
            {data.urgent > 0 && <span className="pill danger tiny"> {fa(data.urgent)} فوری</span>}
          </span>
        </button>
        <button className="tile" onClick={() => navigate('/goals')}>
          <span className="tile-emoji">{data.goal?.g.data.emoji || '🎯'}</span>
          <b className="ellipsis">{data.goal ? data.goal.g.data.title : 'هدف‌ها'}</b>
          {data.goal ? (
            <>
              <Progress value={data.goal.saved / (data.goal.g.data.target || 1)} />
              <span className="muted tiny">
                {tomanShort(data.goal.saved)} از {tomanShort(data.goal.g.data.target)}
              </span>
            </>
          ) : (
            <span className="muted small">یه هدف بزرگ بذاریم</span>
          )}
        </button>
        <button className="tile" onClick={() => navigate('/dates')}>
          <span className="tile-emoji">{data.next?.item.data.emoji ?? '📅'}</span>
          <b className="ellipsis">{data.next ? data.next.item.data.title : 'روزهای خاص'}</b>
          <span className="muted small">{data.next ? inDays(data.next.day) : 'تولد و سالگرد'}</span>
        </button>
      </section>

      <button className="memories-link card" onClick={() => navigate('/memories')}>
        <span>📸</span>
        <div className="grow">
          <b>خاطره‌هامون</b>
          <p className="muted small">{fa(itemsOf(s.items, 'memory').length)} خاطره ثبت شده</p>
        </div>
        <Icon name="next" />
      </button>
    </div>
  );
}
