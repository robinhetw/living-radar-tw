// 用法：node --env-file=.env data-prep/scripts/geocode-hospitals.mjs
// 用 TDX 地址定位服務（進階服務，200 次扣 1 點）查詢沒有官方座標的醫院，結果快取在 raw-data/medical/geocode.json，已查過的不重查
// 另查 3 家座標已佐證的醫院作為對照
import fs from 'node:fs';
import { addressQueries } from './lib.mjs';
const id = process.env.TDX_CLIENT_ID?.trim(), secret = process.env.TDX_CLIENT_SECRET?.trim(), base = 'https://tdx.transportdata.tw';
const file = 'raw-data/medical/geocode.json', cache = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
const all = JSON.parse(fs.readFileSync('data-prep/hospitals.json', 'utf8'));
const targets = [...all.filter((h) => h.coordStatus === 'verified' && h.county === '新北市').slice(0, 3), ...all.filter((h) => h.lat === null || h.coordStatus === 'geocoded')];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t = await fetch(`${base}/auth/realms/TDXConnect/protocol/openid-connect/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }) });
if (!t.ok) { console.log(`token 失敗 HTTP ${t.status}`); process.exit(1); }
const { access_token } = await t.json();
let calls = 0;
for (const h of targets) for (const [n, q] of addressQueries(h.address).entries()) {
  // 後面的寫法只在還沒有座標時才查
  if (n && h.lat !== null) continue;
  if (cache[q]) continue;
  for (let i = 0; i < 4; i++) {
    calls++;
    const r = await fetch(`${base}/api/advanced/V3/Map/GeoCode/Coordinate/Address/${encodeURIComponent(q)}?$format=JSON`, { headers: { authorization: `Bearer ${access_token}` }, signal: AbortSignal.timeout(30000) });
    if (r.status === 429) { await sleep(20000); continue; } // 基礎會員每分鐘 5 次
    if (!r.ok) { console.log(q, `HTTP ${r.status}`, (await r.text()).slice(0, 150)); break; }
    cache[q] = await r.json();
    fs.writeFileSync(file, JSON.stringify(cache, null, 1));
    break;
  }
  await sleep(1500);
}
console.log(`呼叫 ${calls} 次`);
