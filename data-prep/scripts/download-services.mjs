// 用法：node data-prep/scripts/download-services.mjs
// 新北市警察服務據點（124567）、臺北市政府警察局名稱及地址（130095）、新北市消防據點（123899）、臺北市消防分隊（128008）、新北市垃圾車路線（125664）、臺北市垃圾車點位（136515）
import fs from 'node:fs';
const IDS = [124567, 130095, 123899, 128008, 125664, 136515];
fs.mkdirSync('raw-data/services', { recursive: true });
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(80000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
await Promise.all(IDS.map(async (id) => {
  try {
    const { result } = JSON.parse(await get(`https://data.gov.tw/api/v2/rest/dataset/${id}`));
    const files = result.distribution, d = files.find((x) => /csv/i.test(x.resourceFormat)) ?? files[0];
    const buf = await get(d.resourceDownloadUrl);
    fs.writeFileSync(`raw-data/services/${id}.csv`, buf);
    console.log(id, result.title, '|', d.resourceFormat, d.resourceDescription, '|', buf.length, '| 檔案數', files.length, '|', result.modifiedDate ?? '');
  } catch (e) { console.log(id, '失敗', e.message); }
}));
