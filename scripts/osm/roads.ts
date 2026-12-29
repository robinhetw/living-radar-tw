import { lengthM, sampleLine, type Coord, type Ring } from './geometry.ts';
import { cleanName, type Tags } from './rules.ts';

/**
 * 高架道路規則
 *
 * - 國道（motorway）與快速道路（trunk）：bridge 不是 no，或 layer > 0（部分高架段漏標 bridge）。
 * - 省市道（primary、secondary）：必須有 bridge；只有 layer 的多為平面道路。
 * - 不含隧道。捷運高架是 railway，不是 highway，因此不會混入；人行天橋與巷弄橋也不在上述等級內。
 * - 相連的高架路段合計長度達門檻才採用，用來排除跨小溪、跨巷道的短橋。省市道門檻較高：
 *   300m 以上的橋（忠孝橋、華翠大橋等）通常有深入市區的高架引道。
 * - 弱點：長的跨河橋整段計入，但河面上沒有住家，影響只在兩端；tertiary 高架與路堤式快速道路不計；
 *   車流量、隔音牆與高度都不考慮。
 */
const EXPRESSWAY = /^(motorway|trunk)(_link)?$/;
const ARTERIAL = /^(primary|secondary)(_link)?$/;
const MIN_LENGTH_M = { expressway: 100, arterial: 300 };
export const SAMPLE_SPACING_M = 50;

export const isMajorRoad = (tags: Tags) => EXPRESSWAY.test(tags.highway ?? '') || ARTERIAL.test(tags.highway ?? '');

export function isElevated(tags: Tags): boolean {
  if (!isMajorRoad(tags) || (tags.tunnel !== undefined && tags.tunnel !== 'no')) return false;
  if (tags.bridge !== undefined && tags.bridge !== 'no') return true;
  return EXPRESSWAY.test(tags.highway ?? '') && Number(tags.layer) > 0;
}

export interface Road {
  tags: Tags;
  line: Ring;
}

/** 輸入須為 isElevated 的路段；回傳取樣點。共用任一節點的路段視為相連。 */
export function sampleElevatedRoads(roads: readonly Road[]): { name: string; at: Coord }[] {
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

  return roads.flatMap(({ tags, line }, i) => {
    const min = EXPRESSWAY.test(tags.highway ?? '') ? MIN_LENGTH_M.expressway : MIN_LENGTH_M.arterial;
    if (total.get(find(i))! < min) return [];
    const name = cleanName(tags.name ?? tags['bridge:name']);
    return sampleLine(line, SAMPLE_SPACING_M).map((at) => ({ name, at }));
  });
}
