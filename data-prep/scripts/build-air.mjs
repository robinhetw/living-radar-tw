import fs from 'node:fs';
import { round, writeRows } from './lib.mjs';
const sites = JSON.parse(fs.readFileSync('raw-data/air/sites.json', 'utf8')), raw = JSON.parse(fs.readFileSync('raw-data/air/monthly.json', 'utf8'));
const ITEMS = { pm25: '33', pm10: '4', no2: '7', o3: '3' };
const last = raw.map((r) => r.monitormonth).sort().at(-1);
const back = (n) => { const t = Number(last.slice(0, 4)) * 12 + Number(last.slice(4)) - n; return `${Math.floor((t - 1) / 12)}${String(((t - 1) % 12) + 1).padStart(2, '0')}`; };
const from12 = back(11), from36 = back(35);
const seen = new Map(); let conflict = 0;
for (const r of raw) {
  const k = `${r.siteid}|${r.itemid}|${r.monitormonth}`, v = Number(r.concentration);
  if (r.concentration === '' || !Number.isFinite(v) || v < 0) continue;
  if (seen.has(k)) { if (seen.get(k) !== v) conflict++; continue; }
  seen.set(k, v);
}
// 月平均的簡單平均；有效月數不足 75%（9/12、27/36）則留空
const avg = (site, item, from, need) => {
  const v = [...seen].filter(([k]) => { const [s, i, m] = k.split('|'); return s === site && i === item && m >= from; }).map(([, x]) => x);
  return { value: v.length >= need ? round(v.reduce((a, b) => a + b, 0) / v.length, 1) : null, months: v.length };
};
const out = sites.filter((s) => /^([臺台]北市|新北市)/.test(s.county)).sort((a, b) => a.siteid - b.siteid).map((s) => {
  const o = { siteId: s.siteid, name: s.sitename, county: s.county, town: s.township, siteType: s.sitetype, lat: round(Number(s.twd97lat)), lng: round(Number(s.twd97lon)) };
  for (const [k, id] of Object.entries(ITEMS)) { const a = avg(s.siteid, id, from12, 9), b = avg(s.siteid, id, from36, 27); o[k] = { avg12: a.value, months12: a.months, avg36: b.value, months36: b.months }; }
  return o;
});
console.log(`期間 12 個月 ${from12}-${last}，36 個月 ${from36}-${last}；重複但數值不同 ${conflict}`);
writeRows('data-prep/air-quality.json', out);
