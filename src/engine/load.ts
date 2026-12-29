/** 下載並解開資料檔。個別檔案失敗只影響用到它的軸；只有行政區檔案不可缺少。 */
import { DISTRICTS } from '../config/districts.ts';
import { KIND_NAMES } from '../config/labels.ts';
import { QUIET } from '../config/scoring.ts';
import { PENDING_SOURCES } from '../config/sources.ts';
import { distanceM, type LatLng } from '../lib/geo.ts';
import { encodeCell, GRID_COLS, GRID_ROWS, type Level } from '../lib/grid.ts';
import { unpackCells, unpackLines, unpackPoints, type NamedPoint, type PackedPoints } from '../lib/packed.ts';
import type { RentRecord } from '../lib/rent.ts';
import {
  PLACE_SEPARATOR,
  type AirHistoryFile,
  type AqiFile,
  type DistrictFile,
  type HazardFile,
  type OsmFile,
  type RankingFile,
  type RentFile,
} from './files.ts';
import {
  OSM_KINDS,
  type AirStation,
  type Facility,
  type Kind,
  type Road,
  type RoadClass,
  type SourceId,
} from './types.ts';

export interface Dataset {
  facilities: Facility[];
  roads: Road[];
  /** 以 Facility.id 查詢測站讀值。 */
  airStations: Map<number, AirStation>;
  grid: Uint16Array;
  /** 順序同 DISTRICTS；null 為載入失敗。 */
  rents: RentRecord[] | null;
  /** 缺少時只是不顯示排名，不影響分數。 */
  ranking: RankingFile | null;
  /** 尚未接入或載入失敗的來源。 */
  failedSources: SourceId[];
}

export type ReadJson = (file: string) => Promise<unknown>;

const HOUR_MS = 3_600_000;

/** 每個檔案一定有資料。空的代表檔案有誤，當成 0 處設施會讓扣分軸變成滿分。 */
function notEmpty<T>(items: T[]): T[] {
  if (items.length === 0) throw new Error('Data file is empty');
  return items;
}

const unpackFile = (data: PackedPoints) => notEmpty(unpackPoints(data));

function unpackLayer(file: { rows: number; cols: number }, packed: string, max: number): Uint8Array {
  if (file.rows !== GRID_ROWS || file.cols !== GRID_COLS) throw new Error('Grid size mismatch');
  const cells = unpackCells(packed, GRID_ROWS * GRID_COLS, GRID_COLS);
  if (cells.some((value) => value > max) || cells.every((value) => value === 0)) {
    throw new Error('Grid values out of range');
  }
  return cells;
}

/** 目前 AQI，以測站 id 查詢；沒有讀值的測站（例如維護中）不列入。 */
export function readAqi(file: AqiFile, now: Date): Map<string, NonNullable<AirStation['current']>> {
  const ageHours = Math.floor((now.getTime() - Date.parse(file.publishedAt)) / HOUR_MS);
  if (!Number.isFinite(ageHours)) throw new Error('Invalid publishedAt');
  return new Map(
    file.stations
      .filter(({ aqi }) => Number.isFinite(aqi) && aqi >= 0)
      .map(({ id, aqi }) => [id, { aqi, ageHours: Math.max(ageHours, 0) }]),
  );
}

function readAirHistory(file: AirHistoryFile): AirHistoryFile {
  const valid = ({ lat, lng, pm25 }: AirHistoryFile[number]) => [lat, lng, pm25.avg12].every((n) => Number.isFinite(n) && n > 0);
  if (!file.every(valid)) throw new Error('Invalid air station');
  return notEmpty(file);
}

/** 把同一處的取樣點合成一筆，以最靠近平均位置的取樣點作為標示位置。 */
export function groupPlaces(points: readonly NamedPoint[]): (NamedPoint & { samples?: LatLng[] })[] {
  const places = new Map<string, NamedPoint[]>();
  const singles: NamedPoint[] = [];
  for (const point of points) {
    if (!point.name.includes(PLACE_SEPARATOR)) singles.push(point);
    else places.set(point.name, [...(places.get(point.name) ?? []), point]);
  }
  const grouped = [...places].map(([key, members]) => {
    const samples = members.map(({ lat, lng }) => ({ lat, lng }));
    const mean = {
      lat: samples.reduce((sum, s) => sum + s.lat, 0) / samples.length,
      lng: samples.reduce((sum, s) => sum + s.lng, 0) / samples.length,
    };
    const center = samples.reduce((a, b) => (distanceM(mean, b) < distanceM(mean, a) ? b : a));
    return { name: key.slice(0, key.indexOf(PLACE_SEPARATOR)), ...center, samples };
  });
  return [...singles, ...grouped];
}

export async function loadDataset(readJson: ReadJson, now: Date): Promise<Dataset> {
  const failedSources: SourceId[] = [...PENDING_SOURCES];
  const facilities: Facility[] = [];
  const airStations = new Map<number, AirStation>();

  /** 下載與解開都成功才會呼叫 use，因此不會留下只有一部分的資料。 */
  async function load<T, R>(source: SourceId, file: string, parse: (data: T) => R): Promise<R | null> {
    if (PENDING_SOURCES.includes(source)) return null;
    try {
      return parse((await readJson(file)) as T);
    } catch (error) {
      console.warn(`[data] ${file}`, error);
      failedSources.push(source);
      return null;
    }
  }
  const optional = <T>(file: string): Promise<T | null> =>
    readJson(file).then(
      (data) => data as T,
      () => null,
    );

  const [district, hazard, rail, bus, youbike, incinerator, osm, air, aqi, rents, ranking] =
    await Promise.all([
      readJson('district.json').then((data) =>
        unpackLayer(data as DistrictFile, (data as DistrictFile).district, DISTRICTS.length),
      ),
      load('hazard', 'hazard.json', (data: HazardFile) => ({
        liquefaction: unpackLayer(data, data.liquefaction, 3),
        flood: unpackLayer(data, data.flood, 3),
        slope: unpackLayer(data, data.slope, 3),
      })),
      load('rail', 'rail.json', unpackFile),
      load('bus', 'bus.json', unpackFile),
      load('youbike', 'youbike.json', unpackFile),
      load('incinerator', 'incinerator.json', unpackFile),
      load('osm', 'osm.json', (data: OsmFile) => ({
        places: OSM_KINDS.map((kind) => [kind, groupPlaces(unpackFile(data.points[kind]))] as const),
        roads: (Object.keys(QUIET.roads) as RoadClass[]).flatMap((road) =>
          notEmpty(unpackLines(data.roads[road])).map((line): Road => ({ road, line })),
        ),
      })),
      load('air', 'air-history.json', readAirHistory),
      // 目前 AQI 只供參考，沒有這個檔案或內容有誤都不影響分數。
      readJson('aqi.json').then((data) => readAqi(data as AqiFile, now)).catch(() => null),
      optional<RentFile>('rent.json'),
      optional<RankingFile>('ranking.json'),
    ]);

  function add(kind: Kind, points: readonly Omit<Facility, 'id' | 'kind'>[] | null): void {
    for (const point of points ?? []) {
      // 來源沒有名稱的設施以類別稱呼。
      facilities.push({ ...point, id: facilities.length, kind, name: point.name || KIND_NAMES[kind] });
    }
  }
  add('rail', rail);
  add('bus', bus);
  add('youbike', youbike);
  add('incinerator', incinerator);
  for (const [kind, points] of osm?.places ?? []) add(kind, points);
  for (const { id, name, lat, lng, pm25 } of air ?? []) {
    airStations.set(facilities.length, { pm25, current: aqi?.get(id) ?? null });
    add('airStation', [{ name: `${name}測站`, lat, lng }]);
  }

  const grid = Uint16Array.from(district, (code, i) =>
    encodeCell({
      district: code,
      liquefaction: (hazard?.liquefaction[i] ?? 0) as Level,
      flood: (hazard?.flood[i] ?? 0) as Level,
      slope: (hazard?.slope[i] ?? 0) as Level,
    }),
  );
  return {
    facilities,
    roads: osm?.roads ?? [],
    airStations,
    grid,
    rents: rents?.length === DISTRICTS.length ? rents : null,
    ranking: Object.values(ranking ?? {}).every((counts) => counts?.length === 101) ? ranking : null,
    failedSources,
  };
}
