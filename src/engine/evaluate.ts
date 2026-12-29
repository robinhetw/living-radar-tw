import Flatbush from 'flatbush';
import { AXES } from '../config/axes.ts';
import { districtByCode, type District } from '../config/districts.ts';
import { ROAD_NAMES } from '../config/labels.ts';
import {
  AIR,
  KIND_RADIUS_M,
  METERS_PER_DEG_LAT,
  METERS_PER_DEG_LNG,
  QUIET,
  RAIL_SEARCH_RADIUS_M,
  SCAN_RADIUS_M,
} from '../config/scoring.ts';
import { distanceM, nearestOnLine, type LatLng } from '../lib/geo.ts';
import { cellIndex, decodeCell } from '../lib/grid.ts';
import { rankOf } from '../lib/rank.ts';
import { quietPenalties, scoreInputs, weightedPm25 } from '../lib/score.ts';
import type { Dataset } from './load.ts';
import {
  AXIS_KINDS,
  KIND_SOURCE,
  type AirDetail,
  type AirStation,
  type AxisInputs,
  type Evaluation,
  type FacilityAxis,
  type FacilityDetail,
  type Kind,
  type NearbyItem,
  type PointDetail,
  type Ranks,
  type RoadClass,
  type SourceId,
} from './types.ts';

const ITEMS_PER_KIND = 5;

/** 以名稱去重的類別：公車去返程站牌同名；共構車站的各系統同名。 */
const DEDUPE_BY_NAME = new Set<Kind>(['bus', 'rail']);

const ROAD_CLASSES = Object.keys(QUIET.roads) as RoadClass[];
const ROAD_REACH_M = Math.max(...ROAD_CLASSES.map((road) => QUIET.roads[road].zeroAtM));

export type Evaluate = (
  position: LatLng,
  failedSources: readonly SourceId[],
  withDetail: boolean,
) => { evaluation: Evaluation; detail: PointDetail | null };

/** 位置所在 100m 方格的行政區；不在雙北為 null。 */
export function districtAt(grid: Uint16Array, position: LatLng): District | null {
  const cell = cellIndex(position);
  return districtByCode(decodeCell(cell === null ? 0 : grid[cell]!).district);
}

export function createEvaluator(dataset: Dataset): Evaluate {
  const { facilities, roads, airStations, grid, rents, ranking } = dataset;
  // 索引用公尺座標，neighbors 的距離才會與 distanceM 一致。
  /** 索引內的每一點；大型設施有多個取樣點，都指向同一筆設施。 */
  const samples = facilities.flatMap((facility) =>
    (facility.samples ?? [facility]).map(({ lat, lng }) => ({ facility, lat, lng })),
  );
  // Flatbush 不接受 0 筆，所有點位檔案都失敗時不建立索引。
  const index = samples.length > 0 ? new Flatbush(samples.length) : null;
  for (const s of samples) index?.add(s.lng * METERS_PER_DEG_LNG, s.lat * METERS_PER_DEG_LAT);
  index?.finish();
  /** 道路的每一段，以外框建立索引。 */
  const segments = roads.flatMap(({ road, line }) =>
    line.slice(1).map((to, i) => ({ road, ends: [line[i]!, to] })),
  );
  const roadIndex = segments.length > 0 ? new Flatbush(segments.length) : null;
  for (const { ends } of segments) {
    const x = ends.map((p) => p.lng * METERS_PER_DEG_LNG);
    const y = ends.map((p) => p.lat * METERS_PER_DEG_LAT);
    roadIndex?.add(Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y));
  }
  roadIndex?.finish();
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

  /** 各等級最近、而且在影響範圍內的道路；位置是道路上離 p 最近的一點。 */
  function nearestRoads(p: LatLng): Map<RoadClass, NearbyItem> {
    const x = p.lng * METERS_PER_DEG_LNG;
    const y = p.lat * METERS_PER_DEG_LAT;
    const nearest = new Map<RoadClass, NearbyItem>();
    const found =
      roadIndex?.search(x - ROAD_REACH_M, y - ROAD_REACH_M, x + ROAD_REACH_M, y + ROAD_REACH_M) ?? [];
    for (const i of found) {
      const { road, ends } = segments[i]!;
      const at = nearestOnLine(p, ends);
      if (at.distanceM >= (nearest.get(road)?.distanceM ?? QUIET.roads[road].zeroAtM)) continue;
      // 道路不是設施，沒有編號；用負數避免與設施重複。
      nearest.set(road, { id: -1 - ROAD_CLASSES.indexOf(road), kind: 'mainRoad', name: ROAD_NAMES[road], ...at });
    }
    return nearest;
  }

  /** 所有測站，由近到遠。 */
  function stationsFrom(p: LatLng): (NearbyItem & { reading: AirStation })[] {
    return stations
      .map((s) => ({ ...s, distanceM: distanceM(p, s), reading: airStations.get(s.id)! }))
      .sort((a, b) => a.distanceM - b.distanceM);
  }

  /** 半徑內的設施依類別分組，每組由近到遠。 */
  function findNearby(p: LatLng): Map<Kind, NearbyItem[]> {
    const groups = new Map<Kind, NearbyItem[]>();
    for (const item of neighbors(p, RAIL_SEARCH_RADIUS_M)) {
      if (item.distanceM > (KIND_RADIUS_M[item.kind] ?? SCAN_RADIUS_M)) continue;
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
    const { district: code, ...levels } = decodeCell(cell === null ? 0 : grid[cell]!);
    const district = districtByCode(code);
    if (district === null) return { evaluation: { status: 'outside' }, detail: null };

    const failed = new Set([...dataset.failedSources, ...failedSources]);
    const nearby = findNearby(position);
    const nearbyRoads = nearestRoads(position);
    const isMissing = (kind: Kind) => failed.has(KIND_SOURCE[kind]);
    const count = (kind: Kind) => (isMissing(kind) ? null : (nearby.get(kind)?.length ?? 0));
    const nearestM = (kind: Kind) =>
      isMissing(kind) ? null : (nearby.get(kind)?.[0]?.distanceM ?? Infinity);

    const nearStations = failed.has('air') ? [] : stationsFrom(position);
    const pm25 = weightedPm25(nearStations.map((s) => ({ distanceM: s.distanceM, pm25: s.reading.pm25.avg12 })));
    const hazard = failed.has('hazard') ? null : levels;

    const inputs: AxisInputs = {
      transit: {
        railM: nearestM('rail'),
        busStops: count('bus'),
        youbikeStations: count('youbike'),
      },
      shopping: {
        supermarkets: count('supermarket'),
        convenienceStores: count('convenience'),
        marketM: nearestM('market'),
        nightMarketM: nearestM('nightMarket'),
      },
      air: pm25 === null ? null : { pm25, stationM: nearStations[0]!.distanceM },
      quiet: {
        roads: isMissing('mainRoad')
          ? null
          : (Object.fromEntries(
              ROAD_CLASSES.map((road) => [road, nearbyRoads.get(road)?.distanceM ?? Infinity]),
            ) as Record<RoadClass, number>),
        nightMarketM: nearestM('nightMarket'),
        venues: count('venue'),
        templeM: nearestM('temple'),
      },
      nuisance: {
        incinerator: nearestM('incinerator'),
        landfill: nearestM('landfill'),
        funeral: nearestM('funeral'),
        substation: nearestM('substation'),
        gasStation: nearestM('gasStation'),
        powerTower: nearestM('powerTower'),
        recycling: nearestM('recycling'),
      },
      disaster: hazard,
    };
    const scores = scoreInputs(inputs);
    const ranks = Object.fromEntries(
      AXES.map(({ id }) => [id, rankOf(ranking?.[id] ?? [], scores[id])]),
    ) as Ranks;
    const evaluation: Evaluation = { status: 'ok', scores, ranks, inputs };
    if (!withDetail) return { evaluation, detail: null };

    const quiet = quietPenalties(inputs.quiet);
    // 只有扣分最多的一條道路計入，因此明細也只列這一條。
    const countedRoad = quiet?.road && nearbyRoads.get(quiet.road);
    if (countedRoad) nearby.set('mainRoad', [countedRoad]);

    function facilityDetail(axis: FacilityAxis): FacilityDetail {
      const kinds: readonly Kind[] = AXIS_KINDS[axis];
      if (kinds.some(isMissing)) return { status: 'missing' };
      if (!kinds.some((kind) => nearby.has(kind))) return { status: 'empty' };
      return {
        status: 'ok',
        groups: kinds.map((kind) => {
          const items = nearby.get(kind) ?? [];
          return {
            kind,
            total: items.length,
            items: items.slice(0, ITEMS_PER_KIND),
            ...(axis === 'quiet' && { penalty: quiet?.[kind as keyof typeof quiet & Kind] }),
          };
        }),
      };
    }

    function airDetail(): AirDetail {
      const [nearest] = nearStations;
      if (!nearest) return { status: 'missing' };
      const { reading, ...station } = nearest;
      const averages = nearStations.map((s) => s.reading.pm25.avg12);
      const withAqi = nearStations.find((s) => s.reading.current && s.reading.current.ageHours <= AIR.expireAfterHours);
      return {
        status: 'ok',
        station,
        pm25: reading.pm25,
        far: station.distanceM > AIR.farStationM,
        range: [Math.min(...averages), Math.max(...averages)],
        current: withAqi
          ? {
              stationName: withAqi.name,
              ...withAqi.reading.current!,
              stale: withAqi.reading.current!.ageHours > AIR.staleAfterHours,
            }
          : null,
      };
    }

    return {
      evaluation,
      detail: {
        transit: facilityDetail('transit'),
        shopping: facilityDetail('shopping'),
        quiet: facilityDetail('quiet'),
        nuisance: facilityDetail('nuisance'),
        air: airDetail(),
        disaster: hazard ? { status: 'ok', ...hazard } : { status: 'missing' },
        district,
        rent: rents?.[code - 1] ?? null,
      },
    };
  };
}
