/** 地址搜尋與路名查詢使用的 OpenStreetMap Nominatim。CSP（vite.config.ts）也讀取這份設定。 */

/**
 * 總開關。Nominatim 的使用規範要求能隨時停用；設為 false 後不顯示搜尋框，也不再連線，
 * 地點名稱改用本站資料中的行政區。
 */
export const GEOCODER_ENABLED: boolean = true;

export const GEOCODER_ORIGIN = 'https://nominatim.openstreetmap.org';

/** 規範上限為每秒 1 次，而且是整個網站合計；程式只能限制單一分頁。 */
export const GEOCODER_GAP_MS = 1100;
export const GEOCODER_TIMEOUT_MS = 10_000;
/** 服務回覆太忙或拒絕後，暫停自動查路名的時間；使用者仍可自行搜尋。 */
export const BUSY_PAUSE_MS = 5 * 60_000;
/** 每次向 Nominatim 要的筆數（上限 40）。扣掉雙北以外的結果後，最多顯示 MAX_RESULTS 筆。 */
export const FETCH_LIMIT = 40;
export const MAX_RESULTS = 5;
export const MAX_QUERY_LENGTH = 100;
