/** public/data/ 內各檔案的格式。產生方式見 scripts/data/build.ts。 */
import type { PackedLines, PackedPoints } from '../lib/packed.ts';
import type { AxisId } from '../config/axes.ts';
import type { ScoreCounts } from '../lib/rank.ts';
import type { RentRecord } from '../lib/rent.ts';
import type { OSM_KINDS, Pm25History, RoadClass } from './types.ts';

interface GridSize {
  rows: number;
  cols: number;
}

export type DistrictFile = GridSize & { district: string };
export type HazardFile = GridSize & { liquefaction: string; flood: string; slope: string };

/** 同一處的多個取樣點共用名稱「名稱 + 分隔字元 + 編號」；名稱經過清理，不會含有這個字元。 */
export const PLACE_SEPARATOR = '\t';

export interface OsmFile {
  sourceTimestamp: string;
  points: Record<(typeof OSM_KINDS)[number], PackedPoints>;
  roads: Record<RoadClass, PackedLines>;
}

/** 由排程產生，可能不存在。 */
export interface AqiFile {
  /** ISO 8601，含時區。 */
  publishedAt: string;
  stations: { id: string; name: string; lat: number; lng: number; aqi: number }[];
}

/** 計分用的一般測站。 */
export type AirHistoryFile = { id: string; name: string; lat: number; lng: number; pm25: Pm25History }[];

/** 各軸的分數分布；尚未接入的軸沒有。產生方式見 scripts/scoring/ranking.ts。 */
export type RankingFile = Partial<Record<AxisId, ScoreCounts>>;

/** 順序同 DISTRICTS。 */
export type RentFile = RentRecord[];
