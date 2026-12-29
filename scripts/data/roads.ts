/**
 * 道路取樣點轉成精簡折線。
 *
 * OSM 的一個路段一條線，而且分隔島兩側各一條；直接存放會有上萬條幾乎重疊的線。
 * 計分只需要「到最近一條的距離」，因此先接起相連的路段，再去掉與較長道路並行的重複部分，最後簡化折線。
 */
import { METERS_PER_DEG_LAT, METERS_PER_DEG_LNG, QUIET } from '../../src/config/scoring.ts';
import type { RoadClass } from '../../src/engine/types.ts';
import { distanceM, nearestOnLine, type LatLng } from '../../src/lib/geo.ts';

/** 與已保留的同級道路相距在此以內，視為同一條路的另一側。 */
const MERGE_M = 30;
/** 簡化後的折線與原本取樣點的最大距離。 */
const TOLERANCE_M = 20;

export interface RawRoadPoint extends LatLng {
  kind: 'elevatedRoad' | 'mainRoad';
  road?: 'motorway' | 'trunk' | 'primary' | 'secondary';
  /** 同一路段的點編號相同、連續，並依道路方向排列。 */
  line: number;
}

function classOf({ kind, road }: RawRoadPoint): RoadClass {
  if (kind === 'elevatedRoad' || road === 'motorway' || road === 'trunk') return 'expressway';
  if (road !== 'primary' && road !== 'secondary') throw new Error(`不認得的道路等級：${road}`);
  return road;
}

const key = (p: LatLng) => `${p.lat},${p.lng}`;

/** 由 a 到 b 的方向，單位向量。 */
function direction(a: LatLng, b: LatLng): [number, number] {
  const length = distanceM(a, b) || 1;
  return [((b.lng - a.lng) * METERS_PER_DEG_LNG) / length, ((b.lat - a.lat) * METERS_PER_DEG_LAT) / length];
}

/** 把端點相同的路段接成長線；分岔時接最直的一段，不接折返超過 90 度的。 */
function join(segments: readonly LatLng[][]): LatLng[][] {
  const byEnd = new Map<string, LatLng[][]>();
  for (const segment of segments) {
    for (const end of [segment[0]!, segment.at(-1)!]) byEnd.set(key(end), [...(byEnd.get(key(end)) ?? []), segment]);
  }
  const used = new Set<LatLng[]>();

  /** 從 line 的尾端一路往前接。 */
  function extend(line: LatLng[]): LatLng[] {
    const joined = [...line];
    for (;;) {
      const end = joined.at(-1)!;
      const heading = direction(joined.at(-2)!, end);
      let best: { segment: LatLng[]; next: LatLng[]; straight: number } | null = null;
      for (const segment of byEnd.get(key(end)) ?? []) {
        if (used.has(segment)) continue;
        const next = key(segment[0]!) === key(end) ? segment : [...segment].reverse();
        const turn = direction(next[0]!, next[1]!);
        const straight = heading[0] * turn[0] + heading[1] * turn[1];
        if (straight > (best?.straight ?? 0)) best = { segment, next, straight };
      }
      if (!best) return joined;
      used.add(best.segment);
      joined.push(...best.next.slice(1));
    }
  }

  return [...segments]
    .sort((a, b) => b.length - a.length)
    .flatMap((segment) => {
      if (used.has(segment)) return [];
      used.add(segment);
      return [extend(extend(segment).reverse())];
    });
}

/** 已保留線段的粗略索引，只需要回答「附近有沒有」。 */
function createNearby() {
  const CELL_M = 100;
  const cells = new Map<string, LatLng[][]>();
  const cell = ({ lat, lng }: LatLng) =>
    [Math.floor((lat * METERS_PER_DEG_LAT) / CELL_M), Math.floor((lng * METERS_PER_DEG_LNG) / CELL_M)] as const;
  return {
    // 取樣點間距最多 50m，以兩端所在的方格登記即可。
    add(line: readonly LatLng[]) {
      for (let i = 1; i < line.length; i++) {
        const segment = [line[i - 1]!, line[i]!];
        for (const at of new Set(segment.map((p) => cell(p).join()))) cells.set(at, [...(cells.get(at) ?? []), segment]);
      }
    },
    has(p: LatLng, withinM: number) {
      const [row, col] = cell(p);
      for (let r = row - 1; r <= row + 1; r++) {
        for (let c = col - 1; c <= col + 1; c++) {
          if (cells.get(`${r},${c}`)?.some((segment) => nearestOnLine(p, segment).distanceM < withinM)) return true;
        }
      }
      return false;
    },
  };
}

/** 去掉與較長道路並行的部分；保留的片段兩端各多留一點，才會與主線相接。 */
function dropParallel(lines: readonly LatLng[][]): LatLng[][] {
  const kept = createNearby();
  return [...lines]
    .sort((a, b) => b.length - a.length)
    .flatMap((line) => {
      const isNew = line.map((p) => !kept.has(p, MERGE_M));
      const parts: LatLng[][] = [];
      for (let from = isNew.indexOf(true); from >= 0; ) {
        const end = isNew.indexOf(false, from);
        const to = end < 0 ? line.length : end;
        parts.push(line.slice(Math.max(from - 1, 0), to + 1));
        from = isNew.indexOf(true, to);
      }
      for (const part of parts) kept.add(part);
      return parts;
    });
}

/** Douglas–Peucker：只留下偏離超過 TOLERANCE_M 的轉折點。 */
function simplify(line: LatLng[]): LatLng[] {
  const ends = [line[0]!, line.at(-1)!];
  let farthest = 0;
  let index = 0;
  line.forEach((p, i) => {
    const d = nearestOnLine(p, ends).distanceM;
    if (d > farthest) [farthest, index] = [d, i];
  });
  if (farthest <= TOLERANCE_M) return ends;
  return [...simplify(line.slice(0, index + 1)), ...simplify(line.slice(index)).slice(1)];
}

/** 依 line 編號還原路段。 */
export function splitLines(points: readonly RawRoadPoint[]): { road: RoadClass; line: LatLng[] }[] {
  const lines: { road: RoadClass; line: LatLng[] }[] = [];
  points.forEach((point, i) => {
    const { lat, lng } = point;
    if (!Number.isInteger(point.line)) throw new Error('道路缺少 line 編號');
    if (points[i - 1]?.line === point.line) lines.at(-1)!.line.push({ lat, lng });
    else lines.push({ road: classOf(point), line: [{ lat, lng }] });
  });
  if (lines.some(({ line }) => line.length < 2)) throw new Error('有路段少於 2 點');
  return lines;
}

/** clip 只保留影響得到雙北的點；被裁斷的路段分成數條。 */
export function buildRoads(
  points: readonly RawRoadPoint[],
  clip: (points: readonly LatLng[], radiusM: number) => LatLng[],
): Record<RoadClass, LatLng[][]> {
  const lines = splitLines(points);
  const roads = (Object.keys(QUIET.roads) as RoadClass[]).map((road) => {
    const own = lines.filter((l) => l.road === road).map((l) => l.line);
    // 取樣點最多相距 50m，多留一點距離，線段才不會在邊界內斷開。
    const reachable = new Set(clip(own.flat(), QUIET.roads[road].zeroAtM + 50));
    const segments = own.flatMap((line) => {
      const parts: LatLng[][] = [[]];
      for (const p of line) {
        if (reachable.has(p)) parts.at(-1)!.push(p);
        else parts.push([]);
      }
      return parts.filter((part) => part.length > 1);
    });
    return [road, dropParallel(join(segments)).map(simplify)] as const;
  });
  return Object.fromEntries(roads) as Record<RoadClass, LatLng[][]>;
}
