/**
 * 驗證 public/data/ 的網格與點位。用法：npm run data:check（需要 raw-data/）。
 *
 * 網格以另一種方法核對：對原始多邊形逐點計算繞數（winding number），不使用 raster.ts 的掃描線。
 * 100m 網格必然在邊界附近與原始圖形不同，因此分成「離邊界 100m 內」與「其餘」統計。
 */
import { existsSync, readFileSync } from 'node:fs';
import Flatbush from 'flatbush';
import {
  BBOX,
  METERS_PER_DEG_LAT,
  METERS_PER_DEG_LNG,
  QUIET,
  RAIL_SEARCH_RADIUS_M,
  SCAN_RADIUS_M,
} from '../../src/config/scoring.ts';
import type { Road, RoadClass } from '../../src/engine/types.ts';
import { distanceM, inBbox, nearestOnLine, offsetM, type LatLng } from '../../src/lib/geo.ts';
import { cellCenter, cellIndex, CELL_M, decodeCell, GRID_COLS, GRID_ROWS } from '../../src/lib/grid.ts';
import { createEvaluator } from '../../src/engine/evaluate.ts';
import { loadDataset } from '../../src/engine/load.ts';
import { clipToSearchArea } from './clip.ts';
import { DISTRICT_SHARE, districtCode, floodLevel, HAZARD_SHARE, liquefactionLevel, SLOPE_SOURCES, type Feature } from './grid.ts';
import { polygonsOf, SUB } from './raster.ts';
import { splitLines, type RawRoadPoint } from './roads.ts';

const RAW = 'raw-data/data-prep';
const POINTS = 200_000;
const CELLS = 2_000;
/** 每個抽查的方格取 SAMPLES × SAMPLES 點，與產生網格的 10 × 10 錯開。 */
const SAMPLES = 13;

let seed = 20_261_229;
/** mulberry32 虛擬亂數，每次執行的抽樣相同。 */
function random(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  ring: number;
}

/** 由原始圖形查詢某點的值，以及某點是否在任何邊界附近。座標換成公尺。 */
function createTruth(name: string, valueOf: (p: Record<string, unknown>) => number) {
  return truthOf(readFeatures(name), valueOf);
}

const readFeatures = (name: string) =>
  (JSON.parse(readFileSync(`${RAW}/${name}.geojson`, 'utf8')) as { features: Feature[] }).features;

function truthOf(features: Feature[], valueOf: (p: Record<string, unknown>) => number) {
  const rings: { polygon: number; isHole: boolean }[] = [];
  const values: number[] = [];
  const segments: Segment[] = [];
  for (const { geometry, properties } of features) {
    for (const polygon of polygonsOf(geometry)) {
      polygon.forEach((points, r) => {
        for (let i = 1; i < points.length; i++) {
          segments.push({
            ax: points[i - 1]![0]! * METERS_PER_DEG_LNG,
            ay: points[i - 1]![1]! * METERS_PER_DEG_LAT,
            bx: points[i]![0]! * METERS_PER_DEG_LNG,
            by: points[i]![1]! * METERS_PER_DEG_LAT,
            ring: rings.length,
          });
        }
        rings.push({ polygon: values.length, isHole: r > 0 });
      });
      values.push(valueOf(properties));
    }
  }
  const index = new Flatbush(segments.length);
  for (const { ax, ay, bx, by } of segments) {
    index.add(Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by));
  }
  index.finish();

  return {
    /** 往東的射線穿過各環的次數，往北與往南相抵後即為繞數。 */
    valueAt({ lat, lng }: LatLng): number {
      const x = lng * METERS_PER_DEG_LNG;
      const y = lat * METERS_PER_DEG_LAT;
      const winding = new Map<number, number>();
      for (const i of index.search(x, y, Infinity, y)) {
        const { ax, ay, bx, by, ring } = segments[i]!;
        const side = (bx - ax) * (y - ay) - (x - ax) * (by - ay);
        if (ay <= y && by > y && side > 0) winding.set(ring, (winding.get(ring) ?? 0) + 1);
        else if (ay > y && by <= y && side < 0) winding.set(ring, (winding.get(ring) ?? 0) - 1);
      }
      const outside = new Set<number>();
      const within = new Set<number>();
      for (const [ring, count] of winding) {
        if (count !== 0) (rings[ring]!.isHole ? outside : within).add(rings[ring]!.polygon);
      }
      return Math.max(0, ...[...within].filter((p) => !outside.has(p)).map((p) => values[p]!));
    },
    isNearEdge({ lat, lng }: LatLng, withinM: number): boolean {
      const x = lng * METERS_PER_DEG_LNG;
      const y = lat * METERS_PER_DEG_LAT;
      return index.search(x - withinM, y - withinM, x + withinM, y + withinM).some((i) => {
        const { ax, ay, bx, by } = segments[i]!;
        const lengthSq = (bx - ax) ** 2 + (by - ay) ** 2;
        const along = lengthSq === 0 ? 0 : ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / lengthSq;
        const t = Math.min(Math.max(along, 0), 1);
        return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) <= withinM;
      });
    },
  };
}

const layers = {
  district: createTruth('districts', districtCode),
  liquefaction: createTruth('liquefaction', liquefactionLevel),
  flood: createTruth('flood', floodLevel),
  slope: truthOf(
    Object.entries(SLOPE_SOURCES).flatMap(([name, level]) =>
      readFeatures(name).map(({ geometry }) => ({ geometry, properties: { level } })),
    ),
    ({ level }) => Number(level),
  ),
};
const dataset = await loadDataset(
  async (file) => JSON.parse(readFileSync(`public/data/${file}`, 'utf8')) as unknown,
  new Date(),
);
const cells = Array.from(dataset.grid, decodeCell);
const percent = (n: number, of: number) => `${((100 * n) / of).toFixed(3)}%`;
let failed = false;

// ---------------------------------------------------------------- 逐點比對

console.log(`隨機 ${POINTS.toLocaleString()} 點，網格值與原始圖形不同的比例`);
const points = Array.from({ length: POINTS }, () => ({
  lat: BBOX.minLat + random() * (BBOX.maxLat - BBOX.minLat),
  lng: BBOX.minLng + random() * (BBOX.maxLng - BBOX.minLng),
}));
const inside = points.map((p) => layers.district.valueAt(p) > 0);
for (const [name, layer] of Object.entries(layers) as [keyof typeof layers, (typeof layers)['flood']][]) {
  const near = { n: 0, higher: 0, lower: 0 };
  const away = { n: 0, higher: 0, lower: 0 };
  points.forEach((p, i) => {
    // 災害只看雙北範圍內的點。
    if (name !== 'district' && !inside[i]) return;
    const group = layer.isNearEdge(p, CELL_M) || (name !== 'district' && layers.district.isNearEdge(p, CELL_M)) ? near : away;
    const difference = cells[cellIndex(p)!]![name] - layer.valueAt(p);
    group.n++;
    if (difference > 0) group.higher++;
    else if (difference < 0) group.lower++;
  });
  const wrong = (g: typeof near) => g.higher + g.lower;
  console.log(
    `  ${name.padEnd(12)} 全部 ${percent(wrong(near) + wrong(away), near.n + away.n)}` +
      `｜邊界 100m 內 ${percent(wrong(near), near.n)}（${near.n} 點）｜其餘 ${wrong(away)} / ${away.n} 點` +
      (name === 'district' ? '' : `｜網格較高 ${near.higher}、較低 ${near.lower}`),
  );
  if (wrong(away) > 0) failed = true;
}
{
  let rejected = 0;
  let accepted = 0;
  points.forEach((p, i) => {
    const supported = cells[cellIndex(p)!]!.district > 0;
    if (inside[i] && !supported) rejected++;
    if (!inside[i] && supported) accepted++;
  });
  const total = inside.filter(Boolean).length;
  console.log(`  雙北內卻被判為範圍外 ${percent(rejected, total)}；雙北外卻被判為雙北 ${percent(accepted, POINTS - total)}`);
}

// ---------------------------------------------------------------- 彙整規則

/**
 * 直線邊界時，10 × 10 與 SAMPLES × SAMPLES 兩種取樣各可能差半個間距；
 * 面積比例與門檻的差在這個範圍內，兩邊得到不同結果不算錯誤。
 */
const TOLERANCE = 0.5 / SUB + 0.5 / SAMPLES;
let checked = 0;
let borderline = 0;
const mismatches: string[] = [];
while (checked < CELLS) {
  const row = Math.floor(random() * GRID_ROWS);
  const col = Math.floor(random() * GRID_COLS);
  const cell = cells[row * GRID_COLS + col]!;
  const center = cellCenter(row, col);
  // 只抽查含有邊界的方格，內部方格已在上面檢查。
  const mixed = Object.values(layers).some((layer) => layer.isNearEdge(center, CELL_M / 2));
  if (!mixed) continue;
  checked++;
  const share = { district: new Map<number, number>(), liquefaction: [0, 0, 0, 0], flood: [0, 0, 0, 0], slope: [0, 0, 0, 0] };
  let land = 0;
  for (let i = 0; i < SAMPLES * SAMPLES; i++) {
    const p = {
      lat: center.lat + (((Math.floor(i / SAMPLES) + 0.5) / SAMPLES - 0.5) * CELL_M) / METERS_PER_DEG_LAT,
      lng: center.lng + ((((i % SAMPLES) + 0.5) / SAMPLES - 0.5) * CELL_M) / METERS_PER_DEG_LNG,
    };
    const code = layers.district.valueAt(p);
    if (code === 0) continue;
    land++;
    share.district.set(code, (share.district.get(code) ?? 0) + 1);
    share.liquefaction[layers.liquefaction.valueAt(p)]!++;
    share.flood[layers.flood.valueAt(p)]!++;
    share.slope[layers.slope.valueAt(p)]!++;
  }
  const landShare = land / SAMPLES ** 2;
  const nearLimit = (value: number, limit: number) => Math.abs(value - limit) < TOLERANCE;
  if (nearLimit(landShare, DISTRICT_SHARE)) {
    borderline++;
    continue;
  }
  if (landShare < DISTRICT_SHARE) {
    if (cell.district !== 0) mismatches.push(`${row},${col} 應為範圍外`);
    continue;
  }
  const largest = Math.max(...share.district.values()) / land;
  if ((share.district.get(cell.district) ?? 0) / land < largest - TOLERANCE) mismatches.push(`${row},${col} 行政區`);
  for (const layer of ['liquefaction', 'flood', 'slope'] as const) {
    const atLeast = (level: number) => share[layer].slice(level).reduce((a, b) => a + b, 0) / land;
    const expected = [3, 2, 1].find((level) => atLeast(level) >= HAZARD_SHARE) ?? 0;
    if (expected === cell[layer]) continue;
    if ([1, 2, 3].some((level) => nearLimit(atLeast(level), HAZARD_SHARE))) borderline++;
    else mismatches.push(`${row},${col} ${layer} 應為 ${expected}，實際 ${cell[layer]}`);
  }
}
console.log(`抽查 ${checked} 個含邊界的方格：不符規則 ${mismatches.length} 個，另有 ${borderline} 個落在門檻邊緣`);
if (mismatches.length > 0) {
  console.log(mismatches.slice(0, 10).join('\n'));
  failed = true;
}

// ---------------------------------------------------------------- 點位

const clipGrid = Uint8Array.from(cells, (cell) => cell.district);
const lightRail = JSON.parse(readFileSync('scripts/data/light-rail.json', 'utf8')) as { stations: LatLng[] };
const raw = [
  ...(JSON.parse(readFileSync(`${RAW}/transit.json`, 'utf8')) as (LatLng & { type: string })[]),
  ...lightRail.stations.map((station) => ({ ...station, type: 'light_rail' })),
];
for (const [kind, matches] of [
  ['rail', (t: string) => t !== 'bus' && t !== 'youbike'],
  ['bus', (t: string) => t === 'bus'],
  ['youbike', (t: string) => t === 'youbike'],
] as const) {
  const originals = clipToSearchArea(raw.filter((p) => matches(p.type)), clipGrid, kind === 'rail' ? RAIL_SEARCH_RADIUS_M : SCAN_RADIUS_M);
  const packed = dataset.facilities.filter((f) => f.kind === kind);
  const index = new Flatbush(packed.length);
  for (const p of packed) index.add(p.lng * METERS_PER_DEG_LNG, p.lat * METERS_PER_DEG_LAT);
  index.finish();
  const worst = originals
    .map((p) => distanceM(p, packed[index.neighbors(p.lng * METERS_PER_DEG_LNG, p.lat * METERS_PER_DEG_LAT, 1)[0]!]!))
    .reduce((a, b) => Math.max(a, b));
  console.log(`${kind.padEnd(8)} 原始 ${originals.length} 筆、資料檔 ${packed.length} 筆，座標最多差 ${worst.toFixed(1)}m，範圍外 ${packed.filter((p) => !inBbox(p)).length} 筆`);
  if (originals.length !== packed.length || worst > 5) failed = true;
}

// ---------------------------------------------------------------- 道路

/** 以簡化後與原始道路分別計算距離與安靜程度。距離只看原始道路在影響範圍內的情形。 */
const RAW_OSM = process.env.OSM_JSON ?? 'raw-data/osm/osm.json';
const MAX_ROAD_ERROR = 1.5;

/** 到某一級道路的最近距離；500m 內沒有時為 Infinity。 */
function createRoadDistance(roads: readonly Road[]) {
  const segments = roads.flatMap(({ road, line }) => line.slice(1).map((to, i) => ({ road, ends: [line[i]!, to] })));
  const index = new Flatbush(segments.length);
  for (const { ends } of segments) {
    const x = ends.map((p) => p.lng * METERS_PER_DEG_LNG);
    const y = ends.map((p) => p.lat * METERS_PER_DEG_LAT);
    index.add(Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y));
  }
  index.finish();
  return (p: LatLng, road: RoadClass) => {
    const [x, y] = [p.lng * METERS_PER_DEG_LNG, p.lat * METERS_PER_DEG_LAT];
    return index
      .search(x - SCAN_RADIUS_M, y - SCAN_RADIUS_M, x + SCAN_RADIUS_M, y + SCAN_RADIUS_M)
      .filter((i) => segments[i]!.road === road)
      .reduce((nearest, i) => Math.min(nearest, nearestOnLine(p, segments[i]!.ends).distanceM), Infinity);
  };
}

if (existsSync(RAW_OSM)) {
  const { points: osmPoints } = JSON.parse(readFileSync(RAW_OSM, 'utf8')) as { points: { kind: string }[] };
  const roadPoints = osmPoints.filter((p) => p.kind === 'elevatedRoad' || p.kind === 'mainRoad');
  const variants = [dataset.roads, splitLines(roadPoints as unknown as RawRoadPoint[])].map((roads) => ({
    evaluate: createEvaluator({ ...dataset, roads }),
    nearest: createRoadDistance(roads),
  }));
  const rail = dataset.facilities.filter((f) => f.kind === 'rail');
  const nearStation = () =>
    offsetM(rail[Math.floor(random() * rail.length)]!, (random() * 2 - 1) * SCAN_RADIUS_M, (random() * 2 - 1) * SCAN_RADIUS_M);
  const anywhere = () => points[Math.floor(random() * points.length)]!;
  for (const [area, pick] of [['車站附近', nearStation], ['雙北全區', anywhere]] as const) {
    const scoreErrors: number[] = [];
    const distanceErrors: number[] = [];
    while (scoreErrors.length < 20_000) {
      const p = pick();
      const [packed, exact] = variants.map(({ evaluate }) => evaluate(p, [], false).evaluation);
      if (packed?.status !== 'ok' || exact?.status !== 'ok') continue;
      scoreErrors.push(Math.abs(packed.scores.quiet! - exact.scores.quiet!));
      for (const road of Object.keys(QUIET.roads) as RoadClass[]) {
        const [simplified, original] = variants.map(({ nearest }) => nearest(p, road));
        if (original! < QUIET.roads[road].zeroAtM) distanceErrors.push(Math.abs(simplified! - original!));
      }
    }
    const describe = (errors: number[], unit: string) => {
      errors.sort((a, b) => a - b);
      const at = (share: number) => errors[Math.floor((errors.length - 1) * share)]!.toFixed(0);
      const mean = errors.reduce((a, b) => a + b, 0) / errors.length;
      return `平均 ${mean.toFixed(1)}、中位數 ${at(0.5)}、95% 在 ${at(0.95)} 以內、最多 ${at(1)} ${unit}`;
    };
    console.log(`道路簡化的誤差（${area}）：距離${describe(distanceErrors, '公尺')}；安靜程度${describe(scoreErrors, '分')}`);
    if (scoreErrors.reduce((a, b) => a + b, 0) / scoreErrors.length > MAX_ROAD_ERROR) failed = true;
  }
}

if (failed) {
  console.error('有檢查未通過。');
  process.exitCode = 1;
}
