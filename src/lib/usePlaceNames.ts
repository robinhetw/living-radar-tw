import { useEffect, useRef, useState } from 'react';
import type { PointId } from '../config/axes.ts';
import { GEOCODER_ENABLED } from '../config/geocoder.ts';
import type { PointState } from '../engine/useEngine.ts';
import type { LatLng } from './geo.ts';
import { nominatim } from './nominatim.ts';
import { findSaved, type SavedPlace } from './savedPlaces.ts';
import { chooseName, formatPosition, needsRoadName } from './pointName.ts';

/** 地點停留這麼久才查路名；以方向鍵連續移動時只查最後的位置。 */
const SETTLE_MS = 600;

/**
 * 名稱以座標為鍵，因此查詢期間地點移動了，也不會把名稱標到別的位置。
 * 搜尋進行中（isSearching）先停下路名查詢，讓搜尋先送出；搜尋結束後再查。
 */
export function usePlaceNames(
  points: Record<PointId, LatLng>,
  states: Record<PointId, PointState>,
  saved: readonly SavedPlace[],
  isSearching: boolean,
) {
  /** 空字串表示查過了，但沒有適合的路名。 */
  const [known, setKnown] = useState<ReadonlyMap<string, string>>(new Map());
  /** 這次開啟頁面後曾是常用地點的位置；刪除或由其他分頁清除後仍保留。 */
  const everSaved = useRef(new Set<string>()).current;
  for (const place of saved) everSaved.add(formatPosition(place));
  const remember = (position: LatLng, name: string) =>
    setKnown((prev) => new Map(prev).set(formatPosition(position), name));

  function useLookup(position: LatLng, state: PointState) {
    const key = formatPosition(position);
    const isNeeded = GEOCODER_ENABLED && !isSearching && needsRoadName(position, state, known, everSaved);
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
