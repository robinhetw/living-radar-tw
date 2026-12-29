import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AIR, DISASTER, NUISANCE, QUIET, SHOPPING, TRANSIT } from '../config/scoring.ts';
import type { Level } from './grid.ts';
import {
  decay,
  grow,
  quietPenalties,
  saturate,
  scoreAir,
  weightedPm25,
  scoreDisaster,
  scoreNuisance,
  scoreQuiet,
  scoreShopping,
  scoreTransit,
} from './score.ts';

const NONE = Infinity;
const QUIET_CLEAR = {
  roads: { expressway: NONE, primary: NONE, secondary: NONE },
  nightMarketM: NONE,
  venues: 0,
  templeM: NONE,
};

test('saturate caps at 1 and decay is linear between its limits', () => {
  assert.equal(saturate(0, 5), 0);
  assert.equal(saturate(99, 5), 1);
  assert.equal(decay(200, 200, 800), 1);
  assert.equal(decay(500, 200, 800), 0.5);
  assert.equal(decay(800, 200, 800), 0);
  assert.equal(decay(NONE, 200, 800), 0);
});

test('grow rises quickly, then slows, and reaches 1 exactly at the cap', () => {
  assert.equal(grow(0, 20), 0);
  assert.equal(grow(20, 20), 1);
  assert.equal(grow(99, 20), 1);
  assert.equal(Math.round(100 * grow(10, 20)), 73);
  for (let n = 1; n <= 20; n++) assert.ok(grow(n, 20) > grow(n - 1, 20));
  for (let n = 2; n <= 20; n++) assert.ok(grow(n, 20) - grow(n - 1, 20) < grow(n - 1, 20) - grow(n - 2, 20));
});

test('more or closer transport never lowers the score', () => {
  for (let n = 0; n < 40; n++) {
    const at = (over: object) => scoreTransit({ railM: 400, busStops: 5, youbikeStations: 5, ...over })!;
    assert.ok(at({ busStops: n + 1 }) >= at({ busStops: n }));
    assert.ok(at({ youbikeStations: n + 1 }) >= at({ youbikeStations: n }));
    assert.ok(at({ railM: 20 * n }) >= at({ railM: 20 * (n + 1) }));
  }
});

test('being closer to a source of noise never raises the quiet score', () => {
  const far = { roads: { expressway: NONE, primary: NONE, secondary: NONE }, nightMarketM: NONE, venues: 0, templeM: NONE };
  for (let m = 0; m < 600; m += 10) {
    for (const road of ['expressway', 'primary', 'secondary'] as const) {
      const at = (d: number) => scoreQuiet({ ...far, roads: { ...far.roads, [road]: d } })!;
      assert.ok(at(m) <= at(m + 10));
    }
    for (const key of ['nightMarketM', 'templeM'] as const) {
      assert.ok(scoreQuiet({ ...far, [key]: m })! <= scoreQuiet({ ...far, [key]: m + 10 })!);
    }
  }
});

test('being closer to a facility never raises the nuisance score', () => {
  const far = { incinerator: NONE, landfill: NONE, funeral: NONE, substation: NONE, gasStation: NONE, powerTower: NONE, recycling: NONE };
  for (const kind of Object.keys(NUISANCE) as (keyof typeof NUISANCE)[]) {
    for (let m = 0; m < 600; m += 10) {
      assert.ok(scoreNuisance({ ...far, [kind]: m })! <= scoreNuisance({ ...far, [kind]: m + 10 })!);
    }
  }
});

const noMarket = { marketM: NONE, nightMarketM: NONE };

test('only the better of the traditional and the night market counts', () => {
  const at = (marketM: number, nightMarketM: number) =>
    scoreShopping({ supermarkets: 0, convenienceStores: 0, marketM, nightMarketM })!;
  assert.equal(at(0, NONE), SHOPPING.market.points);
  assert.equal(at(NONE, 0), SHOPPING.nightMarket.points);
  assert.equal(at(0, 0), SHOPPING.market.points);
  assert.equal(at(490, 0), SHOPPING.nightMarket.points);
  for (let m = 0; m < 600; m += 10) {
    assert.ok(at(m, NONE) >= at(m + 10, NONE));
    assert.ok(at(NONE, m) >= at(NONE, m + 10));
  }
});

test('more shops never lower the shopping score', () => {
  for (let n = 0; n < 20; n++) {
    const at = (supermarkets: number, convenienceStores: number) =>
      scoreShopping({ ...noMarket, supermarkets, convenienceStores })!;
    assert.ok(at(n + 1, 3) >= at(n, 3) && at(2, n + 1) >= at(2, n));
  }
});

test('positive axes start at 0 and cap at 100', () => {
  assert.equal(scoreTransit({ railM: NONE, busStops: 0, youbikeStations: 0 }), 0);
  assert.equal(scoreTransit({ railM: 0, busStops: 999, youbikeStations: 999 }), 100);
  assert.equal(scoreTransit({ railM: 0, busStops: 0, youbikeStations: 0 }), TRANSIT.rail.points);
  assert.equal(scoreShopping({ ...noMarket, supermarkets: 0, convenienceStores: 0 }), 0);
  assert.equal(scoreShopping({ supermarkets: 99, convenienceStores: 99, marketM: 0, nightMarketM: 0 }), 100);
  assert.equal(scoreShopping({ ...noMarket, supermarkets: 1, convenienceStores: 11 }), 36);
  assert.equal(scoreShopping({ ...noMarket, supermarkets: 2, convenienceStores: 16 }), 55);
  assert.equal(
    scoreShopping({ ...noMarket, supermarkets: SHOPPING.supermarket.cap, convenienceStores: 0 }),
    SHOPPING.supermarket.points,
  );
});

test('penalty axes start at 100 and bottom out at 0', () => {
  assert.equal(scoreQuiet(QUIET_CLEAR), 100);
  assert.equal(
    scoreQuiet({ roads: { expressway: 0, primary: 0, secondary: 0 }, nightMarketM: 0, venues: 99, templeM: 0 }),
    100 - QUIET.roads.expressway.maxPenalty - QUIET.nightMarket.maxPenalty - QUIET.temple.maxPenalty,
  );
  const clear = { incinerator: NONE, landfill: NONE, funeral: NONE, substation: NONE, gasStation: NONE, powerTower: NONE, recycling: NONE };
  assert.equal(scoreNuisance(clear), 100);
  assert.equal(scoreNuisance({ incinerator: 0, landfill: 0, funeral: 0, substation: 0, gasStation: 0, powerTower: 0, recycling: 0 }), 0);
  assert.equal(scoreNuisance({ ...clear, funeral: 0 }), 100 - NUISANCE.funeral.maxPenalty);
});

test('quiet counts only the worst road and the larger of the two crowds', () => {
  const roads = { expressway: 200, primary: 30, secondary: 10 };
  const near = quietPenalties({ ...QUIET_CLEAR, roads })!;
  assert.deepEqual([near.road, near.mainRoad], ['primary', QUIET.roads.primary.maxPenalty]);

  const market = quietPenalties({ ...QUIET_CLEAR, nightMarketM: 100, venues: 6 })!;
  assert.deepEqual([market.nightMarket, market.venue], [35, 0]);
  const venues = quietPenalties({ ...QUIET_CLEAR, nightMarketM: 400, venues: 3 })!;
  assert.deepEqual([venues.nightMarket, venues.venue], [0, 15]);
  assert.equal(scoreQuiet({ ...QUIET_CLEAR, roads, nightMarketM: 400, venues: 3, templeM: 175 }), 40);
  assert.equal(quietPenalties(QUIET_CLEAR)!.road, null);
});

test('any missing source makes the whole axis null, never 0', () => {
  assert.equal(scoreTransit({ railM: 0, busStops: null, youbikeStations: 5 }), null);
  assert.equal(scoreTransit({ railM: null, busStops: 5, youbikeStations: 5 }), null);
  assert.equal(scoreShopping({ ...noMarket, supermarkets: 3, convenienceStores: null }), null);
  assert.equal(scoreAir(null), null);
  assert.equal(scoreQuiet({ ...QUIET_CLEAR, roads: null }), null);
  assert.equal(scoreQuiet({ ...QUIET_CLEAR, venues: null }), null);
  assert.equal(
    scoreNuisance({ incinerator: null, landfill: 0, funeral: 0, substation: 0, gasStation: 0, powerTower: 0, recycling: 0 }),
    null,
  );
  assert.equal(scoreDisaster(null), null);
});

test('air matches every breakpoint and interpolates between them', () => {
  for (const { pm25, score } of AIR.breakpoints) assert.equal(scoreAir(pm25), score);
  assert.equal(scoreAir(11), 75);
  assert.equal(scoreAir(0), 100);
  assert.equal(scoreAir(80), 0);
  assert.equal(scoreAir(NaN), null);
  assert.equal(scoreAir(-1), null);
  for (let v = 0; v < 50; v += 0.5) assert.ok(scoreAir(v + 0.5)! <= scoreAir(v)!);
});

test('PM2.5 is weighted by distance and stays within the range of the stations', () => {
  assert.equal(weightedPm25([]), null);
  assert.equal(weightedPm25([{ distanceM: 5000, pm25: 11 }]), 11);
  assert.equal(weightedPm25([{ distanceM: 1000, pm25: 10 }, { distanceM: 1000, pm25: 12 }]), 11);
  const atStation = weightedPm25([{ distanceM: 0, pm25: 10 }, { distanceM: 5000, pm25: 12 }])!;
  assert.ok(atStation >= 10 && atStation < 10.01);
});

test('disaster: the worst hazard counts in full, the others in part', () => {
  const clear = { liquefaction: 0, flood: 0, slope: 0 } as const;
  assert.equal(scoreDisaster(clear), 100);
  for (const level of [1, 2, 3] as Level[]) {
    assert.equal(scoreDisaster({ ...clear, liquefaction: level }), 100 - DISASTER.liquefactionPenalty[level]);
    assert.equal(scoreDisaster({ ...clear, flood: level }), 100 - DISASTER.floodPenalty[level]);
    assert.equal(scoreDisaster({ ...clear, slope: level }), 100 - DISASTER.slopePenalty[level]);
  }
  // 60 + 0.3 × (50 + 40)
  assert.equal(scoreDisaster({ liquefaction: 3, flood: 3, slope: 3 }), 13);
});

test('a higher hazard level never raises the disaster score', () => {
  const levels = [0, 1, 2, 3] as Level[];
  for (const a of levels) for (const b of levels) for (const c of [1, 2, 3] as Level[]) {
    const lower = (c - 1) as Level;
    assert.ok(scoreDisaster({ liquefaction: c, flood: a, slope: b })! <= scoreDisaster({ liquefaction: lower, flood: a, slope: b })!);
    assert.ok(scoreDisaster({ liquefaction: a, flood: b, slope: c })! <= scoreDisaster({ liquefaction: a, flood: b, slope: lower })!);
    assert.ok(scoreDisaster({ liquefaction: a, flood: c, slope: b })! <= scoreDisaster({ liquefaction: a, flood: lower, slope: b })!);
  }
});
