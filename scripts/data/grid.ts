/** 行政區、液化、淹水、坡地災害轉成 100m 網格。 */
import { DISTRICTS } from '../../src/config/districts.ts';
import { GRID_COLS, GRID_ROWS } from '../../src/lib/grid.ts';
import { normalizeTai } from '../../src/lib/rent.ts';
import { fillPolygon, FINE_COLS, FINE_ROWS, polygonsOf, SUB, type Geometry } from './raster.ts';

export interface Feature {
  geometry: Geometry;
  properties: Record<string, unknown>;
}

/** 方格內的雙北範圍有四分之一以上達到某等級，就採用該等級。理由與數字見開發日誌。 */
export const HAZARD_SHARE = 0.25;
/** 方格有四分之一以上屬於雙北，就視為雙北（取其中面積最大的區）。 */
export const DISTRICT_SHARE = 0.25;

export function districtCode({ COUNTYNAME, TOWNNAME }: Record<string, unknown>): number {
  const index = DISTRICTS.findIndex(
    (d) => d.city === normalizeTai(String(COUNTYNAME)) && d.name === TOWNNAME,
  );
  if (index < 0) throw new Error(`不認得的行政區：${COUNTYNAME}${TOWNNAME}`);
  return index + 1;
}

const LIQUEFACTION_LEVELS: Record<string, number> = { LOW: 1, MED: 2, HIGH: 3 };
const FLOOD_LEVELS: Record<string, number> = {
  '0.3-0.5': 1,
  '0.5-1.0': 2,
  '1.0-2.0': 3,
  '2.0-3.0': 3,
  '>3.0': 3,
};

/** 低、中、高以外（例如 NOT）為 0，不扣分。 */
export const liquefactionLevel = ({ TYPE }: Record<string, unknown>): number =>
  LIQUEFACTION_LEVELS[String(TYPE)] ?? 0;

export function floodLevel({ depth }: Record<string, unknown>): number {
  const level = FLOOD_LEVELS[String(depth)];
  if (level === undefined) throw new Error(`不認得的淹水深度：${depth}`);
  return level;
}

/** 坡地災害的來源圖資，依嚴重程度由低到高；重疊時取較高者。數字的意義見 src/lib/grid.ts。 */
export const SLOPE_SOURCES = { landslide: 1, 'large-landslide': 2, 'debris-flow': 3 } as const;

/** 每 10m 一個取樣點的細網格。 */
export function rasterize(
  features: readonly Feature[],
  valueOf: (properties: Record<string, unknown>) => number,
): Uint8Array {
  const fine = new Uint8Array(FINE_ROWS * FINE_COLS);
  for (const { geometry, properties } of features) {
    const value = valueOf(properties);
    if (value > 0) for (const rings of polygonsOf(geometry)) fillPolygon(fine, rings, value);
  }
  return fine;
}

export interface GridLayers {
  district: Uint8Array;
  liquefaction: Uint8Array;
  flood: Uint8Array;
  slope: Uint8Array;
}

const HAZARD_LAYERS = ['liquefaction', 'flood', 'slope'] as const;

export function buildGrid(fine: GridLayers): GridLayers {
  const length = GRID_ROWS * GRID_COLS;
  const cells: GridLayers = {
    district: new Uint8Array(length),
    liquefaction: new Uint8Array(length),
    flood: new Uint8Array(length),
    slope: new Uint8Array(length),
  };
  const districts = new Uint8Array(DISTRICTS.length + 1);
  const hazards = { liquefaction: new Uint8Array(4), flood: new Uint8Array(4), slope: new Uint8Array(4) };

  for (let cell = 0; cell < length; cell++) {
    districts.fill(0);
    for (const layer of HAZARD_LAYERS) hazards[layer].fill(0);
    const origin = Math.floor(cell / GRID_COLS) * SUB * FINE_COLS + (cell % GRID_COLS) * SUB;
    for (let i = 0; i < SUB * SUB; i++) {
      const at = origin + Math.floor(i / SUB) * FINE_COLS + (i % SUB);
      const district = fine.district[at]!;
      districts[district]!++;
      // 海面與外縣市不算進災害的面積比例。
      if (district === 0) continue;
      for (const layer of HAZARD_LAYERS) hazards[layer][fine[layer][at]!]!++;
    }
    const inside = SUB * SUB - districts[0]!;
    if (inside < SUB * SUB * DISTRICT_SHARE) continue;
    districts[0] = 0;
    cells.district[cell] = districts.indexOf(Math.max(...districts));
    for (const layer of HAZARD_LAYERS) {
      let covered = 0;
      for (let level = 3; level > 0; level--) {
        covered += hazards[layer][level]!;
        if (covered < inside * HAZARD_SHARE) continue;
        cells[layer][cell] = level;
        break;
      }
    }
  }
  return cells;
}
