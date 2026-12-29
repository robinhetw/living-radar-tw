/**
 * OSM 標籤 → 本站設施類別。規則依 2026-12 雙北 bbox 內的實際標註情形訂定，各段註明已知弱點。
 * 高架道路要看相鄰路段，見 roads.ts。
 */
import { isMislabelled } from '../../src/config/places.ts';

export type Tags = Readonly<Record<string, string | undefined>>;

export const PLACE_KINDS = [
  'supermarket',
  'convenience',
  'nightMarket',
  'temple',
  'gasStation',
  'substation',
  'funeral',
  'nightlife',
  'mall',
  'market',
  'recycling',
  'powerTower',
] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];
export type OsmKind = PlaceKind | 'elevatedRoad' | 'mainRoad';

export const MAX_NAME_LENGTH = 40;

/** 移除控制、雙向排版（bidi）、零寬與私用區字元，合併空白，再截到 40 個字元（以碼位計）。 */
export function cleanName(name: string | undefined): string {
  const text = (name ?? '')
    .replace(/[\p{Zl}\p{Zp}\t\r\n]/gu, ' ')
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
  return [...text].slice(0, MAX_NAME_LENGTH).join('').trim();
}

const GONE_NAME = /遺址|遺跡|舊址|預定地|歇業|停業|已拆|已搬|[（(]廢[)）]/;
const isGone = (tags: Tags) =>
  tags.disused === 'yes' || tags.abandoned === 'yes' || tags.ruins === 'yes' || GONE_NAME.test(tags.name ?? '');

// ---- 採買
//
// - shop=convenience 約 8% 是「蝦皮店到店」取貨點，不賣日用品，必須排除。
// - 部分美廉社、家樂福超市被標成 convenience，依品牌改列超市；特力屋、寶雅等非食品賣場不算超市，清單見 src/config/places.ts。
// - shop=wholesale 只收量販店，其餘多為批發商行。
// - 弱點：雜貨店也算便利商店；里仁等小型有機商店也算超市。
const PARCEL_OR_SPECIALTY = /蝦皮|店到店|智取|義美|台鹽|臺鹽/;
const SUPERMARKET_CHAIN = /全聯|美廉社|家樂福|愛買|大全聯/;
const HYPERMARKET = /好市多|costco|家樂福|大潤發|愛買|大全聯|全聯/i;

function shopKind(tags: Tags): PlaceKind | null {
  const label = `${tags.brand ?? ''} ${tags.name ?? ''}`;
  if (tags.shop === 'supermarket') return isMislabelled('supermarket', label) ? null : 'supermarket';
  if (tags.shop === 'wholesale') return HYPERMARKET.test(label) ? 'supermarket' : null;
  if (tags.shop !== 'convenience' || PARCEL_OR_SPECIALTY.test(label)) return null;
  return SUPERMARKET_CHAIN.test(label) ? 'supermarket' : 'convenience';
}

// ---- 夜市
//
// - OSM 沒有夜市專用標籤，只能看名稱。士林、饒河街等大型夜市只標 landuse=retail 或 tourism=attraction。
// - 公車站、YouBike、停車場、餐廳也常以夜市命名，所以同時要求場所類標籤，並排除附屬設施。
// - 商場內的美食街也有叫「台灣夜市」的，標有 indoor 或 level 的 food_court 不算。
// - 弱點：沒畫成場所的夜市會漏掉；每週只營業幾天的夜市與每天營業的扣分相同；
//   攤位範圍以圖上畫的外框為準。
const NIGHT_MARKET_ANNEX = /停車|旅客|入口|出口|牌樓|自治會|管理|公廁|美食/;

/** 夜市可能只寫在別名（景美夜市、師大夜市），或以分號並列多個名稱；回傳符合的那一個。 */
function nightMarketName(tags: Tags): string | null {
  const isPlace =
    tags.amenity === 'marketplace' ||
    (tags.amenity === 'food_court' && tags.indoor === undefined && tags.level === undefined) ||
    (tags.amenity === undefined &&
      (tags.landuse === 'retail' || tags.landuse === 'commercial' || tags.tourism === 'attraction'));
  if (!isPlace || tags.public_transport !== undefined || tags.highway === 'bus_stop') return null;
  const names = [tags.name, tags.alt_name, tags.official_name, tags['name:zh']].flatMap((name) => name?.split(';') ?? []);
  return names.find((name) => name.includes('夜市') && !NIGHT_MARKET_ANNEX.test(name)) ?? null;
}

// ---- 傳統市場
//
// - amenity=marketplace 也被用在商場、市集、花市、批發市場與單一攤位，所以要求名稱像一般零售市場。
// - 夜市先判斷；同時叫市場與夜市的（景美市場）算夜市。
// - 弱點：沒有名稱的市場會漏掉；商場裡的市場與路邊攤販集中場算同一類。
const MARKET_NAME = /市場|攤販(臨時)?集中場|攤集區|早市/;
const NOT_MARKET = /批發|肉品|果菜|[魚漁]|家禽|花|玉|跳蚤|鐘錶|古董|舊市場|[（(]原|停車/;

const isMarket = (tags: Tags) =>
  tags.amenity === 'marketplace' && MARKET_NAME.test(tags.name ?? '') && !NOT_MARKET.test(tags.name ?? '');

// ---- 回收場
//
// - amenity=recycling 有一半以上是路邊回收箱（recycling_type=container），只收標明為 centre，或名稱是回收場的。
// - 不含學校、社區與舊衣回收，也不含名稱只寫垃圾場的（多為大樓或校園的垃圾間）。
// - 弱點：民間回收場大多沒有畫在 OSM，新北市多於台北市，因此只適合小幅扣分，並註明資料可能不完整。
const RECYCLING_NAME = /回收(場|廠|站|中心|分類場)/;
const NOT_RECYCLING = /大學|[臺台]大|學校|國小|國中|高中|教室|校區|社區|園區|[衣箱]|垃圾|土石方|清運點/;

function isRecycling(tags: Tags): boolean {
  const name = tags.name ?? '';
  if (NOT_RECYCLING.test(name) || /大學|學校|高級中等/.test(tags.operator ?? '')) return false;
  if (tags.shop === 'scrap_yard' || tags.industrial === 'scrap_yard') return true;
  if (tags.amenity !== 'recycling' || tags.recycling_type === 'container') return false;
  return tags.recycling_type === 'centre' || RECYCLING_NAME.test(name);
}

// ---- 宮廟
//
// - 只看 amenity=place_of_worship；historic=wayside_shrine（路邊小祠）不列入。
// - religion 有約四成沒填，此時（或填了少見的值時）改看名稱是否為宮、廟、壇或常見神祇；沒有名字的不採用。
// - 排除教會、佛堂與佛教道場。「寺」只在標為民間信仰或道教時採用：佛寺平日安靜，與宮廟的鞭炮、
//   廟會不同；艋舺龍山寺屬民間信仰型寺院，不論 religion 一律採用。
// - 排除宗祠、孔廟、忠烈祠、神社。
// - 弱點：小型土地公廟與大廟各算一間；標為佛教又以「寺」命名的民間廟宇會漏掉。
const FOLK_RELIGION = /^(taoist|taoism|chinese_folk|folk|taiwanese_folk|TaiwaneseTraditionalReligion|福德正神|關聖帝君|土地公|玄天上帝)$/;
const OTHER_RELIGION = /^(christian|muslim|hindu|jewish|shinto|confucian|yiguandao)$/;
const NOT_TEMPLE =
  /佛堂|講堂|精舍|禪|蓮社|共修|靜思|佛學|學會|教會|教堂|天主|基督|禮拜|召會|聚會|浸信|福音|清真|church|chapel|mosque|宗祠|祠堂|家廟|祖祠|公廳|古厝|孔廟|孔子廟|忠烈祠|神社/i;
const FOLK_NAME =
  /[宮宫廟壇]|[殿府祠]$|清水(巖|岩|祖師)|慈惠堂|福德|土地公|伯公|萬善|有應公|大眾爺|王爺|千歲|元帥|帝君|上帝|娘娘|媽祖|聖母|王母|金母|將軍|城隍|恩主/;

function isTemple(tags: Tags): boolean {
  const name = tags.name ?? '';
  if (NOT_TEMPLE.test(name) || /church|chapel|cathedral|mosque/.test(tags.building ?? '')) return false;
  const religion = tags.religion?.split(';')[0]?.trim() ?? '';
  if (OTHER_RELIGION.test(religion)) return false;
  return FOLK_RELIGION.test(religion) || FOLK_NAME.test(name) || name.includes('龍山寺');
}

// ---- 變電所
//
// - 路邊與大樓內的小型變壓器是 power=transformer，不列入。
// - 只收最高電壓 60kV 以上（台電 69kV、161kV、345kV 與捷運、高鐵的受電變電所）。
//   不能依 substation=minor_distribution 排除：台電 69kV 二次變電所也這樣標；
//   台大校園約 20 座同樣標法的配電站是 22.8kV，要靠電壓分辨。
// - 沒填電壓時，須標為輸電或配電等級，或名稱是變電所。
// - 弱點：沒有名稱也沒有電壓的會漏掉；地下或室內變電所與露天的扣分相同。
const MIN_SUBSTATION_VOLTS = 60_000;

function isSubstation(tags: Tags): boolean {
  const volts = (tags.voltage ?? '').split(';').map(Number).filter((v) => v > 0);
  if (volts.length > 0) return Math.max(...volts) >= MIN_SUBSTATION_VOLTS;
  if (tags.substation === 'transmission' || tags.substation === 'distribution') return true;
  if (tags.substation === 'minor_distribution' || tags.substation === 'industrial') return false;
  return /變電所|變電站/.test(tags.name ?? '');
}

// ---- 殯葬設施
//
// - 殯儀館、火化場、公墓、納骨塔。納骨塔沒有通用標籤，常只有 building=yes，所以也看名稱。
// - 名稱規則要求不是交通、停車或辦公設施（「市立殯儀館」也是公車站名）。
// - 不含禮儀社（shop=funeral_directors）；新北市立殯儀館也標成這個，由名稱規則收進來。
// - 不含單一墳墓（historic=tomb、cemetery=grave）與墓區分區（cemetery=sector）。
//   小於 1,000 平方公尺的墓地多為散葬或家族墓，由 normalize.ts 依面積排除。
// - 不含寵物殯葬。
// - 弱點：約半數公墓沒有名稱；公墓外框由志工描繪，山區的邊界不一定精確。
const FUNERAL_NAME = /殯儀館|火化場|火葬場|納骨|靈骨|生命紀念館/;
const NOT_FUNERAL = /寵物|辦事處/;
const SINGLE_TOMB = /之墓|[^公]墓$|合葬|佳城/;

/** 需要以面積排除零星墳墓的標註。 */
export const isGraveyard = (tags: Tags) => tags.landuse === 'cemetery' || tags.amenity === 'grave_yard';

function isFuneral(tags: Tags): boolean {
  const name = tags.name ?? '';
  if (NOT_FUNERAL.test(name)) return false;
  if (/^(crematorium|funeral_hall|mortuary)$/.test(tags.amenity ?? '')) return true;
  if (tags.building === 'columbarium' || tags.building === 'crematorium') return true;
  if (isGraveyard(tags)) return !SINGLE_TOMB.test(name);
  return (
    FUNERAL_NAME.test(name) &&
    tags.amenity === undefined &&
    tags.highway === undefined &&
    tags.public_transport === undefined &&
    tags.office === undefined &&
    tags.landuse !== 'construction'
  );
}

// ---- 人潮：夜生活與商場
//
// - 夜生活（nightlife）偏向台北市：與財政部稅籍登記相比，2026-12 台北市約 63%、新北市約 33%，總數只有數百處。
//   只適合用來扣分；沒有資料不代表沒有。
// - 商場（mall）數量少、目標明顯，雙北都畫得相當完整。
// - 刻意不收餐飲店（restaurant、cafe、手搖飲等）。同樣與稅籍登記相比，台北市約 61%、新北市約 31%，
//   人口密集的行政區從鶯歌、土城約 15% 到文山 98%；便利商店 300m 內的餐飲中位數是 58 間對 12 間，
//   但兩市實際登記家數幾乎相同。拿來計分會讓新北憑空變安靜，除非先校正各區完整度，否則不要加回來。
// - 也不採用行人徒步區與商圈範圍：highway=pedestrian 有四分之三附近沒有任何店家，多為廣場與校園步道；
//   商圈只有少數幾處畫了範圍。
const NIGHTLIFE = /^(bar|pub|biergarten|nightclub|karaoke_box|stripclub|hookah_lounge)$/;
/** 有些 KTV 標成餐廳或唱片行，靠名稱找回來；filters.txt 也依這些字詞篩選，兩邊要一起改。 */
const MISTAGGED_NIGHTLIFE = /^(restaurant|fast_food|cafe|food_court)$/;
const NIGHTLIFE_NAME = /KTV|Ktv|ktv|卡拉\s?(OK|Ok|ok)|夜店|舞廳|錢櫃|好樂迪|星聚點/;

function crowdKind(tags: Tags): PlaceKind | null {
  const [amenity, name] = [tags.amenity ?? '', tags.name ?? ''];
  // 里民活動中心的歌唱設備也標成 karaoke_box。
  if (NIGHTLIFE.test(amenity)) return name.includes('活動中心') || isMislabelled('nightlife', name) ? null : 'nightlife';
  if ((MISTAGGED_NIGHTLIFE.test(amenity) || tags.shop === 'music') && NIGHTLIFE_NAME.test(name)) return 'nightlife';
  return isMall(tags) ? 'mall' : null;
}

// 商場：百貨公司、購物中心與電影院。
// - shop=mall、department_store 常被用在文具店、生活用品店；normalize.ts 只收占地 2,000 平方公尺以上，
//   或名稱是下列業者的。
// - 不含地下街（人潮不在路面）、量販與生活用品店，以及 U2 這類包廂電影館。
const NOT_MALL = /地下街|地下商店街|寶雅|小北百貨|萬家福|特力|B&Q|大創|生活工場|無印良品|思夢樂|家樂福|全聯|美廉社|合作社|市場/i;
const MALL_OPERATOR =
  /新光三越|SOGO|遠東百貨|大遠百|遠百|微風(?!台大|中央研究院|三總)|環球購物中心|統一時代|京站|宏匯|徐匯|比漾|CITYLINK|atr[eé]|DREAM PLAZA|誠品(生活|武昌|R79)|明曜|禮客|美麗新|LaLaport|OUTLET|遠企|ATT|秀泰|高島屋|萬年商業大樓/i;
export const MIN_MALL_M2 = 2_000;

function isMall(tags: Tags): boolean {
  if (tags.amenity === 'cinema') return !/^U2|MTV/i.test(tags.name ?? '');
  return (tags.shop === 'mall' || tags.shop === 'department_store') && !NOT_MALL.test(tags.name ?? '');
}

/** 名稱或類型已足以確認是商場，不必看占地面積。 */
export const isKnownMall = (tags: Tags) => tags.amenity === 'cinema' || MALL_OPERATOR.test(tags.name ?? '');

// ---- 對外

/** 顯示名稱；沒有可用名稱時為空字串，由介面改顯示類別名稱。 */
function placeName(tags: Tags, kind: PlaceKind): string {
  const isShop = kind === 'supermarket' || kind === 'convenience';
  const base = tags.name ?? tags['name:zh'] ?? tags.brand ?? (kind === 'gasStation' ? tags.operator : undefined);
  const branch = isShop && base !== undefined && tags.branch !== undefined && !base.includes(tags.branch) ? tags.branch : '';
  return cleanName(`${base ?? ''} ${branch}`);
}

export function classify(tags: Tags): { kind: PlaceKind; name: string } | null {
  if (isGone(tags)) return null;
  const market = nightMarketName(tags);
  if (market !== null) return { kind: 'nightMarket', name: cleanName(market) };
  const kind =
    shopKind(tags) ??
    (tags.amenity === 'fuel' ? 'gasStation' : null) ??
    (tags.power === 'substation' && isSubstation(tags) ? 'substation' : null) ??
    // 輸電鐵塔；電線桿是 power=pole，不列入。
    (tags.power === 'tower' ? 'powerTower' : null) ??
    (isMarket(tags) ? 'market' : null) ??
    (isRecycling(tags) ? 'recycling' : null) ??
    (tags.amenity === 'place_of_worship' && isTemple(tags) ? 'temple' : null) ??
    (tags.amenity !== 'place_of_worship' && isFuneral(tags) ? 'funeral' : null) ??
    crowdKind(tags);
  return kind && { kind, name: placeName(tags, kind) };
}
