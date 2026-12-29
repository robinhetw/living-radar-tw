/** 只保留雙北任何地點搜尋得到的點位。 */
import { BBOX, METERS_PER_DEG_LAT, METERS_PER_DEG_LNG } from '../../src/config/scoring.ts';
import type { LatLng } from '../../src/lib/geo.ts';
import { CELL_M, GRID_COLS, GRID_ROWS } from '../../src/lib/grid.ts';

/** 容納座標捨入誤差。 */
const MARGIN_M = 20;

/** district 為網格的行政區代碼；使用者只能選到代碼不是 0 的方格。 */
export function clipToSearchArea<T extends LatLng>(
  points: readonly T[],
  district: Uint8Array,
  radiusM: number,
): T[] {
  const reach = radiusM + MARGIN_M;
  return points.filter((p) => {
    const y = (p.lat - BBOX.minLat) * METERS_PER_DEG_LAT;
    const x = (p.lng - BBOX.minLng) * METERS_PER_DEG_LNG;
    const [firstRow, lastRow] = [Math.floor((y - reach) / CELL_M), Math.floor((y + reach) / CELL_M)];
    const [firstCol, lastCol] = [Math.floor((x - reach) / CELL_M), Math.floor((x + reach) / CELL_M)];
    for (let row = Math.max(firstRow, 0); row <= Math.min(lastRow, GRID_ROWS - 1); row++) {
      for (let col = Math.max(firstCol, 0); col <= Math.min(lastCol, GRID_COLS - 1); col++) {
        if (district[row * GRID_COLS + col] === 0) continue;
        // 點到方格邊緣的最短距離。
        const dy = Math.max(row * CELL_M - y, 0, y - (row + 1) * CELL_M);
        const dx = Math.max(col * CELL_M - x, 0, x - (col + 1) * CELL_M);
        if (Math.hypot(dx, dy) <= reach) return true;
      }
    }
    return false;
  });
}
