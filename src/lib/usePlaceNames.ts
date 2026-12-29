import { useEffect, useState } from 'react';
import type { PointId } from '../config/axes.ts';
import { GEOCODER_ENABLED } from '../config/geocoder.ts';
import type { PointState } from '../engine/useEngine.ts';
import type { LatLng } from './geo.ts';
import { nominatim } from './nominatim.ts';
import { findSaved, type SavedPlace } from './savedPlaces.ts';
import { chooseName, formatPosition, isSettled, presetName } from './pointName.ts';

/** 地點停留這麼久才查路名；以方向鍵連續移動時只查最後的位置。 */
const SETTLE_MS = 600;

/**
 * 名稱以座標為鍵，因此查詢期間地點移動了，也不會把名稱標到別的位置。
 * 常用地點、車站與搜尋結果已有名稱，不查路名。
 */
export function usePlaceNames(
  points: Record<PointId, LatLng>,
  states: Record<PointId, PointState>,
  saved: readonly SavedPlace[],
) {
  /** 空字串表示查過了，但沒有適合的路名。 */
  const [known, setKnown] = useState<ReadonlyMap<string, string>>(new Map());
  const remember = (position: LatLng, name: string) =>
    setKnown((prev) => new Map(prev).set(formatPosition(position), name));

  function useLookup(position: LatLng, state: PointState) {
    const key = formatPosition(position);
    const isNeeded =
      GEOCODER_ENABLED &&
      // 範圍外的位置不送出。
      Boolean(isSettled(position, state) && state.committed?.detail) &&
      !findSaved(saved, position) &&
      presetName(position) === undefined &&
      !known.has(key);
    useEffect(() => {
      if (!isNeeded) return;
      const controller = new AbortController();
      const timer = window.setTimeout(() => {
        nominatim.reverse(position, controller.signal).then(
          (name) => remember(position, name),
          // 查不到就維持行政區名稱，不打擾使用者，也不重試。
          () => undefined,
        );
      }, SETTLE_MS);
      return () => {
        window.clearTimeout(timer);
        controller.abort();
      };
    }, [key, isNeeded]);
  }
  useLookup(points.A, states.A);
  useLookup(points.B, states.B);

  const nameOf = (point: PointId) =>
    chooseName(
      points[point],
      states[point],
      known.get(formatPosition(points[point])),
      findSaved(saved, points[point])?.name,
    );
  return { names: { A: nameOf('A'), B: nameOf('B') }, remember };
}
