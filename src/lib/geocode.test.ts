import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { District } from '../config/districts.ts';
import { BUSY_PAUSE_MS, GEOCODER_GAP_MS } from '../config/geocoder.ts';
import { parseAddress } from './address.ts';
import { cleanText, GeocodeError, parseCandidates, parseRoadName, searchPlaces, type Place } from './geocode.ts';
import { createNominatim } from './nominatim.ts';
import { createRequestQueue } from './requestQueue.ts';

const query = (text: string) => parseAddress(text).query;
const DAAN: District = { city: '台北市', name: '大安區' };

const item = (address: object, extra: object = {}) => ({
  lat: '25.0337218',
  lon: '121.5433793',
  name: '',
  address: { suburb: '大安區', city: '臺北市', ...address },
  ...extra,
});
const HOUSE = item({ house_number: '390號', road: '復興南路一段', postcode: '106095' });
const ROAD = item({ road: '復興南路一段' }, { name: '復興南路一段' });
const KAOHSIUNG = item({ suburb: '三民區', city: '高雄市' }, { name: '高雄車站', lat: '22.6394', lon: '120.304' });

/** 依序回覆 replies；雙北以緯度大於 24 代替網格。 */
function services(...replies: unknown[][]) {
  const calls: [string, boolean][] = [];
  return {
    calls,
    search: async (text: string, isBounded: boolean) => {
      calls.push([text, isBounded]);
      return parseCandidates(replies.shift());
    },
    locate: async (positions: { lat: number }[]) => positions.map(({ lat }) => (lat > 24 ? DAAN : null)),
  };
}
const run = (text: string, s: ReturnType<typeof services>) => searchPlaces(text, s, new AbortController().signal);
const labels = (places: Place[]) => places.map((p) => p.city + p.name);

test('門牌數字前後補空格，全形、郵遞區號、鄰里與樓層一併整理', () => {
  for (const text of [
    '台北市大安區復興南路一段390號',
    ' 台北市大安區復興南路一段 390 號 ',
    '台北市大安區復興南路一段３９０號５樓之１',
    '106台北市大安區復興南路一段390號',
    '10665 台北市大安區復興南路 一段390 號地下1樓',
    '台北市大安區復興南路一段390號B1',
    '台北市大安區復興南路一段390號 b2-1',
    '台北市大安區復興南路一段390號3樓',
    '台北市大安區復興南路一段390號地下室',
    '台北市大安區和安里5鄰復興南路一段390號（近捷運站）',
  ]) {
    assert.equal(query(text), '台北市大安區復興南路一段 390 號', text);
  }
});

test('巷弄與路名相連，之號兩種寫法結果相同', () => {
  assert.equal(query('民生東路五段 69 巷 2 弄 1 號'), '民生東路五段69巷2弄 1 號');
  assert.equal(query('復興南路 1 段390號'), '復興南路1段 390 號');
  for (const text of ['敦化北路199巷5之1號', '敦化北路199巷5-1號', '敦化北路199巷5號之1', '敦化北路199巷5號之1二樓']) {
    assert.deepEqual(parseAddress(text), {
      query: '敦化北路199巷 5 之 1 號',
      house: { road: '敦化北路199巷', key: '5-1' },
    });
  }
  assert.deepEqual(parseAddress('市民大道六段8號').house, { road: '市民大道六段', key: '8' });
});

test('路名、路線與出口的號碼不是門牌', () => {
  for (const text of [
    '國道1號',
    '國道3號',
    '台64線',
    '8號公園',
    '中山路10號BOT案',
    '台北車站5號出口',
    '市民大道四段2號出口',
    '中山路1號公園',
    '民生東路五段69巷',
    '101大樓',
    '士林夜市',
    '',
  ]) {
    assert.deepEqual(parseAddress(text), { query: text, house: null });
  }
});

test('很長的輸入也能很快處理完', () => {
  const start = performance.now();
  parseAddress('路1'.repeat(50));
  parseAddress('路 '.repeat(50));
  parseAddress(`路${'1'.repeat(98)}`);
  assert.ok(performance.now() - start < 50);
});

test('地名依臺灣的順序組成，同門牌只留一筆', async () => {
  const same = { ...HOUSE, address: { ...HOUSE.address, postcode: '106466' } };
  const result = await run('復興南路一段390號', services([HOUSE, same]));
  assert.ok(result.status === 'found' && result.match === 'exact');
  assert.deepEqual(labels(result.places), ['臺北市大安區復興南路一段390號']);

  const market = item({ suburb: '士林區' }, { name: '士林夜市' });
  const shops = ['一', '二'].map((n) => item({ road: `和平東路${n}段` }, { name: '書店' }));
  const district = item({}, { name: '大安區' });
  const list = async (text: string, ...items: object[]) => {
    const found = await run(text, services(items));
    assert.ok(found.status === 'found' && found.match === 'exact');
    return found.places.map((p) => [p.city + p.name, p.road]);
  };
  assert.deepEqual(await list('士林夜市', market), [['士林夜市・士林區', '']]);
  assert.deepEqual(await list('書店', ...shops, shops[0]!), [
    ['書店・大安區', '和平東路一段'],
    ['書店・大安區', '和平東路二段'],
  ]);
  assert.deepEqual(await list('大安區', district), [['臺北市大安區', '']]);
});

test('找不到門牌時改查路段，並標明不是門牌位置', async () => {
  const s = services([], [ROAD, ROAD]);
  const result = await run('復興南路一段999號', s);
  assert.deepEqual(s.calls, [['復興南路一段 999 號', true], ['復興南路一段', true]]);
  assert.ok(result.status === 'found' && result.match === 'road');
  assert.deepEqual(labels(result.places), ['臺北市大安區復興南路一段']);
  // 回傳的是別的門牌，也視為找不到，而且不顯示那個門牌。
  const other = await run('復興南路一段999號', services([HOUSE], [HOUSE]));
  assert.ok(other.status === 'found' && other.match === 'road');
  assert.deepEqual(labels(other.places), ['臺北市大安區復興南路一段']);
});

test('雙北查無結果時再查全臺灣；最多三次連線', async () => {
  const s = services([], [KAOHSIUNG]);
  assert.deepEqual(await run('高雄車站', s), { status: 'outside' });
  assert.deepEqual(s.calls, [['高雄車站', true], ['高雄車站', false]]);
  // 矩形範圍內的基隆與桃園由網格排除，不必再查一次。
  const keelung = services([{ ...KAOHSIUNG, name: '基隆車站' }]);
  assert.deepEqual(await run('基隆車站', keelung), { status: 'outside' });
  assert.equal(keelung.calls.length, 1);
  const none = services([], [], []);
  assert.deepEqual(await run('不存在路1號', none), { status: 'none' });
  assert.equal(none.calls.length, 3);
});

test('先列出的都在基隆或桃園時，仍找得到後面的雙北結果，最多顯示 5 筆', async () => {
  const road = (district: string, city: string, lat: string) =>
    item({ road: '中正路', suburb: district, city }, { name: '中正路', lat });
  const outside = Array.from({ length: 30 }, () => road('中正區', '基隆市', '22'));
  const names = ['板橋區', '新店區', '三重區', '永和區', '蘆洲區', '淡水區', '泰山區'];
  const inside = names.map((name) => road(name, '新北市', '25'));
  const result = await run('中正路', services([...outside, ...inside]));
  assert.ok(result.status === 'found' && result.match === 'exact');
  assert.deepEqual(labels(result.places), names.slice(0, 5).map((name) => `新北市${name}中正路`));
});

test('完全相符的結果排在名稱相關的結果前面', async () => {
  const related = Array.from({ length: 6 }, (_, i) => item({}, { name: `士林第${i}市場` }));
  const result = await run('士林夜市', services([...related, item({ suburb: '士林區' }, { name: '士林夜市' })]));
  assert.ok(result.status === 'found');
  assert.equal(result.places[0]!.name, '士林夜市・士林區');
});

test('本站的行政區資料沒有載入時，不歸咎於搜尋服務', async () => {
  const s = { ...services([HOUSE]), locate: () => Promise.reject(new Error('Engine failed')) };
  await assert.rejects(searchPlaces('大安區', s, new AbortController().signal), { reason: 'district' });
});

test('只有部分文字相符時不算找到', async () => {
  // 實際情形：限定雙北查「高雄車站」，會得到高雄銀行與高雄黑輪大王。
  const bank = item({ road: '博愛路' }, { name: '高雄銀行' });
  const kaohsiung = services([bank], [KAOHSIUNG]);
  assert.deepEqual(await run('高雄車站', kaohsiung), { status: 'outside' });
  assert.equal(kaohsiung.calls.length, 2);
  // 全臺灣也沒有相符的，才列出相近的結果。
  const similar = await run('高雄車站', services([bank], [bank]));
  assert.ok(similar.status === 'found' && similar.match === 'similar');
  assert.deepEqual(labels(similar.places), ['高雄銀行・大安區']);
  // 名稱毫無關係的結果去掉，相關的保留。
  const hall = item({ suburb: '板橋區', city: '新北市' }, { name: '新北市政府大樓' });
  const police = item({ suburb: '淡水區', city: '新北市' }, { name: '新北市政府警察局' });
  const peak = item({ suburb: '土城區', city: '新北市' }, { name: '石門內尖山東峰' });
  const city = await run('新北市政府', services([hall, peak, police]));
  assert.ok(city.status === 'found');
  assert.deepEqual(labels(city.places), ['新北市政府大樓・板橋區', '新北市政府警察局・淡水區']);
});

test('門牌號碼相同但路名或縣市不同，不算找到', async () => {
  const text = '高雄市三民區復興南路一段390號';
  assert.deepEqual(await run(text, services([HOUSE], [ROAD], [])), { status: 'none' });
  const there = item({ suburb: '三民區', city: '高雄市', road: '復興南路一段' }, { lat: '22.6' });
  assert.deepEqual(await run(text, services([HOUSE], [ROAD], [there])), { status: 'outside' });
  const one = await run('臺北市大安區復興南路1段390號', services([HOUSE]));
  assert.ok(one.status === 'found' && one.match === 'exact');
});

test('回應不可信：格式不對就拒絕，單筆錯誤則略過', () => {
  const bad = [null, 1, 'x', {}, { lat: 'NaN', lon: '121' }, { lat: '95', lon: '121' }, { lat: [], lon: {} }];
  for (const data of [null, {}, 'text', { error: 'x' }, bad]) {
    assert.throws(() => parseCandidates(data), GeocodeError);
  }
  assert.deepEqual(parseCandidates([]), []);
  const [only, ...rest] = parseCandidates([
    ...bad,
    item({ road: { a: 1 }, house_number: '1號<b>', suburb: '中正區', city: '基隆市' }, { name: ['x'] }),
  ]);
  assert.equal(rest.length, 0);
  assert.deepEqual([only!.name, only!.road, only!.house, only!.district], ['', '', '', null]);
  assert.equal(parseCandidates(Array(1000).fill(HOUSE)).length, 40);
});

test('文字移除控制與方向字元，並限制長度', () => {
  assert.equal(cleanText('  士林\u202e夜市\u0000\n '), '士林 夜市');
  assert.equal(cleanText('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>');
  assert.equal([...cleanText('𠮷'.repeat(300))].length, 40);
  assert.equal(cleanText(5), '');
});

test('反向查詢只採用一般路名，其餘交給行政區', () => {
  const at = { lat: 25.0337, lng: 121.5434 };
  const name = (road: unknown, extra: object = {}) => parseRoadName(item({ road }, extra), at);
  assert.equal(name('信義路三段'), '大安區信義路三段');
  for (const road of ['羅斯福路三段128巷35弄', '市民大道四段', '象山步道', '中正橋', '永康街']) {
    assert.equal(name(road), `大安區${road}`);
  }
  for (const road of ['信義路出口匝道', '板橋車站地下一樓', '台北地下街', '第二月台', '建國高架道路入口', '行人天橋', '機車引道', '', undefined, 5]) {
    assert.equal(name(road), '', String(road));
  }
  // 太遠的路，以及不是雙北的行政區。
  assert.equal(name('環山路', { lat: '25.0360' }), '');
  assert.equal(parseRoadName(item({ road: '義一路', suburb: '中正區', city: '基隆市' }), at), '');
  assert.equal(parseRoadName({ error: 'Unable to geocode' }, at), '');
  for (const bad of [null, [], 'x', { lat: 'x' }]) assert.throws(() => parseRoadName(bad, at), GeocodeError);
});

// ---------------------------------------------------------------- 連線

function fakeClock() {
  let time = 1000;
  return { now: () => time, sleep: async (ms: number) => void (time += ms) };
}

test('佇列一次一個，兩次開始至少相隔指定時間；取消的不執行', async () => {
  const clock = fakeClock();
  const enqueue = createRequestQueue(1000, clock);
  const { signal } = new AbortController();
  const starts: number[] = [];
  let running = 0;
  const task = async () => {
    assert.equal(++running, 1);
    starts.push(clock.now());
    await clock.sleep(300);
    running--;
  };
  const failing = async () => {
    await task();
    throw new Error('x');
  };
  const cancelled = new AbortController();
  const results = await Promise.allSettled([
    enqueue(task, signal),
    enqueue(failing, signal),
    enqueue(task, cancelled.signal),
    enqueue(task, signal),
    Promise.resolve(cancelled.abort()),
  ]);
  assert.deepEqual(results.map((r) => r.status), ['fulfilled', 'rejected', 'rejected', 'fulfilled', 'fulfilled']);
  assert.deepEqual(starts, [1000, 2000, 3000]);
});

function client(respond: (url: URL, init: RequestInit) => Response | Promise<Response>, storage?: () => Storage) {
  const requests: { url: URL; init: RequestInit; at: number }[] = [];
  const clock = fakeClock();
  const saved = new Map<string, string>();
  const memory = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
  } as Storage;
  const nominatim = createNominatim({
    fetch: async (input, init) => {
      const url = new URL(String(input));
      requests.push({ url, init: init!, at: clock.now() });
      return respond(url, init!);
    },
    clock,
    storage: storage ?? (() => memory),
  });
  return { nominatim, requests, saved };
}
const { signal } = new AbortController();
const json = (data: unknown) => new Response(JSON.stringify(data));

test('查詢的參數與來源設定符合使用規範', async () => {
  const { nominatim, requests } = client(() => json([]));
  await nominatim.search('士林夜市', true, signal);
  await nominatim.search('士林夜市', false, signal);
  const [bounded, anywhere] = requests;
  assert.equal(bounded!.url.origin + bounded!.url.pathname, 'https://nominatim.openstreetmap.org/search');
  assert.deepEqual(Object.fromEntries(bounded!.url.searchParams), {
    q: '士林夜市',
    format: 'jsonv2',
    limit: '40',
    addressdetails: '1',
    countrycodes: 'tw',
    'accept-language': 'zh-TW',
    viewbox: '121.28,25.3,122.01,24.67',
    bounded: '1',
  });
  assert.equal(anywhere!.url.searchParams.has('bounded'), false);
  assert.equal(bounded!.init.referrerPolicy, 'origin');
  assert.equal(bounded!.init.credentials, 'omit');
  assert.equal(bounded!.init.cache, 'no-store');
  assert.ok(anywhere!.at - bounded!.at >= GEOCODER_GAP_MS && GEOCODER_GAP_MS >= 1000);
});

test('反向查詢只送出捨入後的座標', async () => {
  const { nominatim, requests } = client(() => json(ROAD));
  const name = await nominatim.reverse({ lat: 25.03372184, lng: 121.54337934 }, signal);
  assert.equal(name, '大安區復興南路一段');
  const { pathname, searchParams } = requests[0]!.url;
  assert.equal(pathname, '/reverse');
  assert.deepEqual([searchParams.get('lat'), searchParams.get('lon')], ['25.0337', '121.5434']);
  assert.equal(requests[0]!.init.referrerPolicy, 'origin');
  assert.equal(requests[0]!.init.cache, 'no-store');
});

test('結果與查無結果都快取，錯誤與格式不對的回應不快取', async () => {
  const { nominatim, requests, saved } = client(() => json([]));
  await nominatim.search('甲', true, signal);
  assert.deepEqual(await nominatim.search('甲', true, signal), []);
  assert.equal(requests.length, 1);
  // 快取被改壞時重新查詢。
  for (const key of saved.keys()) saved.set(key, '{"a":');
  await nominatim.search('甲', true, signal);
  assert.equal(requests.length, 2);

  const broken = client(() => json({ error: 'x' }));
  await assert.rejects(broken.nominatim.search('甲', true, signal), { reason: 'invalid' });
  assert.equal(broken.saved.size, 0);
});

test('儲存空間遭封鎖時照常查詢', async () => {
  const blocked = client(() => json([]), () => {
    throw new DOMException('blocked', 'SecurityError');
  });
  assert.deepEqual(await blocked.nominatim.search('甲', true, signal), []);
});

test('錯誤分類，而且不自動重試', async () => {
  const cases: [() => Response, string][] = [
    [() => new Response('', { status: 429 }), 'busy'],
    [() => new Response('', { status: 403 }), 'busy'],
    [() => new Response('', { status: 500 }), 'invalid'],
    [() => new Response('<html>'), 'invalid'],
    [() => new Response(`[${' '.repeat(200_001)}]`), 'invalid'],
    [
      () => {
        throw new TypeError('Failed to fetch');
      },
      'network',
    ],
  ];
  for (const [respond, reason] of cases) {
    const { nominatim, requests, saved } = client(respond);
    await assert.rejects(nominatim.search('甲', true, signal), { reason });
    assert.equal(requests.length, 1);
    assert.equal(saved.size, 0);
  }
});

test('服務太忙或拒絕時，暫停自動查路名一段時間；仍可手動搜尋', async () => {
  for (const status of [429, 403]) {
    let time = 0;
    const paths: string[] = [];
    let reply = () => new Response('', { status });
    const nominatim = createNominatim({
      fetch: async (input) => {
        paths.push(new URL(String(input)).pathname);
        return reply();
      },
      clock: { now: () => time, sleep: async (ms) => void (time += ms) },
      storage: () => ({ getItem: () => null, setItem: () => undefined }),
    });
    const here = { lat: 25.0337, lng: 121.5434 };
    // 第二筆在排隊時第一筆被擋下，也不送出。
    const queued = await Promise.allSettled([nominatim.reverse(here, signal), nominatim.reverse(here, signal)]);
    assert.deepEqual(queued.map((r) => r.status), ['rejected', 'rejected']);
    assert.deepEqual(paths, ['/reverse']);
    reply = () => json([]);
    assert.deepEqual(await nominatim.search('甲', true, signal), []);
    await assert.rejects(nominatim.reverse(here, signal), { reason: 'busy' });
    assert.deepEqual(paths, ['/reverse', '/search']);
    time += BUSY_PAUSE_MS;
    reply = () => json(ROAD);
    assert.equal(await nominatim.reverse(here, signal), '大安區復興南路一段');
  }
});

test('取消進行中的路名查詢後，搜尋接著送出，仍保持間隔', async () => {
  const { nominatim, requests } = client((url, init) =>
    url.pathname === '/search'
      ? json([])
      : new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')))),
  );
  const lookup = new AbortController();
  const name = nominatim.reverse({ lat: 25.0337, lng: 121.5434 }, lookup.signal);
  const found = nominatim.search('甲', true, signal);
  await Promise.resolve();
  lookup.abort();
  await assert.rejects(name, { name: 'AbortError' });
  assert.deepEqual(await found, []);
  assert.deepEqual(requests.map((r) => r.url.pathname), ['/reverse', '/search']);
  assert.ok(requests[1]!.at - requests[0]!.at >= GEOCODER_GAP_MS);
});
