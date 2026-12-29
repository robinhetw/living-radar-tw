import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PointDetail } from '../engine/types.ts';
import type { PointState } from '../engine/useEngine.ts';
import { chooseName, isSettled, needsRoadName } from './pointName.ts';

const here = { lat: 25.03371, lng: 121.54341 };
const state = (position: object, detail: object | null, isLive = false) =>
  ({ evaluation: null, isLive, committed: { position, detail: detail as PointDetail | null } }) as PointState;
const DAAN = { district: { city: '台北市', name: '大安區' } };
const settled = state({ lat: 25.0337, lng: 121.5434 }, DAAN);

test('名稱依序為常用名稱、站名、查到的地名、行政區、座標', () => {
  assert.equal(chooseName({ lat: 25.0478, lng: 121.517 }, settled, '別的名稱'), '台北車站');
  assert.equal(chooseName({ lat: 25.04782, lng: 121.51698 }, settled, '別的名稱'), '台北車站');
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

test('曾是常用地點的位置不查路名，刪除後也一樣', () => {
  const none = new Map<string, string>();
  assert.equal(needsRoadName(here, settled, none, new Set()), true);
  assert.equal(needsRoadName(here, settled, none, new Set(['25.0337, 121.5434'])), false);
  // 已知名稱（含查過但沒有適合的路名）、車站、範圍外，以及分數還沒算完的位置。
  assert.equal(needsRoadName(here, settled, new Map([['25.0337, 121.5434', '']]), new Set()), false);
  const station = { lat: 25.0478, lng: 121.517 };
  assert.equal(needsRoadName(station, state(station, DAAN), none, new Set()), false);
  assert.equal(needsRoadName(here, state({ lat: 25.0337, lng: 121.5434 }, null), none, new Set()), false);
  assert.equal(needsRoadName(here, state({ lat: 25.1, lng: 121.5 }, DAAN), none, new Set()), false);
});
