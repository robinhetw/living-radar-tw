import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BBOX } from '../config/scoring.ts';
import { cellCenter, cellIndex, decodeCell, encodeCell, GRID_COLS, GRID_ROWS, type Level } from './grid.ts';

test('grid size matches the PRD estimate', () => {
  assert.deepEqual([GRID_ROWS, GRID_COLS], [702, 737]);
});

test('every field survives a round trip through Uint16Array', () => {
  const cells = new Uint16Array(1);
  for (let district = 0; district <= 63; district++) {
    for (const liquefaction of [0, 1, 2, 3] as Level[]) {
      for (const flood of [0, 1, 2, 3] as Level[]) {
        for (const slope of [0, 1, 2, 3] as Level[]) {
          cells[0] = encodeCell({ district, liquefaction, flood, slope });
          assert.deepEqual(decodeCell(cells[0]), { district, liquefaction, flood, slope });
          assert.equal(cells[0] >> 12, 0, 'reserved bits stay 0');
        }
      }
    }
  }
});

test('bit layout is fixed: district 0-5, liquefaction 6-7, flood 8-9, slope 10-11', () => {
  assert.equal(encodeCell({ district: 41, liquefaction: 0, flood: 0, slope: 0 }), 41);
  assert.equal(encodeCell({ district: 0, liquefaction: 3, flood: 0, slope: 0 }), 0b11 << 6);
  assert.equal(encodeCell({ district: 0, liquefaction: 0, flood: 3, slope: 0 }), 0b11 << 8);
  assert.equal(encodeCell({ district: 0, liquefaction: 0, flood: 0, slope: 3 }), 0b11 << 10);
});

test('rejects district codes that do not fit in 6 bits', () => {
  for (const district of [-1, 64, 1.5, NaN]) {
    assert.throws(() => encodeCell({ district, liquefaction: 0, flood: 0, slope: 0 }), RangeError);
  }
});

test('cellIndex covers the bbox edges and returns null outside', () => {
  assert.equal(cellIndex({ lat: BBOX.minLat, lng: BBOX.minLng }), 0);
  const last = cellIndex({ lat: BBOX.maxLat, lng: BBOX.maxLng });
  assert.ok(last !== null && last < GRID_ROWS * GRID_COLS);
  assert.equal(cellIndex({ lat: BBOX.minLat - 0.001, lng: 121.5 }), null);
  assert.equal(cellIndex({ lat: 25, lng: BBOX.maxLng + 0.001 }), null);
  assert.equal(cellIndex({ lat: NaN, lng: 121.5 }), null);
});

test('cellCenter and cellIndex agree', () => {
  for (const [row, col] of [[0, 0], [1, 0], [350, 400], [700, 736]] as const) {
    assert.equal(cellIndex(cellCenter(row, col)), row * GRID_COLS + col);
  }
});
