/**
 * 六軸評分的純函式。公式說明與所有常數見 src/config/scoring.ts。
 *
 * 輸入慣例
 * - null：該來源載入失敗或缺漏，整軸回傳 null。
 * - 距離為 Infinity：來源正常，但搜尋範圍內沒有這類設施。
 */
import { AIR, DISASTER, NUISANCE, QUIET, SHOPPING, TRANSIT } from '../config/scoring.ts';
import type { AxisInputs, HazardLevels, RoadClass, Scores } from '../engine/types.ts';

export type Score = number | null;

export function saturate(n: number, cap: number): number {
  return Math.min(n / cap, 1);
}

/** 邊際遞減：越多越好，但每多一個增加的分數越來越少。 */
export function grow(n: number, cap: number): number {
  return Math.min((1 - Math.exp((-2 * n) / cap)) / (1 - Math.exp(-2)), 1);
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
      TRANSIT.bus.points * grow(busStops, TRANSIT.bus.cap) +
      TRANSIT.youbike.points * grow(youbikeStations, TRANSIT.youbike.cap),
  );
}

export function scoreShopping(input: AxisInputs['shopping']): Score {
  const { supermarkets, convenienceStores, marketM, nightMarketM } = input;
  if (supermarkets === null || convenienceStores === null || marketM === null || nightMarketM === null) return null;
  return finish(
    SHOPPING.supermarket.points * saturate(supermarkets, SHOPPING.supermarket.cap) +
      SHOPPING.convenience.points * saturate(convenienceStores, SHOPPING.convenience.cap) +
      Math.max(
        SHOPPING.market.points * falloff(marketM, SHOPPING.market),
        SHOPPING.nightMarket.points * falloff(nightMarketM, SHOPPING.nightMarket),
      ),
  );
}

/** 各測站的 PM2.5 平均依距離加權；沒有測站時為 null。 */
export function weightedPm25(stations: readonly { distanceM: number; pm25: number }[]): number | null {
  let [sum, weights] = [0, 0];
  for (const { distanceM, pm25 } of stations) {
    const weight = 1 / Math.max(distanceM, AIR.idw.minDistanceM) ** AIR.idw.power;
    sum += weight * pm25;
    weights += weight;
  }
  return weights === 0 ? null : sum / weights;
}

export function scoreAir(pm25: number | null): Score {
  if (pm25 === null || !Number.isFinite(pm25) || pm25 < 0) return null;
  let previous: { pm25: number; score: number } = AIR.breakpoints[0];
  for (const point of AIR.breakpoints) {
    if (pm25 <= point.pm25) {
      const span = point.pm25 - previous.pm25;
      const ratio = span === 0 ? 0 : (pm25 - previous.pm25) / span;
      return finish(previous.score + ratio * (point.score - previous.score));
    }
    previous = point;
  }
  return finish(previous.score);
}

export interface QuietPenalties {
  /** 扣分最多的道路等級；null 為附近沒有會扣分的道路。 */
  road: RoadClass | null;
  mainRoad: number;
  nightMarket: number;
  venue: number;
  temple: number;
}

/** 安靜軸各項的扣分。夜市與娛樂商圈只計較多的一項，另一項為 0。 */
export function quietPenalties({ roads, nightMarketM, venues, templeM }: AxisInputs['quiet']): QuietPenalties | null {
  if (roads === null || nightMarketM === null || venues === null || templeM === null) return null;
  let road: RoadClass | null = null;
  let mainRoad = 0;
  for (const name of Object.keys(QUIET.roads) as RoadClass[]) {
    const penalty = QUIET.roads[name].maxPenalty * falloff(roads[name], QUIET.roads[name]);
    if (penalty > mainRoad) [road, mainRoad] = [name, penalty];
  }
  const nightMarket = QUIET.nightMarket.maxPenalty * falloff(nightMarketM, QUIET.nightMarket);
  const venue = QUIET.venue.maxPenalty * saturate(venues, QUIET.venue.cap);
  return {
    road,
    mainRoad,
    nightMarket: nightMarket >= venue ? nightMarket : 0,
    venue: venue > nightMarket ? venue : 0,
    temple: QUIET.temple.maxPenalty * falloff(templeM, QUIET.temple),
  };
}

export function scoreQuiet(input: AxisInputs['quiet']): Score {
  const penalties = quietPenalties(input);
  if (penalties === null) return null;
  const { mainRoad, nightMarket, venue, temple } = penalties;
  return finish(100 - mainRoad - nightMarket - venue - temple);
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

export function scoreDisaster(levels: HazardLevels | null): Score {
  if (levels === null) return null;
  const penalties: number[] = [
    DISASTER.floodPenalty[levels.flood],
    DISASTER.slopePenalty[levels.slope],
    DISASTER.liquefactionPenalty[levels.liquefaction],
  ];
  const worst = Math.max(...penalties);
  const others = penalties.reduce((sum, p) => sum + p, 0) - worst;
  return finish(100 - worst - DISASTER.otherShare * others);
}

export function scoreInputs(inputs: AxisInputs): Scores {
  return {
    transit: scoreTransit(inputs.transit),
    shopping: scoreShopping(inputs.shopping),
    air: scoreAir(inputs.air?.pm25 ?? null),
    quiet: scoreQuiet(inputs.quiet),
    nuisance: scoreNuisance(inputs.nuisance),
    disaster: scoreDisaster(inputs.disaster),
  };
}
