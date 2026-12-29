import { AXES, MISSING_TEXT, type AxisId } from '../config/axes';
import { FLOOD_DEPTHS, KIND_NAMES, LIQUEFACTION_TEXT } from '../config/labels';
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

/** 分數、距離與上限一律取自 scoring.ts，不另外寫數字。 */

function upTo({ points, cap }: { points: number; cap: number }, unit: string, name: string): string {
  return `${name}最高 ${points} 分：${SCAN_RADIUS_M} 公尺內有 ${cap} ${unit}以上得滿分，較少則按比例計算。`;
}

type Falloff = { maxPenalty: number; fullWithinM: number; zeroAtM: number };

function penalty({ maxPenalty, fullWithinM, zeroAtM }: Falloff, name: string): string {
  return `${name}最多扣 ${maxPenalty} 分：${fullWithinM} 公尺內全扣，越遠扣越少，${zeroAtM} 公尺以上不扣。`;
}

const levelsText = SCORE_LEVELS.map(({ name, min }, i) => {
  const above = SCORE_LEVELS[i - 1];
  if (!above) return `${min} 分以上為${name}`;
  return min === 0 ? `未滿 ${above.min} 分為${name}` : `${min}–${above.min - 1} 分為${name}`;
}).join('，');

const airText = AIR.breakpoints.map(({ aqi, score }) => `AQI ${aqi} 為 ${score} 分`).join('、');

const floodText = FLOOD_DEPTHS.map((depth, i) => {
  const points = DISASTER.floodPenalty[i];
  return points === 0 ? `${depth} 不扣分` : `${depth} 扣 ${points} 分`;
}).join('、');

const liquefactionText = DISASTER.liquefactionPenalty
  .map((points, i) => (i === 0 ? null : `${LIQUEFACTION_TEXT[i]}扣 ${points} 分`))
  .filter(Boolean)
  .join('、');

const RULES: Record<AxisId, { intro: string; rules: string[]; limit: string }> = {
  transit: {
    intro: '從 0 分往上加，附近大眾運輸越多越高。',
    rules: [
      `最近的捷運、輕軌、台鐵或高鐵車站最高 ${TRANSIT.rail.points} 分：${TRANSIT.rail.fullWithinM} 公尺內得滿分，越遠越低，${TRANSIT.rail.zeroAtM} 公尺以上不加分。`,
      upTo(TRANSIT.bus, '個', '公車站'),
      upTo(TRANSIT.youbike, '個', 'YouBike 站'),
    ],
    limit:
      '只看最近一個車站，多線或多鐵共構不會額外加分。同名的公車站牌算一站。',
  },
  shopping: {
    intro: '從 0 分往上加，附近商店越多越高。',
    rules: [upTo(SHOPPING.supermarket, '間', '超市'), upTo(SHOPPING.convenience, '間', '便利商店')],
    limit: '不計入傳統市場與其他商店。店家資料可能缺漏或過時。',
  },
  air: {
    intro: '用最近測站的空氣品質指標（AQI）換算，數值越低分數越高。',
    rules: [`${airText}，中間的數值按比例換算。`],
    limit: `測站超過 ${AIR.farStationM / 1000} 公里會註明僅供參考；資料超過 ${AIR.staleAfterHours} 小時會註明較舊，超過 ${AIR.expireAfterHours} 小時就不計分。`,
  },
  quiet: {
    intro: '從 100 分往下扣，依附近可能有噪音的設施推估。',
    rules: [
      penalty(QUIET.elevatedRoad, KIND_NAMES.elevatedRoad),
      penalty(QUIET.nightMarket, KIND_NAMES.nightMarket),
      `宮廟最多扣 ${QUIET.temple.maxPenalty} 分：${SCAN_RADIUS_M} 公尺內有 ${QUIET.temple.cap} 間以上全扣，較少則按比例計算。`,
    ],
    limit:
      '不是實測的噪音分貝，也不包含一般道路、施工或鄰居的聲音。宮廟不包含教會、佛堂與佛教寺院。大型夜市從範圍邊緣計算距離。',
  },
  nuisance: {
    intro: '從 100 分往下扣，每一類只看最近的一處。',
    rules: (Object.keys(NUISANCE) as (keyof typeof NUISANCE)[]).map((kind) =>
      penalty(NUISANCE[kind], KIND_NAMES[kind]),
    ),
    limit: '只包含以上幾類設施；同一類有很多處時不會重複扣分。大型墓地從範圍邊緣計算距離。',
  },
  disaster: {
    intro: '從 100 分往下扣，只看所選位置所在的 100 公尺方格。',
    rules: [
      `淹水（24 小時下 500 毫米雨量的模擬深度）：${floodText}。`,
      `土壤液化：${liquefactionText}。`,
    ],
    limit:
      `方格內有四分之一以上的面積達到某個等級，就採用該等級，因此邊界附近可能比原始圖資高或低一級。「${LIQUEFACTION_TEXT[0]}」不扣分，但不等於沒有風險。不包含山崩、土石流與斷層，山坡地的分數可能偏高。`,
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
        <li>權重與距離依常理設定，只用五個車站的真實資料檢查過，之後可能調整。</li>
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
