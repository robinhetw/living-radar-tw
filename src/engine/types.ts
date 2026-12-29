import type { AxisId, PointId } from '../config/axes.ts';
import type { District } from '../config/districts.ts';
import type { LatLng } from '../lib/geo.ts';
import type { Level } from '../lib/grid.ts';
import type { RentRecord } from '../lib/rent.ts';
import type { Score } from '../lib/score.ts';

export const KINDS = [
  'rail',
  'bus',
  'youbike',
  'supermarket',
  'convenience',
  'elevatedRoad',
  'nightMarket',
  'temple',
  'incinerator',
  'funeral',
  'substation',
  'gasStation',
  'airStation',
] as const;
export type Kind = (typeof KINDS)[number];

/** 可獨立失敗的資料來源。 */
export const SOURCES = ['rail', 'bus', 'youbike', 'osm', 'incinerator', 'air', 'hazard'] as const;
export type SourceId = (typeof SOURCES)[number];

export const KIND_SOURCE: Record<Kind, SourceId> = {
  rail: 'rail',
  bus: 'bus',
  youbike: 'youbike',
  supermarket: 'osm',
  convenience: 'osm',
  elevatedRoad: 'osm',
  nightMarket: 'osm',
  temple: 'osm',
  incinerator: 'incinerator',
  funeral: 'osm',
  substation: 'osm',
  gasStation: 'osm',
  airStation: 'air',
};

/** 明細依軸分組；同一軸內依此順序顯示。 */
export const AXIS_KINDS = {
  transit: ['rail', 'bus', 'youbike'],
  shopping: ['supermarket', 'convenience'],
  quiet: ['elevatedRoad', 'nightMarket', 'temple'],
  nuisance: ['incinerator', 'funeral', 'substation', 'gasStation'],
} as const satisfies Partial<Record<AxisId, readonly Kind[]>>;
export type FacilityAxis = keyof typeof AXIS_KINDS;

export interface Facility extends LatLng {
  id: number;
  kind: Kind;
  name: string;
}

export interface AirStation {
  aqi: number;
  ageHours: number;
}

export type NearbyItem = Facility & { distanceM: number };

export interface KindGroup {
  kind: Kind;
  /** 搜尋範圍內的總數；items 只含最近的幾筆。 */
  total: number;
  items: NearbyItem[];
}

export type FacilityDetail = { status: 'missing' } | { status: 'empty' } | { status: 'ok'; groups: KindGroup[] };

export type AirDetail =
  | { status: 'missing' }
  | { status: 'ok'; station: NearbyItem; aqi: number; ageHours: number; far: boolean; stale: boolean };

export type HazardDetail = { status: 'missing' } | { status: 'ok'; liquefaction: Level; flood: Level };

export type PointDetail = Record<FacilityAxis, FacilityDetail> & {
  air: AirDetail;
  disaster: HazardDetail;
  district: District;
  rent: RentRecord | null;
};

export type Scores = Record<AxisId, Score>;

/** 計分的輸入，隨分數一起回傳供評分原因使用。null 為缺漏，距離 Infinity 為範圍內沒有。 */
export interface AxisInputs {
  transit: { railM: number | null; busStops: number | null; youbikeStations: number | null };
  shopping: { supermarkets: number | null; convenienceStores: number | null };
  air: (AirStation & { stationM: number }) | null;
  quiet: { elevatedRoadM: number | null; nightMarketM: number | null; temples: number | null };
  nuisance: Record<(typeof AXIS_KINDS)['nuisance'][number], number | null>;
  disaster: { liquefaction: Level; flood: Level } | null;
}

export type Evaluation = { status: 'outside' } | { status: 'ok'; scores: Scores; inputs: AxisInputs };

export interface Query {
  type: 'query';
  seq: number;
  point: PointId;
  position: LatLng;
  /** 拖曳中只算分數，放開後才需要明細。 */
  withDetail: boolean;
  failedSources: SourceId[];
}

export type EngineMessage =
  | { type: 'facilities'; facilities: Facility[] }
  | {
      type: 'result';
      seq: number;
      point: PointId;
      position: LatLng;
      evaluation: Evaluation;
      /** withDetail 為 false 或位於範圍外時為 null。 */
      detail: PointDetail | null;
    };
