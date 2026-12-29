import type { Kind, RoadClass } from '../engine/types.ts';
import { RANKING, SCAN_RADIUS_M } from './scoring.ts';

export const KIND_NAMES: Record<Kind, string> = {
  rail: '軌道車站',
  bus: '公車站',
  youbike: 'YouBike 站',
  supermarket: '超市',
  convenience: '便利商店',
  market: '傳統市場',
  mainRoad: '主要道路',
  nightMarket: '夜市',
  venue: '娛樂場所與商場',
  temple: '宮廟',
  incinerator: '焚化廠',
  landfill: '垃圾場',
  funeral: '殯葬設施',
  substation: '變電所',
  gasStation: '加油站',
  powerTower: '電塔',
  recycling: '回收場',
  airStation: '空氣品質測站',
};

export const ROAD_NAMES: Record<RoadClass, string> = {
  expressway: '高架或快速道路',
  primary: '主要幹道',
  secondary: '次要幹道',
};

export const AQI_UNAVAILABLE = '目前 AQI 尚未提供';

/** 依淹水等級 0–3，接在「模擬深度」之後。 */
export const FLOOD_DEPTHS = ['未達 0.3m', '0.3–0.5m', '0.5–1m', '1m 以上'] as const;

/** 依液化等級 0–3；等級 0 不扣分，但不可寫成「安全」。 */
export const LIQUEFACTION_TEXT = [
  '未列於液化潛勢分級區（多為岩盤／山坡／台地或未調查區）',
  '低潛勢',
  '中潛勢',
  '高潛勢',
] as const;

/** 依坡地等級 0–3。 */
export const SLOPE_TEXT = [
  '不在山崩敏感區、大規模崩塌或土石流影響範圍內',
  '山崩與地滑地質敏感區',
  '大規模崩塌影響範圍',
  '土石流影響範圍',
] as const;

/** 顯示相對排名的地方必須附上比較對象。 */
export const RANKING_NOTE = `「優於」是和雙北生活圈的取樣點相比：每 ${RANKING.stepM} 公尺一點，只算 ${SCAN_RADIUS_M} 公尺內有 ${RANKING.minConvenience} 間以上便利商店的地方。以面積計算，不是人口。`;

export const RECYCLING_NOTE = '回收場取自 OpenStreetMap，民間回收場大多沒有登錄，資料可能不完整。';

export const FAULT_NOTE = '未納入活動斷層，不代表沒有斷層風險。';

/** 顯示淹水等級的地方必須附上，文字不可修改。 */
export const FLOOD_DISCLAIMER =
  '淹水潛勢圖為經濟部水利署依 24 小時降雨 500 毫米情境模擬的結果，不代表實際淹水情形；僅供防災參考，不得作為土地使用管制或土地開發限制的判定依據。';
