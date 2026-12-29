import { BBOX, METERS_PER_DEG_LAT, METERS_PER_DEG_LNG } from '../config/scoring.ts';

export interface LatLng {
  lat: number;
  lng: number;
}

export function inBbox({ lat, lng }: LatLng): boolean {
  return lat >= BBOX.minLat && lat <= BBOX.maxLat && lng >= BBOX.minLng && lng <= BBOX.maxLng;
}

/** 分享連結的精度（小數 4 位，約 11m）。評分也用這個精度，對方打開連結才會看到相同分數。 */
export function roundPosition({ lat, lng }: LatLng): LatLng {
  return { lat: Number(lat.toFixed(4)), lng: Number(lng.toFixed(4)) };
}

/** 北緯 25° 平面近似，單位公尺。 */
export function distanceM(a: LatLng, b: LatLng): number {
  return Math.hypot((a.lat - b.lat) * METERS_PER_DEG_LAT, (a.lng - b.lng) * METERS_PER_DEG_LNG);
}

/** 到設施的距離；有多個取樣點時取最近的。 */
export function nearestDistanceM(from: LatLng, to: LatLng & { samples?: LatLng[] }): number {
  return Math.min(...(to.samples ?? [to]).map((sample) => distanceM(from, sample)));
}

/** 折線上離 from 最近的位置與距離；只有一個點時就是該點。 */
export function nearestOnLine(from: LatLng, line: readonly LatLng[]): LatLng & { distanceM: number } {
  const x = (p: LatLng) => (p.lng - from.lng) * METERS_PER_DEG_LNG;
  const y = (p: LatLng) => (p.lat - from.lat) * METERS_PER_DEG_LAT;
  let nearest = { ...line[0]!, distanceM: distanceM(from, line[0]!) };
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const [dx, dy] = [x(b) - x(a), y(b) - y(a)];
    const lengthSq = dx * dx + dy * dy;
    const along = lengthSq === 0 ? 0 : -(x(a) * dx + y(a) * dy) / lengthSq;
    const t = Math.min(Math.max(along, 0), 1);
    const d = Math.hypot(x(a) + t * dx, y(a) + t * dy);
    if (d < nearest.distanceM) {
      nearest = { lat: a.lat + t * (b.lat - a.lat), lng: a.lng + t * (b.lng - a.lng), distanceM: d };
    }
  }
  return nearest;
}

/** 道路經過合併與簡化，距離只準到數十公尺，因此顯示時取到 10 公尺；計分仍用原值。 */
export function roughMeters(m: number): number {
  return Math.max(Math.round(m / 10) * 10, 10);
}

/** 由 origin 往東 eastM、往北 northM 公尺的座標。 */
export function offsetM(origin: LatLng, eastM: number, northM: number): LatLng {
  return {
    lat: origin.lat + northM / METERS_PER_DEG_LAT,
    lng: origin.lng + eastM / METERS_PER_DEG_LNG,
  };
}

/** 圓形的封閉外環，座標為 GeoJSON 的 [lng, lat]。 */
export function circleRing(center: LatLng, radiusM: number, steps = 72): [number, number][] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = ((i % steps) / steps) * 2 * Math.PI;
    const p = offsetM(center, radiusM * Math.cos(angle), radiusM * Math.sin(angle));
    return [p.lng, p.lat];
  });
}
