import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rankOf, rankText } from './rank.ts';

const counts = (entries: Record<number, number>) => Array.from({ length: 101 }, (_, i) => entries[i] ?? 0);

test('ties count half, so the rank is the middle of the tied group', () => {
  const c = counts({ 40: 50, 60: 20, 90: 30 });
  assert.deepEqual(rankOf(c, 40), { type: 'above', percent: 25 });
  assert.deepEqual(rankOf(c, 60), { type: 'above', percent: 60 });
  assert.deepEqual(rankOf(c, 50), { type: 'above', percent: 50 });
});

test('a shared top score is called the top, not a low rank', () => {
  const c = counts({ 80: 20, 100: 80 });
  assert.deepEqual(rankOf(c, 100), { type: 'top', percent: 80 });
  assert.equal(rankText(rankOf(c, 100)!), '與約 80% 的地點同為最高分');
});

test('a score above every sample, or shared by very few, is near 100%', () => {
  assert.equal(rankText(rankOf(counts({ 50: 100 }), 70)!), '優於 99% 以上的地點');
  assert.equal(rankText(rankOf(counts({ 50: 999, 99: 1 }), 99)!), '優於 99% 以上的地點');
  assert.equal(rankText(rankOf(counts({ 50: 100 }), 10)!), '優於不到 1% 的地點');
});

test('a higher score never has a lower rank', () => {
  const c = counts({ 0: 3, 10: 5, 11: 9, 50: 1, 80: 40, 99: 2 });
  for (let s = 1; s <= 98; s++) assert.ok(rankOf(c, s)!.percent >= rankOf(c, s - 1)!.percent);
});

test('no score or no samples means no rank', () => {
  assert.equal(rankOf(counts({ 50: 1 }), null), null);
  assert.equal(rankOf(counts({}), 50), null);
});
