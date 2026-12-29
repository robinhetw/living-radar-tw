import type { Kind } from '../engine/types.ts';

export const KIND_NAMES: Record<Kind, string> = {
  rail: '軌道車站',
  bus: '公車站',
  youbike: 'YouBike 站',
  supermarket: '超市',
  convenience: '便利商店',
  elevatedRoad: '高架道路',
  nightMarket: '夜市',
  temple: '宮廟',
  incinerator: '焚化廠',
  funeral: '殯葬設施',
  substation: '變電所',
  gasStation: '加油站',
  airStation: '空氣品質測站',
};

/** 依淹水等級 0–3，接在「模擬深度」之後。 */
export const FLOOD_DEPTHS = ['未達 0.3m', '0.3–0.5m', '0.5–1m', '1m 以上'] as const;

/** 依液化等級 0–3；等級 0 是沒有資料，不可寫成「安全」。 */
export const LIQUEFACTION_TEXT = ['無液化評估資料，風險未知', '低潛勢', '中潛勢', '高潛勢'] as const;
