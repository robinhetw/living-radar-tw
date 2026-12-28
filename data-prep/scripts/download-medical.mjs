// 用法：node data-prep/scripts/download-medical.mjs
// 健保特約名冊（39280 至 39283），以及含座標的臺北市、新北市衛生局與疾管署名冊
import fs from 'node:fs';
const IDS = [39280, 39281, 39282, 39283, 121182, 133342, 125100, 125069, 125795, 161301, 42783, 24468];
fs.mkdirSync('raw-data/medical', { recursive: true });
const queue = [...IDS];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let id; (id = queue.shift());) {
    try {
      const d = (await (await fetch(`https://data.gov.tw/api/v2/rest/dataset/${id}`, { signal: AbortSignal.timeout(30000) })).json()).result;
      const csv = d.distribution.filter((x) => x.resourceFormat === 'CSV');
      for (const [i, x] of csv.entries()) {
        const r = await fetch(x.resourceDownloadUrl, { signal: AbortSignal.timeout(80000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const b = Buffer.from(await r.arrayBuffer());
        // 部分檔案為 Big5
        let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { t = new TextDecoder('big5').decode(b); }
        fs.writeFileSync(`raw-data/medical/${id}${i ? `_${i}` : ''}.csv`, t.replace(/^\uFEFF/, ''));
        console.log(id, d.title, b.length, '|', t.split('\n')[0].trim().slice(0, 200));
      }
    } catch (e) { console.log(id, '失敗', e.message, e.cause?.code ?? ''); process.exitCode = 1; }
  }
}));
