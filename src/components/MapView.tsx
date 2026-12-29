import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { PointId } from '../config/axes';
import type { Facility, NearbyItem, Road } from '../engine/types';
import type { LatLng } from '../lib/geo';
import { DRAWER_LAYOUT, HAS_FINE_POINTER } from '../lib/layout';
import type { MapController, MapEvents, MapStatus } from '../map/mapController';
import FacilityCard from './FacilityCard';
import MapLegend from './MapLegend';

type Props = Omit<MapEvents, 'onStatus' | 'onDotsVisible'> & {
  points: Record<PointId, LatLng>;
  names: Record<PointId, string>;
  activePoint: PointId;
  features: { facilities: Facility[]; roads: Road[] } | null;
  /** 明細清單選取的項目。 */
  listTarget: Facility | null;
  /** 每次在明細清單選取項目時加 1；只有這時才為了顯示項目而移動地圖。 */
  revealRequest: number;
  /** 在地圖上點到的設施。 */
  inspected: NearbyItem[];
  onCloseInspected: () => void;
  onMoveToInspected: () => void;
  showHint: boolean;
  onDismissHint: () => void;
  /** 手機抽屜開合會改變地圖高度，需重新對準圓圈；桌機沒有抽屜，不受影響。 */
  drawerExpanded: boolean;
};

export default function MapView(props: Props) {
  const { points, activePoint, features, listTarget, revealRequest, inspected, drawerExpanded } =
    props;
  const target = features?.facilities.find((f) => f.id === inspected[0]?.id) ?? listTarget;
  const containerRef = useRef<HTMLDivElement>(null);
  const cardAreaRef = useRef<HTMLDivElement>(null);
  const [controller, setController] = useState<MapController | null>(null);
  const [status, setStatus] = useState<MapStatus | 'unavailable'>('loading');
  const [dotsVisible, setDotsVisible] = useState(true);

  const getInitialPosition = useEffectEvent(() => points[activePoint]);
  const onPick = useEffectEvent(props.onPick);
  const onInspect = useEffectEvent(props.onInspect);
  const onActivate = useEffectEvent(props.onActivate);
  const onDrag = useEffectEvent(props.onDrag);
  const onDragEnd = useEffectEvent(props.onDragEnd);

  useEffect(() => {
    let cancelled = false;
    let created: MapController | null = null;
    import('../map/mapController')
      .then(({ createMapController }) => {
        if (cancelled || !containerRef.current) return;
        created = createMapController(containerRef.current, getInitialPosition(), {
          onStatus: setStatus,
          onDotsVisible: setDotsVisible,
          onInspect: (found, p) => onInspect(found, p),
          onPick: (p) => onPick(p),
          onActivate: (id) => onActivate(id),
          onDrag: (id, p) => onDrag(id, p),
          onDragEnd: (id, p) => onDragEnd(id, p),
        });
        setController(created);
      })
      // 程式碼載入失敗，或瀏覽器不支援 WebGL。
      .catch(() => {
        if (!cancelled) setStatus('unavailable');
      });
    return () => {
      cancelled = true;
      created?.destroy();
      setController(null);
    };
  }, []);

  useEffect(() => controller?.setPoints(points, activePoint), [controller, points, activePoint]);
  const { A: nameA, B: nameB } = props.names;
  useEffect(() => controller?.setNames({ A: nameA, B: nameB }), [controller, nameA, nameB]);
  useEffect(() => {
    if (features) controller?.setFeatures(features.facilities, features.roads);
  }, [controller, features]);
  useEffect(() => controller?.setTarget(target), [controller, target]);
  // 必須排在 setTarget 之後。
  useEffect(() => {
    if (revealRequest > 0) controller?.revealTarget();
  }, [controller, revealRequest]);
  useEffect(() => {
    let timer: number | undefined;
    const fit = () => {
      window.clearTimeout(timer);
      if (!DRAWER_LAYOUT.matches) return;
      // 等版面套用新高度、MapLibre 完成 resize 後再對準。
      timer = window.setTimeout(() => controller?.fitCircle(), 100);
    };
    fit();
    DRAWER_LAYOUT.addEventListener('change', fit);
    return () => {
      window.clearTimeout(timer);
      DRAWER_LAYOUT.removeEventListener('change', fit);
    };
  }, [controller, drawerExpanded]);

  /** 卡片消失後，原本在卡片內的鍵盤焦點移到大頭針，可接著用方向鍵微調。 */
  function leaveCard(action: () => void) {
    const hadFocus = cardAreaRef.current?.contains(document.activeElement);
    action();
    if (hadFocus) controller?.focusPoint(activePoint);
  }

  return (
    <main className="map" aria-label="地圖">
      <div ref={containerRef} className="map-canvas" />
      <div className="map-overlay is-top">
        <MapLegend dotsVisible={dotsVisible} />
        {status === 'loading' && <p className="map-message">地圖載入中…</p>}
        {status === 'failed' && (
          <p className="map-message is-error" role="alert">
            底圖載入失敗，仍可點選位置並查看分數。請檢查網路後重新整理。
          </p>
        )}
        {status === 'unavailable' && (
          <p className="map-message is-error" role="alert">
            無法顯示地圖，仍可查看目前地點的分數。請改用支援 WebGL 的瀏覽器或重新整理。
          </p>
        )}
      </div>
      <div ref={cardAreaRef} className="map-overlay is-bottom" aria-live="polite">
        {inspected.length > 0 ? (
          <FacilityCard
            point={activePoint}
            items={inspected}
            onMove={() => leaveCard(props.onMoveToInspected)}
            onClose={() => leaveCard(props.onCloseInspected)}
          />
        ) : (
          props.showHint && (
            <p className="map-hint">
              {HAS_FINE_POINTER ? '點地圖或拖曳大頭針，選擇地點' : '點地圖選擇地點'}
              <button type="button" className="button" onClick={props.onDismissHint} aria-label="關閉提示">
                ✕
              </button>
            </p>
          )
        )}
      </div>
    </main>
  );
}
