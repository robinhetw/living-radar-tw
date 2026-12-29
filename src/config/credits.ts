import type { SourceId } from '../engine/types.ts';
import { GEOCODER_ENABLED } from './geocoder.ts';

export interface DataCredit {
  /** 用在哪裡 */
  use: string;
  agency: string;
  dataset: string;
  version: string;
  license: string;
  licenseUrl: string;
  /** 有對應的來源時，尚未接入就不列為已使用。 */
  source?: SourceId;
}

const OGDL = { license: '政府資料開放授權條款－第1版', licenseUrl: 'https://data.gov.tw/license' };
const ODBL = { license: '開放資料庫授權（ODbL）', licenseUrl: 'https://www.openstreetmap.org/copyright' };

/** TDX 授權條款要求的標示，文字不可修改。 */
export const TRANSIT_CREDIT = '交通部運輸資料流通服務平臺';

export const DATA_CREDITS: readonly DataCredit[] = [
  {
    use: '車站、公車站、YouBike 站',
    agency: TRANSIT_CREDIT,
    dataset: '捷運、高鐵、台鐵車站，公車站牌，YouBike 站點',
    version: '2026-12-28 下載',
    license: 'TDX 資料授權利用條款',
    licenseUrl: 'https://tdx.transportdata.tw/term',
  },
  {
    use: '淡海與安坑輕軌車站',
    agency: 'OpenStreetMap 貢獻者',
    dataset: 'OpenStreetMap',
    version: '2026-12-28 資料',
    ...ODBL,
  },
  {
    use: '行政區',
    agency: '內政部國土測繪中心',
    dataset: '鄉鎮市區界線（TWD97 經緯度）',
    version: '2025-03-18 版',
    ...OGDL,
  },
  {
    use: '淹水潛勢',
    agency: '經濟部水利署',
    dataset: '淹水潛勢圖：定量降雨 24 小時 500mm',
    version: '2022-08-12 建置',
    ...OGDL,
  },
  {
    use: '土壤液化',
    agency: '經濟部地質調查及礦業管理中心',
    dataset: '土壤液化潛勢圖',
    version: '2026-09-21 圖層',
    ...OGDL,
  },
  {
    use: '山崩與地滑',
    agency: '經濟部地質調查及礦業管理中心',
    dataset: '地質敏感區範圍數值檔：山崩與地滑（臺北市、新北市）',
    version: '2015-08-26 公告',
    ...OGDL,
  },
  {
    use: '土石流與大規模崩塌',
    agency: '農業部',
    dataset: '1753 條土石流潛勢溪流影響範圍圖、94 處大規模崩塌潛勢區影響範圍',
    version: '115 年度',
    ...OGDL,
  },
  {
    use: '焚化廠',
    agency: '環境部',
    dataset: '焚化爐煙囪位置圖',
    version: '2026-12-28 更新',
    ...OGDL,
  },
  {
    use: '垃圾場名單（位置與範圍取自 OpenStreetMap）',
    agency: '新北市政府環境保護局',
    dataset: '新北市掩埋場位置',
    version: '2026-12-29 查閱',
    ...OGDL,
  },
  {
    use: '傳統市場名單（用來補 OpenStreetMap 的缺漏）',
    agency: '臺北市市場處',
    dataset: '臺北市傳統市(商)場',
    version: '2026-12-29 查閱',
    ...OGDL,
  },
  {
    use: '行政區租金',
    agency: '內政部',
    dataset: '115 年上半年租金統計，表一',
    version: '2026-08-13 公布',
    ...OGDL,
  },
  {
    use: '空氣品質',
    agency: '環境部',
    dataset: '空氣品質指標（AQI）、空氣品質監測月值、空氣品質監測站基本資料',
    version: '計分用 2025-12 至 2026-11 的月平均',
    ...OGDL,
    source: 'air',
  },
  {
    use: '商店、傳統市場、主要道路、夜市、娛樂場所與商場、宮廟、加油站、變電所、殯葬設施、垃圾場、電塔、回收場',
    agency: 'OpenStreetMap 貢獻者',
    dataset: 'OpenStreetMap',
    version: '2026-12-28 資料',
    ...ODBL,
    source: 'osm',
  },
  {
    use: '底圖資料',
    agency: 'OpenStreetMap 貢獻者',
    dataset: 'OpenStreetMap',
    version: '由底圖服務更新',
    ...ODBL,
  },
  ...(GEOCODER_ENABLED
    ? [
        {
          use: '地址搜尋與路名',
          agency: 'OpenStreetMap 貢獻者',
          dataset: 'Nominatim',
          version: '使用時即時查詢',
          ...ODBL,
        },
      ]
    : []),
  {
    use: '底圖服務',
    agency: 'OpenFreeMap',
    dataset: 'Positron 樣式，© OpenMapTiles',
    version: '',
    license: 'OpenMapTiles 授權（BSD、CC BY 4.0）',
    licenseUrl: 'https://github.com/openmaptiles/openmaptiles/blob/master/LICENSE.md',
  },
  {
    use: '備援底圖',
    agency: 'CARTO',
    dataset: 'Positron',
    version: '',
    license: 'CARTO 標示規定',
    licenseUrl: 'https://carto.com/attributions',
  },
];
