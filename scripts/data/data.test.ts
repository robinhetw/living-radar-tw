import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DISTRICTS } from '../../src/config/districts.ts';
import { isMislabelled } from '../../src/config/places.ts';
import { groupPlaces } from '../../src/engine/load.ts';
import { distanceM, nearestOnLine, offsetM, type LatLng } from '../../src/lib/geo.ts';
import { cellCenter, GRID_COLS, GRID_ROWS } from '../../src/lib/grid.ts';
import { unpackCells, unpackLines, unpackPoints } from '../../src/lib/packed.ts';
import { clipToSearchArea } from './clip.ts';
import { buildGrid, districtCode, floodLevel, liquefactionLevel, rasterize, SLOPE_SOURCES, type Feature } from './grid.ts';
import { readFileSync } from 'node:fs';
import { missingMarkets } from './markets.ts';
import { landfillPoints, type Landfill } from './landfills.ts';
import { atLeast } from './limits.ts';
import { supplementNightMarkets, type NightMarket } from './night-markets.ts';
import { packCells, packLines, packPoints } from './pack.ts';
import type { Geometry, Ring } from './raster.ts';
import { buildRoads, type RawRoadPoint } from './roads.ts';
import {
  buildRents,
  cleanName,
  cleanYouBikeName,
  mergeStations,
  osmPoints,
  type RawOsmPoint,
  type RawRent,
} from './transform.ts';

// ---------------------------------------------------------------- 名稱與編碼

test('names lose control characters and are cut to 40 characters', () => {
  assert.equal(cleanName(' 甲\u0000\u200b乙\n丙 '), '甲 乙 丙');
  assert.equal([...cleanName('𠮷'.repeat(50))].length, 40);
  assert.equal(cleanYouBikeName('YouBike2.0_捷運科技大樓站'), '捷運科技大樓站');
  assert.equal(cleanYouBikeName('YouBike2.0E_甲'), '甲');
});

test('points survive packing within the stated error, in a deterministic form', () => {
  const points = Array.from({ length: 300 }, (_, i) => ({
    name: ['甲', '乙', `丙${i}`, ''][i % 4]!,
    lat: 24.68 + ((i * 7919) % 6007) / 10_000,
    lng: 121.29 + ((i * 104_729) % 7001) / 10_000,
  }));
  const packed = packPoints(points);
  assert.deepEqual(packPoints([...points].reverse()), packed);
  const unpacked = unpackPoints(packed);
  assert.equal(unpacked.length, points.length);
  for (const p of points) {
    assert.ok(unpacked.some((u) => u.name === p.name && distanceM(u, p) < 3.8));
  }
  assert.deepEqual(unpackPoints(packPoints([])), []);
});

test('names with more characters than single symbols survive packing', () => {
  const points = Array.from({ length: 2000 }, (_, i) => ({
    name: `${String.fromCodePoint(0x4e00 + i)}"\\\t${i}𠮷`,
    lat: 25,
    lng: 121.3 + i / 10_000,
  }));
  assert.deepEqual(unpackPoints(packPoints(points)).map((p) => p.name).sort(), points.map((p) => p.name).sort());
});

test('damaged data is rejected instead of being half read', () => {
  const packed = packPoints([{ name: '甲', lat: 25, lng: 121.5 }]);
  assert.throws(() => unpackPoints({ ...packed, lat: '' }));
  assert.throws(() => unpackPoints({ ...packed, lat: '!' }));
  assert.throws(() => unpackPoints({ ...packed, name: 'C' }));
  assert.throws(() => unpackPoints({ ...packed, names: { chars: '', codes: '!' } }));
  assert.throws(() => unpackPoints({ ...packed, names: { chars: '甲', codes: '~' } }));
  assert.throws(() => unpackCells('*', 1, 1));
  assert.throws(() => unpackCells('3*1', 3, 3));
  assert.throws(() => unpackCells('2', 3, 3));
  assert.throws(() => unpackCells('4', 3, 3));
});

test('grid cells survive packing', () => {
  const cells = Uint8Array.from({ length: 5000 }, (_, i) => (i < 2000 ? 0 : (i * i) % 42));
  assert.deepEqual(unpackCells(packCells(cells, 100), cells.length, 100), cells);
});

// ---------------------------------------------------------------- 車站

test('systems at one station share a name but keep their own positions', () => {
  const at = { lat: 25.0143, lng: 121.4637 };
  const merged = mergeStations([
    { name: '板橋', type: 'metro_trtc', ...at },
    { name: '板橋', type: 'tra', ...offsetM(at, 110, 0) },
    { name: '新埔', type: 'metro_trtc', ...offsetM(at, 200, 0) },
    { name: '頂埔', type: 'metro_trtc', ...at },
    { name: '頂埔', type: 'tra', ...offsetM(at, 40_000, 0) },
  ]);
  assert.deepEqual(merged.map((s) => s.name), [
    '板橋站（北捷、台鐵）',
    '板橋站（北捷、台鐵）',
    '新埔站（北捷）',
    '頂埔站（北捷）',
    '頂埔站（台鐵）',
  ]);
  assert.notEqual(merged[0]!.lng, merged[1]!.lng);
});

test('臺北, 台北 and 台北車站 are the same station', () => {
  const at = { lat: 25.0478, lng: 121.517 };
  const merged = mergeStations([
    { name: '臺北', type: 'tra', ...at },
    { name: '台北車站', type: 'metro_tymc', ...offsetM(at, -410, 0) },
    { name: '台北', type: 'thsr', ...at },
  ]);
  assert.deepEqual([...new Set(merged.map((s) => s.name))], ['台北車站（機捷、高鐵、台鐵）']);
});

// ---------------------------------------------------------------- OSM 的多點設施

test('samples of one place become one facility; places and single points stay apart', () => {
  const at = { lat: 25, lng: 121.5 };
  const raw: RawOsmPoint[] = [
    { kind: 'funeral', name: '第一公墓', place: 7, ...offsetM(at, -200, 0) },
    { kind: 'funeral', name: '第一公墓', place: 7, ...at },
    { kind: 'funeral', name: '第一公墓', place: 7, ...offsetM(at, 200, 0) },
    // 同名但不同處，以及沒有名稱的。
    { kind: 'funeral', name: '第一公墓', place: 9, ...offsetM(at, 5000, 0) },
    { kind: 'funeral', name: '', place: 12, ...offsetM(at, 9000, 0) },
    { kind: 'funeral', name: '殯儀館', ...offsetM(at, 100, 0) },
    // 其他類別的相同編號不相關。
    { kind: 'nightMarket', name: '夜市', place: 7, ...at },
  ];
  const packed = packPoints(osmPoints(raw, 'funeral'));
  assert.equal(new Set(unpackPoints(packed).map((p) => p.name)).size, 4, 'each place stores its name once');
  const places = groupPlaces(unpackPoints(packed));
  assert.deepEqual(
    places.map((p) => [p.name, p.samples?.length ?? 1]).sort(),
    [['', 1], ['殯儀館', 1], ['第一公墓', 1], ['第一公墓', 3]],
  );
  const large = places.find((p) => p.samples?.length === 3)!;
  assert.ok(distanceM(large, at) < 4, 'the marker sits on the middle sample');
  assert.equal(groupPlaces(unpackPoints(packPoints(osmPoints(raw, 'nightMarket')))).length, 1);
});

test('shops and stalls whose name contradicts the OSM tag are recognised', () => {
  const wrong = (kind: string, names: string[]) => names.filter((name) => isMislabelled(kind, name));
  const nonFood = ['特力屋', 'IKEA 新莊店', '九宏五金行', '小人物五金', '全國電子', '屈臣氏 南雅店', '萬家福 內湖店'];
  assert.deepEqual(wrong('supermarket', nonFood), nonFood);
  assert.deepEqual(wrong('supermarket', ['全聯福利中心', '大龍食品五金大賣場', '家樂福超市', '里仁', "Mia C'bon", '']), []);
  const stalls = ['最佳拍檔滷味', '阿姨水果攤', '現烤蛋糕', '吉祥洋酒'];
  assert.deepEqual(wrong('nightlife', stalls), stalls);
  assert.deepEqual(wrong('nightlife', ['參號五金行', '七大狼BAR', '精釀吧', '']), []);
  assert.equal(isMislabelled('convenience', '水果'), false);
});

test('nightlife and malls become one kind', () => {
  const at = { lat: 25, lng: 121.5 };
  const raw = ['nightlife', 'mall', 'temple'].map((kind) => ({ kind, name: kind, ...at }));
  assert.deepEqual(osmPoints(raw, 'venue').map((p) => p.name), ['nightlife', 'mall']);
});

// ---------------------------------------------------------------- 道路

const ORIGIN = { lat: 25, lng: 121.5 };
/** 由 [東, 北] 公尺的轉折點連成的路段，每 50m 取樣一點。 */
function road(line: number, kind: RawRoadPoint['road'] | 'elevated', ...corners: [number, number][]): RawRoadPoint[] {
  const base = kind === 'elevated' ? { kind: 'elevatedRoad' as const } : { kind: 'mainRoad' as const, road: kind };
  const at = ([east, north]: [number, number]) => ({ ...base, line, ...offsetM(ORIGIN, east, north) });
  return corners.flatMap((to, i) => {
    if (i === 0) return [at(to)];
    const from = corners[i - 1]!;
    const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 50);
    return Array.from({ length: steps }, (_, s) =>
      at([0, 1].map((k) => from[k]! + ((to[k]! - from[k]!) * (s + 1)) / steps) as [number, number]),
    );
  });
}
const keepAll = (points: readonly LatLng[]) => [...points];

test('touching stretches join, and the second carriageway is dropped', () => {
  const roads = buildRoads(
    [
      ...road(1, 'primary', [0, 0], [500, 0]),
      ...road(2, 'primary', [1500, 0], [500, 0]),
      // 對向車道，之後分岔往北。
      ...road(3, 'primary', [0, 15], [600, 15], [600, 400]),
      ...road(4, 'motorway', [0, 0], [300, 0]),
      ...road(5, 'elevated', [300, 0], [600, 0]),
    ],
    keepAll,
  );
  assert.equal(roads.primary.length, 2);
  const [main, branch] = roads.primary.sort((a, b) => a[0]!.lat - b[0]!.lat);
  assert.equal(main!.length, 2, 'a straight road needs only its two ends');
  assert.ok(Math.abs(distanceM(main![0]!, main![1]!) - 1500) < 0.1);
  assert.ok(branch!.some((p) => distanceM(p, offsetM(ORIGIN, 600, 400)) < 0.1));
  // 國道、快速道路與高架道路屬於同一級。
  assert.equal(roads.expressway.length, 1);
  assert.deepEqual(roads.secondary, []);
});

test('road lines keep their shape within the tolerance after packing', () => {
  const curve: [number, number][] = Array.from({ length: 40 }, (_, i) => [i * 60, 300 * Math.sin(i / 5)]);
  const points = road(1, 'secondary', ...curve);
  const unpacked = unpackLines(packLines(buildRoads(points, keepAll).secondary));
  assert.equal(unpacked.length, 1);
  assert.ok(unpacked[0]!.length < points.length / 3);
  for (const p of points) assert.ok(nearestOnLine(p, unpacked[0]!).distanceM < 28);
  assert.throws(() => unpackLines({ ...packLines([points]), lat: 'A' }));
});

test('roads out of reach are cut off, and unknown classes stop the build', () => {
  const west = (points: readonly LatLng[]) => points.filter((p) => p.lng < offsetM(ORIGIN, 210, 0).lng);
  const [line] = buildRoads(road(1, 'primary', [0, 0], [1000, 0]), west).primary;
  assert.ok(Math.abs(distanceM(line![0]!, line![1]!) - 200) < 0.1);
  assert.throws(() => buildRoads(road(1, 'tertiary' as 'primary', [0, 0], [100, 0]), keepAll));
});

test('the night market missing from osm.json is added once, as one place', () => {
  const { markets } = JSON.parse(readFileSync('scripts/data/night-markets.json', 'utf8')) as { markets: NightMarket[] };
  const add = (points: RawOsmPoint[]) => supplementNightMarkets(points, markets, () => undefined);
  const existing: RawOsmPoint = { kind: 'nightMarket', name: '甲夜市', lat: 25, lng: 121.5, place: 3 };
  const added = add([existing]);
  const groups = groupPlaces(osmPoints([existing, ...added], 'nightMarket'));
  assert.deepEqual(groups.map((g) => g.name).sort(), ['新莊廟街夜市', '甲夜市']);
  assert.ok(added.every((p) => p.place === 4));
  // 街道上任何位置離最近取樣點不超過半個間距。
  const { lines } = markets[0]!;
  for (const [lng, lat] of lines.flatMap((l) => l.coordinates)) {
    assert.ok(added.some((p) => distanceM(p, { lat, lng }) <= 41));
  }

  const same = (name: string, east: number) => ({ kind: 'nightMarket', name, ...offsetM(added[0]!, east, 0) });
  assert.deepEqual(add([same('新莊廟街觀光夜市', 100)]), [], 'already in osm.json');
  assert.equal(add([same('新莊廟街夜市', 5000)]).length, added.length, 'the same name far away is another place');
});

test('markets missing from OSM are added once, and skipped when OSM has them', () => {
  const { markets } = JSON.parse(readFileSync('scripts/data/markets.json', 'utf8')) as { markets: { name: string; lat: number; lng: number }[] };
  assert.equal(missingMarkets([], markets).length, markets.length);
  const existing: RawOsmPoint = { kind: 'market', name: '別的寫法', ...offsetM(markets[0]!, 60, 0) };
  assert.equal(missingMarkets([existing], markets).length, markets.length - 1);
  assert.equal(missingMarkets([{ ...existing, kind: 'nightMarket' }], markets).length, markets.length);
});

test('landfills are sampled along the edge and inside, one numbered place each', () => {
  const { sites } = JSON.parse(readFileSync('scripts/data/landfills.json', 'utf8')) as { sites: Landfill[] };
  const points = landfillPoints(sites, 7);
  assert.deepEqual([...new Set(points.map((p) => p.place))], sites.map((_, i) => 7 + i));
  for (const [i, { name, outline }] of sites.entries()) {
    assert.deepEqual(outline[0], outline.at(-1), `${name} is a closed ring`);
    const own = points.filter((p) => p.place === 7 + i);
    for (const [lng, lat] of outline) assert.ok(own.some((p) => distanceM(p, { lat, lng }) <= 41));
  }
});

test('too few records stop the build', () => {
  assert.throws(() => atLeast('funeral', []));
  assert.throws(() => atLeast('funeral', Array(5000), 1), 'samples do not count as places');
  assert.equal(atLeast('incinerator', Array(6)).length, 6);
});

// ---------------------------------------------------------------- 租金

const rents = (): RawRent[] =>
  DISTRICTS.flatMap(({ city, name }) =>
    ['整戶(層)', '獨立套房'].map((rentalType) => ({
      county: city.replace('台', '臺'),
      town: name,
      rentalType,
      count: 50,
      p25: 10,
      p50: 20,
      p75: 30,
      missing: false,
    })),
  );

test('missing rents become null and are never filled in', () => {
  const rows = rents();
  Object.assign(rows[1]!, { missing: true, count: null, p25: null, p50: null, p75: null });
  const [first, second] = buildRents(rows);
  assert.deepEqual(first, { wholeUnit: { percentiles: [10, 20, 30], count: 50 }, studio: null });
  assert.ok(second?.studio);
});

test('unexpected rent rows stop the build', () => {
  assert.throws(() => buildRents(rents().slice(1)));
  const rows = rents();
  rows[0]!.p25 = 99;
  assert.throws(() => buildRents(rows));
  rows[0]!.p25 = null;
  assert.throws(() => buildRents(rows));
});

// ---------------------------------------------------------------- 網格

const ROW = 300;
const COL = 300;
/** 以方格 (ROW, COL) 的西南角為原點、單位公尺的矩形。 */
function box(west: number, south: number, east: number, north: number): Ring {
  const origin = offsetM(cellCenter(ROW, COL), -50, -50);
  return [[west, south], [east, south], [east, north], [west, north], [west, south]].map(([e, n]) => {
    const p = offsetM(origin, e!, n!);
    return [p.lng, p.lat];
  });
}
const feature = (geometry: Geometry, properties: Record<string, unknown>): Feature => ({ geometry, properties });
const songshan = { COUNTYNAME: '臺北市', TOWNNAME: '松山區' };
const xinyi = { COUNTYNAME: '臺北市', TOWNNAME: '信義區' };

function grid(layers: { district: Feature[]; liquefaction?: Feature[]; flood?: Feature[] }) {
  const cells = buildGrid({
    district: rasterize(layers.district, districtCode),
    liquefaction: rasterize(layers.liquefaction ?? [], liquefactionLevel),
    flood: rasterize(layers.flood ?? [], floodLevel),
    slope: rasterize([], () => 0),
  });
  return (row: number, col: number) => {
    const i = (ROW + row) * GRID_COLS + COL + col;
    return [cells.district[i], cells.liquefaction[i], cells.flood[i]];
  };
}
const polygon = (...coordinates: Ring[]): Geometry => ({ type: 'Polygon', coordinates });

test('holes and every part of a MultiPolygon are respected', () => {
  const at = grid({
    district: [
      feature(
        { type: 'MultiPolygon', coordinates: [[box(0, 0, 300, 300), box(100, 100, 200, 200)], [box(500, 0, 600, 100)]] },
        songshan,
      ),
    ],
  });
  assert.deepEqual([at(0, 0), at(1, 1), at(2, 2), at(0, 3), at(0, 5)].map(([d]) => d), [1, 0, 1, 0, 1]);
});

test('a cell joins the district covering most of it, if a quarter of it is in the two cities', () => {
  const at = grid({
    district: [feature(polygon(box(0, 0, 60, 100)), songshan), feature(polygon(box(60, 0, 130, 100)), xinyi)],
  });
  assert.deepEqual([at(0, 0)[0], at(0, 1)[0]], [1, 2]);
  assert.equal(grid({ district: [feature(polygon(box(0, 0, 20, 100)), songshan)] })(0, 0)[0], 0);
});

test('a hazard level counts once a quarter of the land in the cell reaches it', () => {
  const district = [feature(polygon(box(0, 0, 100, 100)), songshan)];
  const flood = (...parts: [Ring, string][]) =>
    grid({ district, flood: parts.map(([ring, depth]) => feature(polygon(ring), { depth })) })(0, 0)[2];
  assert.equal(flood([box(0, 0, 20, 100), '0.3-0.5']), 0);
  assert.equal(flood([box(0, 0, 30, 100), '0.3-0.5']), 1);
  // 較深的面積也算在較淺的等級內。
  assert.equal(flood([box(0, 0, 20, 100), '0.5-1.0'], [box(20, 0, 40, 100), '0.3-0.5']), 1);
  assert.equal(flood([box(0, 0, 30, 100), '>3.0'], [box(30, 0, 100, 100), '0.3-0.5']), 3);
});

test('slope hazards use the same quarter rule, and the more severe source wins', () => {
  const cells = buildGrid({
    district: rasterize([feature(polygon(box(0, 0, 200, 100)), songshan)], districtCode),
    liquefaction: rasterize([], liquefactionLevel),
    flood: rasterize([], floodLevel),
    slope: rasterize(
      [
        feature(polygon(box(0, 0, 200, 100)), { level: SLOPE_SOURCES.landslide }),
        feature(polygon(box(0, 0, 30, 100)), { level: SLOPE_SOURCES['debris-flow'] }),
      ],
      ({ level }) => Number(level),
    ),
  });
  assert.deepEqual([...cells.slope.slice(ROW * GRID_COLS + COL, ROW * GRID_COLS + COL + 3)], [3, 1, 0]);
});

test('on the coast only land counts towards the share, and nothing leaks outside the cities', () => {
  const at = grid({
    district: [feature(polygon(box(0, 0, 40, 100)), songshan)],
    liquefaction: [feature(polygon(box(0, 0, 20, 100)), { TYPE: 'HIGH' }), feature(polygon(box(100, 0, 200, 100)), { TYPE: 'LOW' })],
  });
  assert.deepEqual(at(0, 0), [1, 3, 0]);
  assert.deepEqual(at(0, 1), [0, 0, 0]);
});

test('class mapping: unknown liquefaction classes are 0, unknown depths stop the build', () => {
  assert.deepEqual(['LOW', 'MED', 'HIGH', 'NOT', null].map((TYPE) => liquefactionLevel({ TYPE })), [1, 2, 3, 0, 0]);
  assert.deepEqual(
    ['0.3-0.5', '0.5-1.0', '1.0-2.0', '2.0-3.0', '>3.0'].map((depth) => floodLevel({ depth })),
    [1, 2, 3, 3, 3],
  );
  assert.throws(() => floodLevel({ depth: '???' }));
  assert.throws(() => districtCode({ COUNTYNAME: '桃園市', TOWNNAME: '桃園區' }));
});

test('only points reachable from a supported cell are kept', () => {
  const district = new Uint8Array(GRID_ROWS * GRID_COLS);
  district[ROW * GRID_COLS + COL] = 1;
  const edge = offsetM(cellCenter(ROW, COL), 50, 0);
  const at = (east: number) => ({ east, ...offsetM(edge, east, 0) });
  const kept = clipToSearchArea([at(-20), at(499), at(530), at(700)], district, 500);
  assert.deepEqual(kept.map((p) => p.east), [-20, 499]);
});
