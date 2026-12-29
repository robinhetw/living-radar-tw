import { distanceM, type LatLng } from '../../src/lib/geo.ts';
import { METERS_PER_DEG_LAT, METERS_PER_DEG_LNG } from '../../src/config/scoring.ts';

/** GeoJSON 座標 [lng, lat]。 */
export type Coord = readonly [number, number];
export type Ring = readonly Coord[];
/** 第一個環是外環，其餘是內洞。 */
export type Polygon = readonly Ring[];

export const toLatLng = ([lng, lat]: Coord): LatLng => ({ lat, lng });

/** 有正負號的面積（平方公尺）與質心；以第一點為原點，避免大數相減損失精度。 */
function ringMoments(ring: Ring): { area: number; centroid: Coord } {
  const [ox, oy] = ring[0] ?? [0, 0];
  let twice = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1]!;
    const [bx, by] = ring[i]!;
    const cross = (ax - ox) * (by - oy) - (bx - ox) * (ay - oy);
    twice += cross;
    cx += (ax + bx - 2 * ox) * cross;
    cy += (ay + by - 2 * oy) * cross;
  }
  const centroid: Coord = twice === 0 ? [ox, oy] : [ox + cx / (3 * twice), oy + cy / (3 * twice)];
  return { area: (twice / 2) * METERS_PER_DEG_LAT * METERS_PER_DEG_LNG, centroid };
}

export function areaM2(polygon: Polygon): number {
  const [outer = 0, ...holes] = polygon.map((ring) => Math.abs(ringMoments(ring).area));
  return Math.max(0, outer - holes.reduce((sum, hole) => sum + hole, 0));
}

/** 緯度 y 的水平線與所有環的交點經度，由小到大；兩兩之間是內部。 */
function crossings(polygon: Polygon, y: number): number[] {
  const xs: number[] = [];
  for (const ring of polygon) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1]!;
      const [bx, by] = ring[i]!;
      if (ay > y !== by > y) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
    }
  }
  return xs.sort((a, b) => a - b);
}

export function contains(polygon: Polygon, [x, y]: Coord): boolean {
  return crossings(polygon, y).filter((cross) => cross < x).length % 2 === 1;
}

/** 面的代表點：質心在內部就用質心，否則取中央水平線上最寬一段的中點（ㄇ字形或有中庭的建物）。 */
export function representativePoint(polygon: Polygon): Coord {
  const outer = polygon[0] ?? [];
  const { centroid } = ringMoments(outer);
  if (contains(polygon, centroid)) return centroid;
  const lats = outer.map(([, lat]) => lat);
  const y = (Math.min(...lats) + Math.max(...lats)) / 2;
  const xs = crossings(polygon, y);
  let best: Coord = outer[0] ?? centroid;
  let width = 0;
  for (let i = 1; i < xs.length; i += 2) {
    const [from, to] = [xs[i - 1]!, xs[i]!];
    if (to - from > width) {
      width = to - from;
      best = [(from + to) / 2, y];
    }
  }
  return best;
}

/**
 * 面內的等距格點。格線固定對齊經緯度原點，外框小幅修改時其餘格點不變。
 * 面內任一點離最近格線交點不超過 spacingM / √2，但該交點可能落在面外。
 */
export function gridInside(polygon: Polygon, spacingM: number): Coord[] {
  const stepLat = spacingM / METERS_PER_DEG_LAT;
  const stepLng = spacingM / METERS_PER_DEG_LNG;
  const lats = (polygon[0] ?? []).map(([, lat]) => lat);
  const points: Coord[] = [];
  for (let row = Math.ceil(Math.min(...lats) / stepLat); row * stepLat <= Math.max(...lats); row++) {
    const xs = crossings(polygon, row * stepLat);
    for (let i = 1; i < xs.length; i += 2) {
      for (let col = Math.ceil(xs[i - 1]! / stepLng); col * stepLng < xs[i]!; col++) {
        points.push([col * stepLng, row * stepLat]);
      }
    }
  }
  return points;
}

export function lengthM(line: Ring): number {
  let sum = 0;
  for (let i = 1; i < line.length; i++) sum += distanceM(toLatLng(line[i - 1]!), toLatLng(line[i]!));
  return sum;
}

/** 線上距離起點 positions[i] 公尺處的點；positions 須由小到大。 */
function pointsAlong(line: Ring, positions: readonly number[]): Coord[] {
  const points: Coord[] = [];
  let walked = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const step = distanceM(toLatLng(a), toLatLng(b));
    for (let at; points.length < positions.length && (at = positions[points.length]!) <= walked + step; ) {
      const t = step === 0 ? 0 : (at - walked) / step;
      points.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
    walked += step;
  }
  // 浮點誤差可能讓最後一點落在線尾之外。
  if (points.length < positions.length && line.length > 0) points.push(line.at(-1)!);
  return points;
}

/** 沿線等距取點，間距不超過 spacingM，首尾各留半個間距；線上任何位置離最近取樣點都不超過 spacingM / 2。 */
export function sampleLine(line: Ring, spacingM: number): Coord[] {
  const total = lengthM(line);
  const count = Math.max(1, Math.ceil(total / spacingM));
  return pointsAlong(line, Array.from({ length: count }, (_, i) => ((i + 0.5) * total) / count));
}

/** 同 sampleLine，但首尾兩端都取點，依序相連即可還原整條線；至少兩點。 */
export function sampleWithEnds(line: Ring, spacingM: number): Coord[] {
  const total = lengthM(line);
  const count = Math.max(1, Math.ceil(total / spacingM));
  const inner = Array.from({ length: count - 1 }, (_, i) => ((i + 1) * total) / count);
  return [line[0]!, ...pointsAlong(line, inner), line.at(-1)!];
}
