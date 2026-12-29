/** 使用 public/data/ 內實際提交的檔案，不需要 raw-data/。 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildRanking } from '../../scripts/scoring/ranking.ts';
import { AXES } from '../config/axes.ts';
import { PENDING_SOURCES } from '../config/sources.ts';
import { CALIBRATION_POINTS } from '../config/scoring.ts';
import { GRID_COLS, GRID_ROWS } from '../lib/grid.ts';
import { createEvaluator } from './evaluate.ts';
import { loadDataset, readAqi, type ReadJson } from './load.ts';

const now = new Date('2026-12-29T12:00:00+08:00');
const readCommitted: ReadJson = async (file) => JSON.parse(readFileSync(`public/data/${file}`, 'utf8'));
const failing =
  (...names: string[]): ReadJson =>
  (file) =>
    names.includes(file) ? Promise.reject(new Error('HTTP 404')) : readCommitted(file);

test('committed files load, and the calibration points fall in their districts', async () => {
  const dataset = await loadDataset(readCommitted, now);
  assert.deepEqual(dataset.failedSources, PENDING_SOURCES);
  const evaluate = createEvaluator(dataset);
  // 已知限制：西門站實際在萬華區，但所在的 100m 方格有一半以上屬於中正區。
  const expected = ['士林區', '士林區', '中正區', '中正區', '板橋區'];
  CALIBRATION_POINTS.forEach((point, i) => {
    const { evaluation, detail } = evaluate(point, [], true);
    assert.equal(detail?.district.name, expected[i]);
    assert.ok(detail?.rent?.wholeUnit);
    assert.ok(evaluation.status === 'ok' && evaluation.scores.transit !== null);
    assert.ok(evaluation.scores.disaster !== null);
  });
});

test('districts without published rents stay empty', async () => {
  const evaluate = createEvaluator(await loadDataset(readCommitted, now));
  const wulai = evaluate({ lat: 24.8652, lng: 121.5505 }, [], true).detail;
  assert.equal(wulai?.district.name, '烏來區');
  assert.deepEqual(wulai.rent, { wholeUnit: null, studio: null });
});

test('the ranking matches the current formulas and data', async () => {
  const dataset = await loadDataset(readCommitted, now);
  assert.deepEqual(dataset.ranking, buildRanking(dataset), '請執行 npm run ranking');
  const { evaluation } = createEvaluator(dataset)(CALIBRATION_POINTS[0], [], false);
  assert.ok(evaluation.status === 'ok');
  for (const { id } of AXES) assert.equal(evaluation.ranks[id] === null, evaluation.scores[id] === null, id);
  const without = createEvaluator({ ...dataset, ranking: null })(CALIBRATION_POINTS[0], [], false);
  assert.ok(without.evaluation.status === 'ok' && without.evaluation.ranks.transit === null);
});

test('a missing or broken file only marks its own source', async (t) => {
  t.mock.method(console, 'warn', () => undefined);
  const missing = await loadDataset(failing('bus.json', 'rent.json'), now);
  assert.deepEqual(missing.failedSources, [...PENDING_SOURCES, 'bus']);
  assert.equal(missing.rents, null);
  const broken = await loadDataset(
    async (file) => (file === 'hazard.json' ? { rows: 1, cols: 1 } : readCommitted(file)),
    now,
  );
  assert.deepEqual(broken.failedSources, [...PENDING_SOURCES, 'hazard']);
});

test('an empty file or an impossible hazard level is a failure, not a perfect score', async (t) => {
  t.mock.method(console, 'warn', () => undefined);
  const load = (name: string, change: (data: Record<string, never>) => unknown) =>
    loadDataset(async (file) => (file === name ? change((await readCommitted(file)) as never) : readCommitted(file)), now);
  const none = { names: { chars: '', codes: '' }, name: '', lat: '', lng: '' };
  const noLines = { counts: '', lat: '', lng: '' };
  const cells = GRID_ROWS * GRID_COLS;
  const level4 = `*4${(cells - 1).toString(36)}`;
  const cases = {
    incinerator: await load('incinerator.json', () => none),
    'one OSM kind': await load('osm.json', (d) => ({ ...d, points: { ...(d.points as unknown as object), funeral: none } })),
    'one road class': await load('osm.json', (d) => ({ ...d, roads: { ...(d.roads as unknown as object), primary: noLines } })),
    'hazard level 4': await load('hazard.json', (d) => ({ ...d, flood: level4 })),
    'no slope layer': await load('hazard.json', (d) => ({ ...d, slope: cells.toString(36) })),
    'hazard all zero': await load('hazard.json', (d) => ({ ...d, flood: cells.toString(36) })),
  };
  assert.deepEqual(
    Object.values(cases).map(({ failedSources }) => failedSources.at(-1)),
    ['incinerator', 'osm', 'osm', 'hazard', 'hazard', 'hazard'],
  );
  for (const { failedSources } of Object.values(cases)) assert.equal(failedSources.length, PENDING_SOURCES.length + 1);
  await assert.rejects(load('district.json', (d) => ({ ...d, district: cells.toString(36) })));
});

test('without the district file nothing can be scored', async () => {
  await assert.rejects(loadDataset(failing('district.json'), now));
});

test('AQI: age comes from the time zone offset, and stations without a reading are skipped', () => {
  const station = { id: '1', name: '甲', lat: 25, lng: 121.5 };
  const publishedAt = '2026-12-29T09:00:00+08:00';
  const read = readAqi(
    { publishedAt, stations: [{ ...station, aqi: null as unknown as number }, { ...station, id: '2', aqi: 41 }] },
    now,
  );
  assert.deepEqual([...read], [['2', { aqi: 41, ageHours: 3 }]]);
  assert.throws(() => readAqi({ publishedAt: 'x', stations: [{ ...station, aqi: 1 }] }, now));
});

test('the current AQI is optional: missing, broken or outdated files leave the air score alone', async () => {
  const airOf = async (aqi?: unknown) => {
    const dataset = await loadDataset(
      async (file) => {
        if (file !== 'aqi.json') return readCommitted(file);
        if (aqi === undefined) throw new Error('HTTP 404');
        return aqi;
      },
      now,
    );
    assert.deepEqual(dataset.failedSources, PENDING_SOURCES);
    const { evaluation, detail } = createEvaluator(dataset)(CALIBRATION_POINTS[0], [], true);
    assert.ok(evaluation.status === 'ok' && detail?.air.status === 'ok');
    return { score: evaluation.scores.air, station: detail.air.station.name, current: detail.air.current };
  };
  const station = { id: '11', name: '士林', lat: 25.10334, lng: 121.516664, aqi: 45 };
  const none = await airOf();
  assert.deepEqual([none.score, none.station, none.current], [75, '士林測站', null]);
  assert.deepEqual(await airOf('<!doctype html>'), none);
  assert.deepEqual(await airOf({ publishedAt: '2026-12-27T09:00:00+08:00', stations: [station] }), none);
  const fresh = await airOf({ publishedAt: '2026-12-29T09:00:00+08:00', stations: [station] });
  assert.deepEqual(fresh, { ...none, current: { stationName: '士林測站', aqi: 45, ageHours: 3, stale: false } });
});
