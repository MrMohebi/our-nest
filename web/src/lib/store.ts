import { useSyncExternalStore } from 'react';
import { del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval';
import type { HeartStats, Item, Kind, KindData, ServerMessage, Session } from '../../../shared/schema.ts';
import { tehranDay } from '../../../shared/time.ts';
import { ApiError, api } from './api.ts';
import { uid } from './uid.ts';
import { loadNative, needsServer, setToken, tapFeedback, wsUrl } from './native.ts';
import { disablePush } from './push.ts';

/** A change waiting to reach the server. Changes apply locally first, so the app works offline. */
type Op =
  | { op: 'put'; id: string; kind: Kind; data: unknown }
  | { op: 'del'; id: string }
  | { op: 'heart'; id: string };

export interface NestState {
  /** 'setup': the app doesn't know its server address yet. */
  status: 'loading' | 'setup' | 'anon' | 'ready';
  session: Session | null;
  items: Record<string, Item>;
  /** Last server sequence number fully synced. */
  seq: number;
  outbox: Op[];
  /** User ids with the app open right now. */
  online: string[];
  connected: boolean;
  hearts: { day: string; counts: Record<string, number> };
  /** Increments each time the partner's heart arrives live (drives the animation). */
  heartPulse: number;
}

const STORAGE_KEY = 'nest-state-v1';

let state: NestState = {
  status: 'loading',
  session: null,
  items: {},
  seq: 0,
  outbox: [],
  online: [],
  connected: false,
  hearts: { day: '', counts: {} },
  heartPulse: 0,
};

const listeners = new Set<() => void>();
let persistTimer: number | undefined;

function setState(patch: Partial<NestState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
  if (state.status === 'ready') {
    clearTimeout(persistTimer);
    persistTimer = window.setTimeout(persist, 300);
  }
}

function persist() {
  const { session, items, seq, outbox, hearts } = state;
  idbSet(STORAGE_KEY, { session, items, seq, outbox, hearts }).catch(() => {});
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const getState = () => state;
export const useNest = () => useSyncExternalStore(subscribe, getState);

// ---------- toasts ----------

type ToastListener = (msg: string) => void;
const toastListeners = new Set<ToastListener>();
export function toast(msg: string) {
  for (const l of toastListeners) l(msg);
}
export function onToast(l: ToastListener) {
  toastListeners.add(l);
  return () => void toastListeners.delete(l);
}

// ---------- applying server data ----------

function pendingIds(): Set<string> {
  return new Set(state.outbox.filter((o) => o.op !== 'heart').map((o) => o.id));
}

function applyItems(items: Item[], full: boolean) {
  const pending = pendingIds();
  const next: Record<string, Item> = {};
  if (full) {
    for (const id of pending) if (state.items[id]) next[id] = state.items[id];
  } else Object.assign(next, state.items);
  for (const it of items) {
    if (pending.has(it.id)) continue; // our newer local change wins until it is sent
    if (it.deleted) delete next[it.id];
    else if (!next[it.id] || it.seq >= next[it.id].seq) next[it.id] = it;
  }
  setState({ items: next });
}

function pendingHearts(): number {
  return state.outbox.filter((o) => o.op === 'heart').length;
}

function setHeartsFromServer(today: Record<string, number>) {
  const me = state.session?.me.id;
  const counts = { ...today };
  if (me) counts[me] = (counts[me] ?? 0) + pendingHearts();
  setState({ hearts: { day: tehranDay(), counts } });
}

// ---------- sync ----------

let syncing = false;
export async function sync() {
  if (syncing || state.status !== 'ready') return;
  syncing = true;
  try {
    const r = await api<{ seq: number; items: Item[]; full: boolean }>('GET', `/api/sync?since=${state.seq}`);
    applyItems(r.items, r.full);
    setState({ seq: r.seq });
    const h = await api<HeartStats>('GET', '/api/hearts?days=1');
    setHeartsFromServer(h.today);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) await signedOut();
  } finally {
    syncing = false;
  }
}

async function refreshSession() {
  try {
    const session = await api<Session>('GET', '/api/me');
    setState({ session });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) await signedOut();
  }
}

// ---------- outbox ----------

let flushing = false;
let retryTimer: number | undefined;
let retryDelay = 2000;

function finish(op: Op) {
  setState({ outbox: state.outbox.filter((o) => o !== op) });
}

async function flush() {
  if (flushing || state.status !== 'ready') return;
  flushing = true;
  try {
    while (state.outbox.length) {
      const op = state.outbox[0];
      try {
        if (op.op === 'put') {
          const item = await api<Item>('PUT', `/api/items/${op.id}`, { kind: op.kind, data: op.data });
          finish(op);
          applyItems([item], false);
        } else if (op.op === 'del') {
          await api('DELETE', `/api/items/${op.id}`);
          finish(op);
        } else {
          const r = await api<{ today: Record<string, number> }>('POST', '/api/hearts', { id: op.id });
          finish(op);
          setHeartsFromServer(r.today);
        }
        retryDelay = 2000;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return void (await signedOut());
        if (err instanceof ApiError && !err.offline && err.status !== 429) {
          // The server refused this change: drop it and reload the truth.
          finish(op);
          toast('این تغییر ذخیره نشد');
          setState({ seq: 0 });
          void sync();
          continue;
        }
        clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => void flush(), retryDelay);
        retryDelay = Math.min(retryDelay * 2, 30_000);
        return;
      }
    }
  } finally {
    flushing = false;
  }
}

// ---------- live connection ----------

let ws: WebSocket | null = null;
let wsAttempt = 0;
let pingTimer: number | undefined;
let reconnectTimer: number | undefined;

function handle(msg: ServerMessage) {
  if (msg.type === 'items') applyItems(msg.items, false);
  else if (msg.type === 'presence') setState({ online: msg.online });
  else if (msg.type === 'session') void refreshSession();
  else if (msg.type === 'heart') {
    setHeartsFromServer(msg.today);
    if (msg.from !== state.session?.me.id) {
      setState({ heartPulse: state.heartPulse + 1 });
      navigator.vibrate?.([40, 60, 40]);
    }
  }
}

function connect() {
  if (state.status !== 'ready' || (ws && ws.readyState <= WebSocket.OPEN)) return;
  clearTimeout(reconnectTimer);
  const socket = new WebSocket(wsUrl());
  ws = socket;
  socket.onopen = () => {
    wsAttempt = 0;
    setState({ connected: true });
    void sync();
    void flush();
    clearInterval(pingTimer);
    pingTimer = window.setInterval(() => socket.readyState === WebSocket.OPEN && socket.send('ping'), 25_000);
  };
  socket.onmessage = (e) => {
    try {
      handle(JSON.parse(e.data));
    } catch {
      /* ignore */
    }
  };
  socket.onclose = () => {
    if (ws !== socket) return;
    ws = null;
    clearInterval(pingTimer);
    setState({ connected: false, online: [] });
    if (state.status === 'ready') reconnectTimer = window.setTimeout(connect, Math.min(30_000, 1000 * 2 ** wsAttempt++));
  };
}

function disconnect() {
  const socket = ws;
  ws = null;
  clearInterval(pingTimer);
  clearTimeout(reconnectTimer);
  socket?.close();
}

let started = false;
function start() {
  connect();
  void sync();
  void flush();
  if (started) return;
  started = true;
  const wake = () => {
    if (document.visibilityState !== 'visible') return;
    connect();
    void sync();
    void flush();
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  window.addEventListener('focus', wake);
}

// ---------- session lifecycle ----------

export async function init() {
  await loadNative();
  if (needsServer()) return setState({ status: 'setup' });
  const saved = (await idbGet(STORAGE_KEY).catch(() => undefined)) as Partial<NestState> | undefined;
  if (saved?.session) setState({ ...saved, status: 'ready' } as NestState);
  try {
    const session = await api<Session>('GET', '/api/me');
    if (saved?.session && saved.session.me.id !== session.me.id) setState({ items: {}, seq: 0, outbox: [] });
    setState({ session, status: 'ready' });
    start();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) await signedOut();
    else if (saved?.session) start();
    else setState({ status: 'anon' });
  }
}

export function signedIn(session: Session) {
  if (session.token) {
    void setToken(session.token);
    delete session.token;
  }
  setState({ session, status: 'ready', items: {}, seq: 0, outbox: [], hearts: { day: '', counts: {} } });
  start();
}

async function signedOut() {
  disconnect();
  await setToken(null);
  await idbDel(STORAGE_KEY).catch(() => {});
  state = { ...state, status: 'anon', session: null, items: {}, seq: 0, outbox: [], online: [], connected: false };
  for (const l of listeners) l();
}

export async function logout() {
  try {
    // Stop notifications on this device before the session ends.
    await disablePush().catch(() => {});
    await api('POST', '/api/auth/logout');
  } catch {
    /* sign out locally anyway */
  }
  await signedOut();
}

export function setSession(session: Session) {
  setState({ session });
}

// ---------- mutations ----------

export function put<K extends Kind>(kind: K, data: KindData[K], id: string = uid(kind)): string {
  const me = state.session!.me.id;
  const now = Date.now();
  const cur = state.items[id];
  const item: Item = {
    id,
    kind,
    data,
    createdBy: cur?.createdBy ?? me,
    createdAt: cur?.createdAt ?? now,
    updatedBy: me,
    updatedAt: now,
    deleted: false,
    seq: cur?.seq ?? 0,
  };
  // An unsent older version of the same item is replaced (never the one being sent right now).
  const outbox = state.outbox.filter((o, i) => !(o.op === 'put' && o.id === id && (i > 0 || !flushing)));
  setState({ items: { ...state.items, [id]: item }, outbox: [...outbox, { op: 'put', id, kind, data }] });
  void flush();
  return id;
}

/** Shallow-merges fields into an existing item. */
export function patch<K extends Kind>(item: Item<K>, fields: Partial<KindData[K]>) {
  put(item.kind, { ...item.data, ...fields } as KindData[K], item.id);
}

export function remove(id: string) {
  const items = { ...state.items };
  delete items[id];
  const neverSent = !state.items[id] || state.items[id].seq === 0;
  const outbox = state.outbox.filter((o, i) => !(o.op === 'put' && o.id === id && (i > 0 || !flushing)));
  const stillSending = outbox.some((o) => o.op === 'put' && o.id === id);
  setState({ items, outbox: neverSent && !stillSending ? outbox : [...outbox, { op: 'del', id }] });
  void flush();
}

export function sendHeart() {
  const me = state.session!.me.id;
  const today = tehranDay();
  const counts = state.hearts.day === today ? { ...state.hearts.counts } : {};
  counts[me] = (counts[me] ?? 0) + 1;
  setState({ hearts: { day: today, counts }, outbox: [...state.outbox, { op: 'heart', id: uid('heart') }] });
  tapFeedback();
  void flush();
}

// ---------- selectors ----------

export function itemsOf<K extends Kind>(items: Record<string, Item>, kind: K): Item<K>[] {
  return Object.values(items).filter((i): i is Item<K> => i.kind === kind);
}

export function heartsToday(s: NestState): Record<string, number> {
  return s.hearts.day === tehranDay() ? s.hearts.counts : {};
}

export const pendingCount = (s: NestState) => s.outbox.length;
