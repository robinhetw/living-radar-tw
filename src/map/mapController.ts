/** MapLibre 的命令式包裝。由 MapView 動態載入，讓地圖函式庫不阻擋頁面外殼。 */
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type LngLatBoundsLike,
  type StyleSpecification,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { POINT_IDS, type PointId } from '../config/axes.ts';
import { BASEMAPS, basemapRequest } from '../config/basemaps.ts';
import { BBOX, SCAN_RADIUS_M } from '../config/scoring.ts';
import type { Facility, Road } from '../engine/types.ts';
import { circleRing, offsetM, type LatLng } from '../lib/geo.ts';
import { HAS_FINE_POINTER } from '../lib/layout.ts';
import { withChineseLabels } from './labels.ts';
import { pinFits } from './pinView.ts';
import { createVisibleTimeout } from './visibleTimeout.ts';
import './maplibre.css';

setWorkerUrl(workerUrl);

const BASEMAP_TIMEOUT_MS = 10_000;
/** 第一張圖磚成功前，累積這麼多張失敗就視為底圖無法使用。 */
const TILE_FAILURE_LIMIT = 3;
const BLANK_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eef0f3' } }],
};

const FACILITY_MIN_ZOOM = 14;
/** 點擊與設施點邊緣的容許距離（px）。放得太寬，密集處會有太多點擊變成查看設施而不是選點。 */
const HIT_SLOP = HAS_FINE_POINTER ? 4 : 6;
/** 點位重疊時最多列出的筆數。 */
const MAX_HITS = 3;
const PIN_STEP_M = 50;
/** 移動超過這個距離才算拖曳，否則視為點擊。 */
const DRAG_THRESHOLD_PX = 3;
const POINT_COLORS: Record<PointId, string> = { A: '#1d4ed8', B: '#b4400a' };

const SOURCE_FACILITIES = 'app-facilities';
const SOURCE_CIRCLE = 'app-circle';
const SOURCE_CONNECTOR = 'app-connector';
const LAYER_FACILITIES = 'app-facilities';
const LAYER_ROADS = 'app-roads';

export type MapStatus = 'loading' | 'ready' | 'failed';

export interface MapEvents {
  onStatus(status: MapStatus): void;
  onPick(position: LatLng): void;
  /** 點到設施點，由近到遠；position 為點擊的位置。 */
  onInspect(facilities: Facility[], position: LatLng): void;
  /** 縮放跨過設施點的顯示門檻。 */
  onDotsVisible(visible: boolean): void;
  onActivate(point: PointId): void;
  /** 拖曳中，每個動畫影格最多一次。 */
  onDrag(point: PointId, position: LatLng): void;
  onDragEnd(point: PointId, position: LatLng): void;
}

export interface MapController {
  setPoints(points: Record<PointId, LatLng>, active: PointId): void;
  /** 只供螢幕報讀，不顯示在地圖上。 */
  setNames(names: Record<PointId, string>): void;
  setFeatures(facilities: Facility[], roads: Road[]): void;
  setTarget(target: Facility | null): void;
  /** 標示的設施或目前地點不在畫面內時，移動地圖讓兩者都看得到。 */
  revealTarget(): void;
  /** 讓目前地點的 500m 圓圈完整顯示。 */
  fitCircle(): void;
  focusPoint(point: PointId): void;
  destroy(): void;
}

type FeatureCollection = Exclude<Parameters<GeoJSONSource['setData']>[0], string>;

function feature(geometry: object, properties: object = {}) {
  return { type: 'Feature', geometry, properties };
}

function collection(features: object[]): FeatureCollection {
  return { type: 'FeatureCollection', features } as FeatureCollection;
}

function circleBounds(center: LatLng): LngLatBoundsLike {
  const sw = offsetM(center, -SCAN_RADIUS_M, -SCAN_RADIUS_M);
  const ne = offsetM(center, SCAN_RADIUS_M, SCAN_RADIUS_M);
  return [sw.lng, sw.lat, ne.lng, ne.lat];
}

function createPinElement(id: PointId): HTMLElement {
  const svgNs = 'http://www.w3.org/2000/svg';
  const element = document.createElement('div');
  element.className = `map-pin is-${id.toLowerCase()}`;
  element.tabIndex = 0;
  element.setAttribute('role', 'button');
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('viewBox', '0 0 32 42');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svgNs, 'path');
  path.setAttribute('d', 'M16 41C16 41 30 25 30 15A14 14 0 0 0 2 15C2 25 16 41 16 41Z');
  const text = document.createElementNS(svgNs, 'text');
  text.setAttribute('x', '16');
  text.setAttribute('y', '21');
  text.setAttribute('text-anchor', 'middle');
  text.textContent = id;
  svg.append(path, text);
  element.append(svg);
  return element;
}

/** 空白底圖沒有姓名標示。 */
function creditNodes(basemap: number): (string | HTMLElement)[] {
  return (BASEMAPS[basemap]?.credits ?? []).map((credit) => {
    if (typeof credit === 'string') return credit;
    const link = document.createElement('a');
    link.textContent = credit.text;
    link.href = credit.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  });
}

export function createMapController(
  container: HTMLElement,
  initial: LatLng,
  events: MapEvents,
): MapController {
  const map = new MapLibreMap({
    container,
    bounds: circleBounds(initial),
    fitBoundsOptions: { padding: 24 },
    maxBounds: [BBOX.minLng - 0.3, BBOX.minLat - 0.3, BBOX.maxLng + 0.3, BBOX.maxLat + 0.3],
    renderWorldCopies: false,
    transformRequest: basemapRequest,
    // 內建控制項會顯示供應商回傳的 HTML（可夾帶任意連結、圖片與文字），改用下方固定的姓名標示。
    attributionControl: false,
    dragRotate: false,
    touchPitch: false,
    pitchWithRotate: false,
    locale: {
      'Map.Title': '地圖，點一下設定地點',
      'NavigationControl.ZoomIn': '放大',
      'NavigationControl.ZoomOut': '縮小',
    },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
  const credits = document.createElement('div');
  credits.className = 'maplibregl-ctrl map-credits';
  map.addControl({ onAdd: () => credits, onRemove: () => credits.remove() }, 'bottom-right');

  // ---------------------------------------------------------------- 狀態

  let active: PointId = 'A';
  let points: Record<PointId, LatLng> | null = null;
  let dragging: PointId | null = null;
  /** 使用者剛在地圖上點選或放開大頭針的位置，見 needsReveal。 */
  let chosenOnMap: LatLng | null = null;
  /** 結束進行中的拖曳並移除監聽，不送出結果。 */
  let stopDrag: (() => void) | null = null;
  let circleCenter = initial;
  let facilityById = new Map<number, Facility>();
  let facilityData = collection([]);
  let target: Facility | null = null;
  let targetMarker: Marker | null = null;

  const circleData = () =>
    collection([feature({ type: 'Polygon', coordinates: [circleRing(circleCenter, SCAN_RADIUS_M)] })]);
  const connectorData = () => {
    if (!target || !points) return collection([]);
    const from = points[active];
    const coordinates = [
      [from.lng, from.lat],
      [target.lng, target.lat],
    ];
    return collection([feature({ type: 'LineString', coordinates })]);
  };

  function setData(source: string, data: FeatureCollection): void {
    map.getSource<GeoJSONSource>(source)?.setData(data);
  }

  function moveCircle(center: LatLng): void {
    circleCenter = center;
    setData(SOURCE_CIRCLE, circleData());
  }

  // ---------------------------------------------------------------- 圖層（換底圖後需重新加入）

  function addOverlays(): void {
    map.addSource(SOURCE_CIRCLE, { type: 'geojson', data: circleData() });
    map.addSource(SOURCE_FACILITIES, { type: 'geojson', data: facilityData });
    map.addSource(SOURCE_CONNECTOR, { type: 'geojson', data: connectorData() });
    map.addLayer({
      id: 'app-circle-fill',
      type: 'fill',
      source: SOURCE_CIRCLE,
      paint: { 'fill-color': POINT_COLORS[active], 'fill-opacity': 0.08 },
    });
    map.addLayer({
      id: 'app-circle-line',
      type: 'line',
      source: SOURCE_CIRCLE,
      paint: { 'line-color': POINT_COLORS[active], 'line-width': 2 },
    });
    // 只供辨識，不能點擊：道路貫穿整個市區，會搶走大部分選點的點擊。
    map.addLayer({
      id: LAYER_ROADS,
      type: 'line',
      source: SOURCE_FACILITIES,
      minzoom: FACILITY_MIN_ZOOM,
      filter: ['==', ['get', 'kind'], 'mainRoad'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#7c3aed',
        'line-opacity': 0.3,
        'line-width': ['match', ['get', 'road'], 'expressway', 6, 'primary', 4, 2],
      },
    });
    map.addLayer({
      id: LAYER_FACILITIES,
      type: 'circle',
      source: SOURCE_FACILITIES,
      minzoom: FACILITY_MIN_ZOOM,
      filter: ['!=', ['get', 'kind'], 'mainRoad'],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 3, 17, 7],
        'circle-color': [
          'match',
          ['get', 'kind'],
          ['rail', 'bus', 'youbike'],
          '#0e7490',
          ['supermarket', 'convenience', 'market'],
          '#15803d',
          ['nightMarket', 'venue', 'temple'],
          '#7c3aed',
          ['incinerator', 'landfill', 'funeral', 'substation', 'gasStation', 'powerTower', 'recycling'],
          '#be123c',
          '#475569',
        ],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 1,
      },
    });
    map.addLayer({
      id: 'app-connector',
      type: 'line',
      source: SOURCE_CONNECTOR,
      paint: { 'line-color': '#111827', 'line-width': 2, 'line-dasharray': [2, 1.5] },
    });
  }
  map.on('style.load', addOverlays);

  // ---------------------------------------------------------------- 底圖與備援

  let basemap = -1;
  let styleLoaded = false;
  let basemapReady = false;
  let tileFailures = 0;
  const timeout = createVisibleTimeout(loadNextBasemap, BASEMAP_TIMEOUT_MS);

  function loadNextBasemap(): void {
    timeout.stop();
    basemap += 1;
    styleLoaded = false;
    tileFailures = 0;
    credits.replaceChildren(...creditNodes(basemap));
    const url = BASEMAPS[basemap]?.styleUrl;
    if (url === undefined) {
      events.onStatus('failed');
      map.setStyle(BLANK_STYLE, { diff: false });
      return;
    }
    timeout.restart();
    // 有 transformStyle 時，MapLibre 會等前一個樣式載入完成才換；前一個若已失敗就永遠等不到，先清掉。
    map.setStyle(null);
    // 在樣式套用前改寫，避免中英並列的標籤先閃現。
    map.setStyle(url, { diff: false, transformStyle: (_, next) => withChineseLabels(next) });
  }

  const usingBlank = () => basemap >= BASEMAPS.length;
  const isBasemapSource = (id: unknown) => typeof id === 'string' && !id.startsWith('app-');

  map.on('style.load', () => {
    styleLoaded = true;
  });
  map.on('sourcedata', (event) => {
    if (basemapReady || usingBlank() || !event.tile || !isBasemapSource(event.sourceId)) return;
    if (event.tile.state !== 'loaded') return;
    basemapReady = true;
    timeout.stop();
    events.onStatus('ready');
  });
  // 第一張圖磚成功之後的零星錯誤（例如單一圖磚逾時）不需要換底圖。
  map.on('error', (event) => {
    if (import.meta.env.DEV) console.debug('[map]', event.error);
    if (basemapReady || usingBlank()) return;
    const { sourceId, tile } = event as { sourceId?: string; tile?: unknown };
    if (!styleLoaded || (isBasemapSource(sourceId) && !tile)) loadNextBasemap();
    else if (tile && isBasemapSource(sourceId) && ++tileFailures >= TILE_FAILURE_LIMIT) {
      loadNextBasemap();
    }
  });
  loadNextBasemap();

  // ---------------------------------------------------------------- 大頭針與選點

  const markerPosition = (marker: Marker): LatLng => {
    const { lat, lng } = marker.getLngLat();
    return { lat, lng };
  };

  /**
   * 不使用 MapLibre 的 draggable：它只在地圖內收到 mouseup 才結束，在側欄或視窗外放開時
   * 會一直黏著游標。這裡以 pointer capture 接收放開事件，任何結束方式都只送出一次。
   */
  function enableDrag(id: PointId, element: HTMLElement, marker: Marker): void {
    // 避免地圖跟著平移。
    for (const type of ['mousedown', 'touchstart']) {
      element.addEventListener(type, (event) => event.stopPropagation());
    }

    element.addEventListener('pointerdown', (down) => {
      // 拖曳中落下的第二個指標不處理，原本的拖曳繼續到放開為止。
      if (down.button !== 0 || !down.isPrimary || stopDrag !== null) return;
      const listeners = new AbortController();
      const { signal } = listeners;
      const tip = map.project(marker.getLngLat());
      let frame = 0;

      const stop = () => {
        listeners.abort();
        cancelAnimationFrame(frame);
        stopDrag = null;
      };
      const finish = () => {
        stop();
        if (dragging === null) return;
        dragging = null;
        chosenOnMap = markerPosition(marker);
        events.onDragEnd(id, chosenOnMap);
      };
      const move = (event: PointerEvent) => {
        if (event.pointerId !== down.pointerId) return;
        // 放開事件遺失時（例如系統對話框攔截），以按鍵狀態補救。
        if (event.buttons === 0) return finish();
        const dx = event.clientX - down.clientX;
        const dy = event.clientY - down.clientY;
        if (dragging === null) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
          dragging = id;
          if (id !== active) events.onActivate(id);
        }
        // 超出地圖時停在最後一個有效位置。
        const { clientWidth, clientHeight } = container;
        const x = tip.x + dx;
        const y = tip.y + dy;
        if (x < 0 || y < 0 || x > clientWidth || y > clientHeight) return;
        marker.setLngLat(map.unproject([x, y]));
        frame ||= requestAnimationFrame(() => {
          frame = 0;
          moveCircle(markerPosition(marker));
          events.onDrag(id, markerPosition(marker));
        });
      };

      stopDrag = stop;
      element.setPointerCapture(down.pointerId);
      element.addEventListener('pointermove', move, { signal });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        element.addEventListener(type, finish, { signal });
      }
      window.addEventListener('blur', finish, { signal });
      document.addEventListener('visibilitychange', finish, { signal });
    });
  }

  function createPin(id: PointId): Marker {
    const element = createPinElement(id);
    const marker = new Marker({ element, anchor: 'bottom' });

    // 點在大頭針上不算點地圖。
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      if (id !== active) events.onActivate(id);
    });
    element.addEventListener('keydown', (event) => {
      const step = {
        ArrowUp: [0, PIN_STEP_M],
        ArrowDown: [0, -PIN_STEP_M],
        ArrowLeft: [-PIN_STEP_M, 0],
        ArrowRight: [PIN_STEP_M, 0],
      }[event.key];
      if (step) events.onDragEnd(id, offsetM(markerPosition(marker), step[0]!, step[1]!));
      else if (event.key === 'Enter' || event.key === ' ') events.onActivate(id);
      else return;
      event.preventDefault();
      event.stopPropagation();
    });
    // 觸控拖曳會與移動地圖衝突，只支援滑鼠類裝置。
    if (HAS_FINE_POINTER) enableDrag(id, element, marker);
    return marker;
  }

  const pins = Object.fromEntries(POINT_IDS.map((id) => [id, createPin(id)])) as unknown as Record<
    PointId,
    Marker
  >;

  /** 點擊處的設施，由近到遠；縮放不足時圖層不顯示，因此不會有結果。 */
  function facilitiesAt({ x, y }: { x: number; y: number }): Facility[] {
    if (!map.getLayer(LAYER_FACILITIES)) return [];
    const area: [[number, number], [number, number]] = [
      [x - HIT_SLOP, y - HIT_SLOP],
      [x + HIT_SLOP, y + HIT_SLOP],
    ];
    const hits = map.queryRenderedFeatures(area, { layers: [LAYER_FACILITIES] }).flatMap(({ properties }) => facilityById.get(Number(properties.id)) ?? []);
    const pixels = (f: Facility) => {
      const p = map.project([f.lng, f.lat]);
      return Math.hypot(p.x - x, p.y - y);
    };
    // 同名的公車站牌只留最近的一點。
    const unique = new Map<string, Facility>();
    for (const f of hits.sort((a, b) => pixels(a) - pixels(b))) {
      const key = `${f.kind}/${f.name}`;
      if (!unique.has(key)) unique.set(key, f);
    }
    return [...unique.values()].slice(0, MAX_HITS);
  }

  map.on('click', ({ lngLat, point }) => {
    const found = facilitiesAt(point);
    const position = { lat: lngLat.lat, lng: lngLat.lng };
    chosenOnMap = position;
    if (found.length > 0) events.onInspect(found, position);
    else events.onPick(position);
  });
  map.on('mouseenter', LAYER_FACILITIES, () => (map.getCanvas().style.cursor = 'pointer'));
  map.on('mouseleave', LAYER_FACILITIES, () => (map.getCanvas().style.cursor = ''));

  let dotsVisible: boolean | null = null;
  function updateDotsVisible(): void {
    const visible = map.getZoom() >= FACILITY_MIN_ZOOM;
    if (visible !== dotsVisible) events.onDotsVisible((dotsVisible = visible));
  }
  map.on('zoom', updateDotsVisible);
  updateDotsVisible();

  const isVisible = ({ lat, lng }: LatLng) => map.getBounds().contains([lng, lat]);

  /** 直接在地圖上選的位置不移動地圖；其他方式（快速前往、切換 A／B、方向鍵）要看得到整個大頭針。 */
  function needsReveal(position: LatLng): boolean {
    const chosen = chosenOnMap;
    chosenOnMap = null;
    // 選定的座標會捨入到小數 4 位。
    if (chosen && Math.abs(chosen.lat - position.lat) < 1e-4 && Math.abs(chosen.lng - position.lng) < 1e-4) {
      return !isVisible(position);
    }
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    return !pinFits(map.project([position.lng, position.lat]), { width, height });
  }

  function fitCircle(): void {
    map.fitBounds(circleBounds(circleCenter), { padding: 24, duration: 500 });
  }

  // ---------------------------------------------------------------- 對外介面

  return {
    setPoints(nextPoints, nextActive) {
      const isFirst = points === null;
      points = nextPoints;
      active = nextActive;
      for (const id of POINT_IDS) {
        const isActive = id === active;
        // 拖曳中的大頭針由 MapLibre 控制，不能拉回舊位置。
        if (id !== dragging) pins[id].setLngLat(points[id]);
        // addTo 會重新插入元素而失去鍵盤焦點，只能呼叫一次。
        if (isFirst) pins[id].addTo(map);
        const element = pins[id].getElement();
        element.classList.toggle('is-active', isActive);
        element.setAttribute('aria-pressed', String(isActive));
      }
      if (!dragging) moveCircle(points[active]);
      setData(SOURCE_CONNECTOR, connectorData());
      if (map.getLayer('app-circle-fill')) {
        map.setPaintProperty('app-circle-fill', 'fill-color', POINT_COLORS[active]);
        map.setPaintProperty('app-circle-line', 'line-color', POINT_COLORS[active]);
      }
      if (!dragging && needsReveal(points[active])) fitCircle();
    },
    setNames(names) {
      for (const id of POINT_IDS) {
        const label = `地點 ${id}（${names[id]}），按 Enter 切換到此地點，用方向鍵移動`;
        pins[id].getElement().setAttribute('aria-label', label);
      }
    },
    setFeatures(facilities, roads) {
      facilityById = new Map(facilities.map((f) => [f.id, f]));
      facilityData = collection([
        ...facilities.map(({ id, kind, lng, lat }) =>
          feature({ type: 'Point', coordinates: [lng, lat] }, { id, kind }),
        ),
        ...roads.map(({ road, line }) =>
          feature(
            { type: 'LineString', coordinates: line.map((p) => [p.lng, p.lat]) },
            { kind: 'mainRoad', road },
          ),
        ),
      ]);
      setData(SOURCE_FACILITIES, facilityData);
    },
    setTarget(next) {
      if (next?.id !== target?.id) {
        targetMarker?.remove();
        targetMarker = null;
        if (next) {
          const element = document.createElement('div');
          element.className = 'map-target';
          targetMarker = new Marker({ element }).setLngLat(next).addTo(map);
        }
      }
      // 道路標示在離地點最近的位置，地點移動後會跟著改變。
      if (next) targetMarker?.setLngLat(next);
      target = next;
      setData(SOURCE_CONNECTOR, connectorData());
    },
    revealTarget() {
      if (!target || !points) return;
      const from = points[active];
      if (isVisible(target) && isVisible(from)) return;
      map.fitBounds(
        [
          Math.min(from.lng, target.lng),
          Math.min(from.lat, target.lat),
          Math.max(from.lng, target.lng),
          Math.max(from.lat, target.lat),
        ],
        { padding: 56, maxZoom: 16, duration: 500 },
      );
    },
    fitCircle,
    focusPoint: (point) => pins[point].getElement().focus({ preventScroll: true }),
    destroy() {
      stopDrag?.();
      timeout.destroy();
      map.remove();
    },
  };
}
