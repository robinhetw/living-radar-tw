/**
 * 六軸評分常數（唯一來源）。所有權重、半徑、封頂值都在這裡，元件與 Worker 不得另寫數字。
 *
 * 狀態：Stage 3 以 CALIBRATION_POINTS 的五個測點與全區分布檢查過。採買的上限與
 * 安靜的公式已調整；其餘維持 Stage 0 依常理設定的數值。
 *
 * 共同規則
 * - 每軸 0–100 分，越高越好；計算後 clamp 到 0–100，再四捨五入為整數。
 * - 正面軸（交通、採買）從 0 分往上加；負面軸（安靜、嫌惡、災害）從 100 分往下扣。
 * - 資料載入失敗或缺漏時，該軸為 null（顯示「資料缺漏」），不可當成 0 筆計算。
 *   一軸有多個來源時，任一來源失敗即整軸為 null，不以部分資料計分。
 *   唯一例外：液化等級 0（未列於液化潛勢分級區）仍計分，見第 6 軸。
 * - 不計算六軸總分：各軸重要性因人而異，總分會誤導。
 *
 * 共用函式（d = 距離，單位公尺）
 *   saturate(n, cap)       = min(n / cap, 1)
 *   grow(n, cap)           = (1 - e^(-2n / cap)) / (1 - e^-2)，n >= cap 時為 1
 *                            越多越好，但增加的幅度越來越小；達到一半數量約得 73%。
 *   decay(d, full, zero)   = 1                            當 d <= full
 *                          = (zero - d) / (zero - full)   當 full < d < zero
 *                          = 0                            當 d >= zero
 */

// ---------------------------------------------------------------- 地理範圍

/**
 * 相對排名的比較對象：雙北每 stepM 公尺一個取樣點，只留 500m 內至少 minConvenience 間便利商店的地點。
 * - 每一點的權重相同，所以是以面積比較，不是以人口比較。
 * - 只要求有公車站或便利商店時，2.5 萬點多半在郊區與山區，採買的中位數是 0 分，排名會失真。
 */
export const RANKING = { stepM: 200, minConvenience: 3 } as const;

/** 雙北邊界框。框內仍可能是基隆、桃園或海面，需再以網格的行政區代碼（0 = 非雙北）判斷。 */
export const BBOX = {
  minLat: 24.67,
  maxLat: 25.3,
  minLng: 121.28,
  maxLng: 122.01,
} as const;

/**
 * 北緯 25° 平面近似：
 *   distance = hypot(latDiff * METERS_PER_DEG_LAT, lngDiff * METERS_PER_DEG_LNG)
 */
export const METERS_PER_DEG_LAT = 111_320;
export const METERS_PER_DEG_LNG = 100_950;

/** 掃描半徑（公尺）。 */
export const SCAN_RADIUS_M = 500;
/** 唯一例外：最近軌道車站（捷運、台鐵、高鐵）的搜尋半徑（公尺）。 */
export const RAIL_SEARCH_RADIUS_M = 800;

// ---------------------------------------------------------------- 1. 交通便利

/**
 * 分數 = rail.points    * decay(最近軌道車站距離, fullWithinM, zeroAtM)
 *      + bus.points     * grow(500m 內公車站牌數, cap)
 *      + youbike.points * grow(500m 內 YouBike 站數, cap)
 *
 * - 軌道車站包含捷運、台鐵與高鐵，只看最近一站；轉乘或多鐵共構不加分。
 *   800m 內無站時，此項得 0 分。
 * - 公車以「站名」去重：同名的去返程與多支站牌算 1 站。
 *   只數站數、不看班次與路線，班次少的郊區與末端站會被高估。
 * - 上限原為 10 站與 5 站，生活圈內有 54% 與 72% 的地點滿分，住宅巷弄與車站旁分不出來。
 *   改為 25 站與 20 站後，生活圈的中位數（10 站與 8 站）各約得六成多的分數。
 */
export const TRANSIT = {
  rail: { points: 50, fullWithinM: 200, zeroAtM: RAIL_SEARCH_RADIUS_M },
  bus: { points: 30, cap: 25 },
  youbike: { points: 20, cap: 20 },
} as const;

// ---------------------------------------------------------------- 2. 採買便利

/**
 * 分數 = supermarket.points * saturate(500m 內超市數, cap)
 *      + convenience.points * saturate(500m 內便利商店數, cap)
 *      + 市場
 *
 * - 市場 = market 與 nightMarket 兩者取較高的一項：points * decay(最近一處距離, fullWithinM, zeroAtM)。
 *   許多市場白天是菜市場、晚上是夜市，相加會重複計算。
 *   夜市以熟食為主，買不到日常食材，因此分數較低。夜市同時會扣安靜程度，兩者不互相抵銷。
 * - 超市不含特力屋、五金行等非食品賣場，清單見 src/config/places.ts。
 * - 超市與便利商店的上限原為 3 與 8，車站附近有 34% 滿分；改為 4 與 15 後降為 17%。
 */
export const SHOPPING = {
  supermarket: { points: 40, cap: 4 },
  convenience: { points: 35, cap: 15 },
  market: { points: 25, fullWithinM: 300, zeroAtM: SCAN_RADIUS_M },
  nightMarket: { points: 15, fullWithinM: 300, zeroAtM: SCAN_RADIUS_M },
} as const;

// ---------------------------------------------------------------- 3. 空氣品質

/**
 * 分數 = 所選位置近 12 個月 PM2.5 平均（μg/m³），在 breakpoints 之間線性內插；35 以上為 0 分。
 *
 * - 濃度由雙北 13 個一般測站依距離加權（IDW）：權重 = 1 / max(距離, minDistanceM)^power。
 *   只用最近一站時，跨過兩站的交界分數會突然跳動；加權後是連續的。
 * - 轉折點參考：5 為 WHO 2021 年建議值、12 為台灣年平均標準（2024-09-30 修正，原為 15），
 *   10、15、25、35 為 WHO 各期中程目標。各點給幾分是本站的判斷，不是官方分級。
 * - 各站只差 10.2–12.6，雙北多數地點落在 67–79 分。不為了拉開差距而縮小換算範圍。
 * - 目前 AQI 變動快，只供參考，不計分。
 */
export const AIR = {
  breakpoints: [
    { pm25: 5, score: 100 },
    { pm25: 10, score: 80 },
    { pm25: 12, score: 70 },
    { pm25: 15, score: 55 },
    { pm25: 25, score: 20 },
    { pm25: 35, score: 0 },
  ],
  idw: { power: 2, minDistanceM: 100 },
  /** 最近測站超過此距離時照常計分，但標示「測站較遠，僅供參考」。 */
  farStationM: 10_000,
  /** 目前 AQI 超過此時數時標示「資料較舊」（排程每 4 小時一次，容許漏跑一次）。 */
  staleAfterHours: 9,
  /** 目前 AQI 超過此時數時不顯示。 */
  expireAfterHours: 24,
} as const;

// ---------------------------------------------------------------- 4. 安靜程度

/**
 * 分數 = 100 - 道路 - 人潮 - 宮廟
 *
 * - 道路：三個等級各取最近一條，算 maxPenalty * decay(距離, fullWithinM, zeroAtM)，只扣最多的一項。
 *   同時靠近多條道路不重複扣分。
 *     expressway  高架道路、國道與快速道路（OSM 的 motorway、trunk）
 *     primary     主要幹道（多為省道與市區主幹道）
 *     secondary   次要幹道
 * - 人潮：夜市與娛樂商圈都代表人多，常在同一個地方，因此只扣較多的一項。
 *     nightMarket  maxPenalty * decay(最近夜市距離, fullWithinM, zeroAtM)
 *     venue        maxPenalty * saturate(radiusM 內的娛樂場所與商場數, cap)
 * - 宮廟：maxPenalty * decay(最近宮廟距離, fullWithinM, zeroAtM)。不含教會、佛堂與佛教寺院。
 *
 * - 三項上限合計 95，因此最低 5 分。
 * - 道路的影響距離原為 300 / 200 / 150m，生活圈有 56% 的地點在 80 分以上、21% 滿分。
 *   拉長為 400 / 300 / 200m 後降為 47% 與 15%。這些距離是估計值，沒有噪音實測依據。
 * - 這是由周邊設施推估的結果，不是實測分貝。
 */
export const QUIET = {
  roads: {
    expressway: { maxPenalty: 50, fullWithinM: 50, zeroAtM: 400 },
    primary: { maxPenalty: 40, fullWithinM: 30, zeroAtM: 300 },
    secondary: { maxPenalty: 30, fullWithinM: 30, zeroAtM: 200 },
  },
  nightMarket: { maxPenalty: 35, fullWithinM: 100, zeroAtM: SCAN_RADIUS_M },
  venue: { maxPenalty: 30, cap: 6, radiusM: 300 },
  temple: { maxPenalty: 10, fullWithinM: 50, zeroAtM: 300 },
} as const;

// ---------------------------------------------------------------- 5. 嫌惡避雷

/**
 * 分數 = 100 - Σ 各類 maxPenalty * decay(該類最近一處的距離, fullWithinM, zeroAtM)
 *
 * - 電塔只看輸電鐵塔的位置，不看電線；回收場的資料可能不完整，所以兩者只在近處小幅扣分。
 * - 每類只看最近一處，同類多處不重複扣分。各類合計超過 100 時為 0 分。
 * - 分數保留絕對意義：附近沒有這些設施就接近滿分，不為了拉開分布而調低。
 *   生活圈約九成在 80 分以上，要比較高低請看相對排名。
 * - 垃圾場為人工核對的清單，見 scripts/data/landfills.json。
 */
export const NUISANCE = {
  incinerator: { maxPenalty: 40, fullWithinM: 200, zeroAtM: SCAN_RADIUS_M },
  landfill: { maxPenalty: 30, fullWithinM: 100, zeroAtM: SCAN_RADIUS_M },
  funeral: { maxPenalty: 30, fullWithinM: 100, zeroAtM: SCAN_RADIUS_M },
  substation: { maxPenalty: 15, fullWithinM: 50, zeroAtM: SCAN_RADIUS_M },
  gasStation: { maxPenalty: 15, fullWithinM: 50, zeroAtM: SCAN_RADIUS_M },
  powerTower: { maxPenalty: 10, fullWithinM: 30, zeroAtM: 150 },
  recycling: { maxPenalty: 8, fullWithinM: 50, zeroAtM: 200 },
} as const;

/** 不使用 SCAN_RADIUS_M 的類別：只找影響範圍內的設施，明細也只列這些。 */
export const KIND_RADIUS_M: Partial<Record<string, number>> = {
  rail: RAIL_SEARCH_RADIUS_M,
  venue: QUIET.venue.radiusM,
  powerTower: NUISANCE.powerTower.zeroAtM,
  recycling: NUISANCE.recycling.zeroAtM,
};

// ---------------------------------------------------------------- 6. 災害安全

/**
 * 分數 = 100 - 最重的一項扣分 - otherShare * 其餘各項扣分的合計
 *   三項為 floodPenalty[淹水等級]、slopePenalty[坡地等級]、liquefactionPenalty[液化等級]。
 *
 * - 同一地點常同時有幾種災害，直接相加會讓山邊與河邊的地點全部接近 0 分，分不出輕重。
 * - 輕重依判斷設定，沒有法規依據：淹水最常發生；土石流與大規模崩塌範圍小但後果嚴重；
 *   山崩敏感區是需要留意的地質範圍，不代表會崩塌。液化低潛勢代表風險低，只小幅扣分。
 *
 * 各等級都取自所選點位所在的 100m 網格，不做 500m 範圍統計。
 *
 * 液化等級：0 = 未列於液化潛勢分級區、1 = 低潛勢、2 = 中潛勢、3 = 高潛勢
 *   等級 0 不扣分，但介面必須標示「未列於液化潛勢分級區（多為岩盤／山坡／台地或未調查區）」，不可寫成「安全」。
 * 淹水等級（24 小時 500mm 情境）：以深度 h（公尺）區分，含下限、不含上限
 *   0 = h < 0.3、1 = 0.3 <= h < 0.5、2 = 0.5 <= h < 1、3 = h >= 1
 *
 * 坡地等級：0 = 不在下列範圍、1 = 山崩與地滑地質敏感區（2015 年公告）、
 *   2 = 大規模崩塌潛勢區影響範圍、3 = 土石流潛勢溪流影響範圍（後兩項為 115 年度）
 *
 * 不含活動斷層：主管機關只提供圖片，沒有可下載的圖資。介面需註明不代表沒有風險。
 */
export const DISASTER = {
  liquefactionPenalty: [0, 5, 25, 40],
  floodPenalty: [0, 25, 45, 60],
  slopePenalty: [0, 40, 50, 50],
  otherShare: 0.3,
} as const;

// ---------------------------------------------------------------- 顯示分級

/** 分數的文字分級，由高到低。只供顯示，不影響任何計分；資料缺漏時不分級。 */
export const SCORE_LEVELS = [
  { id: 'good', name: '良好', min: 80 },
  { id: 'fair', name: '普通', min: 50 },
  { id: 'low', name: '偏低', min: 0 },
] as const;

// ---------------------------------------------------------------- 校正測點

/** Stage 3 必跑的五個校正測點。 */
export const CALIBRATION_POINTS = [
  { id: 'shilin', name: '士林站', lat: 25.0935, lng: 121.5262 },
  { id: 'jiantan', name: '劍潭站', lat: 25.0849, lng: 121.5251 },
  { id: 'taipei-main', name: '台北車站', lat: 25.0478, lng: 121.517 },
  { id: 'ximen', name: '西門站', lat: 25.0421, lng: 121.5081 },
  { id: 'banqiao', name: '板橋站', lat: 25.0143, lng: 121.4637 },
] as const;
