/**
 * 六軸評分的純函式。公式說明與所有常數見 src/config/scoring.ts。
 *
 * 輸入慣例
 * - null：該來源載入失敗或缺漏，整軸回傳 null。
 * - 距離為 Infinity：來源正常，但搜尋範圍內沒有這類設施。
 */
import { AIR, DISASTER, NUISANCE, QUIET, SHOPPING, TRANSIT } from '../config/scoring.ts';
import type { AxisInputs, Scores } from '../engine/types.ts';
import type { Level } from './grid.ts';

export type Score = number | null;

export function saturate(n: number, cap: number): number {
  return Math.min(n / cap, 1);
}

export function decay(d: number, full: number, zero: number): number {
  if (d <= full) return 1;
  if (d >= zero) return 0;
  return (zero - d) / (zero - full);
}

function finish(raw: number): number {
  return Math.round(Math.min(Math.max(raw, 0), 100));
}

interface Falloff {
  fullWithinM: number;
  zeroAtM: number;
}

function falloff(d: number, { fullWithinM, zeroAtM }: Falloff): number {
  return decay(d, fullWithinM, zeroAtM);
}

export function scoreTransit(input: {
  railM: number | null;
  busStops: number | null;
  youbikeStations: number | null;
}): Score {
  const { railM, busStops, youbikeStations } = input;
  if (railM === null || busStops === null || youbikeStations === null) return null;
  return finish(
    TRANSIT.rail.points * falloff(railM, TRANSIT.rail) +
      TRANSIT.bus.points * saturate(busStops, TRANSIT.bus.cap) +
      TRANSIT.youbike.points * saturate(youbikeStations, TRANSIT.youbike.cap),
  );
}

export function scoreShopping(input: {
  supermarkets: number | null;
  convenienceStores: number | null;
}): Score {
  const { supermarkets, convenienceStores } = input;
  if (supermarkets === null || convenienceStores === null) return null;
  return finish(
    SHOPPING.supermarket.points * saturate(supermarkets, SHOPPING.supermarket.cap) +
      SHOPPING.convenience.points * saturate(convenienceStores, SHOPPING.convenience.cap),
  );
}

export function scoreAir(reading: { aqi: number; ageHours: number } | null): Score {
  if (reading === null || reading.ageHours > AIR.expireAfterHours) return null;
  const { aqi } = reading;
  if (!Number.isFinite(aqi) || aqi < 0) return null;
  let previous: { aqi: number; score: number } = AIR.breakpoints[0];
  for (const point of AIR.breakpoints) {
    if (aqi <= point.aqi) {
      const span = point.aqi - previous.aqi;
      const ratio = span === 0 ? 0 : (aqi - previous.aqi) / span;
      return finish(previous.score + ratio * (point.score - previous.score));
    }
    previous = point;
  }
  return finish(previous.score);
}

export function scoreQuiet(input: {
  elevatedRoadM: number | null;
  nightMarketM: number | null;
  temples: number | null;
}): Score {
  const { elevatedRoadM, nightMarketM, temples } = input;
  if (elevatedRoadM === null || nightMarketM === null || temples === null) return null;
  return finish(
    100 -
      QUIET.elevatedRoad.maxPenalty * falloff(elevatedRoadM, QUIET.elevatedRoad) -
      QUIET.nightMarket.maxPenalty * falloff(nightMarketM, QUIET.nightMarket) -
      QUIET.temple.maxPenalty * saturate(temples, QUIET.temple.cap),
  );
}

export function scoreNuisance(input: Record<keyof typeof NUISANCE, number | null>): Score {
  let raw = 100;
  for (const kind of Object.keys(NUISANCE) as (keyof typeof NUISANCE)[]) {
    const nearestM = input[kind];
    if (nearestM === null) return null;
    raw -= NUISANCE[kind].maxPenalty * falloff(nearestM, NUISANCE[kind]);
  }
  return finish(raw);
}

export function scoreDisaster(levels: { liquefaction: Level; flood: Level } | null): Score {
  if (levels === null) return null;
  return finish(
    100 -
      DISASTER.liquefactionPenalty[levels.liquefaction] -
      DISASTER.floodPenalty[levels.flood],
  );
}

export function scoreInputs(inputs: AxisInputs): Scores {
  return {
    transit: scoreTransit(inputs.transit),
    shopping: scoreShopping(inputs.shopping),
    air: scoreAir(inputs.air),
    quiet: scoreQuiet(inputs.quiet),
    nuisance: scoreNuisance(inputs.nuisance),
    disaster: scoreDisaster(inputs.disaster),
  };
}
