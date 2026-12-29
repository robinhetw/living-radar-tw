/** 驗證 Nominatim 的回應、組成地名，並決定找不到時的下一步。 */
import { MAX_RESULTS } from '../config/geocoder.ts';
import { DISTRICTS, type District } from '../config/districts.ts';
import { houseKey, parseAddress } from './address.ts';
import type { LatLng } from './geo.ts';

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
  label: string;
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
  const area = `${district.city.replace('台', '臺')}${district.name}`;
  if (name && name !== road && !(isAddress && road)) {
    return { lat, lng, label: name === district.name ? area : `${name}・${district.name}`, road };
  }
  const number = house && road ? `${house.replace(/號$/, '')}號` : '';
  return { lat, lng, label: `${area}${road}${number}`, road: '' };
}

/** 同一個門牌會因郵遞區號不同而重複出現。 */
function withoutDuplicates(places: Place[]): Place[] {
  const seen = new Map<string, Place>();
  for (const place of places) {
    const key = `${place.label}\n${place.road}`;
    if (!seen.has(key)) seen.set(key, place);
  }
  return [...seen.values()].slice(0, MAX_RESULTS);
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
