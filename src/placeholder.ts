/** Stage 1 線框用的固定內容；Stage 2 接上資料後移除或改寫。 */

export const NO_VALUE = '--';

/** 順序即雷達圖由正上方順時針的軸序。 */
export const AXES = [
  { id: 'transit', name: '交通便利', shortName: '交通' },
  { id: 'shopping', name: '採買便利', shortName: '採買' },
  { id: 'air', name: '空氣品質', shortName: '空氣' },
  { id: 'quiet', name: '安靜程度', shortName: '安靜' },
  { id: 'nuisance', name: '嫌惡避雷', shortName: '嫌惡' },
  { id: 'disaster', name: '災害安全', shortName: '災害' },
] as const;

export type AxisId = (typeof AXES)[number]['id'];

export const POINT_IDS = ['A', 'B'] as const;
export type PointId = (typeof POINT_IDS)[number];

export const PLACE_NAMES: Record<PointId, string> = {
  A: '台北車站（示意）',
  B: '板橋站（示意）',
};

export const RENT_TYPES = ['整層住家', '獨立套房'] as const;
export const RENT_PERCENTILES = ['25%', '50%', '75%'] as const;
