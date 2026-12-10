import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstEmoji, isEmoji } from '../../shared/emoji.ts';

test('accepts every kind of single emoji', () => {
  for (const e of ['😊', '☀️', '❤️', '👍🏽', '🇮🇷', '1️⃣', '👨‍👩‍👧‍👦', '👨🏻‍👩🏻‍👧🏻‍👦🏻', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '🧑🏾‍❤️‍💋‍🧑🏻', '🫶'])
    assert.ok(isEmoji(e), e);
});

test('rejects text, several emojis and empty values', () => {
  for (const e of ['', 'a', '1', 'سلام', '😊😊', 'a😊', '😊 ']) assert.equal(isEmoji(e), false, JSON.stringify(e));
});

test('finds the first emoji in typed text', () => {
  assert.equal(firstEmoji('سلام 👋🏼 خوبی'), '👋🏼');
  assert.equal(firstEmoji('🇮🇷'), '🇮🇷');
  assert.equal(firstEmoji('hello'), undefined);
});
