/** 每軸一句評分原因。只使用計分當下的輸入，因此不會與畫面上的分數矛盾。 */
import type { AxisId } from '../config/axes.ts';
import { FLOOD_DEPTHS, KIND_NAMES, LIQUEFACTION_TEXT, ROAD_NAMES, SLOPE_TEXT } from '../config/labels.ts';
import { AIR, NUISANCE, QUIET, RAIL_SEARCH_RADIUS_M, SCAN_RADIUS_M } from '../config/scoring.ts';
import { PENDING_AXES } from '../config/sources.ts';
import type { AxisInputs } from '../engine/types.ts';
import { roughMeters } from './geo.ts';
import { quietPenalties, type Score } from './score.ts';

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
      const { supermarkets, convenienceStores, marketM, nightMarketM } = inputs.shopping;
      const stores = counts([
        [supermarkets!, '間', KIND_NAMES.supermarket],
        [convenienceStores!, '間', KIND_NAMES.convenience],
      ]);
      const markets = [
        Number.isFinite(marketM) && `${KIND_NAMES.market} ${meters(marketM!)}`,
        Number.isFinite(nightMarketM) && `${KIND_NAMES.nightMarket} ${meters(nightMarketM!)}`,
      ].filter(Boolean);
      return markets.length > 0 ? `${stores}；最近的${markets.join('、')}` : `${stores}；沒有${KIND_NAMES.market}或${KIND_NAMES.nightMarket}`;
    }
    case 'air': {
      const { pm25, stationM } = inputs.air!;
      const far = stationM > AIR.farStationM ? '，測站較遠，僅供參考' : '';
      return `近 12 個月 PM2.5 平均約 ${pm25.toFixed(1)} μg/m³，最近測站 ${meters(stationM)}${far}`;
    }
    case 'quiet': {
      const { roads, nightMarketM, venues, templeM } = inputs.quiet;
      const { road, nightMarket, venue, temple } = quietPenalties(inputs.quiet)!;
      const sources = [
        road && `${ROAD_NAMES[road]}（約 ${meters(roughMeters(roads![road]))}）`,
        nightMarket > 0 && `${KIND_NAMES.nightMarket}（${meters(nightMarketM!)}）`,
        venue > 0 && `${KIND_NAMES.venue}（${QUIET.venue.radiusM} 公尺內 ${venues} 處）`,
        temple > 0 && `${KIND_NAMES.temple}（${meters(templeM!)}）`,
      ].filter(Boolean);
      if (sources.length === 0) return '附近沒有會扣分的主要道路、夜市、商圈或宮廟';
      // 都在影響範圍邊緣，合計捨入後為 0。
      if (score === 100) return `${sources.join('、')}影響很小，扣不到 1 分`;
      return `扣分來自${sources.join('、')}`;
    }
    case 'nuisance': {
      const sources = (Object.keys(NUISANCE) as (keyof typeof NUISANCE)[])
        .filter((kind) => inputs.nuisance[kind]! < NUISANCE[kind].zeroAtM)
        .map((kind) => `${KIND_NAMES[kind]}（${meters(inputs.nuisance[kind]!)}）`);
      if (sources.length === 0) return `${SCAN}沒有會扣分的嫌惡設施`;
      if (score === 100) return `${sources.join('、')}影響很小，扣不到 1 分`;
      return `扣分來自${sources.join('、')}`;
    }
    case 'disaster': {
      const { flood, liquefaction, slope } = inputs.disaster!;
      const soil = `${liquefaction === 0 ? '' : '土壤液化'}${LIQUEFACTION_TEXT[liquefaction]}`;
      return `淹水模擬深度${flood === 0 ? '' : ' '}${FLOOD_DEPTHS[flood]}；${soil}${slope === 0 ? '' : `；位於${SLOPE_TEXT[slope]}`}`;
    }
  }
}
