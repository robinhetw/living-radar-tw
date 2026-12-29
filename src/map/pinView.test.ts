import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pinFits } from './pinView.ts';

const phone = { width: 390, height: 265 };

test('a pin counts as visible only when all of it is inside the map', () => {
  assert.equal(pinFits({ x: 195, y: 130 }, phone), true);
  // 390px 快速前往西門站：尖端在畫面內 1px，圖示被切掉一半。
  assert.equal(pinFits({ x: 1, y: 230 }, phone), false);
  assert.equal(pinFits({ x: 389, y: 130 }, phone), false);
  assert.equal(pinFits({ x: 195, y: 20 }, phone), false);
  assert.equal(pinFits({ x: 195, y: 264 }, phone), false);
});

test('a centred pin fits even when the map is very short', () => {
  assert.equal(pinFits({ x: 180, y: 40 }, { width: 360, height: 80 }), true);
});
