import { AXES, MISSING_TEXT, type AxisId } from '../config/axes';
import { FAULT_NOTE, FLOOD_DEPTHS, KIND_NAMES, LIQUEFACTION_TEXT, RANKING_NOTE, RECYCLING_NOTE, ROAD_NAMES, SLOPE_TEXT } from '../config/labels';
import {
  AIR,
  DISASTER,
  NUISANCE,
  QUIET,
  SCAN_RADIUS_M,
  SCORE_LEVELS,
  SHOPPING,
  TRANSIT,
} from '../config/scoring';
import { grow } from '../lib/score';

/** 分數、距離與上限一律取自 scoring.ts，不另外寫數字。 */

function upTo({ points, cap }: { points: number; cap: number }, unit: string, name: string): string {
  return `${name}最高 ${points} 分：${SCAN_RADIUS_M} 公尺內有 ${cap} ${unit}以上得滿分，較少則按比例計算。`;
}

function growing({ points, cap }: { points: number; cap: number }, unit: string, name: string): string {
  const half = Math.round(100 * grow(cap / 2, cap));
  return `${name}最高 ${points} 分：${SCAN_RADIUS_M} 公尺內越多越高，但增加的幅度越來越小；${cap} ${unit}以上得滿分，有一半時約得 ${half}%。`;
}

type Falloff = { maxPenalty: number; fullWithinM: number; zeroAtM: number };

function penalty({ maxPenalty, fullWithinM, zeroAtM }: Falloff, name: string): string {
  return `${name}最多扣 ${maxPenalty} 分：${fullWithinM} 公尺內全扣，越遠扣越少，${zeroAtM} 公尺以上不扣。`;
}

const roadText = (Object.keys(QUIET.roads) as (keyof typeof QUIET.roads)[])
  .map((road) => {
    const { maxPenalty, fullWithinM, zeroAtM } = QUIET.roads[road];
    return `${ROAD_NAMES[road]}最多 ${maxPenalty} 分（${fullWithinM} 公尺內全扣，${zeroAtM} 公尺以上不扣）`;
  })
  .join('、');

const levelsText = SCORE_LEVELS.map(({ name, min }, i) => {
  const above = SCORE_LEVELS[i - 1];
  if (!above) return `${min} 分以上為${name}`;
  return min === 0 ? `未滿 ${above.min} 分為${name}` : `${min}–${above.min - 1} 分為${name}`;
}).join('，');

const airText = AIR.breakpoints
  .map(({ pm25, score }, i) => `${pm25} ${i === 0 ? '以下' : i === AIR.breakpoints.length - 1 ? '以上' : ''}為 ${score} 分`).join('、');

const floodText = FLOOD_DEPTHS.map((depth, i) => {
  const points = DISASTER.floodPenalty[i];
  return points === 0 ? `${depth} 不扣分` : `${depth} 扣 ${points} 分`;
}).join('、');

const liquefactionText = DISASTER.liquefactionPenalty
  .map((points, i) => (i === 0 ? null : `${LIQUEFACTION_TEXT[i]}扣 ${points} 分`))
  .filter(Boolean)
  .join('、');

const slopeText = DISASTER.slopePenalty
  .map((points, i) => (i === 0 ? null : `${SLOPE_TEXT[i]}扣 ${points} 分`))
  .filter(Boolean)
  .join('、');

const RULES: Record<AxisId, { intro: string; rules: string[]; limit: string }> = {
  transit: {
    intro: '從 0 分往上加，附近大眾運輸越多越高。',
    rules: [
      `最近的捷運、輕軌、台鐵或高鐵車站最高 ${TRANSIT.rail.points} 分：${TRANSIT.rail.fullWithinM} 公尺內得滿分，越遠越低，${TRANSIT.rail.zeroAtM} 公尺以上不加分。`,
      growing(TRANSIT.bus, '個', '公車站'),
      growing(TRANSIT.youbike, '個', 'YouBike 站'),
    ],
    limit:
      '只看最近一個車站，多線或多鐵共構不會額外加分。同名的公車站牌算一站。只數站數、不看班次與路線，班次少的地方分數可能偏高。',
  },
  shopping: {
    intro: '從 0 分往上加，附近商店越多越高。',
    rules: [
      upTo(SHOPPING.supermarket, '間', '超市'),
      upTo(SHOPPING.convenience, '間', '便利商店'),
      `市場只計較高的一項，都只看最近的一處：${KIND_NAMES.market}最高 ${SHOPPING.market.points} 分（${SHOPPING.market.fullWithinM} 公尺內滿分，${SHOPPING.market.zeroAtM} 公尺以上不加分）；${KIND_NAMES.nightMarket}最高 ${SHOPPING.nightMarket.points} 分（${SHOPPING.nightMarket.fullWithinM} 公尺內滿分，${SHOPPING.nightMarket.zeroAtM} 公尺以上不加分）。`,
    ],
    limit:
      '夜市以熟食為主，所以分數比傳統市場低；它同時會扣安靜程度。超市不含特力屋、五金行、藥妝等非食品賣場。店家與市場的資料可能缺漏或過時，也沒有考慮市場的營業時間與規模。',
  },
  air: {
    intro: '用環境部測站近 12 個月的 PM2.5 平均換算，濃度越低分數越高。',
    rules: [
      '所選位置的濃度由雙北的一般測站依距離加權，越近的測站影響越大。交通站、公園站與背景站不代表住家環境，不列入。',
      `${airText}（單位 μg/m³），中間的數值按比例換算。`,
    ],
    limit: `各測站的差異很小，所以雙北各地的分數很接近，相差幾分沒有太大意義。5 是世界衛生組織的建議值，12 是台灣的年平均標準；各濃度給幾分是本站的判斷。測站反映的是一般環境，不含巷口車流、餐廳油煙等局部來源。最近的測站超過 ${AIR.farStationM / 1000} 公里會註明僅供參考。目前 AQI 變動快，只供參考、不計分；超過 ${AIR.staleAfterHours} 小時會註明較舊，超過 ${AIR.expireAfterHours} 小時就不顯示。`,
  },
  quiet: {
    intro: '從 100 分往下扣，依附近的道路、人潮與宮廟推估。',
    rules: [
      `道路只扣影響最大的一條：${roadText}。`,
      `人潮只扣較多的一項：${KIND_NAMES.nightMarket}最多 ${QUIET.nightMarket.maxPenalty} 分（${QUIET.nightMarket.fullWithinM} 公尺內全扣，${QUIET.nightMarket.zeroAtM} 公尺以上不扣）；${KIND_NAMES.venue}最多 ${QUIET.venue.maxPenalty} 分（${QUIET.venue.radiusM} 公尺內有 ${QUIET.venue.cap} 處以上全扣，較少則按比例計算）。`,
      `只看最近的一處宮廟。${penalty(QUIET.temple, KIND_NAMES.temple)}`,
    ],
    limit:
      '不是實測的噪音分貝，也不包含巷弄、施工或鄰居的聲音。沒有計入餐廳與觀光人潮，因此永康街、淡水老街等地的分數會偏高。新北市的娛樂場所資料比台北市少，分數也可能偏高。道路只看等級、不看車流量，車少的省道分數可能偏低；到道路的距離是概略值，通常差 20 公尺以內。娛樂場所包含酒吧、夜店與 KTV，商場包含百貨公司與電影院。宮廟不包含教會、佛堂與佛教寺院。大型夜市從範圍邊緣計算距離。',
  },
  nuisance: {
    intro: '從 100 分往下扣，每一類只看最近的一處。',
    rules: (Object.keys(NUISANCE) as (keyof typeof NUISANCE)[]).map((kind) =>
      penalty(NUISANCE[kind], KIND_NAMES[kind]),
    ),
    limit: '只包含以上幾類設施；同一類有很多處時不會重複扣分。大部分地方附近都沒有這些設施，所以高分很常見。垃圾場是人工核對的名單，已停用並改成公園的不列入，清潔隊隊部也不算。大型墓地與垃圾場從範圍邊緣計算距離。電塔只看輸電鐵塔的位置，不看電線經過哪裡。' + RECYCLING_NOTE,
  },
  disaster: {
    intro: `從 100 分往下扣，只看所選位置所在的 100 公尺方格。同時有幾種災害時，最重的一項全扣，其餘只扣 ${DISASTER.otherShare * 100}%。`,
    rules: [
      `淹水（24 小時下 500 毫米雨量的模擬深度）：${floodText}。`,
      `土壤液化：${liquefactionText}。`,
      `山崩與土石流：${slopeText}。`,
    ],
    limit:
      `方格內有四分之一以上的面積達到某個等級，就採用該等級，因此邊界附近可能比原始圖資高或低一級。「${LIQUEFACTION_TEXT[0]}」不扣分，但不等於沒有風險。山崩敏感區是 2015 年公告的範圍，之後的變動沒有反映。各種災害的輕重是本站的判斷，不是官方標準。${FAULT_NOTE}`,
  },
};

export default function ScoringGuide() {
  return (
    <>
      <p>
        在地圖上選一個地點，本站會看它周圍 {SCAN_RADIUS_M} 公尺的環境，分成六個面向各給 0–100
        分，越高越好。
      </p>
      <ul>
        <li>{levelsText}。分級只是方便閱讀，不影響計算。</li>
        <li>本站不計算總分。每個人在意的事不同，加總反而容易誤導。</li>
        <li>某個面向的資料只要有一部分載入失敗，就顯示「{MISSING_TEXT}」，不會當成 0 分。</li>
        <li>距離是直線距離，不是步行距離。</li>
        <li>
          行政區以 100 公尺方格判斷，採用方格內面積最大的區。約 0.7%
          的面積會因為靠近區界而顯示隔壁的區，租金也會跟著變。例如西門站在萬華區，卻顯示中正區。
        </li>
        <li>{RANKING_NOTE}同分的地點算一半；最高分有很多地點同分時，改寫有多少地點同分。</li>
        <li>權重與距離依常理設定，並用雙北生活圈的分數分布檢查過，沒有官方標準，之後可能調整。</li>
      </ul>
      {AXES.map(({ id, name }) => (
        <section key={id}>
          <h4>{name}</h4>
          <p>{RULES[id].intro}</p>
          <ul>
            {RULES[id].rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
          <p className="muted">限制：{RULES[id].limit}</p>
        </section>
      ))}
    </>
  );
}
