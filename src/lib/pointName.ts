import { CALIBRATION_POINTS } from '../config/scoring.ts';
import type { PointState } from '../engine/useEngine.ts';
import { roundPosition, type LatLng } from './geo.ts';

/** 與校正測點座標相同時的站名。 */
export function presetName({ lat, lng }: LatLng): string | undefined {
  return CALIBRATION_POINTS.find((p) => p.lat === lat && p.lng === lng)?.name;
}

/** 目前的分數與明細是不是這個位置的。 */
export function isSettled(position: LatLng, { committed }: PointState): boolean {
  const { lat, lng } = roundPosition(position);
  return committed?.position.lat === lat && committed.position.lng === lng;
}

/** 依序為常用地點的名稱、站名、查到的地名、行政區、座標。拖曳中的分數不屬於原本的地點，因此不顯示地名。 */
export function chooseName(
  position: LatLng,
  state: PointState,
  found: string | undefined,
  saved?: string,
): string {
  if (state.isLive) return '移動中…';
  const name = saved ?? presetName(position) ?? found;
  if (name) return name;
  return (isSettled(position, state) && state.committed?.detail?.district.name) || formatPosition(position);
}

export function formatPosition({ lat, lng }: LatLng): string {
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}
