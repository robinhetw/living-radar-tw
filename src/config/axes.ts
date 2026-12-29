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

export const NO_VALUE = '--';
export const MISSING_TEXT = '資料缺漏';
export const OUTSIDE_TEXT = '目前僅支援台北市與新北市';
