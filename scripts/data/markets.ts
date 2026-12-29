/** 補上 OSM 缺少的公有市場，清單與原因見 markets.json。 */
import { distanceM } from '../../src/lib/geo.ts';
import type { NamedPoint } from '../../src/lib/packed.ts';
import type { RawOsmPoint } from './transform.ts';

/** 相距在此以內已有市場時視為同一處。名稱寫法差異太大，不比對名稱。 */
const SAME_PLACE_M = 100;

/** 傳回要加入的市場；OSM 之後補上時自動略過，不會重複。 */
export function missingMarkets(points: readonly RawOsmPoint[], roster: readonly NamedPoint[]): RawOsmPoint[] {
  const known = points.filter((p) => p.kind === 'market');
  return roster
    .filter((market) => !known.some((p) => distanceM(p, market) <= SAME_PLACE_M))
    .map(({ name, lat, lng }) => ({ kind: 'market', name, lat, lng }));
}
