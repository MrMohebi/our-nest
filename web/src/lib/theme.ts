import { setStatusBar } from './native.ts';

export type Theme = 'system' | 'light' | 'dark';
const KEY = 'nest-theme';

export function getTheme(): Theme {
  try {
    return (localStorage.getItem(KEY) as Theme) || 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(t: Theme = getTheme()) {
  const root = document.documentElement;
  if (t === 'system') delete root.dataset.theme;
  else root.dataset.theme = t;
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#110d14' : '#fbf7f4');
  setStatusBar(dark);
}

export function setTheme(t: Theme) {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* private mode */
  }
  applyTheme(t);
}

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme());
