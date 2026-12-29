import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BASEMAPS, basemapRequest } from './basemaps.ts';

test('basemap requests to listed origins are sent without a referrer', () => {
  for (const { styleUrl } of BASEMAPS) {
    assert.deepEqual(basemapRequest(styleUrl), { url: styleUrl, referrerPolicy: 'no-referrer' });
  }
});

test('basemap requests to any other origin are refused', () => {
  for (const url of [
    'https://example.com/tile.pbf',
    'http://tiles.openfreemap.org/planet',
    'https://tiles.openfreemap.org:8443/planet',
    'https://tiles.openfreemap.org.example.com/planet',
    'https://tiles.openfreemap.org@example.com/planet',
    '//example.com/tile.pbf',
    '/tile.pbf',
    'data:application/json,{}',
    '',
  ]) {
    assert.throws(() => basemapRequest(url), url);
  }
});
