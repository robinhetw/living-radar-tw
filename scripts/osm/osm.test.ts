import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { BBOX } from '../../src/config/scoring.ts';
import { distanceM, offsetM } from '../../src/lib/geo.ts';
import { EXTENT, extentArgument } from './extent.ts';
import { areaM2, contains, lengthM, representativePoint, sampleLine, sampleWithEnds, toLatLng, type Coord, type Polygon, type Ring } from './geometry.ts';
import { normalize, type Feature, type OsmPoint } from './normalize.ts';
import { countNameOnly, parseFilters, stringMatcher } from './osmium-filter.ts';
import { describe, isUnchanged, MAX_OSM_BYTES, MIN_NAME_ONLY, PLACE_RANGE, POINT_RANGE, verify, verifyNameOnly, type OsmFile } from './output.ts';
import { isElevated, roadClass } from './roads.ts';
import { classify, cleanName, type OsmKind, type Tags } from './rules.ts';

const ORIGIN = { lat: 25.05, lng: 121.5 };
/** 由原點往東、往北若干公尺的 GeoJSON 座標。 */
const at = (east: number, north: number): Coord => {
  const { lat, lng } = offsetM(ORIGIN, east, north);
  return [lng, lat];
};
const square = (east: number, north: number, size: number): Ring =>
  [[0, 0], [size, 0], [size, size], [0, size], [0, 0]].map(([x, y]) => at(east + x!, north + y!));

let nextId = 1;
const node = (tags: Tags, east = 0, north = 0): Feature => ({
  id: `n${nextId++}`,
  properties: tags,
  geometry: { type: 'Point', coordinates: at(east, north) },
});
const area = (tags: Tags, ring: Ring): Feature => ({
  id: `a${nextId++ * 2}`,
  properties: tags,
  geometry: { type: 'Polygon', coordinates: [ring] },
});
const way = (tags: Tags, line: Ring): Feature => ({
  id: `w${nextId++}`,
  properties: tags,
  geometry: { type: 'LineString', coordinates: line },
});
const metresTo = (p: OsmPoint, c: Coord) => distanceM(p, toLatLng(c));
const metres = (p: OsmPoint, east: number, north: number) => metresTo(p, at(east, north));

// ---- 標籤規則

const ACCEPTED: [OsmKind, Tags][] = [
  ['supermarket', { shop: 'supermarket', name: '全聯福利中心' }],
  ['supermarket', { shop: 'convenience', brand: '美廉社' }],
  ['supermarket', { shop: 'wholesale', name: 'Costco 好市多' }],
  ['convenience', { shop: 'convenience', brand: '7-Eleven' }],
  ['convenience', { shop: 'convenience' }],
  ['nightMarket', { name: '士林夜市', landuse: 'retail', tourism: 'attraction' }],
  ['nightMarket', { name: '景美市場', alt_name: '景美夜市', amenity: 'marketplace' }],
  ['nightMarket', { name: '遼寧街夜市', amenity: 'food_court', outdoor: 'yes' }],
  ['temple', { amenity: 'place_of_worship', religion: 'taoist', name: '慈惠堂' }],
  ['temple', { amenity: 'place_of_worship', religion: 'taoist' }],
  ['temple', { amenity: 'place_of_worship', name: '福德宮' }],
  ['temple', { amenity: 'place_of_worship', name: '雲慶宫' }],
  ['temple', { amenity: 'place_of_worship', religion: 'multifaith', name: '內挖福德祠' }],
  ['temple', { amenity: 'place_of_worship', religion: 'buddhist', name: '艋舺龍山寺' }],
  ['gasStation', { amenity: 'fuel', brand: '台灣中油' }],
  ['substation', { power: 'substation', substation: 'minor_distribution', voltage: '69000;22000', name: '江翠變電所' }],
  ['substation', { power: 'substation', substation: 'distribution' }],
  ['substation', { power: 'substation', name: '信義變電所' }],
  ['funeral', { amenity: 'crematorium' }],
  ['funeral', { amenity: 'funeral_hall', name: '臺北市懷愛館' }],
  ['funeral', { shop: 'funeral_directors', landuse: 'religious', name: '新北市立殯儀館' }],
  ['funeral', { building: 'yes', name: '桃園區第二納骨堂' }],
  ['funeral', { building: 'columbarium' }],
  ['funeral', { landuse: 'cemetery', name: '景美第十三公墓' }],
  ['nightlife', { amenity: 'bar', name: '某居酒屋' }],
  ['nightlife', { amenity: 'karaoke_box' }],
  ['nightlife', { shop: 'music', name: '錢櫃KTV永和樂華店' }],
  ['nightlife', { amenity: 'restaurant', name: '鄉情卡拉OK簡餐' }],
  ['nightlife', { amenity: 'fast_food', name: '好樂迪KTV' }],
  ['nightlife', { amenity: 'restaurant', name: '快樂城卡拉ok' }],
  ['mall', { shop: 'department_store', name: '新光三越' }],
  ['mall', { amenity: 'cinema', name: '真善美劇院' }],
  ['market', { amenity: 'marketplace', name: '南門市場' }],
  ['market', { amenity: 'marketplace', name: '榮星攤販集中場' }],
  ['recycling', { amenity: 'recycling', recycling_type: 'centre' }],
  ['recycling', { amenity: 'recycling', name: '資源回收場' }],
  ['recycling', { industrial: 'scrap_yard' }],
  ['recycling', { shop: 'scrap_yard' }],
  ['powerTower', { power: 'tower' }],
];
const REJECTED: Tags[] = [
  { shop: 'convenience', name: '蝦皮店到店' },
  { shop: 'convenience', brand: '蝦皮店到店', name: '板橋文化' },
  { shop: 'supermarket', brand: '寶雅' },
  { shop: 'supermarket', name: '特力屋' },
  { shop: 'supermarket', name: 'IKEA 新店' },
  { amenity: 'bar', name: '阿姨水果攤' },
  { shop: 'wholesale', name: '珍昕寶貝 生活廣場' },
  { shop: 'convenience', name: '7-Eleven（已歇業）' },
  { shop: 'convenience', disused: 'yes' },
  { name: '板橋夜市', highway: 'bus_stop', public_transport: 'platform' },
  { name: '湳雅夜市停車場', amenity: 'bicycle_rental' },
  { name: '師大夜市生炒花枝羹', amenity: 'restaurant' },
  { name: '台灣夜市', amenity: 'food_court', indoor: 'area', level: '1' },
  { amenity: 'restaurant', name: '某某餐酒館' },
  { amenity: 'cafe' },
  { shop: 'beverages', name: '50嵐' },
  { name: '龍山商場', amenity: 'marketplace' },
  { name: '第一果菜批發市場', amenity: 'marketplace' },
  { name: '光華玉市', amenity: 'marketplace' },
  { amenity: 'marketplace' },
  { amenity: 'recycling', recycling_type: 'container', name: '資源回收站' },
  { amenity: 'recycling', name: '舊衣回收箱' },
  { amenity: 'recycling' },
  { amenity: 'recycling', recycling_type: 'centre', name: '臺大資源回收中心', operator: '國立臺灣大學' },
  { amenity: 'recycling', recycling_type: 'centre', name: '垃圾場' },
  { power: 'pole' },
  { amenity: 'place_of_worship', religion: 'christian', name: '永福聖媽宮' },
  { amenity: 'place_of_worship', name: '真耶穌教會林口教會' },
  { amenity: 'place_of_worship', name: '天主堂' },
  { amenity: 'place_of_worship', religion: 'taoist', name: '聖佛堂' },
  { amenity: 'place_of_worship', religion: 'yiguandao', name: '天孚佛堂' },
  { amenity: 'place_of_worship', religion: 'buddhist', name: '承天禪寺' },
  { amenity: 'place_of_worship', name: '黃氏宗祠' },
  { amenity: 'place_of_worship' },
  { historic: 'wayside_shrine', name: '福德祠', religion: 'taoist' },
  { power: 'transformer' },
  { power: 'substation', substation: 'minor_distribution', voltage: '22800;220;120', name: '土木館配電站' },
  { power: 'substation', substation: 'minor_distribution' },
  { power: 'substation', name: '高壓變電室' },
  { power: 'substation' },
  { name: '大安變電所(大安路)', highway: 'bus_stop' },
  { name: '市立殯儀館', highway: 'bus_stop', public_transport: 'platform' },
  { name: '新莊生命紀念館停車場', amenity: 'parking' },
  { shop: 'funeral_directors', name: '某某禮儀社' },
  { landuse: 'cemetery', name: '王大明之墓' },
  { landuse: 'cemetery', name: '懷恩寵物安樂園' },
  { cemetery: 'sector', name: '富德公墓30區' },
  { historic: 'tomb', name: '閻錫山墓園' },
  { amenity: 'crematorium', name: '日本帝國戰俘營火葬焚化爐遺址' },
  { amenity: 'karaoke_box', name: '興家興光里民活動中心' },
  { shop: 'music', name: '某某樂器行' },
  { building: 'yes', name: 'KTV室' },
  { amenity: 'cinema', name: 'U2電影館' },
  { shop: 'mall', name: '台北地下街' },
  { shop: 'mall', name: '全聯福利中心' },
  { shop: 'department_store', name: 'Go Go Mall 購物中心(廢)' },
  { shop: 'clothes', name: 'NET' },
  { highway: 'pedestrian', name: '某某徒步區' },
];

test('tag rules accept the facilities that count', () => {
  for (const [kind, tags] of ACCEPTED) assert.equal(classify(tags)?.kind, kind, JSON.stringify(tags));
});

test('tag rules reject look-alikes', () => {
  for (const tags of REJECTED) assert.equal(classify(tags), null, JSON.stringify(tags));
});

const ELEVATED: Tags[] = [
  { highway: 'trunk', bridge: 'yes', layer: '2', name: '市民大道高架道路' },
  { highway: 'motorway', bridge: 'viaduct' },
  { highway: 'trunk_link', layer: '1' },
  { highway: 'secondary', bridge: 'yes' },
];

test('only bridges and raised expressways on major roads are elevated', () => {
  for (const tags of ELEVATED) assert.equal(isElevated(tags), true, JSON.stringify(tags));
  for (const tags of [
    { highway: 'primary', layer: '1' },
    { highway: 'trunk', layer: '-1', tunnel: 'yes' },
    { highway: 'trunk', bridge: 'no' },
    { highway: 'trunk' },
    { highway: 'tertiary', bridge: 'yes', layer: '1' },
    { highway: 'residential', bridge: 'yes' },
    { highway: 'footway', bridge: 'yes', layer: '1' },
    { railway: 'subway', bridge: 'viaduct', layer: '2' },
  ] as Tags[]) {
    assert.equal(isElevated(tags), false, JSON.stringify(tags));
  }
});

const ROADS = [
  ['motorway', 'motorway_link'],
  ['trunk', 'trunk'],
  ['primary', 'primary_link'],
  ['secondary', 'secondary'],
] as const;

test('road class ignores the link suffix and stops at secondary', () => {
  for (const [road, highway] of ROADS) assert.equal(roadClass({ highway }), road);
  for (const highway of ['tertiary', 'tertiary_link', 'residential', 'pedestrian', 'unclassified', 'toString', undefined]) assert.equal(roadClass({ highway }), null);
});

const FILTERS = parseFilters(readFileSync('scripts/osm/filters.txt', 'utf8'));
const passes = (id: string, tags: Tags) => FILTERS.some((line) => line.matches(id, tags));

test('string matching follows osmium: an asterisk is checked before commas', () => {
  const cases: [expression: string, value: string, expected: boolean][] = [
    ['fuel', 'fuel', true],
    ['fuel', 'fuel2', false],
    ['bar, pub', 'pub', true],
    ['bar,pub', 'bar,pub', false],
    ['*', '任何值', true],
    ['*夜市', '士林夜市牌樓', true],
    ['*夜市*', '士林夜市牌樓', true],
    ['士林*', '士林夜市', true],
    ['士林*', '大士林', false],
    // 2026-12 的錯誤：逗號與 * 並用時，整串是一個字面值。
    ['*殯儀館,*納骨', '新北市立殯儀館', false],
    ['*殯儀館,*納骨', '第二納骨堂', false],
    ['*殯儀館,*納骨', '殯儀館,*納骨', true],
  ];
  for (const [expression, value, expected] of cases) assert.equal(stringMatcher(expression)(value), expected, `${expression} / ${value}`);
  for (const text of ['a/amenity=fuel', 'n/amenity', 'n/amenity!=fuel', 'amenity=fuel']) assert.throws(() => parseFilters(text), /不支援/);
  const [ways] = parseFilters('# 註解=*\r\nw/highway=primary  # 道路\r\n');
  assert.deepEqual(['n1', 'w1', 'a2', 'a3'].map((id) => ways!.matches(id, { highway: 'primary' })), [false, true, true, false]);
});

test('filters.txt never combines a comma with an asterisk', () => {
  for (const { text } of FILTERS) {
    for (const side of text.split('=')) assert.ok(!(side.includes('*') && side.includes(',')), text);
  }
});

test('filters.txt lets every accepted feature through', () => {
  const NAMES: [OsmKind, Tags, string[]][] = [
    ['funeral', { building: 'yes' }, ['殯儀館', '火化場', '火葬場', '納骨塔', '靈骨樓', '生命紀念館']],
    ['nightlife', { amenity: 'restaurant' }, ['KTV', 'Ktv', 'ktv', '卡拉OK', '卡拉 ok', '夜店', '舞廳', '錢櫃', '好樂迪', '星聚點']],
  ];
  const named = NAMES.flatMap(([kind, tags, words]) => words.map((word): [OsmKind, Tags] => [kind, { ...tags, name: `某${word}二館` }]));
  for (const [kind, tags] of [...ACCEPTED, ...named]) {
    assert.equal(classify(tags)?.kind, kind, JSON.stringify(tags));
    // 點、路徑、封閉路徑的面、關係的面。
    for (const id of ['n1', 'w1', 'a2', 'a3']) assert.ok(passes(id, tags), `${id} ${JSON.stringify(tags)}`);
  }
  for (const tags of [...ELEVATED, ...ROADS.map(([, highway]) => ({ highway }))]) assert.ok(passes('w1', tags), JSON.stringify(tags));
});

test('name-only places are counted, and too few means the name filters do not work', () => {
  const nameOnly = countNameOnly(FILTERS);
  nameOnly.see('n1', { building: 'yes', name: '某某納骨塔' });
  nameOnly.see('n2', { amenity: 'crematorium', name: '某某火化場' });
  nameOnly.see('n3', { amenity: 'restaurant', name: '某某KTV' });
  nameOnly.see('n4', { name: '某某納骨塔停車場', amenity: 'parking' });
  assert.deepEqual(nameOnly.counts, { funeral: 1, nightlife: 1 });
  assert.doesNotThrow(() => verifyNameOnly(MIN_NAME_ONLY));
  assert.throws(() => verifyNameOnly({ ...MIN_NAME_ONLY, funeral: undefined }), /funeral 只有 0 筆/);
  assert.throws(() => verifyNameOnly({}), /只有 0 筆/);
});

test('names lose control, bidi and zero-width characters and stop at 40', () => {
  assert.equal(cleanName(' 7-ELEVEN\u0000\u202E 門\u200B市\n二店\u2066 '), '7-ELEVEN 門市 二店');
  assert.equal(cleanName(undefined), '');
  assert.equal([...cleanName('𠅘'.repeat(60))].length, 40);
  assert.equal(cleanName(`${'宮'.repeat(39)} 廟`), '宮'.repeat(39), 'no trailing space after the cut');
  assert.equal(classify({ shop: 'convenience', name: '7-Eleven', branch: '鑫台北門市' })?.name, '7-Eleven 鑫台北門市');
  assert.equal(classify({ shop: 'convenience', name: '全家 永義店', branch: '永義店' })?.name, '全家 永義店');
  assert.equal(classify({ name: '重新橋下跳蚤市場;新北市三重區星光夜市', amenity: 'marketplace' })?.name, '新北市三重區星光夜市');
  assert.equal(classify({ amenity: 'fuel' })?.name, '');
});

// ---- 幾何

test('area, containment and representative point', () => {
  const plain = [square(0, 0, 100)];
  assert.ok(Math.abs(areaM2(plain) - 10_000) < 1);
  assert.ok(distanceM(toLatLng(representativePoint(plain)), toLatLng(at(50, 50))) < 0.01);
  // ㄇ字形：質心落在缺口裡，代表點必須仍在面內。
  const u = [[at(0, 0), at(100, 0), at(100, 100), at(90, 100), at(90, 10), at(10, 10), at(10, 100), at(0, 100), at(0, 0)]];
  assert.equal(contains(u, at(50, 45)), false);
  assert.equal(contains(u, representativePoint(u)), true);
  const courtyard = [square(0, 0, 100), square(20, 20, 60)];
  assert.ok(Math.abs(areaM2(courtyard) - 6_400) < 1);
  assert.equal(contains(courtyard, representativePoint(courtyard)), true);
});

test('every spot on a sampled line is within half a spacing of a sample', () => {
  const line = [at(0, 0), at(130, 0), at(130, 77), at(400, 77)];
  const samples = sampleLine(line, 50);
  assert.equal(samples.length, Math.ceil(lengthM(line) / 50));
  for (const spot of sampleLine(line, 1)) {
    assert.ok(Math.min(...samples.map((s) => distanceM(toLatLng(s), toLatLng(spot)))) <= 25.01);
  }
  assert.equal(sampleLine([at(0, 0), at(8, 0)], 50).length, 1);
  assert.equal(sampleLine([at(0, 0), at(0, 0)], 50).length, 1);
});

test('sampling with ends keeps both ends and never exceeds the spacing', () => {
  const line = [at(0, 0), at(130, 0), at(130, 77), at(400, 77)];
  const samples = sampleWithEnds(line, 50);
  assert.equal(samples.length, Math.ceil(lengthM(line) / 50) + 1);
  assert.deepEqual([samples[0], samples.at(-1)], [line[0], line.at(-1)]);
  samples.slice(1).forEach((s, i) => assert.ok(distanceM(toLatLng(samples[i]!), toLatLng(s)) <= 50.01));
  assert.deepEqual(sampleWithEnds([at(0, 0), at(8, 0)], 50), [at(0, 0), at(8, 0)]);
});

// ---- 整體流程

test('a place mapped as node, closed way and buildings becomes one point', async () => {
  const outline = square(0, 0, 60);
  const tags = { amenity: 'funeral_hall' };
  const points = await normalize([
    node({ amenity: 'fuel', name: '台灣中油 福林站' }, 10, 10),
    { id: 'w500', properties: { amenity: 'fuel', brand: '台灣中油' }, geometry: { type: 'LineString', coordinates: square(0, 0, 40) } },
    { id: 'a1000', properties: { amenity: 'fuel', brand: '台灣中油' }, geometry: { type: 'Polygon', coordinates: [square(0, 0, 40)] } },
    area(tags, outline),
    node({ amenity: 'crematorium', name: '第一火化場' }, 50, 50),
  ]);
  assert.deepEqual(points.map((p) => [p.kind, p.name]), [
    ['funeral', '第一火化場'],
    ['gasStation', '台灣中油'],
  ]);
  assert.ok(metres(points[0]!, 30, 30) < 1.5, 'the area wins, the name comes from the node');
});

test('relations count, and use their largest part', async () => {
  const parts = [[square(0, 0, 10)], [square(300, 0, 100)]];
  const [point] = await normalize([
    { id: 'a21', properties: { power: 'substation', name: '南海變電所' }, geometry: { type: 'MultiPolygon', coordinates: parts } },
  ]);
  assert.ok(metres(point!, 350, 50) < 1.5);
});

test('neighbouring shops stay separate unless they are the same shop', async () => {
  const store = (name: string, east: number) => node({ shop: 'convenience', name }, east);
  const count = async (...features: Feature[]) => (await normalize(features)).length;
  assert.equal(await count(store('7-Eleven', 0), store('全家便利商店', 5)), 2);
  assert.equal(await count(store('7-Eleven', 0), store('7-Eleven', 20)), 1);
  assert.equal(await count(store('7-Eleven', 0), store('7-Eleven', 45)), 2);
  assert.equal(await count(store('7-Eleven 甲門市', 0), store('7-Eleven 乙門市', 20)), 2);
  assert.equal(await count(area({ shop: 'supermarket', name: '家樂福' }, square(0, 0, 100)), node({ shop: 'supermarket', name: '全聯' }, 50, 50)), 2);
});

test('tiny graveyards and unnamed graveyard nodes are ignored', async () => {
  const grave = { landuse: 'cemetery' };
  assert.equal((await normalize([area(grave, square(0, 0, 20)), node(grave, 900)])).length, 0);
  assert.equal((await normalize([area(grave, square(0, 0, 60)), node({ ...grave, name: '汐止區第五公墓' }, 900)])).length, 2);
});

// ---- 大範圍設施的取樣

const CEMETERY = { landuse: 'cemetery', name: '某某公墓' };
const reverse = (ring: Ring): Ring => [...ring].reverse();
/** 範圍 600 × 600m、含 200m 內洞，另有一塊相隔 300m 的 100m 小區。 */
const PARTS: readonly Polygon[] = [[square(0, 0, 600), reverse(square(200, 200, 200))], [square(900, 0, 100)]];
const multi = (tags: Tags, coordinates: readonly Polygon[]): Feature => ({
  id: `a${nextId++ * 2 + 1}`,
  properties: tags,
  geometry: { type: 'MultiPolygon', coordinates },
});

test('samples follow the outline: error is at most 40 m outside and 97 m inside', async () => {
  const points = await normalize([multi(CEMETERY, PARTS)]);
  const inside = (c: Coord) => PARTS.some((polygon) => contains(polygon, c));
  const edge = PARTS.flat().flatMap((ring) => sampleLine(ring, 5)).map(toLatLng);
  let [worstOutside, worstInside] = [0, 0];
  for (let east = -300; east <= 1_300; east += 13) {
    for (let north = -300; north <= 900; north += 13) {
      const spot = at(east, north);
      const nearest = Math.min(...points.map((p) => distanceM(p, toLatLng(spot))));
      if (inside(spot)) worstInside = Math.max(worstInside, nearest);
      else worstOutside = Math.max(worstOutside, nearest - Math.min(...edge.map((e) => distanceM(e, toLatLng(spot)))));
    }
  }
  // 座標四捨五入到小數 5 位，最多再差約 1m。
  assert.ok(worstOutside <= 41, `outside ${worstOutside}`);
  assert.ok(worstInside <= 98, `inside ${worstInside}`);
  assert.ok(points.every((p) => p.place === 1 && p.name === '某某公墓'));
  const strictlyInHole = points.filter((p) => contains([square(205, 205, 190)], [p.lng, p.lat]));
  assert.equal(strictlyInHole.length, 0, 'holes hold no samples');
});

test('street-shaped night markets are sampled along the line', async () => {
  const market = { highway: 'pedestrian', amenity: 'marketplace', name: '某某夜市' };
  const points = await normalize([way(market, [at(0, 0), at(400, 0)])]);
  assert.equal(points.length, 5);
  assert.ok(points.every((p) => p.place === 1));
  for (let east = 0; east <= 400; east += 10) assert.ok(Math.min(...points.map((p) => metres(p, east, 0))) <= 41);
});

test('small places and other kinds stay a single point without a place number', async () => {
  const points = await normalize([
    area(CEMETERY, square(0, 0, 60)),
    area({ power: 'substation', name: '某某變電所' }, square(1_000, 0, 400)),
    node({ amenity: 'marketplace', name: '點狀夜市' }, 3_000),
  ]);
  assert.equal(points.length, 3);
  assert.ok(points.every((p) => !('place' in p)));
});

test('one place keeps one number and name after merging, and separate places never share', async () => {
  const points = await normalize([
    area({ landuse: 'cemetery' }, square(0, 0, 200)),
    // 隔一條路的同名部分：代表點相距 140m，不在主範圍內。
    area({ ...CEMETERY }, square(210, 60, 60)),
    node({ amenity: 'crematorium', name: '火化場' }, 50, 50),
    // 中心在主範圍內、但往南突出 90m 的部分。
    area({ building: 'columbarium' }, [at(80, -90), at(120, -90), at(120, 110), at(80, 110), at(80, -90)]),
    area({ ...CEMETERY, name: '別的公墓' }, square(2_000, 0, 200)),
  ]);
  const names = new Map(points.map((p) => [p.place, p.name]));
  assert.deepEqual([...names.keys()].sort(), [1, 2]);
  assert.deepEqual([...names.values()].sort(), ['別的公墓', '某某公墓'].sort());
  assert.equal(new Set(points.map((p) => `${p.place}${p.name}`)).size, 2);
  assert.ok(points.some((p) => p.name === '某某公墓' && metres(p, 270, 90) < 60), 'the merged part is still covered');
  assert.ok(points.some((p) => metres(p, 100, -90) < 41), 'so is the part that sticks out');
});

test('a place cut by the extract edge to one point has no place number', async () => {
  const north = (EXTENT.maxLat - ORIGIN.lat) * 111_320;
  const line = [at(0, north - 45), at(0, north + 355)];
  const points = await normalize([way({ amenity: 'marketplace', name: '邊界夜市' }, line)]);
  assert.equal(points.length, 1);
  assert.equal('place' in points[0]!, false);
});

test('elevated roads: connected length decides, short bridges are dropped', async () => {
  const run = async (highway: string, ...lines: Ring[]) =>
    (await normalize(lines.map((line) => way({ highway, bridge: 'yes', name: '橋' }, line)))).filter((p) => p.kind === 'elevatedRoad').length;
  assert.equal(await run('primary', [at(0, 0), at(200, 0)]), 0, 'short river bridge');
  assert.equal(await run('primary', [at(0, 0), at(200, 0)], [at(200, 0), at(400, 0)]), 10, 'joined pieces add up');
  assert.equal(await run('primary', [at(0, 0), at(200, 0)], [at(0, 15), at(200, 15)]), 0, 'parallel carriageways do not');
  assert.equal(await run('trunk', [at(0, 0), at(200, 0)]), 5);
  assert.equal(await run('motorway', [at(0, 0), at(60, 0)]), 0);
});

test('main roads: every major road stretch is either elevated or main, never both', async () => {
  const line = (north: number, length: number) => [at(0, north), at(length, north)];
  const run = async (tags: Tags, length: number) => {
    const points = await normalize([way({ name: '路', ...tags }, line(0, length))]);
    return points.map(({ kind, road }) => `${kind}/${road}`).filter((v, i, all) => all.indexOf(v) === i);
  };
  assert.deepEqual(await run({ highway: 'primary' }, 400), ['mainRoad/primary']);
  assert.deepEqual(await run({ highway: 'secondary_link' }, 400), ['mainRoad/secondary']);
  assert.deepEqual(await run({ highway: 'primary', bridge: 'yes' }, 400), ['elevatedRoad/undefined']);
  assert.deepEqual(await run({ highway: 'primary', bridge: 'yes' }, 200), ['mainRoad/primary'], 'short bridges are at grade');
  assert.deepEqual(await run({ highway: 'tertiary', bridge: 'yes' }, 400), [], 'tertiary is left out, bridges included');
  assert.deepEqual(await run({ highway: 'trunk', layer: '1' }, 400), ['elevatedRoad/undefined']);
  assert.deepEqual(await run({ highway: 'trunk', tunnel: 'yes', layer: '-1' }, 400), []);
  assert.deepEqual(await run({ highway: 'residential' }, 400), []);
  assert.equal((await normalize([way({ highway: 'primary' }, line(0, 400))])).length, 9);
});

test('road samples follow each stretch in order, and line tells stretches apart', async () => {
  // 先往東再往北，後半段經緯度排序與行進順序不同；兩段相接，另有一條同名平行線。
  const bend = way({ highway: 'primary', name: '甲路' }, [at(300, 0), at(0, 0), at(0, 120)]);
  const next = way({ highway: 'primary', name: '甲路' }, [at(0, 120), at(-200, 60)]);
  const parallel = way({ highway: 'primary', name: '甲路' }, [at(300, 12), at(12, 12)]);
  const bridge = way({ highway: 'trunk', bridge: 'yes' }, [at(900, 0), at(900, 300)]);
  const input = [bend, next, parallel, bridge, node({ amenity: 'fuel' })];
  const points = await normalize(input);
  const stretches: OsmPoint[][] = [];
  for (const p of points.filter((q) => q.line !== undefined)) {
    if (stretches.at(-1)?.[0]!.line !== p.line) stretches.push([]);
    stretches.at(-1)!.push(p);
  }
  assert.deepEqual(stretches.map((run) => run[0]!.line), [1, 2, 3, 4], 'consecutive, numbered in output order');
  assert.equal(stretches[0]![0]!.kind, 'elevatedRoad');
  for (const { geometry } of [bend, next, parallel, bridge]) {
    const source = geometry.coordinates as Ring;
    const run = stretches.find((r) => metresTo(r[0]!, source[0]!) < 1 && metresTo(r.at(-1)!, source.at(-1)!) < 1);
    assert.ok(run, 'runs from the first node to the last node');
    const rebuilt = run.slice(1).reduce((sum, p, i) => sum + distanceM(run[i]!, p), 0);
    assert.ok(Math.abs(rebuilt - lengthM(source)) < 20, 'only corners are cut');
    run.slice(1).forEach((p, i) => assert.ok(distanceM(run[i]!, p) <= 52));
  }
  const ends = stretches.flatMap((run) => [run[0]!, run.at(-1)!]).map(({ lat, lng }) => `${lat},${lng}`);
  assert.equal(new Set(ends).size, ends.length - 1, 'touching stretches share the exact end point');
  assert.equal(points.find((p) => p.kind === 'gasStation')!.line, undefined);
  assert.deepEqual(await normalize([...input].reverse()), points);
});

test('a road that leaves the extract and returns is split, so no line crosses the gap', async () => {
  const north = (EXTENT.maxLat - ORIGIN.lat) * 111_320;
  const points = await normalize([way({ highway: 'primary' }, [at(0, north - 200), at(0, north + 300), at(400, north + 300), at(400, north - 200)])]);
  assert.deepEqual([...new Set(points.map((p) => p.line))], [1, 2]);
  assert.ok(points.slice(1).every((p, i) => p.line !== points[i]!.line || distanceM(p, points[i]!) <= 52));
});

test('stretches shorter than a metre are dropped', async () => {
  assert.equal((await normalize([way({ highway: 'primary' }, [at(0, 0), at(0.2, 0)])])).length, 0);
});

test('a night market street that is also a road counts as both', async () => {
  const points = await normalize([way({ highway: 'secondary', amenity: 'marketplace', name: '某某夜市' }, [at(0, 0), at(40, 0)])]);
  assert.deepEqual(points.map((p) => p.kind), ['nightMarket', 'mainRoad', 'mainRoad']);
});

test('malls need a large footprint or a known operator, and absorb their cinema', async () => {
  const mall = { shop: 'mall', name: '某某廣場' };
  assert.equal((await normalize([area(mall, square(0, 0, 30)), node(mall, 900)])).length, 0);
  assert.equal((await normalize([area({ ...mall, name: '微風南京' }, square(0, 0, 30)), node({ ...mall, name: '微風信義' }, 900)])).length, 2);
  const [point, ...rest] = await normalize([area(mall, square(0, 0, 100)), node({ amenity: 'cinema', name: '某某影城' }, 80, 80)]);
  assert.deepEqual([point!.kind, point!.name, rest.length], ['mall', '某某廣場', 0]);
});

test('bars sharing a building stay separate', async () => {
  const bar = (name: string, east = 0) => node({ amenity: 'bar', name }, east);
  assert.equal((await normalize([bar('甲'), bar('乙'), bar('丙', 3)])).length, 3);
  assert.equal((await normalize([bar('甲'), bar('甲', 10)])).length, 1);
  assert.equal((await normalize([bar('甲'), bar('甲', 25)])).length, 2);
});

test('points outside the extract margin are dropped and order is stable', async () => {
  const far: Feature = { id: 'n9', properties: { amenity: 'fuel' }, geometry: { type: 'Point', coordinates: [121.5, EXTENT.maxLat + 0.001] } };
  const input = [far, node({ amenity: 'fuel', name: '乙' }, 500), node({ amenity: 'fuel', name: '甲' }, 0), node({ shop: 'supermarket', name: '丙' })];
  const points = await normalize(input);
  assert.deepEqual(points.map((p) => p.name), ['甲', '乙', '丙']);
  assert.deepEqual(await normalize([...input].reverse()), points);
});

test('the extract covers the bbox plus at least 1 km', () => {
  const [west, south, east, north] = extentArgument().split(',').map(Number) as [number, number, number, number];
  const corner = distanceM({ lat: south, lng: BBOX.minLng }, { lat: BBOX.minLat, lng: BBOX.minLng });
  assert.ok(corner >= 1_000 && distanceM({ lat: 25, lng: west }, { lat: 25, lng: BBOX.minLng }) >= 1_000);
  assert.ok(distanceM({ lat: 25, lng: east }, { lat: 25, lng: BBOX.maxLng }) >= 1_000);
  assert.ok(distanceM({ lat: north, lng: 121 }, { lat: BBOX.maxLat, lng: 121 }) >= 1_000);
});

// ---- 輸出驗證

const NOW = Date.parse('2026-12-29T03:00:00Z');
/** 符合下限數量的檔案；道路排在最後，每段至少兩點，多出的點都放在第一段。 */
const validFile = (): OsmFile => {
  const kinds = Object.keys(PLACE_RANGE) as OsmKind[];
  const isRoad = (kind: OsmKind) => kind === 'elevatedRoad' || kind === 'mainRoad';
  let line = 0;
  const roadPoints = (kind: OsmKind): OsmPoint[] => {
    const [lines, samples] = [PLACE_RANGE[kind][0], POINT_RANGE[kind]![0]];
    return Array.from({ length: lines }, (_, i) => {
      line++;
      return Array.from({ length: i === 0 ? samples - 2 * (lines - 1) : 2 }, (_, j) => ({
        kind,
        name: '測試',
        lat: ORIGIN.lat + (j % 2) * 0.0004,
        lng: ORIGIN.lng,
        ...(kind === 'mainRoad' && { road: 'primary' as const }),
        line,
      }));
    }).flat();
  };
  const placePoints = kinds.filter((kind) => !isRoad(kind)).flatMap((kind) => {
    const single = { kind, name: '測試', ...ORIGIN };
    const [places] = PLACE_RANGE[kind];
    const samples = POINT_RANGE[kind]?.[0];
    if (samples === undefined) return Array.from({ length: places }, () => single);
    const place = kind === 'nightMarket' ? 1 : 2;
    return [
      ...Array.from({ length: places - 1 }, () => single),
      ...Array.from({ length: samples - places + 1 }, () => ({ ...single, place })),
    ];
  });
  return {
    generatedAt: '2026-12-29T02:59:00.000Z',
    sourceTimestamp: '2026-12-28T20:21:00Z',
    points: [...placePoints, ...kinds.filter(isRoad).flatMap(roadPoints)],
  };
};
const check = (change: (file: OsmFile) => void) => {
  const file = validFile();
  change(file);
  return () => verify(JSON.stringify(file), NOW);
};

test('verify accepts a plausible file and rejects everything else', () => {
  const { counts } = check(() => {})();
  assert.deepEqual(counts.nightMarket, { places: PLACE_RANGE.nightMarket[0], points: POINT_RANGE.nightMarket![0] });
  assert.deepEqual(counts.temple, { places: PLACE_RANGE.temple[0], points: PLACE_RANGE.temple[0] });
  const point = (over: object) => check((f) => void Object.assign(f.points[0]!, over));
  for (const over of [
    { kind: 'school' },
    { name: '甲\u202E乙' },
    { name: '長'.repeat(41) },
    { name: null },
    { lat: 24 },
    { lng: '121.5' },
    { lat: null },
    { extra: 1 },
  ]) {
    assert.throws(point(over), /points\[0\]/, JSON.stringify(over));
  }
  assert.deepEqual(counts.mainRoad, { places: PLACE_RANGE.mainRoad[0], points: POINT_RANGE.mainRoad![0] });
  assert.throws(check((f) => void f.points.splice(-2)), /mainRoad 的 places .*不在合理範圍/);
  const last = (over: object) => check((f) => void Object.assign(f.points.at(-1)!, over));
  for (const over of [{ road: 'tertiary' }, { road: undefined }, { place: 1 }]) assert.throws(last(over), /內容不符/, JSON.stringify(over));
  assert.throws(point({ road: 'primary' }), /points\[0\]/, 'only mainRoad has a class');
  const sampled = (f: OsmFile) => f.points.filter((p) => p.place === 1);
  assert.throws(check((f) => void (sampled(f)[3]!.name = '別處')), /place 不符/);
  assert.throws(check((f) => void (sampled(f)[0]!.place = 7)), /place 不符/);
  assert.throws(check((f) => void (sampled(f)[0]!.place = 0)), /place 不符/);
  assert.throws(check((f) => void (f.points[0]!.place = 1)), /place 不符/, 'only sampled kinds may use place');
  assert.throws(check((f) => void sampled(f).slice(1).forEach((p) => delete p.place)), /只出現一次|places 為/);
  assert.throws(check((f) => void f.points.splice(f.points.indexOf(sampled(f)[0]!), 1)), /nightMarket 的 points/);
  assert.throws(check((f) => void (f.sourceTimestamp = '2026-11-01T00:00:00Z')), /sourceTimestamp/);
  assert.throws(check((f) => void (f.sourceTimestamp = 'yesterday')), /sourceTimestamp/);
  assert.throws(check((f) => void (f.generatedAt = '2027-02-01T00:00:00Z')), /generatedAt/);
  assert.throws(check((f) => void Object.assign(f, { extra: 1 })), /欄位/);
  assert.throws(() => verify(' '.repeat(MAX_OSM_BYTES + 1), NOW), /上限/);
});

test('verify rejects broken road lines', () => {
  const start = validFile().points.findIndex((p) => p.line === 2);
  const { line, road, kind } = validFile().points.at(-1)!;
  assert.equal(kind, 'mainRoad');
  const cases: Record<string, (points: OsmPoint[]) => void> = {
    'a line of one point': (p) => void p.pop(),
    'a number used again later': (p) => p.slice(-2).forEach((q) => (q.line = line! - 2)),
    'a skipped number': (p) => p.slice(-2).forEach((q) => (q.line = line! + 1)),
    'a fraction': (p) => p.slice(-2).forEach((q) => (q.line = line! + 0.5)),
    'another road class in one line': (p) => (p.at(-1)!.road = road === 'trunk' ? 'primary' : 'trunk'),
    'another name in one line': (p) => (p.at(-1)!.name = '別的路'),
    'a jump': (p) => (p.at(-1)!.lat = ORIGIN.lat + 0.001),
    'a repeated point': (p) => (p.at(-1)!.lat = p.at(-2)!.lat),
    'interleaved lines': (p) => void p.splice(start, 4, p[start]!, p[start + 2]!, p[start + 1]!, p[start + 3]!),
  };
  for (const [name, change] of Object.entries(cases)) assert.throws(check((f) => change(f.points)), /line 不符/, name);
  assert.throws(check((f) => void delete f.points.at(-1)!.line), /(line|內容) *不符/);
  assert.throws(check((f) => void (f.points[0]!.line = 1)), /內容不符/, 'only roads have a line');
});

test('isUnchanged ignores only the run time and hash', () => {
  const pair = (points: number, generatedAt: string) => [
    JSON.stringify({ generatedAt, sourceTimestamp: 's', points: [points] }),
    JSON.stringify({ generatedAt, sha256: generatedAt, counts: points }),
  ];
  assert.equal(isUnchanged(pair(1, 'a'), pair(1, 'b')), true);
  assert.equal(isUnchanged(pair(1, 'a'), pair(2, 'a')), false);
  assert.equal(isUnchanged(pair(1, 'a'), [null, null]), false);
  assert.equal(isUnchanged(pair(1, 'a'), ['{broken', pair(1, 'a')[1]!]), false);
});

test('commands: extent prints, build refuses implausible data, verify detects tampering', () => {
  const dir = mkdtempSync(join(tmpdir(), 'osm-'));
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'scripts/osm/build.ts', ...args], {
      encoding: 'utf8',
      windowsHide: true,
    });
  try {
    assert.equal(cli('extent').stdout.trim(), extentArgument());
    assert.equal(cli('unknown').status, 2);

    const input = join(dir, 'in.geojsonseq');
    writeFileSync(input, `\x1e${JSON.stringify(node({ amenity: 'fuel', name: '唯一的加油站' }))}\n`);
    const few = cli('build', input, dir, new Date().toISOString());
    assert.notEqual(few.status, 0);
    assert.match(few.stderr, /不在合理範圍/);
    assert.ok(!few.stderr.includes('唯一的加油站'), 'external names stay out of the log');

    const now = new Date().toISOString();
    const text = JSON.stringify({ ...validFile(), generatedAt: now, sourceTimestamp: now });
    writeFileSync(join(dir, 'osm.json'), text);
    writeFileSync(join(dir, 'osm-meta.json'), JSON.stringify(describe(text)));
    assert.equal(cli('verify', dir).status, 0);
    assert.equal(cli('compare', dir, dir).stdout.trim(), 'unchanged');
    assert.equal(cli('compare', dir, tmpdir()).stdout.trim(), 'changed');
    writeFileSync(join(dir, 'osm.json'), text.replace('測試', '竄改'));
    assert.notEqual(cli('verify', dir).status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
