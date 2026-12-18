import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { WebSocket } from 'ws';
import { tehranDay } from '../../shared/time.ts';
import { pair, startServer, wait } from './helpers.ts';

type Srv = Awaited<ReturnType<typeof startServer>>;

describe('accounts and pairing', () => {
  let srv: Srv;
  before(async () => (srv = await startServer()));
  after(() => srv.stop());

  test('first partner creates the nest, second joins with the code, then it is closed', async () => {
    const boot = await srv.client().get('/api/bootstrap');
    assert.deepEqual(boot.body, { hasNest: false, canCreateNest: true });

    const { a, invite } = await pair(srv);
    assert.match(invite, /^[A-Z2-9]{6}$/);

    const me = await a.get('/api/me');
    assert.equal(me.body.partner.name, 'سارا');
    assert.equal(me.body.nest.inviteCode, null, 'invite code is cleared once both joined');
    assert.equal(me.body.nest.startedOn, '2024-03-20');

    const third = await srv.client().post('/api/auth/register', { name: 'x', username: 'x1', password: '1234', inviteCode: invite });
    assert.equal(third.status, 404);
    const newNest = await srv.client().post('/api/auth/register', { name: 'x', username: 'x2', password: '1234' });
    assert.equal(newNest.status, 403, 'a second nest cannot be created by default');
  });

  test('login normalizes Persian digits and rejects wrong passwords', async () => {
    const c = srv.client();
    assert.equal((await c.post('/api/auth/login', { username: 'SARA', password: '1234' })).status, 200);
    assert.equal((await c.post('/api/auth/login', { username: 'sara', password: '9999' })).status, 401);
    assert.equal((await srv.client().get('/api/me')).status, 401);
  });

  test('password change and logout', async () => {
    const c = srv.client();
    await c.post('/api/auth/login', { username: 'ali', password: '1234' });
    assert.equal((await c.post('/api/me/password', { current: 'nope', next: 'abcd' })).status, 401);
    assert.equal((await c.post('/api/me/password', { current: '1234', next: 'abcd' })).status, 200);
    await c.post('/api/auth/logout');
    assert.equal((await c.get('/api/me')).status, 401);
    assert.equal((await c.post('/api/auth/login', { username: 'ali', password: 'abcd' })).status, 200);
  });

  test('any single emoji works as an avatar, other text does not', async () => {
    const c = srv.client();
    await c.post('/api/auth/login', { username: 'sara', password: '1234' });
    const ok = await c.patch('/api/me', { avatar: '👩🏽‍💻' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.me.avatar, '👩🏽‍💻');
    assert.equal((await c.patch('/api/me', { avatar: 'hi' })).status, 400);
    assert.equal((await c.patch('/api/me', { avatar: '😊😊' })).status, 400);
  });

  test('cross-site writes are refused', async () => {
    const c = srv.client();
    await c.post('/api/auth/login', { username: 'sara', password: '1234' });
    const r = await c.req('PUT', '/api/items/abcdef12', { kind: 'note', data: { text: 'hi', color: 'rose', pinned: false } }, { origin: 'https://evil.example' });
    assert.equal(r.status, 403);
  });
});

describe('shared items', () => {
  let srv: Srv;
  let p: Awaited<ReturnType<typeof pair>>;
  before(async () => {
    srv = await startServer({ allowNewNests: true });
    p = await pair(srv);
  });
  after(() => srv.stop());

  test('an item written by one partner syncs to the other and notifies them', async () => {
    const put = await p.a.put('/api/items/note-000001', { kind: 'note', data: { text: 'دوستت دارم', color: 'rose', pinned: true } });
    assert.equal(put.status, 200);
    const sync = await p.b.get('/api/sync?since=0');
    assert.equal(sync.body.items.length, 1);
    assert.equal(sync.body.items[0].data.text, 'دوستت دارم');
    await wait(20);
    const toB = srv.sent.filter((s) => s.endpoint.endsWith('/b'));
    assert.equal(toB.length, 1);
    assert.match(toB[0].payload.title, /یادداشت از علی/);
  });

  test('invalid data is rejected', async () => {
    const r = await p.a.put('/api/items/todo-000001', { kind: 'todo', data: { title: '' } });
    assert.equal(r.status, 400);
    const bad = await p.a.put('/api/items/x', { kind: 'note', data: { text: 'a', color: 'rose', pinned: false } });
    assert.equal(bad.status, 400, 'ids must be at least 6 characters');
  });

  test('incremental sync returns tombstones for deletions', async () => {
    const { body: s1 } = await p.b.get('/api/sync?since=0');
    await p.a.del('/api/items/note-000001');
    const { body: s2 } = await p.b.get(`/api/sync?since=${s1.seq}`);
    assert.equal(s2.items.length, 1);
    assert.equal(s2.items[0].deleted, true);
    const { body: fresh } = await p.b.get('/api/sync?since=0');
    assert.equal(fresh.items.length, 0, 'a full sync leaves out deleted items');
  });

  test('another nest cannot read or overwrite our items', async () => {
    await p.a.put('/api/items/shop-000001', { kind: 'shopping', data: { title: 'نان', category: 'grocery', done: false } });
    const other = srv.client();
    await other.post('/api/auth/register', { name: 'غریبه', username: 'stranger', password: '1234' });
    assert.equal((await other.get('/api/sync?since=0')).body.items.length, 0);
    const steal = await other.put('/api/items/shop-000001', { kind: 'shopping', data: { title: 'hack', category: 'grocery', done: false } });
    assert.equal(steal.status, 404);
  });

  test('moods belong to their author', async () => {
    const day = tehranDay();
    const ok = await p.a.put(`/api/items/mood-${p.aId}-${day}`, { kind: 'mood', data: { day, mood: 'happy' } });
    assert.equal(ok.status, 200);
    const forged = await p.b.put(`/api/items/mood-${p.aId}-${day}`, { kind: 'mood', data: { day, mood: 'sad' } });
    assert.equal(forged.status, 403);
  });

  test('categories take any emoji, and built-in ones can be edited', async () => {
    const notEmoji = await p.a.put('/api/items/cat-000001', { kind: 'category', data: { name: 'x', emoji: 'abc', order: 1 } });
    assert.equal(notEmoji.status, 400, 'category emoji must be an emoji');
    const flag = await p.a.put('/api/items/builtin-grocery', { kind: 'category', data: { name: 'سوپرمارکت', emoji: '🇮🇷', order: 0 } });
    assert.equal(flag.status, 200, 'a built-in category can be edited, with any emoji');
  });

  test('goals are marked achieved when contributions reach the target', async () => {
    await p.a.put('/api/items/goal-000001', { kind: 'goal', data: { title: 'یخچال', target: 100 } });
    await p.a.put('/api/items/contr-000001', { kind: 'contribution', data: { goalId: 'goal-000001', amount: 60 } });
    await p.b.put('/api/items/contr-000002', { kind: 'contribution', data: { goalId: 'goal-000001', amount: 40 } });
    const { body } = await p.a.get('/api/sync?since=0');
    const goal = body.items.find((i: any) => i.id === 'goal-000001');
    assert.ok(goal.data.achievedAt, 'goal has achievedAt');
    const bad = await p.a.put('/api/items/contr-000003', { kind: 'contribution', data: { goalId: 'missing', amount: 1 } });
    assert.equal(bad.status, 400);
  });

  test('to-dos take follow-ups: blockers notify the partner, only the author edits, deleting the to-do removes them', async () => {
    const todo = { title: 'قبض برق', assignee: p.aId, scope: 'someday', repeat: 'none', done: false };
    await p.b.put('/api/items/todo-fu0001', { kind: 'todo', data: todo });
    await wait(20);
    const before = srv.sent.length;

    // Ali can't finish it and says why.
    await p.a.put('/api/items/todo-fu0001', { kind: 'todo', data: { ...todo, blocked: true } });
    const blocked = await p.a.put('/api/items/fu-000001', { kind: 'followup', data: { todoId: 'todo-fu0001', type: 'blocked', text: 'سایت بانک قطعه' } });
    assert.equal(blocked.status, 200);
    await wait(20);
    const toB = srv.sent.slice(before).filter((s) => s.endpoint.endsWith('/b'));
    assert.equal(toB.length, 1, 'only the follow-up notifies, not the blocked flag');
    assert.match(toB[0].payload.title, /علی.*گیر/);
    assert.match(toB[0].payload.body, /سایت بانک قطعه/);
    assert.equal(toB[0].payload.url, '/todos?open=todo-fu0001');
    assert.equal(toB[0].payload.tag, 'todo-todo-fu0001', 'same tag as the to-do, so it replaces its notification');

    // A blocker or a plain note needs words; closing doesn't.
    const empty = await p.a.put('/api/items/fu-000002', { kind: 'followup', data: { todoId: 'todo-fu0001', type: 'blocked', text: ' ' } });
    assert.equal(empty.status, 400);
    const quiet = await p.a.put('/api/items/fu-000002', { kind: 'followup', data: { todoId: 'todo-fu0001', type: 'reopened', text: '' } });
    assert.equal(quiet.status, 200);
    const unknown = await p.a.put('/api/items/fu-000003', { kind: 'followup', data: { todoId: 'note-000001', type: 'note', text: 'x' } });
    assert.equal(unknown.status, 400, 'a follow-up must point at a live to-do');

    // Only its author edits or deletes a follow-up.
    const forged = await p.b.put('/api/items/fu-000001', { kind: 'followup', data: { todoId: 'todo-fu0001', type: 'note', text: 'نه' } });
    assert.equal(forged.status, 403);
    assert.equal((await p.b.del('/api/items/fu-000001')).status, 403);

    // Closing without doing it: the partner hears the reason, not "done".
    const n = srv.sent.length;
    await p.a.put('/api/items/todo-fu0001', { kind: 'todo', data: { ...todo, done: true, canceled: true, doneBy: p.aId, doneAt: Date.now() } });
    await p.a.put('/api/items/fu-000004', { kind: 'followup', data: { todoId: 'todo-fu0001', type: 'canceled', text: 'سارا پرداختش کرد' } });
    await wait(20);
    const closed = srv.sent.slice(n).filter((s) => s.endpoint.endsWith('/b'));
    assert.equal(closed.length, 1);
    assert.match(closed[0].payload.title, /بست/);

    // Deleting the to-do takes every follow-up with it, whoever wrote them.
    const { body: s1 } = await p.a.get('/api/sync?since=0');
    assert.equal(s1.items.filter((i: any) => i.kind === 'followup').length, 3);
    assert.equal((await p.b.del('/api/items/todo-fu0001')).status, 200);
    const { body: s2 } = await p.a.get(`/api/sync?since=${s1.seq}`);
    assert.equal(s2.items.filter((i: any) => i.kind === 'followup' && i.deleted).length, 3);
    const late = await p.a.put('/api/items/fu-000005', { kind: 'followup', data: { todoId: 'todo-fu0001', type: 'note', text: 'دیر' } });
    assert.equal(late.status, 400, 'no follow-ups on a deleted to-do');
  });

  test('live updates arrive over the WebSocket', async () => {
    const ws = new WebSocket(srv.base.replace('http', 'ws') + '/api/ws', { headers: { cookie: p.b.cookie } });
    const messages: any[] = [];
    ws.on('message', (m) => messages.push(JSON.parse(m.toString())));
    await new Promise((r) => ws.on('open', r));
    await p.a.put('/api/items/todo-000002', { kind: 'todo', data: { title: 'خرید نون', assignee: 'both', scope: 'someday', repeat: 'none', done: false } });
    await wait(50);
    ws.close();
    const items = messages.find((m) => m.type === 'items');
    assert.equal(items.items[0].data.title, 'خرید نون');
    assert.ok(messages.some((m) => m.type === 'presence'));
  });
});

describe('hearts', () => {
  let srv: Srv;
  let p: Awaited<ReturnType<typeof pair>>;
  before(async () => {
    srv = await startServer();
    p = await pair(srv);
  });
  after(() => srv.stop());

  test('counts per day, is idempotent, and folds rapid taps into fewer notifications', async () => {
    for (let i = 0; i < 5; i++) await p.a.post('/api/hearts', { id: `heart-a-${i}` });
    await p.a.post('/api/hearts', { id: 'heart-a-0' }); // retry of the same tap
    const r = await p.b.post('/api/hearts', { id: 'heart-b-0' });
    assert.equal(r.body.today[p.aId], 5);
    assert.equal(r.body.today[p.bId], 1);

    const stats = await p.a.get('/api/hearts?days=7');
    assert.equal(stats.body.days.length, 7);
    assert.equal(stats.body.days.at(-1).counts[p.aId], 5);
    assert.equal(stats.body.streak, 1);
    assert.equal(stats.body.total[p.aId], 5);

    // A calendar range works too, and covers exactly the days asked for.
    const day = stats.body.days.at(-1).day;
    const ranged = await p.a.get(`/api/hearts?from=${day}&to=${day}`);
    assert.equal(ranged.body.days.length, 1);
    assert.equal(ranged.body.days[0].counts[p.aId], 5);
    const empty = await p.a.get('/api/hearts?from=2020-01-01&to=2020-01-31');
    assert.equal(empty.body.days.length, 31);
    assert.equal(empty.body.today[p.aId], 5, 'today is always today');

    await wait(20);
    const toB = srv.sent.filter((s) => s.endpoint.endsWith('/b') && s.payload.tag === 'heart');
    assert.equal(toB.length, 1, 'only the first heart notifies right away');
  });

  test('heart notifications respect the preference', async () => {
    await p.a.patch('/api/me', { prefs: { hearts: false } });
    const before = srv.sent.length;
    await p.b.post('/api/hearts', { id: 'heart-b-1' });
    await wait(20);
    assert.equal(srv.sent.filter((s) => s.endpoint.endsWith('/a')).length, srv.sent.slice(0, before).filter((s) => s.endpoint.endsWith('/a')).length);
  });
});

describe('photos', () => {
  let srv: Srv;
  let p: Awaited<ReturnType<typeof pair>>;
  before(async () => {
    srv = await startServer();
    p = await pair(srv);
  });
  after(() => srv.stop());

  test('uploads images, serves them to the nest only, and rejects non-images', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1]);
    const up = await p.a.req('POST', '/api/uploads', jpeg, { 'content-type': 'image/jpeg' });
    assert.equal(up.status, 201);
    const got = await p.b.req('GET', `/api/uploads/${up.body.id}`);
    assert.equal(got.status, 200);
    const fake = await p.a.req('POST', '/api/uploads', new TextEncoder().encode('not an image at all'), { 'content-type': 'image/png' });
    assert.equal(fake.status, 400);
    const mem = await p.a.put('/api/items/memory-0001', { kind: 'memory', data: { caption: 'شمال', day: '2025-08-01', photos: [up.body.id] } });
    assert.equal(mem.status, 200);
    const badRef = await p.a.put('/api/items/memory-0002', { kind: 'memory', data: { caption: 'x', day: '2025-08-01', photos: ['nope00'] } });
    assert.equal(badRef.status, 400);
  });
});

describe('scheduler', () => {
  let srv: Srv;
  let p: Awaited<ReturnType<typeof pair>>;
  before(async () => {
    srv = await startServer();
    p = await pair(srv);
  });
  after(() => srv.stop());

  test('sends a to-do reminder once, to the assignee', async () => {
    const now = Date.now();
    await p.a.put('/api/items/todo-remind1', { kind: 'todo', data: { title: 'زنگ به مامان', assignee: p.bId, scope: 'someday', repeat: 'none', remindAt: now - 1000, done: false } });
    srv.sent.length = 0;
    await srv.nest.scheduler.tick(now);
    await srv.nest.scheduler.tick(now + 60_000);
    const reminders = srv.sent.filter((s) => s.payload.title.includes('یادآوری'));
    assert.equal(reminders.length, 1);
    assert.ok(reminders[0].endpoint.endsWith('/b'));
  });

  test('on the first of a Shamsi month both partners hear that the recap is ready, once', async () => {
    // 10:00 Tehran on 1404/09/01 (2025-11-22).
    const now = Date.parse('2025-11-22T06:30:00Z');
    srv.sent.length = 0;
    await srv.nest.scheduler.tick(now);
    await srv.nest.scheduler.tick(now + 60_000);
    const recaps = srv.sent.filter((s) => s.payload.tag === 'recap');
    assert.equal(recaps.length, 2);
    assert.match(recaps[0].payload.title, /آبان/);
  });

  test('special dates notify both partners on the day and writes a backup', async () => {
    // 10:00 Tehran on 1404/01/01 (2025-03-21).
    const now = Date.parse('2025-03-21T06:30:00Z');
    await p.a.put('/api/items/date-nowruz', { kind: 'date', data: { title: 'نوروز', emoji: '🌱', type: 'other', jy: 1400, jm: 1, jd: 1, yearly: true } });
    srv.sent.length = 0;
    await srv.nest.scheduler.tick(now);
    const dated = srv.sent.filter((s) => s.payload.title.includes('نوروز'));
    assert.equal(dated.length, 2);
    const fs = await import('node:fs');
    assert.ok(fs.existsSync(`${srv.dataDir}/backups/nest-2025-03-21.db`));
  });
});

describe('password recovery', () => {
  let srv: Srv;
  let p: Awaited<ReturnType<typeof pair>>;
  before(async () => {
    srv = await startServer();
    p = await pair(srv);
  });
  after(() => srv.stop());

  const reset = (code: string, password = 'new1') => srv.client().post('/api/recovery/reset', { username: 'sara', code, password });

  test('only a signed-in partner can issue a code, and it is 6 digits', async () => {
    assert.equal((await srv.client().post('/api/recovery/issue')).status, 401);
    const r = await p.a.post('/api/recovery/issue');
    assert.equal(r.status, 200);
    assert.match(r.body.code, /^\d{6}$/);
    assert.equal(r.body.for.name, 'سارا');
  });

  test('the right code sets a new password once, signs out old devices and tells the partner', async () => {
    const { body } = await p.a.post('/api/recovery/issue');
    srv.sent.length = 0;
    const ok = await reset(body.code, 'تازه۱۲');
    assert.equal(ok.status, 200);
    assert.equal(ok.body.me.name, 'سارا');
    assert.equal((await p.b.get('/api/me')).status, 401, "Sara's old session is signed out");
    assert.equal((await srv.client().post('/api/auth/login', { username: 'sara', password: '1234' })).status, 401);
    assert.equal((await srv.client().post('/api/auth/login', { username: 'sara', password: 'تازه12' })).status, 200);
    await wait(20);
    assert.ok(srv.sent.some((s) => s.endpoint.endsWith('/a') && s.payload.tag === 'recovery'), 'Ali is notified');
    assert.ok(!srv.sent.some((s) => s.endpoint.endsWith('/b')), "Sara's old devices no longer get notifications");
    assert.equal((await reset(body.code)).status, 400, 'a code works only once');
  });

  test('five wrong tries cancel the code', async () => {
    const { body } = await p.a.post('/api/recovery/issue');
    const wrong = body.code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) assert.equal((await reset(wrong)).status, 400);
    assert.equal((await reset(body.code)).status, 400, 'even the right code fails after 5 wrong tries');
  });

  test('codes expire after 15 minutes and only work for the person they were issued for', async () => {
    const { body } = await p.a.post('/api/recovery/issue');
    srv.nest.db.raw.prepare('UPDATE recovery_codes SET expires_at = ?').run(Date.now() - 1);
    assert.equal((await reset(body.code)).status, 400);
    const fresh = await p.a.post('/api/recovery/issue');
    const asAli = await srv.client().post('/api/recovery/reset', { username: 'ali', code: fresh.body.code, password: 'hijack' });
    assert.equal(asAli.status, 400, "Sara's code cannot reset Ali's password");
  });

  test('the server owner can reset a password from the command line', async () => {
    const { resetPassword } = await import('../../server/cli/reset-password.ts');
    const r = resetPassword(srv.dataDir, 'SARA');
    assert.match(r.password, /^\d{8}$/);
    assert.equal((await srv.client().post('/api/auth/login', { username: 'sara', password: r.password })).status, 200);
    assert.throws(() => resetPassword(srv.dataDir, 'nobody'), /No user/);
  });
});
