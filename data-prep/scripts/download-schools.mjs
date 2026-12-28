// 用法：node data-prep/scripts/download-schools.mjs
// 教育部名錄：國小（6087）、國中（6088）、高級中等（6089）、附設國中部（28590）、附設國小部（28591）、幼兒園（6086）
import fs from 'node:fs';
const IDS = [6087, 6088, 6089, 28590, 28591, 6086];
fs.mkdirSync('raw-data/schools', { recursive: true });
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(80000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
// 各學年度檔案並存時，取說明中學年度最大者
const year = (x) => Number(x.resourceDescription.match(/1\d\d/)?.[0] ?? 0);
await Promise.all(IDS.map(async (id) => {
  try {
    const { result } = JSON.parse(await get(`https://data.gov.tw/api/v2/rest/dataset/${id}`));
    const files = result.distribution.filter((x) => /csv/i.test(x.resourceFormat)).sort((a, b) => year(b) - year(a));
    const buf = await get(files[0].resourceDownloadUrl);
    fs.writeFileSync(`raw-data/schools/${id}.csv`, buf);
    console.log(id, result.title, '|', files[0].resourceDescription, '|', buf.length, '| CSV 數', files.length, '|', result.modifiedDate ?? '');
  } catch (e) { console.log(id, '失敗', e.message); }
}));
