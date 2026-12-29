import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AIR, DISASTER, NUISANCE, QUIET, SHOPPING, TRANSIT } from '../config/scoring.ts';
import type { Level } from './grid.ts';
import {
  decay,
  saturate,
  scoreAir,
  scoreDisaster,
  scoreNuisance,
  scoreQuiet,
  scoreShopping,
  scoreTransit,
} from './score.ts';

const NONE = Infinity;

test('saturate caps at 1 and decay is linear between its limits', () => {
  assert.equal(saturate(0, 5), 0);
  assert.equal(saturate(99, 5), 1);
  assert.equal(decay(200, 200, 800), 1);
  assert.equal(decay(500, 200, 800), 0.5);
  assert.equal(decay(800, 200, 800), 0);
  assert.equal(decay(NONE, 200, 800), 0);
});

test('positive axes start at 0 and cap at 100', () => {
  assert.equal(scoreTransit({ railM: NONE, busStops: 0, youbikeStations: 0 }), 0);
  assert.equal(scoreTransit({ railM: 0, busStops: 999, youbikeStations: 999 }), 100);
  assert.equal(scoreTransit({ railM: 0, busStops: 0, youbikeStations: 0 }), TRANSIT.rail.points);
  assert.equal(scoreShopping({ supermarkets: 0, convenienceStores: 0 }), 0);
  assert.equal(scoreShopping({ supermarkets: 99, convenienceStores: 99 }), 100);
  // 校正測點：劍潭站與士林站的實際數量。
  assert.equal(scoreShopping({ supermarkets: 1, convenienceStores: 11 }), 47);
  assert.equal(scoreShopping({ supermarkets: 2, convenienceStores: 16 }), 73);
  assert.equal(
    scoreShopping({ supermarkets: SHOPPING.supermarket.cap, convenienceStores: 0 }),
    SHOPPING.supermarket.points,
  );
});

test('penalty axes start at 100 and bottom out at 0', () => {
  assert.equal(scoreQuiet({ elevatedRoadM: NONE, nightMarketM: NONE, temples: 0 }), 100);
  assert.equal(scoreQuiet({ elevatedRoadM: 0, nightMarketM: 0, temples: 99 }), 0);
  assert.equal(
    scoreQuiet({ elevatedRoadM: 0, nightMarketM: NONE, temples: 0 }),
    100 - QUIET.elevatedRoad.maxPenalty,
  );
  const clear = { incinerator: NONE, funeral: NONE, substation: NONE, gasStation: NONE };
  assert.equal(scoreNuisance(clear), 100);
  assert.equal(scoreNuisance({ incinerator: 0, funeral: 0, substation: 0, gasStation: 0 }), 0);
  assert.equal(scoreNuisance({ ...clear, funeral: 0 }), 100 - NUISANCE.funeral.maxPenalty);
});

test('any missing source makes the whole axis null, never 0', () => {
  assert.equal(scoreTransit({ railM: 0, busStops: null, youbikeStations: 5 }), null);
  assert.equal(scoreTransit({ railM: null, busStops: 5, youbikeStations: 5 }), null);
  assert.equal(scoreShopping({ supermarkets: 3, convenienceStores: null }), null);
  assert.equal(scoreAir(null), null);
  assert.equal(scoreQuiet({ elevatedRoadM: 0, nightMarketM: 0, temples: null }), null);
  assert.equal(
    scoreNuisance({ incinerator: null, funeral: 0, substation: 0, gasStation: 0 }),
    null,
  );
  assert.equal(scoreDisaster(null), null);
});

test('air matches every breakpoint and interpolates between them', () => {
  for (const { aqi, score } of AIR.breakpoints) assert.equal(scoreAir({ aqi, ageHours: 0 }), score);
  assert.equal(scoreAir({ aqi: 75, ageHours: 0 }), Math.round((85 + 60) / 2));
  assert.equal(scoreAir({ aqi: 500, ageHours: 0 }), 0);
});

test('air is null when expired or invalid, but still scored when only stale', () => {
  assert.equal(scoreAir({ aqi: 50, ageHours: AIR.expireAfterHours + 1 }), null);
  assert.equal(scoreAir({ aqi: 50, ageHours: AIR.staleAfterHours + 1 }), 85);
  assert.equal(scoreAir({ aqi: NaN, ageHours: 0 }), null);
  assert.equal(scoreAir({ aqi: -1, ageHours: 0 }), null);
});

test('disaster subtracts both level penalties; liquefaction 0 is still scored', () => {
  for (const liquefaction of [0, 1, 2, 3] as Level[]) {
    for (const flood of [0, 1, 2, 3] as Level[]) {
      assert.equal(
        scoreDisaster({ liquefaction, flood }),
        100 - DISASTER.liquefactionPenalty[liquefaction] - DISASTER.floodPenalty[flood],
      );
    }
  }
});
