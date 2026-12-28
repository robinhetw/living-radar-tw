// 用法：node --env-file=.env data-prep/scripts/download-tdx.mjs
// 下載 TDX 站點原始回應到 raw-data/tdx/；已存在的檔案不重抓，避免浪費點數
import fs from 'node:fs';
const id = process.env.TDX_CLIENT_ID?.trim(), secret = process.env.TDX_CLIENT_SECRET?.trim();
if (!id || !secret) { console.log('TDX: 未填金鑰'); process.exit(1); }
const base = 'https://tdx.transportdata.tw';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const targets = {
  metro_TRTC: 'Rail/Metro/Station/TRTC', metro_NTMC: 'Rail/Metro/Station/NTMC', metro_TYMC: 'Rail/Metro/Station/TYMC',
  bus_Taipei: 'Bus/Stop/City/Taipei', bus_NewTaipei: 'Bus/Stop/City/NewTaipei',
  rail_THSR: 'Rail/THSR/Station', rail_TRA: 'v3/Rail/TRA/Station',
  bike_Taipei: 'Bike/Station/City/Taipei', bike_NewTaipei: 'Bike/Station/City/NewTaipei',
};
fs.mkdirSync('raw-data/tdx', { recursive: true });
const t = await fetch(`${base}/auth/realms/TDXConnect/protocol/openid-connect/token`, {
  method: 'POST', body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
});
if (!t.ok) { console.log(`token 失敗 HTTP ${t.status}`); process.exit(1); }
const { access_token } = await t.json();
for (const [name, path] of Object.entries(targets)) {
  const file = `raw-data/tdx/${name}.json`;
  if (fs.existsSync(file)) { console.log(`${name}: 已存在，略過`); continue; }
  try {
    let r;
    for (let i = 0; i < 3; i++) {
      await sleep(i ? 60000 : 1500);
      r = await fetch(`${base}/api/basic/${path.startsWith('v3/') ? path : `v2/${path}`}?$format=JSON`, { headers: { authorization: `Bearer ${access_token}` }, signal: AbortSignal.timeout(180000) });
      if (r.status !== 429) break;
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const text = await r.text();
    const body = JSON.parse(text), rows = Array.isArray(body) ? body : body.Stations; // v3 外層多包一層
    if (!Array.isArray(rows) || !rows.length) throw new Error('回應為空');
    fs.writeFileSync(file, text);
    console.log(`${name}: ${rows.length} 筆`);
  } catch (e) { console.log(`${name}: 失敗 - ${e.message}`); process.exitCode = 1; }
}
