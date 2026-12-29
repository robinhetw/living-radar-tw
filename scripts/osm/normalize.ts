import { distanceM, type LatLng } from '../../src/lib/geo.ts';
import { inExtent } from './extent.ts';
import { areaM2, contains, gridInside, representativePoint, sampleLine, toLatLng, type Coord, type Polygon, type Ring } from './geometry.ts';
import { roadClass, sampleRoads, type Road, type RoadClass } from './roads.ts';
import { classify, isGraveyard, isKnownMall, MIN_MALL_M2, type OsmKind, type PlaceKind, type Tags } from './rules.ts';

/** osmium export -f geojsonseq -u type_id 的一行。 */
export interface Feature {
  /** n<節點>、w<路徑>、a<面>；面的編號是路徑編號 ×2，或關係編號 ×2+1。 */
  id: string;
  properties: Tags;
  geometry:
    | { type: 'Point'; coordinates: Coord }
    | { type: 'LineString'; coordinates: Ring }
    | { type: 'Polygon'; coordinates: Polygon }
    | { type: 'MultiPolygon'; coordinates: readonly Polygon[] };
}

export interface OsmPoint extends LatLng {
  kind: OsmKind;
  name: string;
  /** 同一處設施的多個取樣點共用同一個編號；只有一點的設施沒有這個欄位。編號只在同一份檔案內有效。 */
  place?: number;
  /** 道路等級；只有 mainRoad 有，而且一定有。 */
  road?: RoadClass;
  /**
   * 路段編號；elevatedRoad 與 mainRoad 一定有，其他類別沒有。
   *
   * 同一編號的點在 points 裡必定連續，並依道路行進順序排列，間距不超過 50m，至少兩點，含路段兩端；
   * 依序連線即可還原路段，編號改變就是路段結束。一個 OSM 路徑是一段，相接的兩段端點座標相同。
   * 路段離開資料範圍再回來時會拆成兩個編號，所以不會連出不存在的線。
   * 編號從 1 開始依出現順序遞增，兩類道路共用一套編號，只在同一份檔案內有效。
   */
  line?: number;
}

interface Place {
  kind: PlaceKind;
  name: string;
  /** 代表點：點本身、線的中點，或最大一塊面的內部點。 */
  at: Coord;
  polygons: readonly Polygon[];
  /** 未封閉的線，例如畫成街道的夜市。 */
  lines: readonly Ring[];
  areaM2: number;
}

const MIN_GRAVEYARD_M2 = 1_000;

/** 名稱相容的同類設施在此距離內視為同一處。商店取小值，因為同品牌兩店可能只隔一條街。 */
const SAME_PLACE_M: Record<PlaceKind, number> = {
  supermarket: 30,
  convenience: 30,
  nightMarket: 200,
  temple: 60,
  gasStation: 60,
  substation: 80,
  funeral: 150,
  // 一棟樓常有多家，半徑只取到能併入同一家的點與建物。
  nightlife: 15,
  mall: 60,
  market: 100,
  recycling: 60,
  // 相鄰鐵塔都沒有名稱，半徑只取到能併入重複標註的點。
  powerTower: 5,
};
/** 商場裡可能有多家商店，所以只有非商店類能把範圍內的同類設施都併入。 */
const SHOP_KINDS: ReadonlySet<PlaceKind> = new Set(['supermarket', 'convenience', 'nightlife']);
const isShop = (kind: PlaceKind) => SHOP_KINDS.has(kind);

/**
 * 公墓與夜市常大到數百公尺，只看代表點會讓緊鄰邊緣的住家不被扣分，因此改沿外框與內部取點。
 *
 * 距離誤差（取樣點只會高估，不會低估）：
 * - 範圍外：離外框最近處不超過 SPACING / 2 = 40m；範圍在代表點 50m 內的小型設施維持單點，最多 50m。
 * - 範圍內：不超過 SPACING / √2 + SPACING / 2 ≈ 97m，小於兩類的 fullWithinM（100m），所以一定是最大扣分。
 *   最近的格點可能落在範圍外，或因離外框取樣點不到 SPACING / 2 而省略，兩種情形都是這個上限。
 */
const SAMPLED_KINDS: ReadonlySet<PlaceKind> = new Set(['funeral', 'nightMarket']);
const SINGLE_POINT_EXTENT_M = 50;
const SPACING_M = 80;

/** 比對用名稱：忽略全半形、大小寫、標點、臺／台與「觀光」。 */
const matchKey = (name: string) =>
  name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replaceAll('臺', '台')
    .replace(/[観觀]光/gu, '');

function toPlace(feature: Feature): Place | null {
  const found = classify(feature.properties);
  if (!found) return null;
  const { geometry } = feature;
  const place: Place = { ...found, at: [0, 0], polygons: [], lines: [], areaM2: 0 };
  if (geometry.type === 'Point') place.at = geometry.coordinates;
  else if (geometry.type === 'LineString') {
    place.lines = [geometry.coordinates];
    place.at = sampleLine(geometry.coordinates, Infinity)[0]!;
  } else {
    place.polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    place.at = representativePoint(place.polygons.reduce((a, b) => (areaM2(b) > areaM2(a) ? b : a)));
    place.areaM2 = place.polygons.reduce((sum, polygon) => sum + areaM2(polygon), 0);
  }
  if (isGraveyard(feature.properties)) {
    // 畫成單點的公墓無從得知面積，有名稱才採用。
    const tooSmall = place.polygons.length > 0 ? place.areaM2 < MIN_GRAVEYARD_M2 : found.name === '';
    if (tooSmall) return null;
  }
  if (found.kind === 'mall' && place.areaM2 < MIN_MALL_M2 && !isKnownMall(feature.properties)) return null;
  return place;
}

const isInside = (place: Place, at: Coord) => place.polygons.some((polygon) => contains(polygon, at));

function isSamePlace(kept: Place, other: Place): boolean {
  if (!isShop(kept.kind) && isInside(kept, other.at)) return true;
  if (distanceM(toLatLng(kept.at), toLatLng(other.at)) > SAME_PLACE_M[kept.kind]) return false;
  const [a, b] = [matchKey(kept.name), matchKey(other.name)];
  return a.includes(b) || b.includes(a);
}

/** 同一處常同時畫成點與面，或拆成園區與各棟建物；面積大的優先保留，沒有名稱時沿用被併入者的名稱。 */
export function dedupe(places: readonly Place[]): Place[] {
  const kept = new Map<PlaceKind, { place: Place; merged: Place[] }[]>();
  for (const place of [...places].sort((a, b) => b.areaM2 - a.areaM2)) {
    const same = kept.get(place.kind) ?? [];
    kept.set(place.kind, same);
    const match = same.find((k) => isSamePlace(k.place, place));
    if (!match) same.push({ place: { ...place }, merged: [] });
    else {
      if (match.place.name === '') match.place.name = place.name;
      // 被併入但超出主範圍的部分（例如隔一條路或突出邊界的墓區）仍要算進範圍。
      const nodes = [...place.polygons.flat(), ...place.lines].flat();
      if (nodes.some((node) => !isInside(match.place, node))) match.merged.push(place);
    }
  }
  return [...kept.values()].flat().map(({ place, merged }) => ({
    ...place,
    polygons: [place, ...merged].flatMap((p) => p.polygons),
    lines: [place, ...merged].flatMap((p) => p.lines),
  }));
}

/** 一處設施的取樣點；多塊面、內洞與街道都沿線取點。 */
function samplePlace({ kind, at, polygons, lines }: Place): Coord[] {
  const outline = [...polygons.flat(), ...lines];
  const extent = Math.max(0, ...outline.flat().map((node) => distanceM(toLatLng(at), toLatLng(node))));
  if (!SAMPLED_KINDS.has(kind) || extent <= SINGLE_POINT_EXTENT_M) return [at];
  const edge = outline.flatMap((line) => sampleLine(line, SPACING_M));
  const nearEdge = (node: Coord) => edge.some((e) => distanceM(toLatLng(e), toLatLng(node)) <= SPACING_M / 2);
  return [...edge, ...polygons.flatMap((polygon) => gridInside(polygon, SPACING_M)).filter((node) => !nearEdge(node))];
}

/** 封閉路徑會同時匯出成 w（線）與 a（面）；回傳共同的原始物件編號。 */
function sourceId(id: string): string {
  const number = Number(id.slice(1));
  if (id[0] !== 'a') return id;
  return number % 2 === 0 ? `w${number / 2}` : `r${(number - 1) / 2}`;
}

export async function normalize(features: Iterable<Feature> | AsyncIterable<Feature>): Promise<OsmPoint[]> {
  const roads: Road[] = [];
  const places = new Map<string, Place>();
  for await (const feature of features) {
    const { geometry, properties: tags } = feature;
    // 街道也可能同時是夜市，所以道路仍要往下分類。
    if (roadClass(tags) !== null && geometry.type === 'LineString') roads.push({ tags, line: geometry.coordinates });
    const place = toPlace(feature);
    const id = sourceId(feature.id);
    if (place && (place.polygons.length > 0 || !places.has(id))) places.set(id, place);
  }

  const samples = dedupe([...places.values()])
    .flatMap((place) => samplePlace(place).map((at) => ({ kind: place.kind, name: place.name, ...rounded(at), source: place })))
    .filter(inExtent)
    // 固定順序，資料沒變時輸出就不變。
    .sort((a, b) => compare(a.kind, b.kind) || a.lat - b.lat || a.lng - b.lng || compare(a.name, b.name));
  const sizes = new Map<object, number>();
  for (const { source } of samples) sizes.set(source, (sizes.get(source) ?? 0) + 1);
  const numbers = new Map<object, number>();
  const placePoints = samples.map(({ source, ...point }): OsmPoint => {
    if (sizes.get(source) === 1) return point;
    if (!numbers.has(source)) numbers.set(source, numbers.size + 1);
    return { ...point, place: numbers.get(source)! };
  });

  const lines = sampleRoads(roads)
    .flatMap(({ samples: line, ...road }) => insideRuns(line).map((run) => ({ ...road, run, key: JSON.stringify(run) })))
    .sort(
      (a, b) =>
        compare(a.kind, b.kind) ||
        a.run[0]!.lat - b.run[0]!.lat ||
        a.run[0]!.lng - b.run[0]!.lng ||
        compare(a.name, b.name) ||
        compare(a.road ?? '', b.road ?? '') ||
        compare(a.key, b.key),
    );
  const linePoints = lines.flatMap(({ kind, name, road, run }, i) =>
    run.map((at): OsmPoint => ({ kind, name, ...at, ...(road && { road }), line: i + 1 })),
  );
  return [...placePoints, ...linePoints];
}

const rounded = (at: Coord): LatLng => ({ lat: Number(at[1].toFixed(5)), lng: Number(at[0].toFixed(5)) });

/** 把一條線切成資料範圍內的連續段；去掉四捨五入後重複的相鄰點，並捨棄只剩一點的段（長度不到約 1m，或只碰到範圍邊緣）。 */
function insideRuns(line: readonly Coord[]): LatLng[][] {
  const runs: LatLng[][] = [[]];
  for (const at of line.map(rounded)) {
    const run = runs.at(-1)!;
    const last = run.at(-1);
    if (!inExtent(at)) runs.push([]);
    else if (last?.lat !== at.lat || last.lng !== at.lng) run.push(at);
  }
  return runs.filter((run) => run.length > 1);
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
