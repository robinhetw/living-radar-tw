import assert from 'node:assert/strict';
import { test } from 'node:test';
import { districtByCode } from '../config/districts.ts';
import { CALIBRATION_POINTS } from '../config/scoring.ts';
import { findRent } from '../lib/rent.ts';
import { createEvaluator } from './evaluate.ts';
import { createFakeDataset } from './fakeData.ts';

const dataset = createFakeDataset();
const evaluate = createEvaluator(dataset);
const taipeiMain = CALIBRATION_POINTS[2];

test('calibration points fall in the expected districts and are fully scored', () => {
  const expected = ['士林區', '士林區', '中正區', '萬華區', '板橋區'];
  CALIBRATION_POINTS.forEach((point, i) => {
    const { evaluation, detail } = evaluate(point, [], true);
    assert.equal(detail?.district.name, expected[i]);
    assert.ok(evaluation.status === 'ok');
    console.log(point.name, JSON.stringify(evaluation.scores));
    for (const score of Object.values(evaluation.scores)) assert.ok(score !== null);
  });
});

test('fake data is deterministic and every name is marked as sample data', () => {
  const again = createFakeDataset();
  assert.deepEqual(again.facilities, dataset.facilities);
  assert.deepEqual(again.grid, dataset.grid);
  assert.ok(dataset.facilities.every((f) => f.name.includes('示意')));
});

test('points outside the bbox, and district 0 inside it, get no scores', () => {
  const keelung = { lat: 25.13, lng: 121.74 };
  for (const p of [{ lat: 24.5, lng: 121.5 }, keelung]) {
    assert.deepEqual(evaluate(p, [], true), { evaluation: { status: 'outside' }, detail: null });
  }
});

test('a failed source blanks only the axes that depend on it', () => {
  const { evaluation, detail } = evaluate(taipeiMain, ['bus'], true);
  assert.ok(evaluation.status === 'ok');
  assert.equal(evaluation.scores.transit, null);
  assert.notEqual(evaluation.scores.shopping, null);
  assert.equal(detail?.transit.status, 'missing');
});

test('bus stops sharing a name count once', () => {
  const { detail } = evaluate(taipeiMain, [], true);
  assert.ok(detail?.transit.status === 'ok');
  const bus = detail.transit.groups.find((g) => g.kind === 'bus');
  const names = bus?.items.map((i) => i.name) ?? [];
  assert.ok(names.length > 0);
  assert.equal(new Set(names).size, names.length);
});

test('rent lookup treats 臺 and 台 as the same character', () => {
  const record = { city: '臺北市', district: '中正區', wholeUnit: [1, 2, 3], studio: [1, 2, 3] } as const;
  assert.equal(findRent([record], { city: '台北市', name: '中正區' }), record);
  assert.equal(findRent([record], { city: '新北市', name: '中正區' }), null);
  assert.equal(districtByCode(0), null);
});
