/** 驗證 Nominatim 的回應、組成地名，並決定找不到時的下一步。 */
import { MAX_RESULTS } from '../config/geocoder.ts';
import { DISTRICTS, type District } from '../config/districts.ts';
import { houseKey, parseAddress } from './address.ts';
import { distanceM, type LatLng } from './geo.ts';

export type GeocodeFailure = 'busy' | 'timeout' | 'network' | 'invalid';

export class GeocodeError extends Error {
  readonly reason: GeocodeFailure;
  constructor(reason: GeocodeFailure) {
    super(reason);
    this.reason = reason;
  }
}

/** 已驗證的一筆結果；沒有的欄位為空字串。 */
export interface Candidate extends LatLng {
  name: string;
  house: string;
  road: string;
  /** 回應中的行政區；不是雙北的區時為 null。 */
  district: District | null;
}

export interface Place extends LatLng {
  /** 作為地點名稱，不含縣市。 */
  name: string;
  /** 名稱是地址時的縣市，顯示在名稱前；地標為空字串。 */
  city: string;
  /** 地標所在的路，用來區分同名的地點。 */
  road: string;
}

export type SearchOutcome =
  /** isApproximate：找不到門牌，結果是路段的位置。 */
  | { status: 'found'; places: Place[]; isApproximate: boolean }
  | { status: 'outside' }
  | { status: 'none' };

export interface SearchServices {
  search(query: string, isBounded: boolean, signal: AbortSignal): Promise<Candidate[]>;
  /** 以本站的行政區網格判斷；不在雙北為 null。 */
  locate(positions: LatLng[]): Promise<(District | null)[]>;
}

const MAX_NAME_LENGTH = 40;
const HOUSE_NUMBER = /^\d+(?:[-之]\d+)?號?$/;

/** 只當純文字使用；另外移除控制字元與會改變文字方向的字元。 */
export function cleanText(value: unknown): string {
  if (typeof value !== 'string') return '';
  const text = value.slice(0, 500).replace(/[\p{C}\s]+/gu, ' ').trim();
  const chars = [...text];
  return chars.length > MAX_NAME_LENGTH ? `${chars.slice(0, MAX_NAME_LENGTH - 1).join('')}…` : text;
}

function parseCandidate(value: unknown): Candidate | null {
  if (typeof value !== 'object' || value === null) return null;
  const { lat, lon, name, address } = value as Record<string, unknown>;
  const position = { lat: Number.parseFloat(String(lat)), lng: Number.parseFloat(String(lon)) };
  // 臺灣（含離島）的範圍；NaN 的比較結果必為 false。
  if (!(position.lat > 20 && position.lat < 27 && position.lng > 116 && position.lng < 123)) return null;
  const parts = (typeof address === 'object' && address !== null ? address : {}) as Record<string, unknown>;
  const house = cleanText(parts.house_number);
  // 基隆市也有中正區、信義區等，縣市與區名都要相符。
  const city = cleanText(parts.city).replace('臺', '台');
  return {
    ...position,
    name: cleanText(name),
    house: HOUSE_NUMBER.test(house) ? house : '',
    road: cleanText(parts.road),
    district: DISTRICTS.find((d) => d.city === city && d.name === parts.suburb) ?? null,
  };
}

export function parseCandidates(data: unknown): Candidate[] {
  if (!Array.isArray(data)) throw new GeocodeError('invalid');
  const candidates = data.slice(0, 20).map(parseCandidate).filter((c) => c !== null);
  if (data.length > 0 && candidates.length === 0) throw new GeocodeError('invalid');
  return candidates;
}

function toPlace({ lat, lng, name, house, road }: Candidate, district: District, isAddress: boolean): Place {
  if (name && name !== road && !(isAddress && road)) {
    if (name !== district.name) {
      return { lat, lng, name: `${name}・${district.name}`, city: '', road };
    }
  }
  const number = house && road ? `${house.replace(/號$/, '')}號` : '';
  const city = district.city.replace('台', '臺');
  return { lat, lng, name: `${district.name}${road}${number}`, city, road: '' };
}

/** 同一個門牌會因郵遞區號不同而重複出現。 */
function withoutDuplicates(places: Place[]): Place[] {
  const seen = new Map<string, Place>();
  for (const place of places) {
    const key = `${place.city}${place.name}\n${place.road}`;
    if (!seen.has(key)) seen.set(key, place);
  }
  return [...seen.values()].slice(0, MAX_RESULTS);
}

/** 結尾要像路名，而且不是匝道、地下層、月台或出入口。 */
const USABLE_ROAD = /^(?!.*(?:地下|匝道|月台|出口|入口|天橋|連絡道)).+(?:[路街段巷弄橋]|[大步]道)$/;
/** 最近的路比這更遠時（例如山區），路名會誤導。 */
const MAX_ROAD_DISTANCE_M = 200;

/** 反向查詢的「區＋路段」；沒有適合的路名時為空字串。 */
export function parseRoadName(data: unknown, position: LatLng): string {
  // 海上等沒有資料的位置。
  if (typeof data === 'object' && data !== null && 'error' in data) return '';
  const candidate = parseCandidate(data);
  if (!candidate) throw new GeocodeError('invalid');
  const { road, district } = candidate;
  const isUsable =
    district && USABLE_ROAD.test(road) && distanceM(candidate, position) <= MAX_ROAD_DISTANCE_M;
  return isUsable ? `${district.name}${road}` : '';
}

/** 依序：雙北內的完整查詢 → 去掉門牌只查路段 → 全臺灣。每一步最多一次連線。 */
export async function searchPlaces(
  input: string,
  { search, locate }: SearchServices,
  signal: AbortSignal,
): Promise<SearchOutcome> {
  const { query, house } = parseAddress(input);
  let foundOutside = false;

  async function run(text: string, isBounded: boolean) {
    const candidates = await search(text, isBounded, signal);
    const districts = await locate(candidates);
    signal.throwIfAborted();
    const inside = candidates.flatMap((candidate, i) => {
      const district = districts[i];
      return district ? [{ candidate, district: candidate.district ?? district }] : [];
    });
    if (inside.length < candidates.length) foundOutside = true;
    return inside;
  }

  function found(items: Awaited<ReturnType<typeof run>>, isApproximate: boolean): SearchOutcome {
    const places = items.map(({ candidate, district }) =>
      toPlace(isApproximate ? { ...candidate, house: '' } : candidate, district, house !== null),
    );
    return { status: 'found', places: withoutDuplicates(places), isApproximate };
  }

  const items = await run(query, true);
  const exact = house ? items.filter(({ candidate }) => houseKey(candidate.house) === house.key) : items;
  if (exact.length > 0) return found(exact, false);

  if (house) {
    const road = await run(house.road, true);
    if (road.length > 0) return found(road, true);
  }
  if (!foundOutside) {
    const anywhere = await run(house?.road ?? query, false);
    if (anywhere.length > 0) return found(anywhere, house !== null);
  }
  return { status: foundOutside ? 'outside' : 'none' };
}
