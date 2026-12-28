// 需要 pdftotext（Git for Windows 內附 xpdf 版）。以 -table 模式取出表一文字後解析合併儲存格
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { writeRows } from './lib.mjs';
execFileSync('pdftotext', ['-table', '-enc', 'UTF-8', 'raw-data/rent/rent.pdf', 'raw-data/rent/table.txt']);
const districts = JSON.parse(fs.readFileSync('data-prep/districts.geojson', 'utf8')).features.map((f) => f.properties);
const TYPES = ['不分類', '整戶(層)', '獨立套房', '分租套(雅)房'];
const AGES = ['不分類', '0-5年', '6-30年', '30年以上'], FLOORS = ['不分類', '5樓以下', '6樓以上'];
const num = (s) => (/^[\d,]+$/.test(s) ? Number(s.replaceAll(',', '')) : null);

// 每行轉成 { labels, floor, age, type, nums }；合併儲存格的標籤可能出現在區塊中任一行
const lines = [];
for (const raw of fs.readFileSync('raw-data/rent/table.txt', 'utf8').split(/\r?\n|\f/)) {
  const t = raw.trim().split(/\s+/).filter(Boolean);
  if (!t.length || /序號|表.、|分位/.test(raw)) continue;
  const fi = t.findLastIndex((x) => FLOORS.includes(x)), tail = fi >= 0 ? t.slice(fi + 1) : [];
  const isRow = fi >= 0 && tail.length === 4 && num(tail[0]) !== null;
  const head = isRow ? t.slice(0, fi) : t, l = { raw: raw.trim(), row: isRow };
  if (isRow) { l.floor = t[fi]; l.nums = tail.map(num); }
  if (AGES.includes(head.at(-1))) l.age = head.pop();
  if (TYPES.includes(head.at(-1))) l.type = head.pop();
  l.rest = head;
  lines.push(l);
}
// 區的起點：租屋型態、屋齡、樓高皆不分類
const blocks = [];
for (const l of lines) {
  if (l.row && l.type === '不分類' && l.age === '不分類' && l.floor === '不分類') blocks.push([]);
  blocks.at(-1)?.push(l);
}
const warnings = [], out = [], found = new Map();
for (const b of blocks) {
  const text = b.flatMap((l) => l.rest).join(' ');
  const d = districts.filter((x) => text.includes(x.COUNTYNAME) && text.split(' ').includes(x.TOWNNAME));
  if (!d.length) { if (/臺北市|台北市|新北市/.test(text)) warnings.push(`無法辨識的區塊：${text}`); continue; }
  if (d.length > 1) { warnings.push(`區塊含多個區：${text}`); continue; }
  const name = d[0].COUNTYNAME + d[0].TOWNNAME;
  if (found.has(name)) { warnings.push(`${name} 重複`); continue; }
  // 依「樓高不分類」切成屋齡區塊；只有單列且屋齡為不分類或空白者，是一個租屋型態的合計列
  const ages = [];
  for (const l of b) {
    if (l.row && l.floor === '不分類') ages.push([]);
    ages.at(-1).push(l);
  }
  const groups = [];
  for (const a of ages) {
    const rows = a.filter((l) => l.row), age = a.find((l) => l.age)?.age;
    if (rows.length === 1 && (age === '不分類' || !age)) groups.push({ total: rows[0].nums, label: new Set(), subs: [] });
    else groups.at(-1).subs.push(rows[0].nums[0]);
    a.forEach((l) => l.type && groups.at(-1).label.add(l.type));
  }
  found.set(name, groups);
  const all = groups[0].total[0], sum = groups.slice(1).reduce((s, g) => s + g.total[0], 0);
  if (sum > all) warnings.push(`${name} 各型態合計 ${sum} > ${all}`);
  for (const g of groups) {
    if (g.label.size !== 1) warnings.push(`${name} 型態標籤異常：${[...g.label].join('/') || '無'}（${g.total}）`);
    if (g.subs.reduce((s, n) => s + n, 0) > g.total[0]) warnings.push(`${name} 屋齡合計大於總數（${g.total}）`);
  }
  g: for (const type of ['整戶(層)', '獨立套房']) {
    const hit = groups.filter((g) => g.label.has(type));
    if (hit.length > 1) { warnings.push(`${name} ${type} 出現多次`); continue g; }
  }
}
for (const d of districts) {
  const groups = found.get(d.COUNTYNAME + d.TOWNNAME);
  for (const type of ['整戶(層)', '獨立套房']) {
    const [count, p25, p50, p75] = groups?.find((g) => g.label.has(type))?.total ?? [null, null, null, null];
    if (count !== null && !(p25 <= p50 && p50 <= p75)) warnings.push(`${d.TOWNNAME} ${type} 分位數順序異常`);
    out.push({ county: d.COUNTYNAME, town: d.TOWNNAME, rentalType: type, count, p25, p50, p75, missing: count === null });
  }
}
const check = (type, exp) => {
  const r = out.find((x) => x.town === '八里區' && x.rentalType === type);
  const ok = JSON.stringify([r.count, r.p25, r.p50, r.p75]) === JSON.stringify(exp);
  console.log(`八里區 ${type} 核對：${ok ? '相符' : '不符'}`);
  if (!ok) process.exitCode = 1;
};
check('整戶(層)', [1021, 13000, 15000, 18000]);
check('獨立套房', [121, 11000, 13000, 15000]);
console.log(`全部區塊 ${blocks.length}，雙北找到 ${found.size}/41；警告 ${warnings.length}`);
warnings.forEach((w) => console.log(' -', w));
console.log('缺漏：', out.filter((r) => r.missing).map((r) => `${r.town}/${r.rentalType}`).join('、') || '無');
writeRows('data-prep/rent.json', out);
