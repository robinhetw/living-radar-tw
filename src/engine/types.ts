import type { AxisId, PointId } from '../config/axes.ts';
import type { District } from '../config/districts.ts';
import type { QUIET } from '../config/scoring.ts';
import type { LatLng } from '../lib/geo.ts';
import type { Cell } from '../lib/grid.ts';
import type { Rank } from '../lib/rank.ts';
import type { RentRecord } from '../lib/rent.ts';
import type { Score } from '../lib/score.ts';

export const KINDS = [
  'rail',
  'bus',
  'youbike',
  'supermarket',
  'convenience',
  'market',
  'mainRoad',
  'nightMarket',
  'venue',
  'temple',
  'incinerator',
  'landfill',
  'funeral',
  'substation',
  'gasStation',
  'powerTower',
  'recycling',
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
  market: 'osm',
  mainRoad: 'osm',
  nightMarket: 'osm',
  venue: 'osm',
  temple: 'osm',
  incinerator: 'incinerator',
  landfill: 'osm',
  funeral: 'osm',
  substation: 'osm',
  gasStation: 'osm',
  powerTower: 'osm',
  recycling: 'osm',
  airStation: 'air',
};

/** OpenStreetMap 檔案內以點位存放的類別；道路另以折線存放。 */
export const OSM_KINDS = [
  'supermarket',
  'convenience',
  'nightMarket',
  'venue',
  'temple',
  'gasStation',
  'substation',
  'funeral',
  'landfill',
  'market',
  'powerTower',
  'recycling',
] as const satisfies readonly Kind[];

/** 明細依軸分組；同一軸內依此順序顯示。 */
export const AXIS_KINDS = {
  transit: ['rail', 'bus', 'youbike'],
  shopping: ['supermarket', 'convenience', 'market', 'nightMarket'],
  quiet: ['mainRoad', 'nightMarket', 'venue', 'temple'],
  nuisance: ['incinerator', 'landfill', 'funeral', 'substation', 'gasStation', 'powerTower', 'recycling'],
} as const satisfies Partial<Record<AxisId, readonly Kind[]>>;
export type FacilityAxis = keyof typeof AXIS_KINDS;

export interface Facility extends LatLng {
  id: number;
  kind: Kind;
  name: string;
  /**
   * 大型墓地與夜市沿範圍取樣的位置。距離以最近的取樣點計算，
   * lat、lng 是其中一點，只用來在地圖上標示。
   */
  samples?: LatLng[];
}

export type RoadClass = keyof (typeof QUIET)['roads'];

/** 簡化過的道路，只用來計算距離與畫在地圖上，沒有路名。 */
export interface Road {
  road: RoadClass;
  line: LatLng[];
}

/** PM2.5 月均值的簡單平均（μg/m³）與有效月數。 */
export interface Pm25History {
  avg12: number;
  months12: number;
  avg36: number;
  months36: number;
}

export interface AirStation {
  pm25: Pm25History;
  /** 只供參考，不計分；沒有讀值時為 null。 */
  current: { aqi: number; ageHours: number } | null;
}

export type NearbyItem = Facility & { distanceM: number };

export interface KindGroup {
  kind: Kind;
  /** 搜尋範圍內的總數；items 只含最近的幾筆。 */
  total: number;
  items: NearbyItem[];
  /** 這一類扣的分數（未捨入）；只有安靜軸提供。 */
  penalty?: number;
}

export type FacilityDetail = { status: 'missing' } | { status: 'empty' } | { status: 'ok'; groups: KindGroup[] };

export type AirDetail =
  | { status: 'missing' }
  | {
      status: 'ok';
      /** 最近的測站與它的長期平均。 */
      station: NearbyItem;
      pm25: Pm25History;
      far: boolean;
      /** 各站近 12 個月平均的最低與最高。 */
      range: [min: number, max: number];
      /** 最近一個有讀值、而且沒有過期的測站；都沒有時為 null。 */
      current: { stationName: string; aqi: number; ageHours: number; stale: boolean } | null;
    };

/** 所選位置所在方格的災害等級，意義見 src/lib/grid.ts。 */
export type HazardLevels = Pick<Cell, 'liquefaction' | 'flood' | 'slope'>;
export type HazardDetail = { status: 'missing' } | ({ status: 'ok' } & HazardLevels);

export type PointDetail = Record<FacilityAxis, FacilityDetail> & {
  air: AirDetail;
  disaster: HazardDetail;
  district: District;
  /** null 為載入失敗。 */
  rent: RentRecord | null;
};

export type Scores = Record<AxisId, Score>;
/** null 為沒有分數，或排名資料沒有載入。 */
export type Ranks = Record<AxisId, Rank | null>;

/** 計分的輸入，隨分數一起回傳供評分原因使用。null 為缺漏，距離 Infinity 為範圍內沒有。 */
export interface AxisInputs {
  transit: { railM: number | null; busStops: number | null; youbikeStations: number | null };
  shopping: {
    supermarkets: number | null;
    convenienceStores: number | null;
    marketM: number | null;
    nightMarketM: number | null;
  };
  /** pm25 為各站近 12 個月平均依距離加權的結果。 */
  air: { pm25: number; stationM: number } | null;
  quiet: {
    /** 各等級道路的最近距離。 */
    roads: Record<RoadClass, number> | null;
    nightMarketM: number | null;
    /** QUIET.venue.radiusM 內的娛樂場所與商場數。 */
    venues: number | null;
    templeM: number | null;
  };
  nuisance: Record<(typeof AXIS_KINDS)['nuisance'][number], number | null>;
  disaster: HazardLevels | null;
}

export type Evaluation = { status: 'outside' } | { status: 'ok'; scores: Scores; ranks: Ranks; inputs: AxisInputs };

export interface Query {
  type: 'query';
  seq: number;
  point: PointId;
  position: LatLng;
  /** 拖曳中只算分數，放開後才需要明細。 */
  withDetail: boolean;
  failedSources: SourceId[];
}

/** 查詢多個位置所在的行政區。 */
export interface Locate {
  type: 'locate';
  id: number;
  positions: LatLng[];
}

export type EngineMessage =
  /** 順序同 positions；不在雙北為 null。 */
  | { type: 'located'; id: number; districts: (District | null)[] }
  | { type: 'facilities'; facilities: Facility[]; roads: Road[] }
  /** 必要的資料無法載入，之後不會再有結果。 */
  | { type: 'error' }
  | {
      type: 'result';
      seq: number;
      point: PointId;
      position: LatLng;
      evaluation: Evaluation;
      /** withDetail 為 false 或位於範圍外時為 null。 */
      detail: PointDetail | null;
    };
