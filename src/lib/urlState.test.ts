import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BBOX, CALIBRATION_POINTS } from '../config/scoring.ts';
import { buildShareUrl, parseUrlState } from './urlState.ts';

const BASE = 'https://example.com/living-radar-tw/';
const VALID = 'lat=25.0478&lng=121.5170';
const POINT = { lat: 25.0478, lng: 121.517, preset: null };

function assertAllNull(queries: string[]): void {
  for (const q of queries) assert.equal(parseUrlState(q), null, `should reject: ${q}`);
}

test('accepts a coordinate pair, with or without the leading question mark', () => {
  assert.deepEqual(parseUrlState(`?${VALID}`), POINT);
  assert.deepEqual(parseUrlState(VALID), POINT);
  assert.deepEqual(parseUrlState('?lng=121.5170&lat=25.0478'), POINT);
  assert.deepEqual(parseUrlState('?lat=25&lng=121.5'), { lat: 25, lng: 121.5, preset: null });
});

test('returns null when there is nothing usable', () => {
  assertAllNull(['', '?', '?&', '?foo=1', '?LAT=25.0478&LNG=121.5170', `??${VALID}`]);
});

test('requires lat and lng together, even with a valid preset', () => {
  assertAllNull([
    '?lat=25.0478',
    '?lng=121.5170',
    '?lat=25.0478&lng',
    '?lat=&lng=121.5170',
    '?preset=ximen&lat=25.0478',
    '?preset=ximen&lng=121.5170',
  ]);
});

test('rejects anything that is not a plain decimal', () => {
  const bad = [
    '2.50478e1', '25e0', '+25.0478', '%2B25.0478', '-25.0478', '--25', ' 25.0478', '%2025.0478',
    '25.0478%20', '25.0478%0A', '25.0478%00', '0x19', '0b11001', 'Infinity', 'NaN', 'null', '25.',
    '.25', '25..04', '25.04.78', '25,0478', '25_0', '025.0478', '２５.0478',
    encodeURIComponent('２５.0478'), encodeURIComponent('٢٥.0478'), '25.0478#x', '25.0478=1',
    '25.0478;', '25.0478<script>', '1'.repeat(60), `25.${'0'.repeat(16)}`,
  ];
  for (const v of bad) {
    assertAllNull([`?lat=${v}&lng=121.5170`]);
  }
  assertAllNull(['?lat=25.0478&lng=1.21517e2', '?lat=25.0478&lng=121.5170%0A']);
});

test('enforces BBOX, edges included', () => {
  for (const lat of [BBOX.minLat, BBOX.maxLat]) {
    for (const lng of [BBOX.minLng, BBOX.maxLng]) {
      assert.deepEqual(parseUrlState(`?lat=${lat}&lng=${lng}`), { lat, lng, preset: null });
    }
  }
  assertAllNull([
    '?lat=24.66999&lng=121.5170',
    '?lat=25.30001&lng=121.5170',
    '?lat=25.0478&lng=121.27999',
    '?lat=25.0478&lng=122.01001',
    '?lat=121.5170&lng=25.0478',
    '?lat=0&lng=0',
  ]);
});

test('rounds extra decimals to 4', () => {
  assert.deepEqual(parseUrlState('?lat=25.047812345&lng=121.517049'), {
    lat: 25.0478, lng: 121.517, preset: null,
  });
});

test('accepts every preset with coordinates from CALIBRATION_POINTS', () => {
  assert.deepEqual(
    CALIBRATION_POINTS.map((p) => p.id),
    ['shilin', 'jiantan', 'taipei-main', 'ximen', 'banqiao'],
  );
  for (const { id, lat, lng } of CALIBRATION_POINTS) {
    assert.deepEqual(parseUrlState(`?preset=${id}`), { lat, lng, preset: id });
  }
});

test('rejects presets outside the whitelist, including prototype names', () => {
  assertAllNull([
    '?preset=', '?preset', '?preset=Ximen', '?preset=ximen%20', '?preset=xinyi', '?preset=0',
    '?preset=__proto__', '?preset=constructor', '?preset=toString', '?preset=hasOwnProperty',
  ]);
});

test('preset wins over valid coordinates; an invalid half rejects the whole link', () => {
  const ximen = { lat: 25.0421, lng: 121.5081, preset: 'ximen' };
  assert.deepEqual(parseUrlState(`?${VALID}&preset=ximen`), ximen);
  assert.deepEqual(parseUrlState(`?preset=ximen&${VALID}`), ximen);
  assertAllNull([`?${VALID}&preset=nope`, '?lat=99&lng=121.5170&preset=ximen']);
});

test('ignores unknown keys, including prototype names', () => {
  assert.deepEqual(parseUrlState(`?${VALID}&fbclid=IwAR0abc-_DEF`), POINT);
  assert.deepEqual(parseUrlState(`?utm_source=line&${VALID}&`), POINT);
  assert.deepEqual(parseUrlState(`?__proto__=1&constructor=2&${VALID}`), POINT);
  assertAllNull(['?__proto__=1', '?__proto__[lat]=25.0478&__proto__[lng]=121.5170']);
  assert.equal(({} as Record<string, unknown>)['lat'], undefined);
});

test('rejects duplicate keys, also when one is percent-encoded or unknown', () => {
  assertAllNull([
    `?${VALID}&lat=25.0478`,
    `?${VALID}&%6Cat=25.0478`,
    `?${VALID}&lng`,
    '?preset=ximen&preset=ximen',
    `?${VALID}&a=1&a=2`,
    `?${VALID}&__proto__=1&__proto__=2`,
  ]);
});

test('rejects malformed percent-encoding anywhere without throwing', () => {
  assertAllNull([
    '?lat=%&lng=121.5170', '?lat=25.0478&lng=121.5170%', `?${VALID}&x=%E0%A4%A`,
    `?${VALID}&%ZZ=1`, `?${VALID}&x=%FF`, '?preset=%C0%AF', '?%',
  ]);
});

test('limits the query to 512 characters, not counting the question mark', () => {
  const pad = (total: number) => `${VALID}&x=${'a'.repeat(total - VALID.length - 3)}`;
  assert.equal(pad(512).length, 512);
  // 120 was the previous limit; both sides of it must now open the shared place.
  for (const total of [120, 121, 512]) {
    assert.deepEqual(parseUrlState(`?${pad(total)}`), POINT);
    assert.deepEqual(parseUrlState(pad(total)), POINT);
  }
  assertAllNull([`?${pad(513)}`, pad(513), `?${pad(100_000)}`]);
});

test('a link shared on Facebook opens the shared place, and other rules still apply', () => {
  const id = 'Xk3vQ9_bL-7mTz2RwYc8NdPf5HsJ';
  const fbclid = `fbclid=IwZXh0bgNhZW0CMTAAAR${id.repeat(5)}_aem_${id.slice(0, 22)}`;
  assert.ok(fbclid.length > 180 && fbclid.length < 200);
  assert.deepEqual(parseUrlState(`?${VALID}&${fbclid}`), POINT);
  assert.deepEqual(parseUrlState(`?${fbclid}&${VALID}`), POINT);
  assertAllNull([
    `?${VALID}&${fbclid}&${fbclid}`,
    `?${VALID}&${fbclid}&lat=25.0478`,
    `?${VALID}&${fbclid}%`,
    `?lat=26&lng=121.5170&${fbclid}`,
    `?preset=nope&${fbclid}`,
  ]);
});

test('buildShareUrl writes 4 decimals and drops the old query and hash', () => {
  const expected = `${BASE}?lat=25.0478&lng=121.5170`;
  const p = { lat: 25.04781, lng: 121.51699 };
  for (const suffix of ['', '?', '#', '?lat=1&lat=2', '#a?b', '?a#b', '?a\n#b']) {
    assert.equal(buildShareUrl(BASE + suffix, p), expected);
  }
  assert.equal(buildShareUrl('/living-radar-tw/?a=1', p), '/living-radar-tw/?lat=25.0478&lng=121.5170');
});

test('buildShareUrl output round-trips across BBOX, edges included', () => {
  const steps = 200;
  // Last step uses the edge itself, so float error cannot push it outside.
  const at = (min: number, max: number, i: number) =>
    i === steps ? max : min + ((max - min) * i) / steps;
  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j <= steps; j++) {
      const lat = at(BBOX.minLat, BBOX.maxLat, i);
      const lng = at(BBOX.minLng, BBOX.maxLng, j);
      const parsed = parseUrlState(new URL(buildShareUrl(BASE, { lat, lng })).search);
      assert.deepEqual(parsed, {
        lat: Number(lat.toFixed(4)), lng: Number(lng.toFixed(4)), preset: null,
      });
    }
  }
  // Closest values inside each edge, which round onto it.
  const nearEdges = { lat: BBOX.maxLat - 1e-9, lng: BBOX.minLng + 1e-9 };
  assert.deepEqual(parseUrlState(new URL(buildShareUrl(BASE, nearEdges)).search), {
    lat: BBOX.maxLat, lng: BBOX.minLng, preset: null,
  });
});

test('buildShareUrl refuses points that could not round-trip', () => {
  for (const p of [
    { lat: NaN, lng: 121.5 }, { lat: 25, lng: Infinity }, { lat: 0, lng: 0 },
    { lat: 25.30001, lng: 121.5 }, { lat: 25, lng: 121.27999 },
  ]) {
    assert.throws(() => buildShareUrl(BASE, p), RangeError);
  }
});

const nameOf = (value: string) => parseUrlState(`?${VALID}&name=${value}`)?.name;
const namePart = (name: string) => buildShareUrl('', POINT, name).split('&name=')[1];

test('a place name round-trips next to the coordinates', () => {
  for (const name of [
    '大安區復興南路一段390號', '士林夜市・士林區', '7-ELEVEN 大安門市・大安區', '台大醫院（公館院區）・中正區',
    "Peter's Café (本店)・大安區", '敦化北路199巷5之1號', 'ジュンク堂・中山區', '國立臺灣大學…・大安區',
  ]) {
    const url = buildShareUrl(BASE, POINT, name);
    assert.match(url, /^[\w:/.?=&%-]+$/, 'only characters that chat apps keep inside a link');
    assert.deepEqual(parseUrlState(new URL(url).search), { ...POINT, name });
  }
  assert.equal(buildShareUrl(BASE, POINT, ''), `${BASE}?lat=25.0478&lng=121.5170`);
});

test('an invalid name is ignored and the coordinates still work', () => {
  const bad = [
    '', ' ', '・', '<img src=x>', '"大安區"', 'https://example.com', '//example', 'www.example.com', 'example.com',
    'example。com', 'example．ｃｏｍ', '請看 example. com', 'a@b', 'javascript:alert(1)', '大安區\u202e號', '大安\u200b區',
    '大安\u2066區', '大安區\u0000', '大安\u0007區', '\u3164\u3164', '\u115f', '大安區\ufeff路', '大安\u00ad區', '大安區\u{e0041}',
    'שלום', 'مرحبا', '大安區\u0301\u0301\u0301\u0301', '最安全😀', '1.1.1.1', '25.0330, 121.5654', 'example.\u0301com', '大'.repeat(31), 'a'.repeat(271),
  ];
  for (const name of bad) {
    assert.deepEqual(parseUrlState(`?${VALID}&name=${encodeURIComponent(name)}`), POINT, JSON.stringify(name));
    assert.equal(namePart(name), undefined, JSON.stringify(name));
  }
  // 編碼錯誤、在中間被截斷、重複，或只有參數名稱。
  for (const raw of ['name=%', 'name=%E5%A4', 'name=%E5%A4%A7%E5', 'name=%FF', 'name=a&name=b', 'name', 'name=', 'name=a&name', 'name=a&%6Eame=b', '%6Eame=%FF']) {
    assert.deepEqual(parseUrlState(`?${VALID}&${raw}`), POINT, raw);
  }
  // 只有名稱沒有座標、座標無效，或指定車站時，名稱沒有作用。
  assertAllNull(['?name=%E5%A4%A7', '?lat=99&lng=121.5170&name=a', '?lat=25.0478&name=a']);
  assert.deepEqual(parseUrlState('?preset=ximen&name=a'), { lat: 25.0421, lng: 121.5081, preset: 'ximen' });
});

test('whitespace is collapsed', () => {
  assert.equal(nameOf(encodeURIComponent('  大安區\n\t復興南路  ')), '大安區 復興南路');
  assert.equal(namePart('大安區 　 路'), encodeURIComponent('大安區 路'));
});

test('the longest name still leaves room for a Facebook parameter', () => {
  const longest = '大'.repeat(30);
  assert.equal(nameOf(namePart(longest)!), longest);
  const query = buildShareUrl('', POINT, longest).slice(1);
  assert.equal(query.length, 300);
  const shared = `?${query}&fbclid=${'a'.repeat(200)}`;
  assert.ok(shared.length - 1 <= 512);
  assert.deepEqual(parseUrlState(shared), { ...POINT, name: longest });
});
