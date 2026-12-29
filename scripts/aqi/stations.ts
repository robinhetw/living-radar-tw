/**
 * 雙北的環境部「一般站」。交通站（大同、三重、永和）、公園站（陽明）與背景站（富貴角）
 * 不能代表住家空品，因此不列入。
 *
 * 即時資料集 AQX_P_432 沒有測站類型，而排程環境沒有 raw-data/，所以清單直接放進版控。
 * 測站異動時依 raw-data/data-prep/air-quality.json 更新；aqi.test.ts 會在該檔存在時比對兩者。
 */
export const GENERAL_STATIONS = [
  { id: '2', name: '汐止', county: '新北市' },
  { id: '4', name: '新店', county: '新北市' },
  { id: '5', name: '土城', county: '新北市' },
  { id: '6', name: '板橋', county: '新北市' },
  { id: '7', name: '新莊', county: '新北市' },
  { id: '8', name: '菜寮', county: '新北市' },
  { id: '9', name: '林口', county: '新北市' },
  { id: '10', name: '淡水', county: '新北市' },
  { id: '11', name: '士林', county: '臺北市' },
  { id: '12', name: '中山', county: '臺北市' },
  { id: '13', name: '萬華', county: '臺北市' },
  { id: '14', name: '古亭', county: '臺北市' },
  { id: '15', name: '松山', county: '臺北市' },
] as const;

/** 各市至少要有的有效測站數（約六成）；不足時不更新，避免大範圍改用很遠的測站。 */
export const MIN_VALID_STATIONS = { 臺北市: 3, 新北市: 5 } as const;
