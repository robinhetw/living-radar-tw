/**
 * Stage 2 的假資料：固定種子，每次產生的結果相同。Stage 3 以真實資料檔取代整個檔案。
 *
 * 位置、數量、行政區界線、災害等級與租金都是虛構的，只求在五個測點附近看起來合理。
 * 所有名稱都含「示意」，避免被當成真實地點。
 */
import { DISTRICTS } from '../config/districts.ts';
import { CALIBRATION_POINTS } from '../config/scoring.ts';
import { distanceM, offsetM, type LatLng } from '../lib/geo.ts';
import { cellCenter, encodeCell, GRID_COLS, GRID_ROWS, type Level } from '../lib/grid.ts';
import type { Percentiles, RentRecord } from '../lib/rent.ts';
import type { AirStation, Facility, Kind } from './types.ts';

export interface Dataset {
  facilities: Facility[];
  /** 以 Facility.id 查詢測站讀值。 */
  airStations: Map<number, AirStation>;
  grid: Uint16Array;
  rents: RentRecord[];
}

/** mulberry32 虛擬亂數。 */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 行政區的粗略中心，順序同 DISTRICTS；網格以最近的中心決定行政區。 */
const DISTRICT_CENTERS: readonly (readonly [lat: number, lng: number])[] = [
  [25.055, 121.56], [25.032, 121.57], [25.026, 121.543], [25.07, 121.54], [25.03, 121.522],
  [25.075, 121.513], [25.033, 121.5], [24.99, 121.57], [25.045, 121.61], [25.08, 121.59],
  [25.095, 121.525], [25.135, 121.5],
  [25.012, 121.46], [25.065, 121.488], [24.995, 121.5], [25.008, 121.516], [25.035, 121.44],
  [24.945, 121.54], [24.985, 121.41], [24.955, 121.35], [24.91, 121.38], [25.18, 121.45],
  [25.07, 121.65], [25.11, 121.81], [24.965, 121.445], [25.09, 121.47], [25.09, 121.435],
  [25.06, 121.42], [25.08, 121.38], [25.0, 121.615], [24.96, 121.65], [24.92, 121.72],
  [25.24, 121.5], [25.275, 121.57], [25.14, 121.4], [25.025, 121.75], [25.03, 121.86],
  [25.02, 121.93], [25.22, 121.63], [25.17, 121.66], [24.8, 121.55],
];

/** 基隆、桃園、宜蘭與外海；最近中心落在這裡的網格為行政區代碼 0。 */
const OUTSIDE_CENTERS: readonly (readonly [lat: number, lng: number])[] = [
  [25.13, 121.74], [25.06, 121.3], [25.0, 121.3], [24.9, 121.3], [24.8, 121.33],
  [24.75, 121.75], [24.85, 121.85], [24.8, 121.95], [24.93, 121.93], [25.15, 121.3],
  [25.22, 121.35], [25.29, 121.3], [25.28, 121.75], [25.2, 121.8], [25.2, 121.95], [25.1, 121.97],
];

const toPoint = ([lat, lng]: readonly [number, number]): LatLng => ({ lat, lng });

/** 每個點位群的設施數量；約四成落在中心 500m 內。 */
type Mix = Partial<Record<Kind, number>>;

const STATION_MIX: Record<(typeof CALIBRATION_POINTS)[number]['id'], Mix> = {
  shilin: { bus: 26, youbike: 9, supermarket: 6, convenience: 20, temple: 7, gasStation: 2, substation: 1 },
  jiantan: { bus: 22, youbike: 8, supermarket: 4, convenience: 14, temple: 5, gasStation: 1 },
  'taipei-main': { bus: 34, youbike: 13, supermarket: 5, convenience: 28, temple: 3, substation: 1 },
  ximen: { bus: 24, youbike: 12, supermarket: 6, convenience: 26, temple: 9 },
  banqiao: { bus: 30, youbike: 11, supermarket: 7, convenience: 22, temple: 4, gasStation: 2 },
};
const URBAN_MIX: Mix = { rail: 1, bus: 22, youbike: 8, supermarket: 5, convenience: 14, temple: 6, gasStation: 2, substation: 1 };
const RURAL_MIX: Mix = { bus: 9, supermarket: 1, convenience: 3, temple: 4, gasStation: 1 };

/** 依 DISTRICTS 的索引；其餘行政區視為市區。 */
const RURAL_NAMES = new Set(
  '瑞芳區 石碇區 坪林區 三芝區 石門區 八里區 平溪區 雙溪區 貢寮區 金山區 萬里區 烏來區 深坑區'.split(' '),
);

const LANDMARKS: readonly [kind: Kind, lat: number, lng: number][] = [
  ['nightMarket', 25.0878, 121.5243],
  ['nightMarket', 25.0455, 121.5045],
  ['nightMarket', 25.0205, 121.4602],
  ['nightMarket', 25.0556, 121.5155],
  ['incinerator', 25.1075, 121.4995],
  ['incinerator', 25.0045, 121.5705],
  ['incinerator', 24.973, 121.4205],
  ['funeral', 25.0632, 121.5368],
  ['funeral', 25.0305, 121.4555],
  ['funeral', 25.006, 121.5575],
];

/** 示意高架道路的折線，每 50m 取樣。 */
const ELEVATED_ROADS: readonly (readonly [lat: number, lng: number])[][] = [
  [[25.0503, 121.504], [25.0499, 121.517], [25.0482, 121.545], [25.0484, 121.57]],
  [[25.107, 121.5215], [25.093, 121.5225], [25.083, 121.5275], [25.073, 121.531], [25.05, 121.5335]],
  [[25.034, 121.4495], [25.0185, 121.4665], [25.0035, 121.4765]],
];

const KIND_LABEL: Record<Kind, string> = {
  rail: '示意車站',
  bus: '示意公車站',
  youbike: '示意 YouBike 站',
  supermarket: '示意超市',
  convenience: '示意便利商店',
  elevatedRoad: '示意高架道路',
  nightMarket: '示意夜市',
  temple: '示意宮廟',
  incinerator: '示意焚化廠',
  funeral: '示意殯葬設施',
  substation: '示意變電所',
  gasStation: '示意加油站',
  airStation: '示意測站',
};

function createFacilities(): Pick<Dataset, 'facilities' | 'airStations'> {
  const random = createRandom(25_121);
  const facilities: Facility[] = [];
  const airStations = new Map<number, AirStation>();
  const counters: Partial<Record<Kind, number>> = {};

  function nextName(kind: Kind): string {
    const n = (counters[kind] = (counters[kind] ?? 0) + 1);
    return `${KIND_LABEL[kind]} ${n}`;
  }
  function add(kind: Kind, p: LatLng, name = nextName(kind)): number {
    const id = facilities.length;
    facilities.push({ id, kind, name, lat: p.lat, lng: p.lng });
    return id;
  }
  function addCluster(center: LatLng, radiusM: number, mix: Mix): void {
    for (const [kind, count] of Object.entries(mix) as [Kind, number][]) {
      for (let i = 0; i < count; i++) {
        const angle = random() * 2 * Math.PI;
        const r = radiusM * random();
        const p = offsetM(center, r * Math.cos(angle), r * Math.sin(angle));
        const name = nextName(kind);
        add(kind, p, name);
        // 去返程站牌同名，用來驗證公車以站名去重。
        if (kind === 'bus') add(kind, offsetM(p, 25, 10), name);
      }
    }
  }

  for (const point of CALIBRATION_POINTS) {
    add('rail', offsetM(point, 40, 30), `${point.name}（示意）`);
    addCluster(point, 1250, STATION_MIX[point.id]);
  }
  DISTRICT_CENTERS.forEach((center, index) => {
    const rural = RURAL_NAMES.has(DISTRICTS[index]?.name ?? '');
    addCluster(toPoint(center), rural ? 1200 : 1800, rural ? RURAL_MIX : URBAN_MIX);
    if (index % 3 === 0) {
      const id = add('airStation', offsetM(toPoint(center), 300, -200));
      airStations.set(id, { aqi: Math.round(32 + random() * 50), ageHours: 2 });
    }
  });
  for (const [kind, lat, lng] of LANDMARKS) add(kind, { lat, lng });
  for (const line of ELEVATED_ROADS) {
    const name = nextName('elevatedRoad');
    for (let i = 1; i < line.length; i++) {
      const from = toPoint(line[i - 1]!);
      const to = toPoint(line[i]!);
      const steps = Math.ceil(distanceM(from, to) / 50);
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        add(
          'elevatedRoad',
          { lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t },
          name,
        );
      }
    }
  }
  return { facilities, airStations };
}

const BASIN_CENTER: LatLng = { lat: 25.055, lng: 121.5 };

function hazardLevels(p: LatLng): { liquefaction: Level; flood: Level } {
  const fromBasinKm = distanceM(p, BASIN_CENTER) / 1000;
  const wave = (scale: number, shift: number) =>
    (Math.sin(p.lat * scale + shift) + Math.cos(p.lng * scale * 0.9 - shift)) / 2;
  // 盆地外視為沒有液化評估資料。
  const liquefaction = fromBasinKm > 11 ? 0 : wave(260, 1) > 0.35 ? 3 : wave(260, 1) > -0.3 ? 2 : 1;
  const f = wave(610, 2);
  const flood = f > 0.8 ? 3 : f > 0.6 ? 2 : f > 0.35 ? 1 : 0;
  return { liquefaction, flood };
}

/** 行政區以 500m 方塊粗略指定，避免逐格比對所有中心。 */
const BLOCK = 5;

function createGrid(): Uint16Array {
  const centers = [...DISTRICT_CENTERS, ...OUTSIDE_CENTERS].map(toPoint);
  const blockCols = Math.ceil(GRID_COLS / BLOCK);
  const districts = new Uint8Array(Math.ceil(GRID_ROWS / BLOCK) * blockCols);
  districts.forEach((_, block) => {
    const p = cellCenter(
      Math.floor(block / blockCols) * BLOCK + 2,
      (block % blockCols) * BLOCK + 2,
    );
    const distances = centers.map((center) => distanceM(p, center));
    const nearest = distances.indexOf(Math.min(...distances));
    districts[block] = nearest < DISTRICTS.length ? nearest + 1 : 0;
  });

  return Uint16Array.from({ length: GRID_ROWS * GRID_COLS }, (_, cell) => {
    const row = Math.floor(cell / GRID_COLS);
    const col = cell % GRID_COLS;
    const district = districts[Math.floor(row / BLOCK) * blockCols + Math.floor(col / BLOCK)]!;
    return district === 0 ? 0 : encodeCell({ district, ...hazardLevels(cellCenter(row, col)) });
  });
}

function createRents(): RentRecord[] {
  const random = createRandom(4_137);
  return DISTRICTS.flatMap(({ city, name }, index) => {
    const taipei = city === '台北市';
    const rural = RURAL_NAMES.has(name);
    const base = (taipei ? 30_000 : rural ? 12_000 : 21_000) * (0.85 + random() * 0.4);
    const spread = (median: number): Percentiles =>
      [0.78, 1, 1.32].map((r) => Math.round((median * r) / 500) * 500) as unknown as Percentiles;
    const record: RentRecord = {
      // 刻意混用「臺」與「台」，驗證比對時的統一。
      city: taipei && index % 2 === 0 ? '臺北市' : city,
      district: name,
      wholeUnit: spread(base),
      studio: spread(base * 0.5),
    };
    // 烏來區刻意沒有資料，用來顯示查無統計的狀態。
    return name === '烏來區' ? [] : [record];
  });
}

export function createFakeDataset(): Dataset {
  return { ...createFacilities(), grid: createGrid(), rents: createRents() };
}
