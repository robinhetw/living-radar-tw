// 用法：node data-prep/scripts/download-files.mjs
// 下載淹水 SHP（網址取自 download-basic.mjs 存下的清單）與租金 PDF，並解壓縮 SHP。需要 unzip
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const list = JSON.parse(fs.readFileSync('raw-data/flood/list.json', 'utf8'));
const flood = list.find((x) => x['檔案描述'].includes('定量降雨24小時500mm') && x['檔案格式'] === 'SHP');
if (!flood) throw new Error('清單中找不到定量降雨24小時500mm 的 SHP');
fs.mkdirSync('raw-data/rent', { recursive: true });
await Promise.all([[flood['資源網址'], 'raw-data/flood/flood500.zip'], ['https://www.land.moi.gov.tw/upload/d2-20260813145232.pdf', 'raw-data/rent/rent.pdf']].map(async ([url, file]) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(300000) });
  if (!r.ok) throw new Error(`${file} HTTP ${r.status}`);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  console.log(`${file}: ${fs.statSync(file).size} bytes`);
}));
execFileSync('unzip', ['-qoj', 'raw-data/flood/flood500.zip', '-d', 'raw-data/flood/x']);
execFileSync('unzip', ['-qoj', 'raw-data/districts/towns.zip', 'TOWN_MOI*', '-d', 'raw-data/districts/x']);
