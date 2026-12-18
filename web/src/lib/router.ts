import { useEffect, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
window.addEventListener('popstate', notify);

export function navigate(path: string, opts: { replace?: boolean } = {}) {
  if (path === location.pathname + location.search) return;
  if (opts.replace) history.replaceState(null, '', path);
  else history.pushState(null, '', path);
  notify();
  window.scrollTo({ top: 0 });
}

export function useRoute(): string {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => location.pathname,
  );
}

// Notification taps open a path inside the already-running app.
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data?.type === 'navigate' && typeof e.data.url === 'string') navigate(e.data.url);
});

/**
 * Opens one item when the screen is reached with `?open=<id>` (from search, the calendar or a
 * notification tap, also while the screen is already showing), then drops the parameter so
 * going back or refreshing doesn't reopen it.
 */
export function useOpenParam(onOpen: (id: string) => void) {
  const search = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => location.search,
  );
  useEffect(() => {
    const params = new URLSearchParams(search);
    const id = params.get('open');
    if (!id) return;
    params.delete('open');
    const rest = params.toString();
    history.replaceState(history.state, '', location.pathname + (rest ? `?${rest}` : ''));
    notify(); // so the same link opens the item again next time
    onOpen(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
}
