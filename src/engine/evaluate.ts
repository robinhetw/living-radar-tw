import Flatbush from 'flatbush';
import { districtByCode } from '../config/districts.ts';
import {
  AIR,
  METERS_PER_DEG_LAT,
  METERS_PER_DEG_LNG,
  RAIL_SEARCH_RADIUS_M,
  SCAN_RADIUS_M,
} from '../config/scoring.ts';
import { distanceM, type LatLng } from '../lib/geo.ts';
import { cellIndex, decodeCell } from '../lib/grid.ts';
import { findRent } from '../lib/rent.ts';
import { scoreInputs } from '../lib/score.ts';
import type { Dataset } from './fakeData.ts';
import {
  AXIS_KINDS,
  KIND_SOURCE,
  type AirDetail,
  type AxisInputs,
  type Evaluation,
  type FacilityAxis,
  type FacilityDetail,
  type Kind,
  type NearbyItem,
  type PointDetail,
  type SourceId,
} from './types.ts';

const ITEMS_PER_KIND = 5;

/** 以名稱去重的類別：公車去返程站牌同名；高架道路是同一條路的多個取樣點。 */
const DEDUPE_BY_NAME = new Set<Kind>(['bus', 'elevatedRoad']);

export type Evaluate = (
  position: LatLng,
  failedSources: readonly SourceId[],
  withDetail: boolean,
) => { evaluation: Evaluation; detail: PointDetail | null };

export function createEvaluator({ facilities, airStations, grid, rents }: Dataset): Evaluate {
  // 索引用公尺座標，neighbors 的距離才會與 distanceM 一致。
  const index = new Flatbush(facilities.length);
  for (const f of facilities) index.add(f.lng * METERS_PER_DEG_LNG, f.lat * METERS_PER_DEG_LAT);
  index.finish();

  function neighbors(p: LatLng, limit: number, radiusM: number, kind?: Kind): NearbyItem[] {
    return index
      .neighbors(
        p.lng * METERS_PER_DEG_LNG,
        p.lat * METERS_PER_DEG_LAT,
        limit,
        radiusM,
        kind && ((i) => facilities[i]!.kind === kind),
      )
      .map((i) => ({ ...facilities[i]!, distanceM: distanceM(p, facilities[i]!) }));
  }

  /** 半徑內的設施依類別分組，每組由近到遠。 */
  function findNearby(p: LatLng): Map<Kind, NearbyItem[]> {
    const groups = new Map<Kind, NearbyItem[]>();
    for (const item of neighbors(p, Infinity, RAIL_SEARCH_RADIUS_M)) {
      if (item.kind !== 'rail' && item.distanceM > SCAN_RADIUS_M) continue;
      const group = groups.get(item.kind);
      if (!group) groups.set(item.kind, [item]);
      else if (!DEDUPE_BY_NAME.has(item.kind) || !group.some((g) => g.name === item.name)) {
        group.push(item);
      }
    }
    return groups;
  }

  return (position, failedSources, withDetail) => {
    const cell = cellIndex(position);
    const { district: code, liquefaction, flood } = decodeCell(cell === null ? 0 : grid[cell]!);
    const district = districtByCode(code);
    if (district === null) return { evaluation: { status: 'outside' }, detail: null };

    const failed = new Set(failedSources);
    const nearby = findNearby(position);
    const isMissing = (kind: Kind) => failed.has(KIND_SOURCE[kind]);
    const count = (kind: Kind) => (isMissing(kind) ? null : (nearby.get(kind)?.length ?? 0));
    const nearestM = (kind: Kind) =>
      isMissing(kind) ? null : (nearby.get(kind)?.[0]?.distanceM ?? Infinity);

    const station = failed.has('air')
      ? undefined
      : neighbors(position, 1, Infinity, 'airStation')[0];
    const reading = (station && airStations.get(station.id)) ?? null;
    const hazard = failed.has('hazard') ? null : { liquefaction, flood };

    const inputs: AxisInputs = {
      transit: {
        railM: nearestM('rail'),
        busStops: count('bus'),
        youbikeStations: count('youbike'),
      },
      shopping: {
        supermarkets: count('supermarket'),
        convenienceStores: count('convenience'),
      },
      air: station && reading ? { ...reading, stationM: station.distanceM } : null,
      quiet: {
        elevatedRoadM: nearestM('elevatedRoad'),
        nightMarketM: nearestM('nightMarket'),
        temples: count('temple'),
      },
      nuisance: {
        incinerator: nearestM('incinerator'),
        funeral: nearestM('funeral'),
        substation: nearestM('substation'),
        gasStation: nearestM('gasStation'),
      },
      disaster: hazard,
    };
    const scores = scoreInputs(inputs);
    const evaluation: Evaluation = { status: 'ok', scores, inputs };
    if (!withDetail) return { evaluation, detail: null };

    function facilityDetail(axis: FacilityAxis): FacilityDetail {
      const kinds: readonly Kind[] = AXIS_KINDS[axis];
      if (kinds.some(isMissing)) return { status: 'missing' };
      if (!kinds.some((kind) => nearby.has(kind))) return { status: 'empty' };
      return {
        status: 'ok',
        groups: kinds.map((kind) => {
          const items = nearby.get(kind) ?? [];
          return { kind, total: items.length, items: items.slice(0, ITEMS_PER_KIND) };
        }),
      };
    }

    const air: AirDetail =
      scores.air === null || !station || !reading
        ? { status: 'missing' }
        : {
            status: 'ok',
            station,
            ...reading,
            far: station.distanceM > AIR.farStationM,
            stale: reading.ageHours > AIR.staleAfterHours,
          };

    return {
      evaluation,
      detail: {
        transit: facilityDetail('transit'),
        shopping: facilityDetail('shopping'),
        quiet: facilityDetail('quiet'),
        nuisance: facilityDetail('nuisance'),
        air,
        disaster: hazard ? { status: 'ok', ...hazard } : { status: 'missing' },
        district,
        rent: findRent(rents, district),
      },
    };
  };
}
