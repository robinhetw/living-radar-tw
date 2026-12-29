import { CALIBRATION_POINTS } from '../config/scoring.ts';
import type { LatLng } from './geo.ts';

/** 與校正測點座標相同時用站名，其餘為自選地點。 */
export function pointName({ lat, lng }: LatLng): string {
  const match = CALIBRATION_POINTS.find((p) => p.lat === lat && p.lng === lng);
  return match ? `${match.name}（示意）` : '自選地點';
}

export function formatPosition({ lat, lng }: LatLng): string {
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}
