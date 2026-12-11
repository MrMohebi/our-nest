import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildIndex, fold, search } from '../../web/src/lib/search.ts';
import type { Item } from '../../shared/schema.ts';

test('folding makes the usual Persian typing variants equal', () => {
  assert.equal(fold('كيك'), fold('کیک'));
  assert.equal(fold('یادداشت‌ها'), fold('یادداشتها'));
  assert.equal(fold('۱۲۳'), '123');
  assert.equal(fold('آب'), fold('اب'));
});

test('every query word must match, in any order', () => {
  const item = (id: string, title: string, updatedAt: number) => ({ id, kind: 'note', updatedAt, data: { text: title } }) as unknown as Item;
  const index = buildIndex([item('n1', 'شیر آشپزخونه چکه می‌کنه', 1), item('n2', 'شیر کم‌چرب بخر', 2)], (i) => ({ title: (i.data as { text: string }).text }));
  assert.deepEqual(search(index, 'شیر').map((e) => e.id), ['n2', 'n1']);
  assert.deepEqual(search(index, 'چکه شیر').map((e) => e.id), ['n1']);
  assert.deepEqual(search(index, 'یادداشت ها').map((e) => e.id), []);
  assert.deepEqual(search(index, '  '), []);
});
