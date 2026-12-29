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
import { scoreInputs } from '../lib/score.ts';
import type { Dataset } from './load.ts';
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

/** 以名稱去重的類別：公車去返程站牌同名；共構車站的各系統同名；高架道路是同一條路的多個取樣點。 */
const DEDUPE_BY_NAME = new Set<Kind>(['bus', 'rail', 'elevatedRoad']);

export type Evaluate = (
  position: LatLng,
  failedSources: readonly SourceId[],
  withDetail: boolean,
) => { evaluation: Evaluation; detail: PointDetail | null };

export function createEvaluator(dataset: Dataset): Evaluate {
  const { facilities, airStations, grid, rents } = dataset;
  // 索引用公尺座標，neighbors 的距離才會與 distanceM 一致。
  /** 索引內的每一點；大型設施有多個取樣點，都指向同一筆設施。 */
  const samples = facilities.flatMap((facility) =>
    (facility.samples ?? [facility]).map(({ lat, lng }) => ({ facility, lat, lng })),
  );
  // Flatbush 不接受 0 筆，所有點位檔案都失敗時不建立索引。
  const index = samples.length > 0 ? new Flatbush(samples.length) : null;
  for (const s of samples) index?.add(s.lng * METERS_PER_DEG_LNG, s.lat * METERS_PER_DEG_LAT);
  index?.finish();
  const stations = facilities.filter((f) => airStations.has(f.id));

  /** 半徑內的設施，由近到遠；同一設施只取最近的取樣點。 */
  function neighbors(p: LatLng, radiusM: number): NearbyItem[] {
    const found =
      index?.neighbors(p.lng * METERS_PER_DEG_LNG, p.lat * METERS_PER_DEG_LAT, Infinity, radiusM) ?? [];
    const nearest = new Map<number, NearbyItem>();
    for (const i of found) {
      const { facility } = samples[i]!;
      if (!nearest.has(facility.id)) {
        nearest.set(facility.id, { ...facility, distanceM: distanceM(p, samples[i]!) });
      }
    }
    return [...nearest.values()];
  }

  function nearestStation(p: LatLng): NearbyItem | undefined {
    return stations.map((s) => ({ ...s, distanceM: distanceM(p, s) })).sort((a, b) => a.distanceM - b.distanceM)[0];
  }

  /** 半徑內的設施依類別分組，每組由近到遠。 */
  function findNearby(p: LatLng): Map<Kind, NearbyItem[]> {
    const groups = new Map<Kind, NearbyItem[]>();
    for (const item of neighbors(p, RAIL_SEARCH_RADIUS_M)) {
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

    const failed = new Set([...dataset.failedSources, ...failedSources]);
    const nearby = findNearby(position);
    const isMissing = (kind: Kind) => failed.has(KIND_SOURCE[kind]);
    const count = (kind: Kind) => (isMissing(kind) ? null : (nearby.get(kind)?.length ?? 0));
    const nearestM = (kind: Kind) =>
      isMissing(kind) ? null : (nearby.get(kind)?.[0]?.distanceM ?? Infinity);

    const station = failed.has('air') ? undefined : nearestStation(position);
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
        rent: rents?.[code - 1] ?? null,
      },
    };
  };
}
