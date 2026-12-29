/**
 * 由 raw-data/ 產生 public/data/ 的資料檔。離線執行，結果提交到 repo；網站建置不需要 raw-data/。
 * 用法：npm run data。輸入不變時，輸出也完全相同。
 *
 * public/data/aqi.json 由排程產生，不在這裡處理。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { isMislabelled } from '../../src/config/places.ts';
import { KIND_RADIUS_M, RAIL_SEARCH_RADIUS_M, SCAN_RADIUS_M } from '../../src/config/scoring.ts';
import type { LatLng } from '../../src/lib/geo.ts';
import { GRID_COLS, GRID_ROWS } from '../../src/lib/grid.ts';
import type { NamedPoint } from '../../src/lib/packed.ts';
import type { AirHistoryFile, OsmFile } from '../../src/engine/files.ts';
import { groupPlaces } from '../../src/engine/load.ts';
import { OSM_KINDS, type RoadClass } from '../../src/engine/types.ts';
import { clipToSearchArea } from './clip.ts';
import { buildGrid, districtCode, floodLevel, liquefactionLevel, rasterize, SLOPE_SOURCES, type Feature } from './grid.ts';
import { landfillPoints, type Landfill } from './landfills.ts';
import { atLeast } from './limits.ts';
import { missingMarkets } from './markets.ts';
import { supplementNightMarkets, type NightMarket } from './night-markets.ts';
import { packCells, packLines, packPoints } from './pack.ts';
import { buildRoads, type RawRoadPoint } from './roads.ts';
import {
  buildRents,
  cleanName,
  cleanYouBikeName,
  mergeStations,
  osmPoints,
  OSM_SOURCE_KINDS,
  RAIL_SYSTEMS,
  type RawOsmPoint,
  type RawRent,
  type RawStation,
} from './transform.ts';

const RAW = 'raw-data/data-prep';
/** 可指定其他檔案與輸出位置，用來在取得正式資料前估算大小。 */
const RAW_OSM = process.env.OSM_JSON ?? 'raw-data/osm/osm.json';
const OUT = process.env.DATA_OUT ?? 'public/data';

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;
const features = (name: string) =>
  readJson<{ features: Feature[] }>(`${RAW}/${name}.geojson`).features;

/** 先收集，全部檢查通過後才一起寫入，避免失敗時只更新一部分檔案。 */
const outputs = new Map<string, string>();

function write(name: string, data: unknown): void {
  const text = `${JSON.stringify(data)}\n`;
  outputs.set(name, text);
  const size = (bytes: number) => `${(bytes / 1000).toFixed(1)} KB`.padStart(9);
  console.log(size(Buffer.byteLength(text)), size(gzipSync(text, { level: 9 }).length), `${name}.json`);
}

console.log('     原始      gzip');

// ---------------------------------------------------------------- 網格

const cells = buildGrid({
  district: rasterize(features('districts'), districtCode),
  liquefaction: rasterize(features('liquefaction'), liquefactionLevel),
  flood: rasterize(features('flood'), floodLevel),
  slope: rasterize(
    Object.entries(SLOPE_SOURCES).flatMap(([name, level]) =>
      features(name).map(({ geometry }) => ({ geometry, properties: { level } })),
    ),
    ({ level }) => Number(level),
  ),
});
const size = { rows: GRID_ROWS, cols: GRID_COLS };
write('district', { ...size, district: packCells(cells.district, GRID_COLS) });
write('hazard', {
  ...size,
  liquefaction: packCells(cells.liquefaction, GRID_COLS),
  flood: packCells(cells.flood, GRID_COLS),
  slope: packCells(cells.slope, GRID_COLS),
});

// ---------------------------------------------------------------- 交通與焚化廠

const transit = readJson<RawStation[]>(`${RAW}/transit.json`);
const clip = <T extends LatLng>(points: readonly T[], radiusM: number = SCAN_RADIUS_M) =>
  clipToSearchArea(points, cells.district, radiusM);
const known = new Set([...Object.keys(RAIL_SYSTEMS), 'bus', 'youbike']);
for (const { type } of transit) if (!known.has(type)) throw new Error(`不認得的交通類型：${type}`);
const named = (type: string, clean: (name: string) => string) =>
  transit.filter((p) => p.type === type).map(({ name, lat, lng }) => ({ name: clean(name), lat, lng }));

// TDX 的車站資料不含淡海與安坑輕軌，以人工核對過的 OSM 車站補上。
const lightRail = readJson<{ stations: NamedPoint[] }>('scripts/data/light-rail.json').stations.map(
  (station): RawStation => ({ ...station, type: 'light_rail' }),
);
const stations = [...transit.filter((p) => p.type in RAIL_SYSTEMS), ...lightRail];
write('rail', packPoints(atLeast('rail', clip(mergeStations(stations), RAIL_SEARCH_RADIUS_M))));
write('bus', packPoints(atLeast('bus', clip(named('bus', cleanName)))));
write('youbike', packPoints(atLeast('youbike', clip(named('youbike', cleanYouBikeName)))));

const incinerators = readJson<{ name: string; lat: number; lng: number }[]>(`${RAW}/incinerators.json`);
write('incinerator', packPoints(atLeast('incinerator', clip(incinerators)).map((p) => ({ ...p, name: cleanName(p.name) }))));

// ---------------------------------------------------------------- 租金與空氣品質長期平均

write('rent', buildRents(readJson<RawRent[]>(`${RAW}/rent.json`)));

interface RawAir extends NamedPoint {
  siteId: string;
  siteType: string;
  pm25: { avg12: number; months12: number; avg36: number; months36: number };
}
// 計分只用一般站，交通站、背景站與公園站不代表住家環境。
const history: AirHistoryFile = atLeast(
  'airStation',
  readJson<RawAir[]>(`${RAW}/air-quality.json`)
    .filter((s) => s.siteType === '一般站')
    .map(({ siteId, name, lat, lng, pm25 }) => ({ id: siteId, name: cleanName(name), lat, lng, pm25 })),
);
write('air-history', history);

// ---------------------------------------------------------------- OSM（擷取後才有）

if (existsSync(RAW_OSM)) {
  const raw = readJson<{ sourceTimestamp: string; points: RawOsmPoint[] }>(RAW_OSM);
  const isRoad = (p: { kind: string }) => p.kind === 'elevatedRoad' || p.kind === 'mainRoad';
  const places = raw.points.filter((p) => !isRoad(p) && !isMislabelled(p.kind, p.name));
  const { markets } = readJson<{ markets: NightMarket[] }>('scripts/data/night-markets.json');
  places.push(...supplementNightMarkets(places, markets));
  const roster = readJson<{ markets: NamedPoint[] }>('scripts/data/markets.json').markets;
  places.push(...missingMarkets(places, roster));
  const { sites } = readJson<{ sites: Landfill[] }>('scripts/data/landfills.json');
  places.push(...landfillPoints(sites, 1 + places.reduce((max, p) => Math.max(max, p.place ?? 0), 0)));
  const kinds = new Set<string>(Object.values(OSM_SOURCE_KINDS).flat());
  for (const { kind } of places) if (!kinds.has(kind)) throw new Error(`不認得的 OSM 類型：${kind}`);
  const roads = buildRoads(raw.points.filter(isRoad) as unknown as RawRoadPoint[], clip);
  const osm: OsmFile = {
    sourceTimestamp: raw.sourceTimestamp,
    points: Object.fromEntries(
      OSM_KINDS.map((kind) => {
        const points = osmPoints(clip(places, KIND_RADIUS_M[kind] ?? SCAN_RADIUS_M), kind);
        return [kind, packPoints(atLeast(kind, points, groupPlaces(points).length))];
      }),
    ) as OsmFile['points'],
    roads: Object.fromEntries(
      (Object.keys(roads) as RoadClass[]).map((road) => [road, packLines(atLeast(road, roads[road]))]),
    ) as OsmFile['roads'],
  };
  write('osm', osm);
} else {
  console.log(`略過 osm.json：沒有 ${RAW_OSM}`);
}

mkdirSync(OUT, { recursive: true });
for (const [name, text] of outputs) writeFileSync(`${OUT}/${name}.json`, text);
