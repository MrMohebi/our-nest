// Base styles first, so each screen's stylesheet can build on them.
import './styles.css';
import './screens/screens.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { init } from './lib/store.ts';
import { applyTheme } from './lib/theme.ts';
import { isNative, setupNativeShell } from './lib/native.ts';
import { setupNativePush } from './lib/push.ts';

applyTheme();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
void init();
void setupNativeShell();
setupNativePush();

// The apps ship the web app themselves, so only browsers use the offline service worker.
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNative) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  // A new version took over: reload once so the page and the worker match.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) location.reload();
  });
}
