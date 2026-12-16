import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { MOODS } from '../../../shared/schema.ts';
import { JALALI_MONTHS, dayToJalali } from '../../../shared/jalali.ts';
import { defaultRecapMonth, recapSeenKey } from './Recap.tsx';
import './extras.css';
import { tehranDay } from '../../../shared/time.ts';
import { fa, greeting, inDays, jdate, tomanShort } from '../lib/fa.ts';
import { completeTodo, daysTogether, goalSaved, todoBucket, upcomingDates } from '../lib/logic.ts';
import { enablePush, isIOS, isStandalone, pushState, type PushState } from '../lib/push.ts';
import { navigate } from '../lib/router.ts';
import { api, errorText } from '../lib/api.ts';
import { photoUrl } from '../lib/image.ts';
import { heartsToday, itemsOf, put, setSession, toast, useNest } from '../lib/store.ts';
import type { Session } from '../../../shared/schema.ts';
import { Avatar, Check, Progress, usePeople, usePhotoUpload } from '../ui/components.tsx';
import { E3D, MOOD_ART, type Art } from '../ui/e3d.tsx';
import { HeartTile } from '../ui/hearts.tsx';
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

function Notice({ art, title, children, actions }: { art: Art; title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="card notice">
      <E3D name={art} size={44} />
      <div className="grow">
        <b>{title}</b>
        <p className="muted small">{children}</p>
        <div className="row gap notice-actions">{actions}</div>
      </div>
    </div>
  );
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
      <Notice
        key="install"
        art="mobile-phone"
        title="آشیونه ما رو روی گوشیت نصب کن"
        actions={
          <>
            {!isIOS() && deferredInstall && (
              <button className="btn small" onClick={() => void deferredInstall?.prompt()}>
                نصب
              </button>
            )}
            <button className="btn small ghost" onClick={() => (dismiss('hide-install'), rerender((x) => x + 1))}>
              بعداً
            </button>
          </>
        }
      >
        {isIOS() ? (
          <>
            توی Safari دکمه‌ی اشتراک‌گذاری <Icon name="share" size={15} /> رو بزن و «Add to Home Screen» رو انتخاب کن. اعلان‌ها روی آیفون فقط بعد از نصب کار می‌کنن.
          </>
        ) : (
          'مثل یه برنامه‌ی واقعی با آیکون خودش باز می‌شه.'
        )}
      </Notice>,
    );
  }

  if (push === 'off' && !dismissed('hide-push')) {
    cards.push(
      <Notice
        key="push"
        art="bell"
        title="اعلان‌ها رو روشن کن"
        actions={
          <>
            <button
              className="btn small"
              onClick={async () => {
                try {
                  const s = await enablePush();
                  setPush(s);
                  if (s === 'on') toast('اعلان‌ها روشن شد');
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
          </>
        }
      >
        تا قلب‌ها و نامه‌ها همون لحظه بهت برسن.
      </Notice>,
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
    <button className="card notice recap-card" onClick={() => navigate(`/recap?m=${jy}-${jm}`)}>
      <E3D name="open-book" size={44} />
      <div className="grow">
        <b>خلاصه‌ی {JALALI_MONTHS[jm - 1]} ما آماده‌ست</b>
        <p className="muted small">ببین این ماه چقدر قلب، کار و خاطره داشتیم</p>
      </div>
      <Icon name="next" />
    </button>
  );
}

/** Our card: the couple's photo with the days together on it. */
function CoupleCard() {
  const s = useNest();
  const { me, partner } = usePeople();
  const nest = s.session!.nest;
  const today = tehranDay();
  const together = daysTogether(nest.startedOn, today);
  const counts = heartsToday(s);
  const partnerOnline = !!partner && s.online.includes(partner.id);
  const { input, busy, pick } = usePhotoUpload(async ([id]) => {
    try {
      setSession(await api<Session>('PATCH', '/api/nest', { cover: id }));
      toast('عکس‌مون عوض شد');
    } catch (err) {
      toast(errorText(err));
    }
  });
  const hearts = (counts[me.id] ?? 0) + (partner ? (counts[partner.id] ?? 0) : 0);

  return (
    <section className={`couple-card ${nest.cover ? 'has-photo' : ''}`} style={nest.cover ? { backgroundImage: `url(${photoUrl(nest.cover)})` } : undefined}>
      {input}
      <div className="cc-top">
        <span className="cc-names">
          {me.name} <span className="cc-heart">♡</span> {partner?.name ?? '…'}
        </span>
        <button className="cc-photo" onClick={pick} disabled={busy > 0} aria-label={nest.cover ? 'عوض کردن عکس دونفره' : 'گذاشتن عکس دونفره'}>
          <Icon name="camera" size={18} />
          {!nest.cover && <span>{busy ? 'در حال آپلود…' : 'عکس دونفره‌مون'}</span>}
        </button>
      </div>
      {!nest.cover && <E3D name="sparkling-heart" size={92} className="cc-art" />}
      <div className="cc-bottom">
        {together !== null ? (
          <button className="cc-days" onClick={() => navigate('/dates')}>
            <b>{fa(together)}</b>
            <span>روز با هم</span>
          </button>
        ) : (
          <button className="cc-days cc-days-empty" onClick={() => navigate('/settings')}>
            <span>از کی با همید؟ تاریخش رو ثبت کن</span>
            <Icon name="next" size={16} />
          </button>
        )}
        <div className="cc-sub">
          <span>
            {nest.startedOn ? `از ${jdate(nest.startedOn, { year: true })}` : 'آشیونه‌ی ما'}
            {hearts > 0 && ` · امروز ${fa(hearts)} قلب`}
          </span>
          <span className="couple-avatars">
            <Avatar emoji={me.avatar} photo={me.photo} size={34} />
            <Avatar emoji={partner?.avatar ?? '❔'} photo={partner?.photo} size={34} online={partner ? partnerOnline : undefined} />
          </span>
        </div>
      </div>
    </section>
  );
}

function Widget({ art, title, sub, onClick, children, tone }: { art: Art; title: ReactNode; sub?: ReactNode; onClick: () => void; children?: ReactNode; tone?: string }) {
  return (
    <button className={`widget ${tone ?? ''}`} onClick={onClick}>
      <E3D name={art} size={40} />
      <span className="widget-text">
        <b className="ellipsis">{title}</b>
        {sub && <small>{sub}</small>}
        {children}
      </span>
    </button>
  );
}

export function Home() {
  const s = useNest();
  const { me, partner } = usePeople();
  const today = tehranDay();
  const partnerMood = useMood(partner?.id, today);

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
    const notes = itemsOf(s.items, 'note');
    const pinned = notes.filter((n) => n.data.pinned).sort((a, b) => b.createdAt - a.createdAt);
    const unseen = notes.filter((n) => n.createdBy !== me.id && !n.data.seenAt).length;
    const next = upcomingDates(s.items, today)[0];
    const memories = itemsOf(s.items, 'memory').length;
    return { todos, shopping, fixes, urgent: fixes.filter((f) => f.data.urgency === 'urgent').length, goal: goals[0], pinned, unseen, next, memories };
  }, [s.items, me.id, today]);

  return (
    <div className="home">
      <header className="home-head">
        <button className="home-me" onClick={() => navigate('/settings')} aria-label="تنظیمات">
          <Avatar emoji={me.avatar} photo={me.photo} size={44} />
        </button>
        <div className="grow">
          <p className="home-date">{jdate(today, { weekday: true })}</p>
          <h1>
            {greeting()}، {me.name}
          </h1>
        </div>
        <button className="icon-btn" onClick={() => navigate('/search')} aria-label="جستجو">
          <Icon name="search" />
        </button>
      </header>

      <CoupleCard />

      <div className="qa">
        <HeartTile />
        <button className="qa-tile" onClick={() => navigate('/moods')}>
          <E3D name={partnerMood ? MOOD_ART[partnerMood.mood] : 'glowing-star'} size={46} />
          {partner ? (
            partnerMood ? (
              <>
                <small>{partner.name} امروز:</small>
                <b>{MOODS[partnerMood.mood].label}</b>
              </>
            ) : (
              <>
                <small>{partner.name}</small>
                <b>هنوز نگفته</b>
              </>
            )
          ) : (
            <b>حال‌وهوا</b>
          )}
        </button>
        <button className="qa-tile" onClick={() => navigate('/notes')}>
          <E3D name="love-letter" size={46} />
          <b>{data.unseen ? 'نامه‌ی تازه' : 'نامه بنویس'}</b>
          <small>{data.unseen ? `${fa(data.unseen)} تا نخونده` : `برای ${partner?.name ?? 'همسرت'}`}</small>
        </button>
      </div>

      <div className="after-card">
        <RecapCard />
        <SetupCards />
      </div>

      <section className="section">
        <div className="section-head">
          <h2>حال تو امروز؟</h2>
          <button className="link" onClick={() => navigate('/moods')}>
            تاریخچه
          </button>
        </div>
        <MoodPicker />
      </section>

      {data.pinned.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>نامه‌های سنجاق‌شده</h2>
            <button className="link" onClick={() => navigate('/notes')}>
              همه
            </button>
          </div>
          <div className="pinned-row">
            {data.pinned.slice(0, 6).map((n) => (
              <button key={n.id} className={`pinned-note note-${n.data.color}`} onClick={() => navigate(`/notes?open=${n.id}`)}>
                <p>{n.data.text}</p>
                <span className="pinned-by">{n.createdBy === me.id ? 'از من' : `از ${partner?.name ?? 'همسرم'}`}</span>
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
          <div className="calm-line">
            <E3D name="check-mark-button" size={28} /> امروز کاری نداری
          </div>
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
                <div className="grow">
                  <div className="title">{t.data.title}</div>
                  <div className="meta">
                    {todoBucket(t.data, today) === 'overdue' && <span className="pill danger">موعدش گذشته</span>}
                    {t.data.assignee === 'both' && <span>💞 هر دو</span>}
                    {t.data.repeat !== 'none' && <Icon name="repeat" size={13} />}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>خونه‌ی ما</h2>
        </div>
        <div className="widgets">
          <Widget art="shopping-cart" title="خرید" sub={data.shopping.length ? `${fa(data.shopping.length)} قلم مونده` : 'لیست خالیه'} onClick={() => navigate('/shopping')} />
          <Widget
            art={data.next ? 'birthday-cake' : 'spiral-calendar'}
            title={data.next ? data.next.item.data.title : 'روزهای خاص'}
            sub={data.next ? inDays(data.next.day) : 'تولد و سالگرد'}
            onClick={() => navigate('/dates')}
          />
          {data.goal ? (
            <Widget art="money-bag" title={data.goal.g.data.title} onClick={() => navigate('/goals')}>
              <Progress value={data.goal.saved / (data.goal.g.data.target || 1)} />
              <small>
                {tomanShort(data.goal.saved)} از {tomanShort(data.goal.g.data.target)}
              </small>
            </Widget>
          ) : (
            <Widget art="money-bag" title="هدف‌ها" sub="یه هدف بزرگ بذاریم" onClick={() => navigate('/goals')} />
          )}
          <Widget
            art="hammer-and-wrench"
            title="تعمیرات"
            sub={data.urgent > 0 ? `${fa(data.urgent)} مورد فوری` : data.fixes.length ? `${fa(data.fixes.length)} مورد باز` : 'همه چی سالمه'}
            tone={data.urgent > 0 ? 'urgent' : ''}
            onClick={() => navigate('/fixes')}
          />
          <Widget art="camera-with-flash" title="خاطره‌ها" sub={`${fa(data.memories)} خاطره`} onClick={() => navigate('/memories')} />
          <Widget art="spiral-calendar" title="تقویم ما" sub="روز به روز" onClick={() => navigate('/calendar')} />
        </div>
      </section>
    </div>
  );
}
