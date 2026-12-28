// 用法：node data-prep/scripts/download-extra.mjs
// 各鄉鎮市區人口密度（8410）、避難收容處所點位檔（73242）、臺北市公園（128366）、新北市公園（124566）、新北市河濱公園（123705）
import fs from 'node:fs';
fs.mkdirSync('raw-data/extra', { recursive: true });
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(80000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
await Promise.all([8410, 73242, 128366, 124566, 123705].map(async (id) => {
  try {
    const { result } = JSON.parse(await get(`https://data.gov.tw/api/v2/rest/dataset/${id}`));
    const files = result.distribution;
    // 人口密度各年檔案沒有依序排列，取說明中年份最大者；其他資料集只有一個檔案
    const year = (x) => Number(x.resourceDescription.match(/^\d{3}/)?.[0] ?? 0);
    const d = files.filter((x) => /csv|json/i.test(x.resourceFormat)).sort((a, b) => year(b) - year(a))[0];
    const buf = await get(d.resourceDownloadUrl);
    fs.writeFileSync(`raw-data/extra/${id}.csv`, buf);
    console.log(id, result.title, '|', d.resourceFormat, d.resourceDescription, '|', buf.length, '|', result.license ?? '', result.modifiedDate ?? '');
    if (files.length > 1) console.log('   其他檔案：', files.map((x) => `${x.resourceFormat}:${x.resourceDescription}`).join('；').slice(0, 300));
  } catch (e) { console.log(id, '失敗', e.message); }
}));
