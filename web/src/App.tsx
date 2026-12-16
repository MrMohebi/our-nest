import { useEffect, type ReactNode } from 'react';
import { fa } from './lib/fa.ts';
import { navigate, useRoute } from './lib/router.ts';
import { refreshPush } from './lib/push.ts';
import { itemsOf, useNest } from './lib/store.ts';
import { Toaster } from './ui/components.tsx';
import { HeartRain } from './ui/hearts.tsx';
import { Icon } from './ui/icons.tsx';
import { Auth } from './screens/Auth.tsx';
import { ServerSetup } from './screens/ServerSetup.tsx';
import { CalendarView } from './screens/CalendarView.tsx';
import { Recap } from './screens/Recap.tsx';
import { Search } from './screens/Search.tsx';
import { Dates } from './screens/Dates.tsx';
import { Fixes } from './screens/Fixes.tsx';
import { Goals } from './screens/Goals.tsx';
import { Hearts } from './screens/Hearts.tsx';
import { Home } from './screens/Home.tsx';
import { Memories } from './screens/Memories.tsx';
import { Moods } from './screens/Moods.tsx';
import { More } from './screens/More.tsx';
import { Notes } from './screens/Notes.tsx';
import { Settings } from './screens/Settings.tsx';
import { Shopping } from './screens/Shopping.tsx';
import { Todos } from './screens/Todos.tsx';

const ROUTES: Record<string, () => ReactNode> = {
  '/': Home,
  '/hearts': Hearts,
  '/shopping': Shopping,
  '/todos': Todos,
  '/fixes': Fixes,
  '/goals': Goals,
  '/notes': Notes,
  '/dates': Dates,
  '/moods': Moods,
  '/memories': Memories,
  '/more': More,
  '/settings': Settings,
  '/search': Search,
  '/calendar': CalendarView,
  '/recap': Recap,
};

const MORE_ROUTES = ['/more', '/fixes', '/goals', '/dates', '/moods', '/memories', '/hearts', '/settings', '/search', '/calendar', '/recap'];

function Nav() {
  const route = useRoute();
  const s = useNest();
  const me = s.session!.me.id;
  const unseenNotes = itemsOf(s.items, 'note').filter((n) => n.createdBy !== me && !n.data.seenAt).length;
  const tabs = [
    { to: '/', icon: 'home', label: 'خانه' } as { to: string; icon: string; label: string; badge?: number },
    { to: '/shopping', icon: 'cart', label: 'خرید' },
    { to: '/todos', icon: 'todo', label: 'کارها' },
    { to: '/notes', icon: 'note', label: 'یادداشت', badge: unseenNotes },
    { to: '/more', icon: 'grid', label: 'بیشتر' },
  ];
  return (
    <nav className="nav">
      <div className="nav-inner">
        {tabs.map((t) => {
          const on = t.to === '/more' ? MORE_ROUTES.includes(route) : route === t.to;
          return (
            <a
              key={t.to}
              href={t.to}
              className={on ? 'on' : ''}
              aria-current={on ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault();
                navigate(t.to);
              }}
            >
              <span className="nav-ico">
                <Icon name={t.icon} size={23} stroke={on ? 2.2 : 1.9} />
              </span>
              {t.label}
              {!!t.badge && <span className="badge">{fa(t.badge)}</span>}
            </a>
          );
        })}
      </div>
    </nav>
  );
}

export function App() {
  const s = useNest();
  const route = useRoute();
  useEffect(() => {
    if (s.status === 'ready') void refreshPush();
  }, [s.status]);

  if (s.status === 'loading')
    return (
      <div className="splash">
        <img src="/icons/icon-192.png" alt="" width="84" height="84" />
        <span className="display">آشیونه ما</span>
      </div>
    );
  if (s.status === 'setup')
    return (
      <>
        <ServerSetup />
        <Toaster />
      </>
    );
  if (s.status === 'anon' || !s.session)
    return (
      <>
        <Auth />
        <Toaster />
      </>
    );

  const Page = ROUTES[route] ?? Home;
  return (
    <>
      <main className="app">
        <Page />
      </main>
      <Nav />
      {!s.connected && s.outbox.length > 0 && <div className="offline-bar">آفلاین · {fa(s.outbox.length)} تغییر منتظر ارسال</div>}
      <HeartRain />
      <Toaster />
    </>
  );
}
