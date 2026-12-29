/**
 * 各類筆數的下限，約為 2026-12 實際數量的六成。低於下限代表來源或規則有變：
 * 少了設施，嫌惡與安靜反而會得到高分，因此直接停止建置，查明原因後才調整。
 */
import type { Kind, RoadClass } from '../../src/engine/types.ts';

const MIN_COUNT: Record<Exclude<Kind, 'mainRoad'> | RoadClass, number> = {
  rail: 120,
  bus: 5_000,
  youbike: 2_000,
  incinerator: 4,
  landfill: 2,
  airStation: 13,
  supermarket: 480,
  convenience: 2_200,
  market: 80,
  powerTower: 1_900,
  recycling: 20,
  nightMarket: 19,
  venue: 270,
  temple: 1_100,
  gasStation: 160,
  substation: 80,
  funeral: 320,
  expressway: 310,
  primary: 70,
  secondary: 200,
};

/** 檢查筆數後原樣傳回；一處設施的多個取樣點、同一條道路的多個轉折點都算一筆。 */
export function atLeast<T extends { length: number }>(kind: keyof typeof MIN_COUNT, items: T, count = items.length): T {
  if (count < MIN_COUNT[kind]) throw new Error(`${kind} 只有 ${count} 筆，低於下限 ${MIN_COUNT[kind]}`);
  return items;
}
