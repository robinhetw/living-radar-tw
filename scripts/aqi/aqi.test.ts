import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test, type TestContext } from 'node:test';
import { inBbox } from '../../src/lib/geo.ts';
import { buildAqi } from './aqi.ts';
import { GENERAL_STATIONS } from './stations.ts';
import { run } from './update.ts';

const KEY = 'test-key-0123-4567-89ab-SECRET';
const NOW = Date.parse('2026-12-29T10:20:00+08:00');
type Row = Record<string, unknown>;

/** 依官方欄位說明（data.gov.tw/dataset/40448）仿造，不是真實回應。數值一律為字串。 */
const row = (siteid: string, sitename: string, county: string, over: Row = {}): Row => ({
  sitename,
  county,
  aqi: String(30 + Number(siteid)),
  pollutant: '',
  status: '良好',
  so2: '0.8',
  co: '0.31',
  o3: '32.1',
  o3_8hr: '30.5',
  pm10: '21',
  'pm2.5': '9',
  no2: '11.2',
  nox: '13',
  no: '1.8',
  wind_speed: '1.6',
  wind_direc: '75',
  publishtime: '2026/12/29 10:00:00',
  co_8hr: '0.3',
  'pm2.5_avg': '10.2',
  pm10_avg: '20',
  so2_avg: '0',
  longitude: '121.515',
  latitude: '25.05',
  siteid,
  ...over,
});
const rows = (): Row[] => [
  row('1', '基隆', '基隆市', { longitude: '121.760056', latitude: '25.129167' }),
  ...GENERAL_STATIONS.map((s) => row(s.id, s.name, s.county)),
  row('16', '大同', '臺北市'),
  row('64', '陽明', '臺北市'),
  row('67', '三重', '新北市'),
  row('70', '永和', '新北市'),
  row('84', '富貴角', '新北市'),
  row('17', '桃園', '桃園市', { longitude: '121.304383', latitude: '24.995368' }),
];
const patched = (id: string, over: Row) => rows().map((r) => (r.siteid === id ? { ...r, ...over } : r));
const build = (value: unknown, now = NOW) => buildAqi(JSON.stringify(value), now);
const ids = (value: unknown) => build(value).stations.map((s) => s.id);

test('keeps only the 13 general stations and reports +08:00 time', () => {
  const out = build(rows());
  assert.equal(out.publishedAt, '2026-12-29T10:00:00+08:00');
  assert.deepEqual(out.stations.map((s) => s.id), GENERAL_STATIONS.map((s) => s.id));
  assert.deepEqual(out.stations[0], { id: '2', name: '汐止', lat: 25.05, lng: 121.515, aqi: 32 });
  assert.deepEqual(build({ records: rows() }), out, 'the { records } envelope is accepted too');
});

test('missing or implausible AQI drops the station and never becomes 0', () => {
  for (const aqi of ['', ' ', 'ND', '-', '-1', '501', '1e2', 'NaN', null, undefined, [], true]) {
    const out = build(patched('6', { aqi }));
    assert.equal(out.stations.length, 12, String(aqi));
    assert.ok(out.stations.every((s) => s.id !== '6'));
  }
  for (const [aqi, expected] of [['0', 0], ['500', 500], [42, 42]] as const) {
    assert.equal(build(patched('6', { aqi })).stations.find((s) => s.id === '6')?.aqi, expected);
  }
});

test('drops stations with swapped, outside or missing coordinates', () => {
  for (const over of [{ longitude: '25.05', latitude: '121.515' }, { latitude: '22.6' }, { longitude: '' }]) {
    assert.equal(ids(patched('6', over)).includes('6'), false);
  }
});

test('drops a station whose id was reassigned', () => {
  assert.equal(ids(patched('6', { sitename: '別站' })).includes('6'), false);
  assert.equal(ids(patched('6', { county: '桃園市' })).includes('6'), false);
});

test('older rows are not published under the latest time', () => {
  assert.equal(ids(patched('6', { publishtime: '2026/12/29 09:00:00' })).includes('6'), false);
  const withHistory = [...rows(), ...rows().map((r) => ({ ...r, aqi: '499', publishtime: '2026/12/29 09:00:00' }))];
  assert.deepEqual(build(withHistory), build(rows()));
});

test('duplicate rows: identical ones collapse, conflicting ones are dropped', () => {
  const extra = (aqi: string) => [...rows(), row('6', '板橋', '新北市', { aqi })];
  assert.equal(ids(extra('36')).filter((id) => id === '6').length, 1);
  assert.equal(ids(extra('99')).includes('6'), false);
});

test('rejects implausible publish times', () => {
  const at = (publishtime: unknown) => () => build(rows().map((r) => ({ ...r, publishtime })));
  assert.throws(at('2026/12/29 11:00:00'), /未來/);
  assert.throws(at('2026/12/28 10:00:00'), /超過 24 小時/);
  for (const bad of ['', '2026/02/30 10:00:00', '2026/12/29 25:00:00', '29/12/2026 10:00', null]) {
    assert.throws(at(bad), /沒有任何有效/, String(bad));
  }
  assert.equal(build(rows().map((r) => ({ ...r, publishtime: '2026-12-29 10:00' }))).stations.length, 13);
});

test('requires a minimum number of valid stations in each city', () => {
  const without = (...gone: string[]) => rows().map((r) => (gone.includes(String(r.siteid)) ? { ...r, aqi: 'ND' } : r));
  assert.equal(ids(without('11', '12', '2', '4', '5')).length, 8);
  assert.throws(() => build(without('11', '12', '13')), /臺北市有效測站只有 2 站/);
  assert.throws(() => build(without('2', '4', '5', '6')), /新北市有效測站只有 4 站/);
});

test('rejects bodies that are not a usable record list', () => {
  for (const text of ['', '<html></html>', '[{"siteid":']) assert.throws(() => buildAqi(text, NOW), /JSON/);
  for (const value of [{}, null, 'x', { records: 'no' }]) assert.throws(() => build(value), /沒有資料列/);
  for (const value of [[], [null, 1, 'x']]) assert.throws(() => build(value), /沒有任何有效/);
});

test('station list matches the prepared station metadata', (t) => {
  const path = 'raw-data/data-prep/air-quality.json';
  if (!existsSync(path)) return t.skip('raw-data is not available');
  const source = JSON.parse(readFileSync(path, 'utf8')) as { siteId: string; name: string; county: string; siteType: string; lat: number; lng: number }[];
  const general = source.filter((s) => s.siteType === '一般站');
  assert.deepEqual(general.map((s) => ({ id: s.siteId, name: s.name, county: s.county })), [...GENERAL_STATIONS]);
  assert.ok(general.every(inBbox));
});

// ---- 下載與寫檔：以本機 HTTP 伺服器代替環境部 API

let dir = '';
before(() => void (dir = mkdtempSync(join(tmpdir(), 'aqi-'))));
after(() => rmSync(dir, { recursive: true, force: true }));

/** 執行一次更新，回傳結束代碼、所有輸出與伺服器收到的請求數。輸出檔預先放入舊內容。 */
async function scenario(t: TestContext, listener: RequestListener) {
  const printed: string[] = [];
  for (const method of ['log', 'error', 'warn', 'info', 'debug'] as const) {
    t.mock.method(console, method, (...args: unknown[]) => void printed.push(args.map(String).join(' ')));
  }
  const urls: string[] = [];
  const server = createServer((req, res) => {
    urls.push(req.url ?? '');
    listener(req, res);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const out = join(dir, 'aqi.json');
  writeFileSync(out, 'previous');
  const code = await run({
    key: KEY,
    out,
    endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}/aqi`,
    retryDelayMs: 1,
  });
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
  const text = printed.join('\n');
  assert.ok(!text.includes(KEY) && !/api_key|https?:/.test(text), `output leaks the request: ${text}`);
  assert.deepEqual(readdirSync(dir), ['aqi.json'], 'no temp file is left behind');
  return { code, text, urls, file: readFileSync(out, 'utf8') };
}
const fresh = () => {
  const hour = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 13).replaceAll('-', '/').replace('T', ' ');
  return JSON.stringify(rows().map((r) => ({ ...r, publishtime: `${hour}:00:00` })));
};

test('writes the file after a valid response', async (t) => {
  const r = await scenario(t, (_, res) => res.end(fresh()));
  assert.equal(r.code, 0);
  assert.equal(JSON.parse(r.file).stations.length, 13);
  assert.ok(!r.file.includes(KEY));
  assert.ok(r.urls[0]?.includes(`api_key=${KEY}`), 'the key reaches the API itself');
});

test('does not follow redirects, so the key never reaches another host', async (t) => {
  const r = await scenario(t, (req, res) => res.writeHead(302, { location: `/elsewhere?${req.url?.split('?')[1]}` }).end());
  assert.deepEqual([r.code, r.file, r.urls.length], [1, 'previous', 1]);
  assert.match(r.text, /HTTP 302/);
});

test('error bodies that echo the key are not printed', async (t) => {
  const r = await scenario(t, (_, res) => res.end(`api_key ${KEY} is invalid`));
  assert.deepEqual([r.code, r.file, r.urls.length], [1, 'previous', 3]);
  const denied = await scenario(t, (_, res) => res.writeHead(403).end(KEY));
  assert.deepEqual([denied.code, denied.file, denied.urls.length], [1, 'previous', 1]);
});

test('stops reading at the size cap', async (t) => {
  let sent = 0;
  const r = await scenario(t, (_, res) => {
    const chunk = Buffer.alloc(64 * 1024, 32);
    const push = () => {
      while (!res.destroyed && sent < 50_000_000) {
        sent += chunk.length;
        if (!res.write(chunk)) return void res.once('drain', push);
      }
      res.end();
    };
    push();
  });
  assert.deepEqual([r.code, r.file], [1, 'previous']);
  assert.match(r.text, /大小上限/);
  assert.ok(sent < 50_000_000, 'the connection was dropped early');
});

test('retries transient failures, then succeeds', async (t) => {
  let calls = 0;
  const r = await scenario(t, (req, res) => {
    calls++;
    if (calls === 1) req.socket.destroy();
    else if (calls === 2) res.writeHead(503).end();
    else res.end(fresh());
  });
  assert.deepEqual([r.code, calls], [0, 3]);
});

test('a truncated or invalid response leaves the previous file untouched', async (t) => {
  const r = await scenario(t, (_, res) => res.end(fresh().slice(0, 500)));
  assert.deepEqual([r.code, r.file], [1, 'previous']);
  const few = await scenario(t, (_, res) => res.end('[]'));
  assert.deepEqual([few.code, few.file, few.urls.length], [1, 'previous', 1]);
});

test('the command fails cleanly without a usable key and makes no request', () => {
  const out = join(dir, 'cli.json');
  const cli = (key?: string) => {
    const env = { ...process.env, MOENV_API_KEY: key };
    if (key === undefined) delete env.MOENV_API_KEY;
    return spawnSync(process.execPath, ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'scripts/aqi/update.ts', out], {
      env,
      encoding: 'utf8',
      windowsHide: true,
    });
  };
  const missing = cli();
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /未設定環境變數 MOENV_API_KEY/);
  const malformed = cli('bad key\nwith newline');
  assert.equal(malformed.status, 1);
  assert.ok(!(malformed.stdout + malformed.stderr).includes('bad key'));
  assert.equal(existsSync(out), false);
});
