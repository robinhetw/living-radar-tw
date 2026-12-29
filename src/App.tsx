import { useEffect, useRef, useState } from 'react';
import AboutDialog from './components/AboutDialog';
import AppHeader from './components/AppHeader';
import DevSourceToggles from './components/DevSourceToggles';
import MapView from './components/MapView';
import SearchBox from './components/SearchBox';
import ShareNotices from './components/ShareNotices';
import SidePanel from './components/SidePanel';
import type { PointId } from './config/axes';
import { GEOCODER_ENABLED } from './config/geocoder';
import { CALIBRATION_POINTS } from './config/scoring';
import {
  AXIS_KINDS,
  type Facility,
  type FacilityAxis,
  type NearbyItem,
  type PointDetail,
  type SourceId,
} from './engine/types';
import { useEngine } from './engine/useEngine';
import { nearestDistanceM, roundPosition, type LatLng } from './lib/geo';
import { findSaved } from './lib/savedPlaces';
import { usePlaceNames } from './lib/usePlaceNames';
import { useSavedPlaces } from './lib/useSavedPlaces';
import { buildShareUrl, parseUrlState, type UrlPoint } from './lib/urlState';

const TOAST_MS = 6000;

function calibrationPoint(id: (typeof CALIBRATION_POINTS)[number]['id']): LatLng {
  const { lat, lng } = CALIBRATION_POINTS.find((p) => p.id === id)!;
  return { lat, lng };
}

function initialPoints(fromUrl: UrlPoint | null): Record<PointId, LatLng> {
  return {
    A: fromUrl ? { lat: fromUrl.lat, lng: fromUrl.lng } : calibrationPoint('taipei-main'),
    B: calibrationPoint('banqiao'),
  };
}

function findItem(detail: PointDetail, id: number): NearbyItem | null {
  if (detail.air.status === 'ok' && detail.air.station.id === id) return detail.air.station;
  for (const axis of Object.keys(AXIS_KINDS) as FacilityAxis[]) {
    const facilities = detail[axis];
    if (facilities.status !== 'ok') continue;
    for (const group of facilities.groups) {
      const item = group.items.find((i) => i.id === id);
      if (item) return item;
    }
  }
  return null;
}

export default function App() {
  /** 開啟頁面時的網址；之後網址跟著地點改變，這裡不變。 */
  const [opened] = useState(() => parseUrlState(window.location.search));
  const [points, setPoints] = useState(() => initialPoints(opened));
  const [activePoint, setActivePoint] = useState<PointId>('A');
  const [expanded, setExpanded] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [revealRequest, setRevealRequest] = useState(0);
  /** 在地圖上點到的設施（離點擊處最近的在前）與點擊的位置。 */
  const [inspected, setInspected] = useState<{ facilities: Facility[]; position: LatLng } | null>(null);
  const [showHint, setShowHint] = useState(opened === null);
  const [failedSources, setFailedSources] = useState<SourceId[]>([]);
  const [toast, setToast] = useState<{ text: string } | null>(null);
  const [isConfirmingShare, setIsConfirmingShare] = useState(false);
  const shareRef = useRef<HTMLButtonElement>(null);
  const aboutRef = useRef<HTMLDialogElement>(null);
  /** 使用者操作過才改網址，單純開啟頁面不會改動。 */
  const hasInteracted = useRef(false);

  const { states, features, failed, queryLive, locate } = useEngine(points, failedSources);
  const { places: saved, save, remove } = useSavedPlaces((text) => setToast({ text }));
  const [isSearching, setIsSearching] = useState(false);
  const { names, linked, publicName, remember } = usePlaceNames(points, states, saved, isSearching, opened);
  const { committed } = states[activePoint];
  /** 名稱以座標查得，因此一定屬於網址要寫入的位置。 */
  const urlName = committed ? publicName(committed.position) : undefined;
  /** 剪貼簿失敗時要手動複製的連結。 */
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  /** 地點或目前編輯的對象每次改變都加 1，用來判斷等待剪貼簿期間是否變動過。 */
  const pointVersion = useRef(0);

  // 與評分用同一個捨入後的位置，距離才會與明細一致。
  const activePosition = roundPosition(points[activePoint]);
  const inspectedItems: NearbyItem[] = (inspected?.facilities ?? []).map((f) => ({
    ...f,
    distanceM: nearestDistanceM(activePosition, f),
  }));

  const listTarget =
    !comparing && selectedId !== null && committed?.detail
      ? findItem(committed.detail, selectedId)
      : null;

  /** 地點或目前編輯的對象改變後，這些內容就過時了。 */
  function clearPointNotices() {
    pointVersion.current += 1;
    setFallbackUrl(null);
    setIsConfirmingShare(false);
    setInspected(null);
  }

  function selectItem(id: number | null) {
    setInspected(null);
    setSelectedId(id);
    if (id !== null) setRevealRequest((n) => n + 1);
  }

  function activate(point: PointId) {
    if (point === activePoint) return;
    hasInteracted.current = true;
    setActivePoint(point);
    setSelectedId(null);
    clearPointNotices();
  }

  function commitPosition(point: PointId, position: LatLng) {
    hasInteracted.current = true;
    setActivePoint(point);
    setPoints((prev) => ({ ...prev, [point]: position }));
    setShowHint(false);
    clearPointNotices();
  }

  // 網址跟著目前編輯的地點，查到地名後再補上名稱；範圍外的地點不寫入網址。
  useEffect(() => {
    if (!hasInteracted.current || !committed) return;
    const url = committed.detail
      ? buildShareUrl(window.location.href, committed.position, urlName)
      : import.meta.env.BASE_URL;
    window.history.replaceState(null, '', url);
  }, [committed, urlName]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  /** 剪貼簿需要剛發生的點擊，因此確認後由「複製連結」的點擊直接複製。 */
  async function share(isConfirmed = false) {
    setFallbackUrl(null);
    setIsConfirmingShare(false);
    // 剛移動過、分數還沒算完時，committed 仍是舊位置。
    const { lat, lng } = activePosition;
    if (committed?.position.lat !== lat || committed.position.lng !== lng) {
      setToast({ text: '分數尚未載入，請稍後再分享。' });
      return;
    }
    if (!committed.detail) {
      setToast({ text: '目前地點不在支援範圍內，無法分享。' });
      return;
    }
    if (!isConfirmed && findSaved(saved, activePosition)) {
      setToast(null);
      setIsConfirmingShare(true);
      return;
    }
    const url = buildShareUrl(window.location.href, committed.position, urlName);
    const warning = `連結含${url.includes('&name=') ? '地名與' : ''}座標，請勿分享住家的精確位置。`;
    const version = pointVersion.current;
    const hasChanged = () => version !== pointVersion.current;
    try {
      await navigator.clipboard.writeText(url);
      const copied = hasChanged()
        ? `已複製的是按下分享時的地點 ${activePoint}，不是目前的位置。`
        : `已複製地點 ${activePoint} 的連結。`;
      setToast({ text: `${copied}${warning}` });
    } catch {
      if (hasChanged()) {
        setToast({ text: '無法自動複製，而且地點已變動。請再按一次「複製分享連結」。' });
        return;
      }
      setFallbackUrl(url);
      setToast({ text: `無法自動複製。${warning}` });
    }
  }

  return (
    <>
      <div className={expanded ? 'app is-expanded' : 'app'}>
        <AppHeader
          shareRef={shareRef}
          onShare={() => share()}
          onOpenAbout={() => aboutRef.current?.showModal()}
        />
        {GEOCODER_ENABLED && (
          <SearchBox
            activePoint={activePoint}
            points={points}
            locate={locate}
            onSearchingChange={setIsSearching}
            onPick={(place) => {
              remember(place, place.name);
              commitPosition(activePoint, roundPosition(place));
            }}
          />
        )}
        <MapView
          points={points}
          names={names}
          activePoint={activePoint}
          features={features}
          listTarget={listTarget}
          revealRequest={revealRequest}
          inspected={inspectedItems}
          onInspect={(facilities, position) => {
            setSelectedId(null);
            setInspected({ facilities, position });
          }}
          onCloseInspected={() => setInspected(null)}
          onMoveToInspected={() => inspected && commitPosition(activePoint, inspected.position)}
          showHint={showHint}
          onDismissHint={() => setShowHint(false)}
          drawerExpanded={expanded}
          onPick={(position) => commitPosition(activePoint, position)}
          onActivate={activate}
          onDrag={(point, position) => {
            setShowHint(false);
            clearPointNotices();
            queryLive(point, position);
          }}
          onDragEnd={commitPosition}
        />
        <ShareNotices
          isConfirming={isConfirmingShare}
          onConfirm={() => {
            shareRef.current?.focus();
            void share(true);
          }}
          onCancel={() => {
            shareRef.current?.focus();
            setIsConfirmingShare(false);
          }}
          toast={toast?.text ?? null}
          fallbackUrl={fallbackUrl}
          onCloseFallback={() => setFallbackUrl(null)}
        />
        <SidePanel
          points={points}
          names={names}
          linked={linked}
          states={states}
          engineFailed={failed}
          activePoint={activePoint}
          onActivePointChange={activate}
          saved={saved}
          onSave={(name) => save({ ...activePosition, name })}
          onRemove={() => remove(activePosition)}
          onJump={(position) => {
            const place = findSaved(saved, position);
            // 移到清單最前面。
            if (place) save(place);
            commitPosition(activePoint, position);
          }}
          expanded={expanded}
          onExpandedChange={setExpanded}
          comparing={comparing}
          onComparingChange={setComparing}
          selectedId={(inspectedItems[0] ?? listTarget)?.id ?? null}
          onSelect={selectItem}
          footer={
            import.meta.env.DEV && (
              <DevSourceToggles failedSources={failedSources} onChange={setFailedSources} />
            )
          }
        />
      </div>
      <AboutDialog ref={aboutRef} />
    </>
  );
}
