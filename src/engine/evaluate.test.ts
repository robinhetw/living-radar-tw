import assert from 'node:assert/strict';
import { test } from 'node:test';
import { districtByCode } from '../config/districts.ts';
import { nearestDistanceM, offsetM } from '../lib/geo.ts';
import { createEvaluator } from './evaluate.ts';
import { CENTER, createFixture } from './fixture.ts';

const evaluate = createEvaluator(createFixture());

test('every axis is scored from the nearby facilities', () => {
  const { evaluation, detail } = evaluate(CENTER, [], true);
  assert.ok(evaluation.status === 'ok');
  assert.ok(Math.abs(evaluation.inputs.transit.railM! - 90) < 0.01);
  assert.equal(evaluation.inputs.transit.busStops, 2);
  assert.deepEqual(evaluation.scores, {
    transit: 57, // 50 + 30 × grow(2, 25) + 20 × grow(1, 20)
    shopping: 17, // 55/4 + 45/15
    air: 69, // 12 與 15 依 1/2000² 與 1/9000² 加權，約 12.14
    quiet: 76, // 100 − 30 × (200 − 90) / 170 − 30 × 1/6
    nuisance: 97, // 15 × (500 − 400) / 450
    disaster: 68, // 100 − 25 − 0.3 × 25
  });
  assert.equal(detail?.district.name, '中正區');
});

test('points outside the bbox, and district 0 inside it, get no scores', () => {
  const dataset = createFixture();
  dataset.grid.fill(0);
  const outside = { evaluation: { status: 'outside' }, detail: null };
  assert.deepEqual(createEvaluator(dataset)(CENTER, [], true), outside);
  assert.deepEqual(evaluate({ lat: 24.5, lng: 121.5 }, [], true), outside);
  assert.equal(districtByCode(0), null);
});

test('a failed source blanks only the axes that depend on it', () => {
  const failing = createEvaluator({ ...createFixture(), failedSources: ['osm'] });
  const { evaluation, detail } = failing(CENTER, ['hazard'], true);
  assert.ok(evaluation.status === 'ok');
  assert.deepEqual(evaluation.scores, {
    transit: 57,
    shopping: null,
    air: 69,
    quiet: null,
    nuisance: null,
    disaster: null,
  });
  assert.equal(detail?.shopping.status, 'missing');
  assert.equal(detail?.disaster.status, 'missing');
});

test('one station with several systems and stops sharing a name are listed once', () => {
  const { detail } = evaluate(CENTER, [], true);
  assert.ok(detail?.transit.status === 'ok');
  const [rail, bus] = detail.transit.groups;
  assert.deepEqual(rail?.items.map((i) => [i.name, Math.round(i.distanceM)]), [
    ['測試站（北捷、台鐵）', 90],
    ['遠處站（台鐵）', 700],
  ]);
  assert.deepEqual(bus?.items.map((i) => i.name), ['甲站', '乙站']);
});

test('a place with several samples counts once, measured to its nearest sample', () => {
  const dataset = createFixture();
  const cemetery = {
    id: dataset.facilities.length,
    kind: 'funeral' as const,
    name: '公墓',
    ...offsetM(CENTER, 0, 600),
    samples: [offsetM(CENTER, 0, 600), offsetM(CENTER, 0, 300), offsetM(CENTER, 0, 400)],
  };
  dataset.facilities.push(cemetery);
  const { evaluation, detail } = createEvaluator(dataset)(CENTER, [], true);
  assert.ok(evaluation.status === 'ok' && detail?.nuisance.status === 'ok');
  assert.ok(Math.abs(evaluation.inputs.nuisance.funeral! - 300) < 0.01);
  const group = detail.nuisance.groups.find((g) => g.kind === 'funeral');
  assert.equal(group?.total, 1);
  assert.equal(group.items[0]?.id, cemetery.id);
  assert.equal(group.items[0].lat, cemetery.lat);
  assert.equal(nearestDistanceM(CENTER, cemetery), group.items[0].distanceM);
});

test('only the road that costs the most is listed, at its nearest position', () => {
  const { evaluation, detail } = evaluate(CENTER, [], true);
  assert.ok(evaluation.status === 'ok' && detail?.quiet.status === 'ok');
  const { roads } = evaluation.inputs.quiet;
  assert.deepEqual(
    [roads!.expressway, roads!.secondary, roads!.primary].map(Math.round),
    [280, 90, Infinity],
    'a primary road beyond its reach does not count',
  );
  const [road, market, venue] = detail.quiet.groups;
  assert.equal(road?.total, 1);
  assert.equal(road.items[0]?.name, '次要幹道');
  assert.ok(Math.abs(road.penalty! - (30 * 110) / 170) < 0.01);
  assert.ok(nearestDistanceM(road.items[0], offsetM(CENTER, 90, 0)) < 0.01);
  assert.deepEqual([market?.total, market?.penalty], [0, 0]);
  assert.deepEqual([venue?.total, venue?.penalty], [1, 5], 'venues count within their own radius only');
});

test('air lists the nearest station, and the current AQI of the nearest one that has it', () => {
  const { detail } = evaluate(CENTER, [], true);
  assert.ok(detail?.air.status === 'ok');
  assert.equal(detail.air.station.name, '近的測站');
  assert.equal(detail.air.pm25.avg12, 12);
  assert.deepEqual(detail.air.range, [12, 15]);
  assert.deepEqual(detail.air.current, { stationName: '遠的測站', aqi: 100, ageHours: 1, stale: false });
});

test('unpublished rent stays null, and a rent file that failed to load is null as a whole', () => {
  assert.equal(evaluate(CENTER, [], true).detail?.rent?.studio, null);
  const failing = createEvaluator({ ...createFixture(), rents: null });
  assert.equal(failing(CENTER, [], true).detail?.rent, null);
});

test('works when no point file could be loaded', () => {
  const empty = createEvaluator({
    ...createFixture(),
    facilities: [],
    roads: [],
    airStations: new Map(),
    failedSources: ['rail', 'bus', 'youbike', 'osm', 'incinerator', 'air'],
  });
  const { evaluation } = empty(CENTER, [], true);
  assert.ok(evaluation.status === 'ok');
  assert.equal(evaluation.scores.transit, null);
  assert.equal(evaluation.scores.disaster, 68);
});
