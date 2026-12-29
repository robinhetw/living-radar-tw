import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPublished } from './publish.ts';

const NOW = Date.parse('2026-12-29T23:00:00+08:00');
const station = { id: '11', name: '士林', lat: 25.10334, lng: 121.51666, aqi: 52 };
const file = { publishedAt: '2026-12-29T22:00:00+08:00', stations: [station] };
const read = (value: unknown) => readPublished(JSON.stringify(value), NOW);

test('a valid file passes and unknown fields are dropped', () => {
  assert.deepEqual(read(file), file);
  assert.deepEqual(read({ ...file, extra: 1, stations: [{ ...station, note: '<b>' }] }), file);
});

test('anything malformed, expired or unknown is rejected', () => {
  const bad = [
    null, [], {}, { ...file, stations: [] }, { ...file, stations: [null] }, { ...file, stations: [station, station] },
    { ...file, publishedAt: '2026-12-28T22:00:00+08:00' }, { ...file, publishedAt: '2026-12-30T22:00:00+08:00' },
    { ...file, publishedAt: 'today' }, { ...file, stations: [{ ...station, aqi: 501 }] },
    { ...file, stations: [{ ...station, aqi: '52' }] }, { ...file, stations: [{ ...station, name: '別站' }] },
  ];
  for (const value of bad) assert.equal(read(value), null, JSON.stringify(value));
  assert.equal(readPublished('{', NOW), null);
  assert.equal(readPublished(JSON.stringify(file) + ' '.repeat(20_000), NOW), null);
});
