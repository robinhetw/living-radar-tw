/** 把 GeoJSON 多邊形畫到細網格。每個 100m 網格切成 SUB × SUB 個取樣點（間距 10m），再由規則彙整。 */
import { BBOX, METERS_PER_DEG_LAT, METERS_PER_DEG_LNG } from '../../src/config/scoring.ts';
import { CELL_M, GRID_COLS, GRID_ROWS } from '../../src/lib/grid.ts';

export type Ring = number[][];
export type Geometry =
  | { type: 'Polygon'; coordinates: Ring[] }
  | { type: 'MultiPolygon'; coordinates: Ring[][] };

export const SUB = 10;
const STEP_M = CELL_M / SUB;
export const FINE_ROWS = GRID_ROWS * SUB;
export const FINE_COLS = GRID_COLS * SUB;

export function polygonsOf(geometry: Geometry): Ring[][] {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
}

/**
 * 掃描線填滿：每列取樣點的緯度與所有環（外環與內洞）求交點，兩兩之間即為內部（奇偶規則）。
 * 同一位置有多個圖形時保留較大的 value。
 */
export function fillPolygon(fine: Uint8Array, rings: Ring[], value: number): void {
  const toCol = (lng: number) => ((lng - BBOX.minLng) * METERS_PER_DEG_LNG) / STEP_M - 0.5;
  const toRow = (lat: number) => ((lat - BBOX.minLat) * METERS_PER_DEG_LAT) / STEP_M - 0.5;
  const crossings = new Map<number, number[]>();
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [lngA, latA] = ring[i]!;
      const [lngB, latB] = ring[(i + 1) % ring.length]!;
      const rowA = toRow(latA!);
      const rowB = toRow(latB!);
      if (rowA === rowB) continue;
      const colA = toCol(lngA!);
      const slope = (toCol(lngB!) - colA) / (rowB - rowA);
      // 半開區間：頂點剛好落在掃描線上時只算一次。
      const first = Math.max(Math.ceil(Math.min(rowA, rowB)), 0);
      const end = Math.min(Math.ceil(Math.max(rowA, rowB)), FINE_ROWS);
      for (let row = first; row < end; row++) {
        const col = colA + (row - rowA) * slope;
        const list = crossings.get(row);
        if (list) list.push(col);
        else crossings.set(row, [col]);
      }
    }
  }
  for (const [row, cols] of crossings) {
    cols.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cols.length; i += 2) {
      const from = Math.max(Math.ceil(cols[i]!), 0);
      const to = Math.min(Math.ceil(cols[i + 1]!), FINE_COLS);
      for (let col = from; col < to; col++) {
        const index = row * FINE_COLS + col;
        if (fine[index]! < value) fine[index] = value;
      }
    }
  }
}
