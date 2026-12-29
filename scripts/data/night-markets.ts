/** 補上 osm.json 無法匯出的夜市，清單與原因見 night-markets.json。 */
import { distanceM } from '../../src/lib/geo.ts';
import { normalizeTai } from '../../src/lib/rent.ts';
import { sampleLine, toLatLng, type Coord } from '../osm/geometry.ts';
import type { RawOsmPoint } from './transform.ts';

export interface NightMarket {
  osmId: string;
  name: string;
  lines: { coordinates: Coord[] }[];
}

/** 與 scripts/osm 的取樣間距相同：沿線任何位置離最近取樣點不超過一半。 */
const SPACING_M = 80;
/** 同名且相距在此以內視為同一處。 */
const SAME_PLACE_M = 500;

const matchKey = (name: string) => normalizeTai(name.normalize('NFKC')).replace(/[\s()]|觀光/g, '');

/** 傳回要加入的取樣點；points 已有同名夜市時略過，避免重複計算。 */
export function supplementNightMarkets(
  points: readonly RawOsmPoint[],
  markets: readonly NightMarket[],
  log: (message: string) => void = console.log,
): RawOsmPoint[] {
  let place = points.reduce((max, p) => Math.max(max, p.place ?? 0), 0);
  return markets.flatMap(({ osmId, name, lines }) => {
    const samples = lines.flatMap(({ coordinates }) => sampleLine(coordinates, SPACING_M)).map(toLatLng);
    const exists = points.some(
      (p) =>
        p.kind === 'nightMarket' &&
        matchKey(p.name) === matchKey(name) &&
        samples.some((sample) => distanceM(sample, p) <= SAME_PLACE_M),
    );
    if (exists) {
      log(`略過補充的「${name}」（${osmId}）：osm.json 已有同名夜市，可從 night-markets.json 移除`);
      return [];
    }
    log(`補充「${name}」（${osmId}），${samples.length} 個取樣點`);
    place += 1;
    return samples.map((sample) => ({ kind: 'nightMarket', name, ...sample, place }));
  });
}
