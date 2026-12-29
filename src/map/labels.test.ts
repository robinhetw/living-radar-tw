import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StyleSpecification } from 'maplibre-gl';
import { withChineseLabels } from './labels.ts';

/** 只取測試需要的圖層欄位。 */
function localize(textField: unknown, type = 'symbol'): unknown {
  const layer = { id: 'x', type, source: 's', layout: { 'text-field': textField, 'text-size': 12 } };
  const style = { version: 8, sources: {}, layers: [layer] } as unknown as StyleSpecification;
  const before = structuredClone(style);
  const [result] = withChineseLabels(style).layers as unknown as (typeof layer)[];
  assert.deepEqual(style, before, 'input is not modified');
  assert.equal(result?.layout['text-size'], 12, 'other layout properties stay');
  return result?.layout['text-field'];
}

const chinese = (fallback: unknown) => ['coalesce', ['get', 'name:zh-Hant'], ['get', 'name'], fallback];

test('OpenFreeMap: bilingual name becomes the fallback', () => {
  const original = [
    'case',
    ['has', 'name:nonlatin'],
    ['concat', ['get', 'name:latin'], '\n', ['get', 'name:nonlatin']],
    ['coalesce', ['get', 'name_en'], ['get', 'name']],
  ];
  assert.deepEqual(localize(original), chinese(original));
});

test('Carto: zoom step stays outermost and every output is rewritten', () => {
  const english = ['coalesce', ['get', 'name:en'], ['get', 'name']];
  const local = ['concat', ['get', 'name'], ' ', ['get', 'name2']];
  assert.deepEqual(localize(['step', ['zoom'], english, 13, local]), [
    'step',
    ['zoom'],
    chinese(english),
    13,
    chinese(local),
  ]);
});

test('road refs, house numbers, mixed fields and plain text are untouched', () => {
  for (const field of [
    ['to-string', ['get', 'ref']],
    ['get', 'addr_housenumber'],
    ['concat', ['get', 'name'], ['get', 'ref']],
    '',
    undefined,
  ]) {
    assert.deepEqual(localize(field), field);
  }
});

test('only symbol layers are rewritten', () => {
  assert.deepEqual(localize(['get', 'name'], 'line'), ['get', 'name']);
});
