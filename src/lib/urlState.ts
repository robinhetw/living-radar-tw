/**
 * 網址參數的解析與產生。查詢字串是不可信的輸入，一律先驗證再使用。
 *
 * parseUrlState 的規則（任何一項不符即回傳 null，不拋例外；呼叫端靜默退回台北車站）
 * - 查詢字串（不含開頭的 ?）總長 <= MAX_QUERY_LENGTH，未知參數也計入。
 * - 百分號編碼必須正確；參數名稱解碼後不可重複，未知參數也適用。
 * - 未知參數（例如社群網站附加的 fbclid）忽略，不影響其他參數。
 * - lat 與 lng 必須成對，為純十進位數字，且落在 BBOX 內（含邊界）。
 * - preset 必須是 CALIBRATION_POINTS 的 id，座標取自該表。
 * - preset 與座標並存時，兩者都必須有效，並以 preset 的座標為準；
 *   因此 preset 不為 null 時，座標必定是該測點的座標。
 *
 * name 是例外：任何人都能在連結裡寫任何文字，而且它只供顯示，所以不合格（含編碼錯誤或
 * 重複）時只忽略名稱，不影響座標。規則見 validName。與 preset 並存時也忽略。
 */
import { BBOX, CALIBRATION_POINTS } from '../config/scoring.ts';

export type Preset = 'shilin' | 'jiantan' | 'taipei-main' | 'ximen' | 'banqiao';

export interface UrlPoint {
  lat: number;
  lng: number;
  preset: Preset | null;
  /** 連結提供的地名，未經查證；沒有或不合格時不存在。 */
  name?: string;
}

/** 需容納社群網站自動附加的追蹤參數；光是 fbclid 就可能約 180 字元。 */
const MAX_QUERY_LENGTH = 512;
const COORD_DECIMALS = 4;

/**
 * 編碼後的地名上限，約 30 個中文字。座標與參數名稱共佔 31 字元，因此留給社群網站
 * 追蹤參數的空間仍有 211 字元。
 */
const MAX_ENCODED_NAME_LENGTH = 270;
/**
 * 只接受地名會用到的文字與標點。沒有冒號、斜線與 @，寫不出網址或信箱；
 * 也不含由右至左的文字，不會打亂畫面上的順序。
 */
const NAME = /^[\p{Script=Han}\p{Script=Latin}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\p{M}0-9０-９ ・·ー\-－–—()（）「」『』、，,.&＆'’+＋#~～…]+$/u;
/** 看不見的字元（例如韓文填充字元）、堆疊的附加符號，以及 example.com 之類的網域。 */
const BAD_NAME = /\p{Default_Ignorable_Code_Point}|\p{M}{3}|\.\s*\p{L}/u;

/** 純十進位：不接受正負號、指數、空白、多餘的前導 0、全形數字，或缺少整數或小數位的寫法。 */
const DECIMAL = /^(?:0|[1-9][0-9]{0,2})(?:\.[0-9]{1,15})?$/;

/** 型別標註讓 CALIBRATION_POINTS 出現 Preset 以外的 id 時無法通過型別檢查。 */
const PRESET_POINTS: readonly { id: Preset; lat: number; lng: number }[] = CALIBRATION_POINTS;

/** NaN 與 Infinity 的比較結果必為 false，不需另外檢查。 */
function inBbox(lat: number, lng: number): boolean {
  return lat >= BBOX.minLat && lat <= BBOX.maxLat && lng >= BBOX.minLng && lng <= BBOX.maxLng;
}

/** 合併空白；不合格的名稱整個不用，不嘗試修補。 */
function validName(text: string): string | undefined {
  if (text.length > MAX_ENCODED_NAME_LENGTH) return undefined;
  const name = text.replace(/\s+/g, ' ').trim();
  if (!NAME.test(name) || BAD_NAME.test(text.normalize('NFKC')) || !/[\p{L}\p{N}]/u.test(name)) return undefined;
  return encodeName(name).length <= MAX_ENCODED_NAME_LENGTH ? name : undefined;
}

/** encodeURIComponent 不處理的標點也編碼；通訊軟體常把網址結尾的括號或句點切掉。 */
function encodeName(name: string): string {
  return encodeURIComponent(name).replace(/[!'()*.~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/**
 * 不使用 URLSearchParams，因為它會默默接受錯誤的百分號編碼。
 * 用 Map 存放，__proto__ 之類的名稱才不會碰到物件原型。
 */
function parseQuery(query: string): Map<string, string> | null {
  const params = new Map<string, string>();
  for (const part of query.split('&')) {
    if (part === '') continue;
    if (part.startsWith('name=')) {
      // 名稱無法解碼或出現兩次時，以空字串表示不採用。
      let name = '';
      try {
        if (!params.has('name')) name = decodeURIComponent(part.slice(5));
      } catch {
        // 連結可能在名稱中間被截斷。
      }
      params.set('name', name);
      continue;
    }
    const eq = part.indexOf('=');
    let key: string;
    let value: string;
    try {
      key = decodeURIComponent(eq === -1 ? part : part.slice(0, eq));
      value = eq === -1 ? '' : decodeURIComponent(part.slice(eq + 1));
    } catch {
      return null;
    }
    if (params.has(key)) return null;
    params.set(key, value);
  }
  return params;
}

export function parseUrlState(search: string): UrlPoint | null {
  const query = search.startsWith('?') ? search.slice(1) : search;
  if (query.length > MAX_QUERY_LENGTH) return null;

  const params = parseQuery(query);
  if (params === null) return null;

  const latText = params.get('lat');
  const lngText = params.get('lng');
  const presetText = params.get('preset');

  let point: UrlPoint | null = null;

  if (latText !== undefined || lngText !== undefined) {
    if (latText === undefined || lngText === undefined) return null;
    if (!DECIMAL.test(latText) || !DECIMAL.test(lngText)) return null;
    const lat = Number(latText);
    const lng = Number(lngText);
    if (!inBbox(lat, lng)) return null;
    point = {
      lat: Number(lat.toFixed(COORD_DECIMALS)),
      lng: Number(lng.toFixed(COORD_DECIMALS)),
      preset: null,
    };
    const name = validName(params.get('name') ?? '');
    if (name !== undefined) point.name = name;
  }

  if (presetText !== undefined) {
    const match = PRESET_POINTS.find((p) => p.id === presetText);
    if (match === undefined) return null;
    point = { lat: match.lat, lng: match.lng, preset: match.id };
  }

  return point;
}

/**
 * 產生分享連結；base 原有的查詢字串與 # 片段會移除。
 *
 * 座標不在 BBOX 內（含 NaN）時拋出 RangeError：這種連結打開後會退回台北車站，
 * 與分享者看到的地點不同，所以不產生。呼叫端應只對有效點位提供分享功能。
 *
 * name 必須是公開的地名，不可傳入常用地點的自訂名稱；不合格或太長時省略。
 */
export function buildShareUrl(base: string, p: { lat: number; lng: number }, name = ''): string {
  if (!inBbox(p.lat, p.lng)) throw new RangeError('Point is outside BBOX');
  const path = base.replace(/[?#].*$/s, '');
  const url = `${path}?lat=${p.lat.toFixed(COORD_DECIMALS)}&lng=${p.lng.toFixed(COORD_DECIMALS)}`;
  const valid = validName(name);
  return valid === undefined ? url : `${url}&name=${encodeName(valid)}`;
}
