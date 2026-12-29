import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PointDetail } from '../engine/types.ts';
import type { PointState } from '../engine/useEngine.ts';
import { chooseName, isSettled } from './pointName.ts';

const here = { lat: 25.03371, lng: 121.54341 };
const state = (position: object, detail: object | null, isLive = false) =>
  ({ evaluation: null, isLive, committed: { position, detail: detail as PointDetail | null } }) as PointState;
const DAAN = { district: { city: '台北市', name: '大安區' } };
const settled = state({ lat: 25.0337, lng: 121.5434 }, DAAN);

test('名稱依序為常用名稱、站名、查到的地名、行政區、座標', () => {
  assert.equal(chooseName({ lat: 25.0478, lng: 121.517 }, settled, '別的名稱'), '台北車站');
  assert.equal(chooseName({ lat: 25.0478, lng: 121.517 }, settled, '別的名稱', '公司'), '公司');
  assert.equal(chooseName(here, settled, '大安區信義路三段'), '大安區信義路三段');
  assert.equal(chooseName(here, settled, ''), '大安區');
  assert.equal(chooseName(here, settled, undefined), '大安區');
  assert.equal(chooseName(here, state({ lat: 25.0337, lng: 121.5434 }, null), undefined), '25.0337, 121.5434');
});

test('上一個位置的行政區不會標到新的位置', () => {
  const old = state({ lat: 25.1, lng: 121.5 }, DAAN);
  assert.equal(isSettled(here, old), false);
  assert.equal(chooseName(here, old, undefined), '25.0337, 121.5434');
  assert.equal(chooseName(here, { ...settled, isLive: true }, '大安區信義路三段'), '移動中…');
});
