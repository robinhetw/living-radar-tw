import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scoreLevel } from './level.ts';

test('分級門檻的兩側', () => {
  const names = [100, 80, 79, 50, 49, 0].map((score) => scoreLevel(score).name);
  assert.deepEqual(names, ['良好', '良好', '普通', '普通', '偏低', '偏低']);
});
