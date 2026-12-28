// 用法：node --env-file=.env data-prep/scripts/download-air.mjs
// 下載環境部空氣品質監測月值（aqx_p_08）與測站基本資料（aqx_p_07）到 raw-data/air/
import fs from 'node:fs';
const key = process.env.MOENV_API_KEY;
if (!key) { console.log('未填 MOENV_API_KEY'); process.exit(1); }
const redact = (s) => String(s).replaceAll(key, '***').replace(/api_key=[^&\s"']*/gi, 'api_key=***');
fs.mkdirSync('raw-data/air', { recursive: true });
const once = async (code, offset, extra = '') => {
  const r = await fetch(`https://data.moenv.gov.tw/api/v2/${code}?format=JSON&limit=1000&offset=${offset}${extra}&api_key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(60000) });
  const t = await r.text();
  if (!r.ok) throw new Error(`${code} HTTP ${r.status} ${t.slice(0, 200)}`);
  const j = JSON.parse(t);
  return Array.isArray(j) ? j : j.records;
};
// 回應偶爾不完整，失敗時重試
const page = async (...a) => {
  for (let i = 0; ; i++) {
    try { return await once(...a); } catch (e) { if (i === 3) throw e; await new Promise((r) => setTimeout(r, 2000)); }
  }
};
try {
  const sites = await page('aqx_p_07', 0);
  fs.writeFileSync('raw-data/air/sites.json', JSON.stringify(sites));
  console.log(`測站：${sites.length}`);
  // 全部一起分頁時，同月份資料的排序不固定，會重複和漏抓；改為雙北測站逐站、逐測項查詢，每次都在一頁內
  const jobs = sites.filter((x) => /^([臺台]北市|新北市)/.test(x.county)).flatMap((x) => [3, 4, 7, 33].map((item) => [x.siteid, item]));
  const rows = [];
  await Promise.all(Array.from({ length: 2 }, async () => {
    for (let j; (j = jobs.shift());) {
      const p = await page('aqx_p_08', 0, `&sort=monitormonth%20desc&filters=siteid,EQ,${j[0]}%7Citemid,EQ,${j[1]}`);
      if (p.length >= 1000) throw new Error(`測站 ${j[0]} 超過一頁`);
      if (p.some((r) => r.siteid !== j[0] || r.itemid !== String(j[1]))) throw new Error('篩選條件沒有生效');
      rows.push(...p);
    }
  }));
  rows.sort((p, q) => p.siteid - q.siteid || p.itemid - q.itemid || q.monitormonth.localeCompare(p.monitormonth));
  fs.writeFileSync('raw-data/air/monthly.json', JSON.stringify(rows));
  console.log(`月值：${rows.length} 筆`);
} catch (e) { console.log('失敗 -', redact(e.message)); process.exitCode = 1; }
