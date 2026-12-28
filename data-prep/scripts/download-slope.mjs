// 用法：node data-prep/scripts/download-slope.mjs
// 山崩與地滑地質敏感區（27744：L0001 臺北市、L0007 新北市，RAR）、土石流影響範圍（176526）、大規模崩塌影響範圍（176528）
// RAR 以 Windows 內建的 tar.exe（bsdtar）解壓縮；其他系統需有支援 RAR 的 bsdtar
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parseCsv } from './lib.mjs';
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(90000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
const url = async (id, fmt) => JSON.parse(await get(`https://data.gov.tw/api/v2/rest/dataset/${id}`)).result.distribution.find((d) => d.resourceFormat === fmt).resourceDownloadUrl;
const bsdtar = process.platform === 'win32' ? `${process.env.SystemRoot}\\System32\\tar.exe` : 'bsdtar';
const list = parseCsv((await get(await url(27744, 'CSV'))).toString('utf8').replace(/^\uFEFF/, ''));
await Promise.all([
  ...['L0001', 'L0007'].map(async (id) => {
    const dir = `raw-data/geo/${id}`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${dir}.rar`, await get(list.find((x) => x['地質敏感區編號'] === id)['下載連結']));
    execFileSync(bsdtar, ['-xf', `${dir}.rar`, '-C', dir]);
    console.log(id, '完成');
  }),
  ...[[176526, 'debris'], [176528, 'lsimpact']].map(async ([id, name]) => {
    const dir = `raw-data/geo/${name}`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${dir}.zip`, await get(await url(id, 'SHP')));
    execFileSync('unzip', ['-qoj', `${dir}.zip`, '-d', dir]);
    console.log(id, '完成');
  }),
]);
