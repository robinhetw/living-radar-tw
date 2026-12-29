/** 原始資料轉成網站資料的純函式。 */
import { DISTRICTS } from '../../src/config/districts.ts';
import { RENT_TYPES } from '../../src/config/rent.ts';
import { PLACE_SEPARATOR } from '../../src/engine/files.ts';
import type { OSM_KINDS } from '../../src/engine/types.ts';
import { distanceM } from '../../src/lib/geo.ts';
import type { NamedPoint } from '../../src/lib/packed.ts';
import { normalizeTai, type RentEntry, type RentRecord } from '../../src/lib/rent.ts';

const NAME_MAX = 40;

/** 移除控制字元與不可見的格式字元，合併空白，最多 40 字。 */
export function cleanName(name: string): string {
  const text = name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();
  return [...text].slice(0, NAME_MAX).join('').trim();
}

/** 去掉「YouBike2.0_」等系統前綴。 */
export function cleanYouBikeName(name: string): string {
  return cleanName(name.replace(/^YouBike\s*\d+(\.\d+)?[A-Za-z]?_/i, ''));
}

// ---------------------------------------------------------------- 軌道車站

export interface RawStation extends NamedPoint {
  type: string;
}

/** 順序即畫面上列出系統的順序。 */
export const RAIL_SYSTEMS: Readonly<Record<string, string>> = {
  metro_trtc: '北捷',
  metro_ntmc: '新北捷',
  metro_tymc: '機捷',
  light_rail: '輕軌',
  thsr: '高鐵',
  tra: '台鐵',
};

/** 同名車站相距在此以內視為同一站；台北車站的北捷與機捷相距約 410m。 */
const SAME_STATION_M = 500;

/**
 * 同一車站的不同系統改用同一個名稱，例如「板橋站（北捷、新北捷、高鐵、台鐵）」，
 * 但保留各系統的位置：到車站的距離才會以最近的系統計算。清單依名稱去重後只列一次。
 */
export function mergeStations(stations: readonly RawStation[]): NamedPoint[] {
  const baseName = (s: RawStation) => normalizeTai(cleanName(s.name)).replace(/(車站|站)$/, '');
  const groups: RawStation[][] = [];
  for (const station of stations) {
    const joined = groups.filter(
      (group) =>
        baseName(group[0]!) === baseName(station) &&
        group.some((member) => distanceM(member, station) <= SAME_STATION_M),
    );
    const merged = [...joined.flat(), station];
    for (const group of joined) groups.splice(groups.indexOf(group), 1);
    groups.push(merged);
  }
  return groups.flatMap((group) => {
    // 各系統的寫法不同（臺北、台北、台北車站），取最完整的。
    const longest = group
      .map((s) => normalizeTai(cleanName(s.name)))
      .reduce((a, b) => (b.length > a.length ? b : a));
    const systems = Object.entries(RAIL_SYSTEMS)
      .filter(([type]) => group.some((s) => s.type === type))
      .map(([, label]) => label);
    const name = `${longest.endsWith('站') ? longest : `${longest}站`}（${systems.join('、')}）`;
    return group.map(({ lat, lng }) => ({ name, lat, lng }));
  });
}

// ---------------------------------------------------------------- OSM

export interface RawOsmPoint extends NamedPoint {
  kind: string;
  /** 同一處的多個取樣點共用的編號；沒有則為單點。 */
  place?: number;
}

type OsmPlaceKind = (typeof OSM_KINDS)[number];

/** 各類別取自原始檔的哪些 kind。娛樂場所與商場的計分方式相同，合成一類。 */
export const OSM_SOURCE_KINDS: Record<OsmPlaceKind, readonly string[]> = {
  supermarket: ['supermarket'],
  convenience: ['convenience'],
  nightMarket: ['nightMarket'],
  venue: ['nightlife', 'mall'],
  temple: ['temple'],
  gasStation: ['gasStation'],
  substation: ['substation'],
  funeral: ['funeral'],
  landfill: ['landfill'],
  market: ['market'],
  powerTower: ['powerTower'],
  recycling: ['recycling'],
};

/** 某一類的點位。同一處的取樣點共用一個帶編號的名稱，因此名稱只存一次。 */
export function osmPoints(points: readonly RawOsmPoint[], kind: OsmPlaceKind): NamedPoint[] {
  const placeNames = new Map<number, string>();
  return points
    .filter((p) => OSM_SOURCE_KINDS[kind].includes(p.kind))
    .map(({ name, place, lat, lng }) => {
      if (place === undefined) return { name: cleanName(name), lat, lng };
      if (!Number.isInteger(place)) throw new Error(`不正確的 place：${place}`);
      const shared = placeNames.get(place) ?? `${cleanName(name)}${PLACE_SEPARATOR}${placeNames.size}`;
      placeNames.set(place, shared);
      return { name: shared, lat, lng };
    });
}

// ---------------------------------------------------------------- 租金

export interface RawRent {
  county: string;
  town: string;
  rentalType: string;
  count: number | null;
  p25: number | null;
  p50: number | null;
  p75: number | null;
  missing: boolean;
}

/** 依 DISTRICTS 的順序；官方未公布的類型為 null，不補值。 */
export function buildRents(rows: readonly RawRent[]): RentRecord[] {
  const entry = (city: string, name: string, officialName: string): RentEntry | null => {
    const found = rows.filter(
      (r) => normalizeTai(r.county) === city && normalizeTai(r.town) === name && r.rentalType === officialName,
    );
    if (found.length !== 1) throw new Error(`${city}${name} ${officialName}：應有 1 筆，實際 ${found.length} 筆`);
    const { missing, count, p25, p50, p75 } = found[0]!;
    if (missing) return null;
    const values = [p25, p50, p75, count];
    if (!values.every((v) => Number.isInteger(v) && v! > 0) || p25! > p50! || p50! > p75!) {
      throw new Error(`${city}${name} ${officialName}：數值不合理 ${values.join('/')}`);
    }
    return { percentiles: [p25!, p50!, p75!], count: count! };
  };
  return DISTRICTS.map(({ city, name }) => {
    const [wholeUnit, studio] = RENT_TYPES.map((type) => entry(city, name, type.officialName));
    return { wholeUnit: wholeUnit!, studio: studio! };
  });
}
