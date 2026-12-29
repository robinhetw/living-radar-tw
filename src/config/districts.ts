/** 網格的行政區代碼 = 陣列索引 + 1；0 保留給非雙北。順序一旦產生網格檔就不可更動。 */
const TAIPEI = '松山 信義 大安 中山 中正 大同 萬華 文山 南港 內湖 士林 北投';
const NEW_TAIPEI =
  '板橋 三重 中和 永和 新莊 新店 樹林 鶯歌 三峽 淡水 汐止 瑞芳 土城 蘆洲 五股 泰山 林口 深坑 石碇 坪林 三芝 石門 八里 平溪 雙溪 貢寮 金山 萬里 烏來';

export interface District {
  city: string;
  name: string;
}

function districts(city: string, names: string): District[] {
  return names.split(' ').map((name) => ({ city, name: `${name}區` }));
}

export const DISTRICTS: readonly District[] = [
  ...districts('台北市', TAIPEI),
  ...districts('新北市', NEW_TAIPEI),
];

/** 代碼 0 或超出範圍時回傳 null。 */
export function districtByCode(code: number): District | null {
  return DISTRICTS[code - 1] ?? null;
}
