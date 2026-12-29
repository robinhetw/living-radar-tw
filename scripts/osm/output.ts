import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { distanceM } from '../../src/lib/geo.ts';
import { EXTENT, inExtent } from './extent.ts';
import type { OsmPoint } from './normalize.ts';
import { ROAD_CLASSES, SAMPLE_SPACING_M } from './roads.ts';
import { cleanName, PLACE_KINDS, type OsmKind } from './rules.ts';

export interface OsmFile {
  generatedAt: string;
  /** 來源 pbf 所含 OSM 資料的時間。 */
  sourceTimestamp: string;
  points: OsmPoint[];
}

export const MAX_OSM_BYTES = 17_000_000;
const MAX_SOURCE_AGE_DAYS = 14;
const DAY_MS = 86_400_000;

export interface Count {
  /** 設施處數；道路則是路段數。 */
  places: number;
  points: number;
}

/**
 * 各類處數的合理範圍，約為 2026-12 實際數量的六成到兩倍。超出代表標籤慣例、規則或來源有變，
 * 應先查明原因再調整，不要直接放寬。
 */
export const PLACE_RANGE: Record<OsmKind, readonly [min: number, max: number]> = {
  supermarket: [600, 2_200],
  convenience: [2_900, 9_800],
  nightMarket: [24, 80],
  temple: [1_500, 5_000],
  gasStation: [250, 850],
  substation: [100, 350],
  funeral: [380, 1_300],
  elevatedRoad: [1_100, 3_700],
  nightlife: [230, 760],
  mall: [72, 240],
  mainRoad: [6_000, 20_000],
  market: [105, 360],
  recycling: [28, 100],
  powerTower: [2_900, 9_600],
};
/** 沿範圍或道路取樣的類別另外檢查點數；其餘類別的點數必須等於處數。 */
export const POINT_RANGE: Partial<Record<OsmKind, readonly [min: number, max: number]>> = {
  nightMarket: [200, 700],
  funeral: [6_000, 21_000],
  elevatedRoad: [10_500, 35_000],
  mainRoad: [38_000, 127_000],
};
/**
 * 只靠名稱篩選才找得到的設施（納骨塔、只標商業區的夜市、標成餐廳的 KTV），篩選後至少要有這麼多筆，
 * 約為 2026-12 實際筆數的三成。低於下限通常代表 filters.txt 的名稱條件沒有作用。
 */
export const MIN_NAME_ONLY: Partial<Record<OsmKind, number>> = { funeral: 25, nightMarket: 6, nightlife: 2 };
const KINDS: readonly OsmKind[] = [...PLACE_KINDS, 'elevatedRoad', 'mainRoad'];

const isRoad = (kind: OsmKind) => kind === 'elevatedRoad' || kind === 'mainRoad';
/** 座標四捨五入到小數 5 位，兩點合計最多差約 1.5m。 */
const MAX_LINE_STEP_M = SAMPLE_SPACING_M + 2;

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;

/** 驗證 osm.json 全文；不合格即丟出錯誤。訊息不含名稱等外部內容，避免寫進 Actions 紀錄。 */
export function verify(text: string, now = Date.now()): { file: OsmFile; counts: Record<OsmKind, Count> } {
  const bytes = Buffer.byteLength(text);
  if (bytes > MAX_OSM_BYTES) throw new Error(`osm.json 有 ${bytes} bytes，超過上限 ${MAX_OSM_BYTES}`);
  const file = JSON.parse(text) as OsmFile;
  if (Object.keys(file).join() !== 'generatedAt,sourceTimestamp,points' || !Array.isArray(file.points)) {
    throw new Error('osm.json 的欄位不符');
  }
  for (const key of ['generatedAt', 'sourceTimestamp'] as const) {
    const age = now - (ISO_UTC.test(file[key]) ? Date.parse(file[key]) : NaN);
    if (!(age >= -DAY_MS && age <= MAX_SOURCE_AGE_DAYS * DAY_MS)) {
      throw new Error(`${key} 格式不符，或不在最近 ${MAX_SOURCE_AGE_DAYS} 天內`);
    }
  }

  const counts = Object.fromEntries(KINDS.map((kind) => [kind, { places: 0, points: 0 }])) as Record<OsmKind, Count>;
  const shared = new Map<number, { kind: OsmKind; name: string; points: number }>();
  let lines = 0;
  file.points.forEach((point, i) => {
    const { kind, name, lat, lng, place, road, line } = point;
    const extra = kind === 'mainRoad' ? ',road,line' : kind === 'elevatedRoad' ? ',line' : place === undefined ? '' : ',place';
    const ok =
      Object.keys(point).join() === `kind,name,lat,lng${extra}` &&
      KINDS.includes(kind) &&
      (kind !== 'mainRoad' || ROAD_CLASSES.includes(road!)) &&
      typeof name === 'string' &&
      cleanName(name) === name &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      inExtent({ lat, lng });
    if (!ok) throw new Error(`points[${i}] 的內容不符`);
    counts[kind].points++;
    if (isRoad(kind)) {
      const [previous, next] = [file.points[i - 1], file.points[i + 1]];
      const starts = previous?.line !== line;
      // 編號連續遞增，所以同一編號的點不可能分散在兩處。
      const valid = starts
        ? line === lines + 1 && next?.line === line
        : previous!.kind === kind &&
          previous!.name === name &&
          previous!.road === road &&
          (previous!.lat !== lat || previous!.lng !== lng) &&
          distanceM(previous!, point) <= MAX_LINE_STEP_M;
      if (!valid) throw new Error(`points[${i}] 的 line 不符`);
      if (starts) {
        lines++;
        counts[kind].places++;
      }
      return;
    }
    const known = place === undefined ? undefined : shared.get(place);
    if (known) known.points++;
    else counts[kind].places++;
    if (place === undefined) return;
    if (!known) shared.set(place, { kind, name, points: 1 });
    // 編號由 1 開始連續，且同一處的類別與名稱必須一致，否則清單會把不同設施合併。
    if (POINT_RANGE[kind] === undefined || (known ? known.kind !== kind || known.name !== name : place !== shared.size)) {
      throw new Error(`points[${i}] 的 place 不符`);
    }
  });
  if ([...shared.values()].some(({ points }) => points < 2)) throw new Error('有 place 只出現一次');
  for (const kind of KINDS) {
    for (const [unit, range] of [['places', PLACE_RANGE[kind]], ['points', POINT_RANGE[kind]]] as const) {
      const count = counts[kind][unit];
      if (range && (count < range[0] || count > range[1])) {
        throw new Error(`${kind} 的 ${unit} 為 ${count}，不在合理範圍 ${range.join('–')}`);
      }
    }
  }
  return { file, counts };
}

/** 確認名稱條件真的有作用；counts 來自 osmium-filter.ts 的 countNameOnly。 */
export function verifyNameOnly(counts: Partial<Record<OsmKind, number>>): void {
  for (const [kind, min] of Object.entries(MIN_NAME_ONLY) as [OsmKind, number][]) {
    const count = counts[kind] ?? 0;
    if (count < min) throw new Error(`只靠名稱找到的 ${kind} 只有 ${count} 筆，至少應有 ${min} 筆；請檢查 filters.txt 的名稱條件`);
  }
}

/** 忽略每次執行都會變的欄位後，兩個資料夾的檔案是否相同；已發布的檔案缺漏或無法解析時視為不同。 */
export function isUnchanged(next: readonly string[], published: readonly (string | null)[]): boolean {
  const content = (text: string | null) => {
    const { generatedAt: _time, sha256: _hash, ...rest } = JSON.parse(text ?? 'null') ?? {};
    return rest;
  };
  try {
    return next.every((text, i) => isDeepStrictEqual(content(text), content(published[i] ?? null)));
  } catch {
    return false;
  }
}

/** osm-meta.json 的內容。ODbL 要求標示來源與授權，所以跟著資料一起發布。 */
export function describe(text: string, now = Date.now()) {
  const { file, counts } = verify(text, now);
  return {
    generatedAt: file.generatedAt,
    sourceTimestamp: file.sourceTimestamp,
    source: 'https://download.geofabrik.de/asia/taiwan.html',
    attribution: '© OpenStreetMap contributors',
    license: 'ODbL-1.0',
    licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
    extent: EXTENT,
    counts,
    bytes: Buffer.byteLength(text),
    sha256: createHash('sha256').update(text).digest('hex'),
  };
}
