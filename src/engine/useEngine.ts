import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointId } from '../config/axes.ts';
import type { LatLng } from '../lib/geo.ts';
import { createEngine, type Engine } from './client.ts';
import type { Evaluation, Facility, PointDetail, Road, SourceId } from './types.ts';

export interface PointState {
  /** 目前分數，拖曳中會持續更新；null 為尚未載入。 */
  evaluation: Evaluation | null;
  /** evaluation 是拖曳中的分數，不是 committed 的。 */
  isLive: boolean;
  /** 最近一次確定位置的結果，拖曳中不變。detail 為 null 表示範圍外。 */
  committed: { position: LatLng; detail: PointDetail | null } | null;
}

const EMPTY: PointState = { evaluation: null, isLive: false, committed: null };

/** 地點或失敗來源改變時重新查詢；拖曳中的分數由 queryLive 觸發。 */
export function useEngine(points: Record<PointId, LatLng>, failedSources: SourceId[]) {
  const engineRef = useRef<Engine | null>(null);
  const [states, setStates] = useState<Record<PointId, PointState>>({ A: EMPTY, B: EMPTY });
  const [features, setFeatures] = useState<{ facilities: Facility[]; roads: Road[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const engine = createEngine({
      onFacilities: setFeatures,
      onError: () => setFailed(true),
      onResult: ({ point, position, evaluation, detail }, isCommitted) =>
        setStates((prev) => ({
          ...prev,
          [point]: {
            evaluation,
            isLive: !isCommitted,
            committed: isCommitted ? { position, detail } : prev[point].committed,
          },
        })),
    });
    engineRef.current = engine;
    return () => engine.dispose();
  }, []);

  const { A, B } = points;
  useEffect(() => {
    engineRef.current?.query({ point: 'A', position: A, withDetail: true, failedSources });
  }, [A, failedSources]);
  useEffect(() => {
    engineRef.current?.query({ point: 'B', position: B, withDetail: true, failedSources });
  }, [B, failedSources]);

  const queryLive = useCallback(
    (point: PointId, position: LatLng) =>
      engineRef.current?.query({ point, position, withDetail: false, failedSources }),
    [failedSources],
  );

  const locate = useCallback((positions: LatLng[]) => engineRef.current!.locate(positions), []);

  return { states, features, failed, queryLive, locate };
}
