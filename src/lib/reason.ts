/** 每軸一句評分原因。只使用計分當下的輸入，因此不會與畫面上的分數矛盾。 */
import type { AxisId } from '../config/axes.ts';
import { FLOOD_DEPTHS, KIND_NAMES, LIQUEFACTION_TEXT } from '../config/labels.ts';
import { AIR, NUISANCE, QUIET, RAIL_SEARCH_RADIUS_M, SCAN_RADIUS_M } from '../config/scoring.ts';
import { PENDING_AXES } from '../config/sources.ts';
import type { AxisInputs } from '../engine/types.ts';
import type { Score } from './score.ts';

const MISSING_REASON = '資料缺漏，此軸不計分';
const PENDING_REASON = '部分資料尚未接入，此軸暫不計分';
const SCAN = `${SCAN_RADIUS_M} 公尺內`;

function meters(m: number): string {
  return m < 1000 ? `${Math.round(m)} 公尺` : `${(m / 1000).toFixed(1)} 公里`;
}

/** 例：500 公尺內有 3 個公車站，沒有 YouBike 站 */
function counts(items: [n: number, unit: string, name: string][]): string {
  const some = items.filter(([n]) => n > 0).map(([n, unit, name]) => `${n} ${unit}${name}`);
  const none = items.filter(([n]) => n === 0).map(([, , name]) => name);
  if (some.length === 0) return `${SCAN}沒有${none.join('與')}`;
  return `${SCAN}有 ${some.join('、')}${none.length > 0 ? `，沒有${none.join('與')}` : ''}`;
}

/** score 必須與 inputs 來自同一次計算。 */
export function axisReason(axis: AxisId, inputs: AxisInputs, score: Score): string {
  if (score === null) {
    if (axis === 'air' && inputs.air && inputs.air.ageHours > AIR.expireAfterHours) {
      return `最近測站的資料已超過 ${AIR.expireAfterHours} 小時，此軸不計分`;
    }
    return PENDING_AXES.some(({ id }) => id === axis) ? PENDING_REASON : MISSING_REASON;
  }

  switch (axis) {
    case 'transit': {
      const { railM, busStops, youbikeStations } = inputs.transit;
      const rail = Number.isFinite(railM)
        ? `最近車站 ${meters(railM!)}`
        : `${RAIL_SEARCH_RADIUS_M} 公尺內沒有車站`;
      const others = counts([
        [busStops!, '個', KIND_NAMES.bus],
        [youbikeStations!, '個', ` ${KIND_NAMES.youbike}`],
      ]);
      return `${rail}，${others}`;
    }
    case 'shopping': {
      const { supermarkets, convenienceStores } = inputs.shopping;
      return counts([
        [supermarkets!, '間', KIND_NAMES.supermarket],
        [convenienceStores!, '間', KIND_NAMES.convenience],
      ]);
    }
    case 'air': {
      const { aqi, ageHours, stationM } = inputs.air!;
      const notes = [
        stationM > AIR.farStationM && '，測站較遠，僅供參考',
        ageHours > AIR.staleAfterHours && '，資料較舊',
      ].filter(Boolean);
      return `最近測站（${meters(stationM)}）${ageHours} 小時前的 AQI 為 ${aqi}${notes.join('')}`;
    }
    case 'quiet': {
      // 剛好在影響範圍邊緣時扣分會捨入為 0，以分數為準才不會說「扣分」卻是滿分。
      if (score === 100) return '附近沒有會扣分的高架道路、夜市或宮廟';
      const { elevatedRoadM, nightMarketM, temples } = inputs.quiet;
      const sources = [
        elevatedRoadM! < QUIET.elevatedRoad.zeroAtM &&
          `${KIND_NAMES.elevatedRoad}（約 ${meters(elevatedRoadM!)}）`,
        nightMarketM! < QUIET.nightMarket.zeroAtM && `${KIND_NAMES.nightMarket}（${meters(nightMarketM!)}）`,
        temples! > 0 && `${KIND_NAMES.temple}（${SCAN} ${temples} 間）`,
      ].filter(Boolean);
      return `扣分來自${sources.join('、')}`;
    }
    case 'nuisance': {
      if (score === 100) return `${SCAN}沒有會扣分的嫌惡設施`;
      const sources = (Object.keys(NUISANCE) as (keyof typeof NUISANCE)[])
        .filter((kind) => inputs.nuisance[kind]! < NUISANCE[kind].zeroAtM)
        .map((kind) => `${KIND_NAMES[kind]}（${meters(inputs.nuisance[kind]!)}）`);
      return `扣分來自${sources.join('、')}`;
    }
    case 'disaster': {
      const { flood, liquefaction } = inputs.disaster!;
      const soil = `${liquefaction === 0 ? '' : '土壤液化'}${LIQUEFACTION_TEXT[liquefaction]}`;
      return `淹水模擬深度${flood === 0 ? '' : ' '}${FLOOD_DEPTHS[flood]}；${soil}`;
    }
  }
}
