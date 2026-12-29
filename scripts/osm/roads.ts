import { lengthM, sampleWithEnds, type Coord, type Ring } from './geometry.ts';
import { cleanName, type Tags } from './rules.ts';

export const ROAD_CLASSES = ['motorway', 'trunk', 'primary', 'secondary'] as const;
export type RoadClass = (typeof ROAD_CLASSES)[number];

/** 道路等級；匝道（_link）併入主線的等級。不是主要道路時回傳 null。 */
export function roadClass(tags: Tags): RoadClass | null {
  const name = (tags.highway ?? '').replace(/_link$/, '');
  return ROAD_CLASSES.find((c) => c === name) ?? null;
}

/**
 * 高架道路規則
 *
 * - 國道（motorway）與快速道路（trunk）：bridge 不是 no，或 layer > 0（部分高架段漏標 bridge）。
 * - 省市道（primary、secondary）：必須有 bridge；只有 layer 的多為平面道路。
 * - 不含隧道。捷運高架是 railway，不是 highway，因此不會混入；人行天橋與巷弄橋也不在上述等級內。
 * - 相連的高架路段合計長度達門檻才採用，用來排除跨小溪、跨巷道的短橋。省市道門檻較高：
 *   300m 以上的橋（忠孝橋、華翠大橋等）通常有深入市區的高架引道。
 * - 弱點：長的跨河橋整段計入，但河面上沒有住家，影響只在兩端；路堤式快速道路算平面道路；
 *   車流量、隔音牆與高度都不考慮。
 *
 * 平面主要道路（mainRoad）規則
 *
 * - 上述四個等級中，不是隧道、也沒有算進高架道路的路段；未達高架門檻的短橋算在這裡。
 *   每一路段恰好屬於其中一類，不會重複扣分。
 * - 刻意不收 tertiary，包括它的橋（約 64 公里，例如萬板大橋、永福橋）：約半數 tertiary 在山區與郊區，
 *   車流少。代價是只標 tertiary 的市區幹道會漏掉，這在新北較常見；但便利商店離 secondary 以上道路
 *   50m 內的比例，台北市 29%、新北市 27%，沒有明顯偏向。
 * - 弱點：等級反映路網功能，不是車流量。lanes 標註率在各區從 0% 到 100%，不能用來估計路寬。
 *   分隔島兩側畫成兩條線，所以計分應看最近距離，不應看點數。
 */
const isExpressway = (tags: Tags) => ['motorway', 'trunk'].includes(roadClass(tags) ?? '');
const MIN_LENGTH_M = { expressway: 100, arterial: 300 };
export const SAMPLE_SPACING_M = 50;

const isTunnel = (tags: Tags) => tags.tunnel !== undefined && tags.tunnel !== 'no';

export function isElevated(tags: Tags): boolean {
  const road = roadClass(tags);
  if (road === null || isTunnel(tags)) return false;
  if (tags.bridge !== undefined && tags.bridge !== 'no') return true;
  return isExpressway(tags) && Number(tags.layer) > 0;
}

export interface Road {
  tags: Tags;
  line: Ring;
}

/** 高架路段中，相連總長達門檻的部分。共用任一節點的路段視為相連。 */
function longElevated(roads: readonly Road[]): Set<Road> {
  const parent = roads.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  const ownerOfNode = new Map<string, number>();
  roads.forEach(({ line }, i) => {
    for (const node of line) {
      const owner = ownerOfNode.get(node.join());
      if (owner === undefined) ownerOfNode.set(node.join(), i);
      else parent[find(i)] = find(owner);
    }
  });

  const total = new Map<number, number>();
  roads.forEach(({ line }, i) => total.set(find(i), (total.get(find(i)) ?? 0) + lengthM(line)));

  return new Set(
    roads.filter(({ tags }, i) => {
      const min = isExpressway(tags) ? MIN_LENGTH_M.expressway : MIN_LENGTH_M.arterial;
      return total.get(find(i))! >= min;
    }),
  );
}

export interface RoadLine {
  kind: 'elevatedRoad' | 'mainRoad';
  name: string;
  /** 只有 mainRoad 有。 */
  road?: RoadClass;
  /** 依行進順序，含首尾兩端，相鄰間距不超過 SAMPLE_SPACING_M；相接路段的端點座標相同。 */
  samples: Coord[];
}

/** 每個 OSM 路段一條線；不是主要道路的路段與隧道不產生線。 */
export function sampleRoads(roads: readonly Road[]): RoadLine[] {
  const elevated = longElevated(roads.filter(({ tags }) => isElevated(tags)));
  return roads.flatMap((segment): RoadLine[] => {
    const { tags, line } = segment;
    const road = roadClass(tags);
    if (road === null || isTunnel(tags)) return [];
    const base = { name: cleanName(tags.name ?? tags['bridge:name']), samples: sampleWithEnds(line, SAMPLE_SPACING_M) };
    return [elevated.has(segment) ? { kind: 'elevatedRoad', ...base } : { kind: 'mainRoad', road, ...base }];
  });
}
