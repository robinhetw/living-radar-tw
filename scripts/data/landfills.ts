/** 人工核對的垃圾場，清單與取捨見 landfills.json。 */
import { gridInside, sampleLine, toLatLng, type Coord } from '../osm/geometry.ts';
import type { RawOsmPoint } from './transform.ts';

export interface Landfill {
  osmId: string;
  name: string;
  /** 封閉的外框，首尾同一點。 */
  outline: Coord[];
}

/** 與公墓相同，沿外框與內部取點，緊鄰場區邊緣的地點才會被扣分。 */
const SPACING_M = 80;

/** firstPlace：第一處使用的編號，不可與其他設施重複。 */
export function landfillPoints(sites: readonly Landfill[], firstPlace: number): RawOsmPoint[] {
  return sites.flatMap(({ name, outline }, i) =>
    [...sampleLine(outline, SPACING_M), ...gridInside([outline], SPACING_M)].map((at) => ({
      kind: 'landfill',
      name,
      ...toLatLng(at),
      place: firstPlace + i,
    })),
  );
}
