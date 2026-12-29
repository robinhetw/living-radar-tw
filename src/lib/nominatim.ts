/** Nominatim 的連線：排隊、逾時、快取與錯誤分類。回應內容由 geocode.ts 驗證。 */
import { GEOCODER_GAP_MS, GEOCODER_ORIGIN, GEOCODER_TIMEOUT_MS, MAX_RESULTS } from '../config/geocoder.ts';
import { BBOX } from '../config/scoring.ts';
import type { LatLng } from './geo.ts';
import { GeocodeError, parseCandidates, parseRoadName } from './geocode.ts';
import { createRequestQueue, type Clock } from './requestQueue.ts';

/** 正常回應約 4KB，超過這個長度就不處理。 */
const MAX_RESPONSE_LENGTH = 200_000;
/** robinhetw.github.io 與其他專案共用儲存空間，鍵值要能辨識。 */
const CACHE_PREFIX = 'living-radar-tw:geo:';
const VIEWBOX = [BBOX.minLng, BBOX.maxLat, BBOX.maxLng, BBOX.minLat].join();

type Params = Record<string, string | number>;

interface Options {
  fetch?: typeof fetch;
  clock?: Clock;
  /** 封鎖儲存空間時，讀取 sessionStorage 本身就會拋出例外。 */
  storage?: () => Pick<Storage, 'getItem' | 'setItem'>;
}

export function createNominatim({
  fetch: send = (...args) => fetch(...args),
  clock,
  storage = () => sessionStorage,
}: Options = {}) {
  const enqueue = createRequestQueue(GEOCODER_GAP_MS, clock);

  function read(key: string): string | null {
    try {
      return storage().getItem(key);
    } catch {
      return null;
    }
  }

  function write(key: string, text: string): void {
    try {
      storage().setItem(key, text);
    } catch {
      // 空間已滿或遭封鎖：不快取，功能照常。
    }
  }

  async function download(url: string, signal: AbortSignal): Promise<string> {
    const timeout = AbortSignal.timeout(GEOCODER_TIMEOUT_MS);
    try {
      const response = await send(url, {
        signal: AbortSignal.any([signal, timeout]),
        credentials: 'omit',
        // 不留在瀏覽器的 HTTP 快取，結果只存在這個分頁的 sessionStorage。
        cache: 'no-store',
        // 規範要求可辨識的來源。只送出網站來源，不含路徑與帶座標的查詢字串。
        referrerPolicy: 'origin',
      });
      if (response.status === 429 || response.status === 403) throw new GeocodeError('busy');
      if (!response.ok) throw new GeocodeError('invalid');
      const text = await response.text();
      if (text.length > MAX_RESPONSE_LENGTH) throw new GeocodeError('invalid');
      return text;
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof GeocodeError) throw error;
      throw new GeocodeError(timeout.aborted ? 'timeout' : 'network');
    }
  }

  /** 只快取通過 parse 驗證的回應，包含查無結果；快取內容讀出時也重新驗證。 */
  async function request<T>(
    path: string,
    params: Params,
    parse: (data: unknown) => T,
    signal: AbortSignal,
  ): Promise<T> {
    const search = new URLSearchParams({
      format: 'jsonv2',
      addressdetails: '1',
      'accept-language': 'zh-TW',
      ...params,
    } as Record<string, string>);
    const key = `${CACHE_PREFIX}${path}?${search}`;
    const parseText = (text: string): T => {
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        throw new GeocodeError('invalid');
      }
      return parse(data);
    };
    const cached = read(key);
    if (cached !== null) {
      try {
        return parseText(cached);
      } catch {
        // 快取損壞，重新查詢。
      }
    }
    const text = await enqueue(() => download(`${GEOCODER_ORIGIN}/${path}?${search}`, signal), signal);
    const result = parseText(text);
    write(key, text);
    return result;
  }

  return {
    search: (query: string, isBounded: boolean, signal: AbortSignal) =>
      request(
        'search',
        {
          q: query,
          limit: MAX_RESULTS,
          countrycodes: 'tw',
          ...(isBounded && { viewbox: VIEWBOX, bounded: 1 }),
        },
        parseCandidates,
        signal,
      ),
    /** 位置最近的路段。zoom 16 排除匝道、地下通道與停車場道路；17 會包含。 */
    reverse: (position: LatLng, signal: AbortSignal) =>
      request(
        'reverse',
        { lat: position.lat.toFixed(4), lon: position.lng.toFixed(4), zoom: 16 },
        (data) => parseRoadName(data, position),
        signal,
      ),
  };
}

/** 全站共用一個佇列，搜尋與路名查詢不會同時連線。 */
export const nominatim = createNominatim();
