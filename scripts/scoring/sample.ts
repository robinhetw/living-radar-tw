/** 校正與相對排名共用的抽樣：雙北每 200m 一點，只留附近像一般住宅生活圈的地點。 */
import { BBOX, METERS_PER_DEG_LAT, METERS_PER_DEG_LNG } from '../../src/config/scoring.ts';
import type { District } from '../../src/config/districts.ts';
import type { AxisId } from '../../src/config/axes.ts';
import { createEvaluator, districtAt } from '../../src/engine/evaluate.ts';
import type { Dataset } from '../../src/engine/load.ts';
import type { AxisInputs, Scores } from '../../src/engine/types.ts';
import type { LatLng } from '../../src/lib/geo.ts';

const STEP_M = 200;
/**
 * 500m 內至少幾間便利商店才算生活圈。只要求「有公車站或便利商店」時，2.5 萬點多半在郊區與山區，
 * 採買的中位數是 0 分，用來校正或排名都會失真。
 */
export const MIN_CONVENIENCE = 3;

export interface Sample {
  position: LatLng;
  city: District['city'];
  scores: Scores;
  inputs: AxisInputs;
}

/** 有公車站或便利商店的所有取樣點；生活圈是其中的一部分。 */
export function sampleAll(dataset: Dataset): Sample[] {
  const evaluate = createEvaluator(dataset);
  const samples: Sample[] = [];
  const [stepLat, stepLng] = [STEP_M / METERS_PER_DEG_LAT, STEP_M / METERS_PER_DEG_LNG];
  for (let lat = BBOX.minLat + stepLat / 2; lat < BBOX.maxLat; lat += stepLat) {
    for (let lng = BBOX.minLng + stepLng / 2; lng < BBOX.maxLng; lng += stepLng) {
      const position = { lat, lng };
      const { evaluation } = evaluate(position, [], false);
      if (evaluation.status !== 'ok') continue;
      const { inputs, scores } = evaluation;
      if (!inputs.transit.busStops && !inputs.shopping.convenienceStores) continue;
      samples.push({ position, city: districtAt(dataset.grid, position)!.city, scores, inputs });
    }
  }
  return samples;
}

export const isNeighborhood = ({ inputs }: Sample): boolean =>
  (inputs.shopping.convenienceStores ?? 0) >= MIN_CONVENIENCE;

export interface Distribution {
  count: number;
  /** 0–9、10–19……90–100 分各占多少（%）。 */
  bands: number[];
  median: number;
  atLeast80: number;
  perfect: number;
}

/** 沒有分數（資料缺漏或尚未接入）時為 null。 */
export function distribution(samples: readonly Sample[], axis: AxisId): Distribution | null {
  const scores = samples.flatMap((s) => s.scores[axis] ?? []).sort((a, b) => a - b);
  if (scores.length === 0) return null;
  const share = (matches: (score: number) => boolean) =>
    Math.round((1000 * scores.filter(matches).length) / scores.length) / 10;
  return {
    count: scores.length,
    bands: Array.from({ length: 10 }, (_, i) => share((s) => Math.min(Math.floor(s / 10), 9) === i)),
    median: scores[Math.floor(scores.length / 2)]!,
    atLeast80: share((s) => s >= 80),
    perfect: share((s) => s === 100),
  };
}
