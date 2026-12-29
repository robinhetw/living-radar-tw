/**
 * 100m 網格編碼（Uint16Array），列由南往北、欄由西往東。
 * 位元 0–5 行政區代碼、6–7 液化等級、8–9 淹水等級、10–11 坡地災害、12–15 保留為 0。
 */
import { BBOX, METERS_PER_DEG_LAT, METERS_PER_DEG_LNG } from '../config/scoring.ts';
import { inBbox, type LatLng } from './geo.ts';

export const CELL_M = 100;
export const GRID_ROWS = Math.ceil(((BBOX.maxLat - BBOX.minLat) * METERS_PER_DEG_LAT) / CELL_M);
export const GRID_COLS = Math.ceil(((BBOX.maxLng - BBOX.minLng) * METERS_PER_DEG_LNG) / CELL_M);

export type Level = 0 | 1 | 2 | 3;

export interface Cell {
  district: number;
  liquefaction: Level;
  flood: Level;
  /** 0 = 無、1 = 山崩與地滑地質敏感區、2 = 大規模崩塌影響範圍、3 = 土石流影響範圍。 */
  slope: Level;
}

export function encodeCell({ district, liquefaction, flood, slope }: Cell): number {
  if (!Number.isInteger(district) || district < 0 || district > 63) {
    throw new RangeError(`District code out of range: ${district}`);
  }
  return district | (liquefaction << 6) | (flood << 8) | (slope << 10);
}

export function decodeCell(value: number): Cell {
  return {
    district: value & 0b111111,
    liquefaction: ((value >> 6) & 0b11) as Level,
    flood: ((value >> 8) & 0b11) as Level,
    slope: ((value >> 10) & 0b11) as Level,
  };
}

/** 邊界框外回傳 null。 */
export function cellIndex(p: LatLng): number | null {
  if (!inBbox(p)) return null;
  const row = Math.floor(((p.lat - BBOX.minLat) * METERS_PER_DEG_LAT) / CELL_M);
  const col = Math.floor(((p.lng - BBOX.minLng) * METERS_PER_DEG_LNG) / CELL_M);
  return row * GRID_COLS + col;
}

export function cellCenter(row: number, col: number): LatLng {
  return {
    lat: BBOX.minLat + ((row + 0.5) * CELL_M) / METERS_PER_DEG_LAT,
    lng: BBOX.minLng + ((col + 0.5) * CELL_M) / METERS_PER_DEG_LNG,
  };
}
