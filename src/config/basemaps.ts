/** 底圖供應商：網址、允許連線的來源與姓名標示。CSP（vite.config.ts）與地圖請求共用同一份名單。 */

type Credit = string | { text: string; href: string };

interface Basemap {
  styleUrl: string;
  /** 樣式、圖磚、字型與圖示實際使用的來源；不在名單內的一律不連線。 */
  origins: readonly string[];
  /** 固定寫在程式內，不採用供應商回傳的 HTML。供應商要求改變時需手動更新。 */
  credits: readonly Credit[];
}

/** 依序嘗試；全部失敗時改用空白底圖，大頭針與選點仍可使用。 */
export const BASEMAPS: readonly Basemap[] = [
  {
    styleUrl: 'https://tiles.openfreemap.org/styles/positron',
    origins: ['https://tiles.openfreemap.org'],
    credits: [
      { text: 'OpenFreeMap', href: 'https://openfreemap.org/' },
      ' ',
      { text: '© OpenMapTiles', href: 'https://www.openmaptiles.org/' },
      ' Data from ',
      { text: 'OpenStreetMap', href: 'https://www.openstreetmap.org/copyright' },
    ],
  },
  {
    styleUrl: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
    origins: ['https://basemaps.cartocdn.com', 'https://tiles.basemaps.cartocdn.com'],
    credits: [
      '© ',
      { text: 'OpenStreetMap', href: 'https://www.openstreetmap.org/copyright' },
      ' contributors © ',
      { text: 'CARTO', href: 'https://carto.com/about-carto/' },
    ],
  },
];

export const BASEMAP_ORIGINS: readonly string[] = BASEMAPS.flatMap(({ origins }) => origins);

/**
 * 地圖的每個外部請求都經過這裡。圖磚由 MapLibre 的 Worker 下載，而 <meta> 的 CSP 與
 * referrer 設定都不適用於 Worker，所以名單與「不送出來源網址」必須在這裡再執行一次。
 */
export function basemapRequest(url: string): { url: string; referrerPolicy: 'no-referrer' } {
  if (!BASEMAP_ORIGINS.includes(new URL(url).origin)) {
    throw new Error(`Blocked basemap request: ${url}`);
  }
  return { url, referrerPolicy: 'no-referrer' };
}
