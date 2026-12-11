import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRecap } from '../../web/src/lib/recap.ts';
import type { HeartDay, Item } from '../../shared/schema.ts';

// Azar 1404 runs from 2025-11-22 to 2025-12-21.
const inAzar = Date.parse('2025-12-01T09:00:00Z');
const before = Date.parse('2025-11-10T09:00:00Z');
let n = 0;
const item = (kind: string, data: object, createdBy = 'ali', createdAt = inAzar) =>
  ({ id: `${kind}-${n++}`, kind, data, createdBy, createdAt, updatedAt: createdAt, updatedBy: createdBy, deleted: false, seq: n }) as unknown as Item;

test('counts only what happened in the Shamsi month, per person', () => {
  const items = [
    item('todo', { title: 'a', done: true, doneAt: inAzar, doneBy: 'sara' }),
    item('todo', { title: 'b', done: true, doneAt: before, doneBy: 'sara' }),
    item('contribution', { goalId: 'g', amount: 500 }, 'ali'),
    item('contribution', { goalId: 'g', amount: 300 }, 'sara'),
    item('contribution', { goalId: 'g', amount: 999 }, 'sara', before),
    item('goal', { title: 'یخچال', emoji: '🧊', target: 800, achievedAt: inAzar }),
    item('fix', { title: 'شیر', status: 'fixed', fixedAt: inAzar, realCost: 200 }),
    item('note', { text: 'سلام' }, 'sara'),
    item('memory', { caption: 'شمال', day: '2025-12-05', photos: [] }),
    item('memory', { caption: 'قدیمی', day: '2025-10-05', photos: [] }),
    item('mood', { day: '2025-12-01', mood: 'happy' }, 'ali'),
    item('mood', { day: '2025-12-02', mood: 'happy' }, 'ali'),
    item('mood', { day: '2025-12-03', mood: 'tired' }, 'ali'),
    item('date', { title: 'تولد سارا', emoji: '🎂', type: 'birthday', jy: 1375, jm: 9, jd: 10, yearly: true }),
    item('date', { title: 'نوروز', emoji: '🌱', type: 'other', jy: 1400, jm: 1, jd: 1, yearly: true }),
  ];
  const hearts: HeartDay[] = [
    { day: '2025-11-21', counts: { ali: 9 } },
    { day: '2025-11-22', counts: { ali: 2, sara: 3 } },
    { day: '2025-12-21', counts: { ali: 1 } },
  ];
  const r = buildRecap(items, hearts, '2025-12-01', '2024-03-20');
  assert.equal(r.start, '2025-11-22');
  assert.equal(r.end, '2025-12-21');
  assert.deepEqual(r.hearts, { ali: 3, sara: 3 });
  assert.deepEqual(r.todosDone, { sara: 1 });
  assert.deepEqual(r.saved, { ali: 500, sara: 300 });
  assert.equal(r.savedTotal, 800);
  assert.deepEqual(r.goalsReached, [{ title: 'یخچال', emoji: '🧊' }]);
  assert.equal(r.fixesDone, 1);
  assert.equal(r.fixesCost, 200);
  assert.deepEqual(r.notes, { sara: 1 });
  assert.equal(r.memories.length, 1);
  assert.deepEqual(r.moods.ali, { top: 'happy', days: 3 });
  assert.deepEqual(r.dates, [{ title: 'تولد سارا', emoji: '🎂', day: '2025-12-01' }]);
  assert.equal(r.daysTogether, 641);
});
