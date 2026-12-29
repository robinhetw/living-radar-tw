import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AXES, type AxisId } from '../config/axes.ts';
import { AIR } from '../config/scoring.ts';
import { PENDING_AXES } from '../config/sources.ts';
import { createEvaluator } from '../engine/evaluate.ts';
import { CENTER, createFixture } from '../engine/fixture.ts';
import type { AxisInputs } from '../engine/types.ts';
import { axisReason } from './reason.ts';
import { scoreInputs } from './score.ts';

const FAR = Infinity;
const base: AxisInputs = {
  transit: { railM: 152.4, busStops: 19, youbikeStations: 6 },
  shopping: { supermarkets: 3, convenienceStores: 8 },
  air: { aqi: 45, ageHours: 2, stationM: 2345, pm25: null },
  quiet: {
    roads: { expressway: FAR, primary: FAR, secondary: FAR },
    nightMarketM: FAR,
    venues: 0,
    templeM: FAR,
  },
  nuisance: { incinerator: FAR, landfill: FAR, funeral: FAR, substation: FAR, gasStation: FAR },
  disaster: { flood: 0, liquefaction: 2, slope: 0 },
};

/** 尚未接入的軸用另一句說明；接入後會自動改為比對一般的缺漏說明。 */
function missing(axis: AxisId): string {
  return PENDING_AXES.some(({ id }) => id === axis)
    ? '部分資料尚未接入，此軸暫不計分'
    : '資料缺漏，此軸不計分';
}

function reason<A extends keyof AxisInputs>(axis: A, input: AxisInputs[A] = base[axis]): string {
  const inputs = { ...base, [axis]: input };
  return axisReason(axis, inputs, scoreInputs(inputs)[axis]);
}

test('交通：有設施、部分沒有、完全沒有', () => {
  assert.equal(reason('transit'), '最近車站 152 公尺，500 公尺內有 19 個公車站、6 個 YouBike 站');
  assert.equal(
    reason('transit', { railM: FAR, busStops: 3, youbikeStations: 0 }),
    '800 公尺內沒有車站，500 公尺內有 3 個公車站，沒有 YouBike 站',
  );
  assert.equal(
    reason('transit', { railM: FAR, busStops: 0, youbikeStations: 0 }),
    '800 公尺內沒有車站，500 公尺內沒有公車站與 YouBike 站',
  );
});

test('採買：有與沒有', () => {
  assert.equal(reason('shopping'), '500 公尺內有 3 間超市、8 間便利商店');
  assert.equal(
    reason('shopping', { supermarkets: 0, convenienceStores: 0 }),
    '500 公尺內沒有超市與便利商店',
  );
});

test('空氣：正常、較遠且較舊、過期、缺漏', () => {
  assert.equal(reason('air'), '最近測站（2.3 公里）2 小時前的 AQI 為 45');
  assert.equal(
    reason('air', { aqi: 45, ageHours: 12, stationM: 15_000, pm25: null }),
    '最近測站（15.0 公里）12 小時前的 AQI 為 45，測站較遠，僅供參考，資料較舊',
  );
  assert.equal(
    reason('air', { aqi: 45, ageHours: AIR.expireAfterHours + 1, stationM: 500, pm25: null }),
    '最近測站的資料已超過 24 小時，此軸不計分',
  );
  assert.equal(reason('air', null), missing('air'));
});

test('安靜與嫌惡：只列出真的會扣分的設施', () => {
  assert.equal(reason('quiet'), '附近沒有會扣分的主要道路、夜市、商圈或宮廟');
  assert.equal(
    reason('quiet', {
      roads: { expressway: 118, primary: 190, secondary: 20 },
      nightMarketM: 300,
      venues: 1,
      templeM: 80,
    }),
    '扣分來自高架或快速道路（約 120 公尺）、夜市（300 公尺）、宮廟（80 公尺）',
  );
  // 夜市與娛樂場所只列實際計入的一項；宮廟已超過影響距離。
  assert.equal(
    reason('quiet', { ...base.quiet, nightMarketM: 450, venues: 4, templeM: 400 }),
    '扣分來自娛樂場所與商場（300 公尺內 4 處）',
  );
  // 扣分合計捨入後為 0：說法要與明細的「扣不到 1 分」一致。
  assert.equal(
    reason('quiet', { ...base.quiet, roads: { expressway: FAR, primary: 298, secondary: FAR } }),
    '主要幹道（約 300 公尺）影響很小，扣不到 1 分',
  );
  assert.equal(reason('nuisance'), '500 公尺內沒有會扣分的嫌惡設施');
  assert.equal(
    reason('nuisance', { ...base.nuisance, funeral: 250, gasStation: 80 }),
    '扣分來自殯葬設施（250 公尺）、加油站（80 公尺）',
  );
  // 扣分捨入後為 0，分數仍是 100：設施仍列在明細，不能說沒有。
  assert.equal(
    reason('nuisance', { ...base.nuisance, gasStation: 495 }),
    '加油站（495 公尺）影響很小，扣不到 1 分',
  );
  assert.equal(
    reason('nuisance', { ...base.nuisance, funeral: 499, gasStation: 498 }),
    '殯葬設施（499 公尺）、加油站（498 公尺）影響很小，扣不到 1 分',
  );
});

test('災害：未列入液化分級時照實說明，任何等級都不寫「安全」', () => {
  assert.equal(
    reason('disaster', { flood: 0, liquefaction: 0, slope: 0 }),
    '淹水模擬深度未達 0.3m；未列於液化潛勢分級區（多為岩盤／山坡／台地或未調查區）',
  );
  assert.equal(
    reason('disaster', { flood: 1, liquefaction: 3, slope: 0 }),
    '淹水模擬深度 0.3–0.5m；土壤液化高潛勢',
  );
  assert.match(reason('disaster', { flood: 0, liquefaction: 0, slope: 3 }), /；位於土石流影響範圍$/);
  for (const flood of [0, 1, 2, 3] as const) {
    for (const liquefaction of [0, 1, 2, 3] as const) {
      assert.doesNotMatch(reason('disaster', { flood, liquefaction, slope: flood }), /安全/);
    }
  }
});

test('任一來源缺漏時整軸都說明不計分', () => {
  assert.equal(reason('transit', { railM: 100, busStops: null, youbikeStations: 3 }), missing('transit'));
  assert.equal(reason('shopping', { supermarkets: null, convenienceStores: 2 }), missing('shopping'));
  assert.equal(reason('quiet', { ...base.quiet, roads: null }), missing('quiet'));
  assert.equal(reason('nuisance', { ...base.nuisance, incinerator: null }), missing('nuisance'));
  assert.equal(reason('disaster', null), missing('disaster'));
});

test('拖曳中與放開後都有原因，且與分數來自同一次計算', () => {
  const evaluate = createEvaluator(createFixture());
  const live = evaluate(CENTER, [], false).evaluation;
  assert.deepEqual(live, evaluate(CENTER, [], true).evaluation);
  assert.ok(live.status === 'ok');
  assert.deepEqual(scoreInputs(live.inputs), live.scores);
  for (const { id } of AXES) {
    const text = axisReason(id, live.inputs, live.scores[id]);
    assert.doesNotMatch(text, /NaN|Infinity|undefined|null|不計分/);
  }
});
