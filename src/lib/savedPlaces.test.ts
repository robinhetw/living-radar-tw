import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findSaved, MAX_SAVED, parseSaved, putFirst, readSaved, without, writeSaved, type SavedPlace } from './savedPlaces.ts';

const place = (i: number, name = `地點${i}`): SavedPlace => ({ lat: Number((25 + i / 1000).toFixed(4)), lng: 121.5, name });
const names = (places: SavedPlace[] | null) => places?.map((p) => p.name);
const HOME = place(1, '家');
const WORK = place(2, '公司');

test('損壞或被改過的內容略過，不會中斷', () => {
  for (const text of [null, '', '{', 'null', '5', '"x"', '{"a":1}', '[]']) assert.deepEqual(parseSaved(text), []);
  const mixed = [
    null,
    3,
    { ...HOME, lat: '25.001' },
    { ...HOME, lat: 22.6 },
    { ...HOME, name: '' },
    { ...HOME, name: { a: 1 } },
    { lat: null, lng: 121.5, name: '家' },
    HOME,
    { ...HOME, name: '重複' },
    { ...WORK, name: '  \u202e公司\n', extra: 1 },
  ];
  assert.deepEqual(parseSaved(JSON.stringify(mixed)), [HOME, WORK]);
  const many = Array.from({ length: 50 }, (_, i) => place(i));
  assert.equal(parseSaved(JSON.stringify(many)).length, MAX_SAVED);
});

test('新增、改名與使用都移到最前面，同一位置只留一筆', () => {
  const list = putFirst([HOME], WORK)!;
  assert.deepEqual(names(list), ['公司', '家']);
  assert.deepEqual(names(putFirst(list, { ...HOME, name: '老家' })), ['老家', '公司']);
  // 位置以分享連結的精度比對。
  assert.deepEqual(names(putFirst(list, { lat: 25.00102, lng: 121.50003, name: '新家' })), ['新家', '公司']);
  assert.equal(findSaved(list, { lat: 25.00102, lng: 121.50003 })?.name, '家');
  assert.equal(findSaved(list, place(9)), undefined);
  assert.deepEqual(names(without(list, WORK)), ['家']);
});

test('存滿後不能新增，但可以改名', () => {
  const full = Array.from({ length: MAX_SAVED }, (_, i) => place(i));
  assert.equal(putFirst(full, place(99)), null);
  assert.equal(putFirst(full, { ...full[5]!, name: '改名' })?.length, MAX_SAVED);
});

test('儲存空間無法使用時不會拋出例外', () => {
  // Node 沒有 localStorage，與瀏覽器封鎖時一樣會拋出例外。
  assert.deepEqual(readSaved(), []);
  assert.equal(writeSaved([HOME]), false);
});
