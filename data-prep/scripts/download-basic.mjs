// 用法：node --env-file=.env data-prep/scripts/download-basic.mjs
// 下載行政區 SHP、淹水清單、焚化廠原始檔到 raw-data/
import fs from 'node:fs';
const key = process.env.MOENV_API_KEY ?? '';
const redact = (s) => (key ? String(s).replaceAll(key, '***') : String(s)).replace(/api_key=[^&\s"']*/gi, 'api_key=***');
const meta = async (id) => (await (await fetch(`https://data.gov.tw/api/v2/rest/dataset/${id}`)).json()).result.distribution;
async function save(label, url, file) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(300000) });
    const b = Buffer.from(await r.arrayBuffer());
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    fs.writeFileSync(file, b);
    console.log(`${label}: ${b.length} bytes, ${r.headers.get('content-type')}`);
  } catch (e) { console.log(`${label}: 失敗 - ${redact(e.message)} ${redact(e.cause?.code ?? '')}`); process.exitCode = 1; }
}
for (const d of ['districts', 'flood', 'incinerators']) fs.mkdirSync(`raw-data/${d}`, { recursive: true });
await save('行政區', (await meta(7441)).find((d) => d.resourceFormat === 'SHP').resourceDownloadUrl, 'raw-data/districts/towns.zip');
await save('淹水清單', (await meta(25766)).find((d) => d.resourceFormat === 'JSON').resourceDownloadUrl, 'raw-data/flood/list.json');
const u = new URL((await meta(8341)).find((d) => d.resourceFormat === 'JSON').resourceDownloadUrl);
u.searchParams.set('api_key', key);
await save('焚化廠', u, 'raw-data/incinerators/gisepa_p_11.json');
