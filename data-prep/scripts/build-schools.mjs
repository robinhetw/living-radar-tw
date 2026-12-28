// 用法：node data-prep/scripts/build-schools.mjs（要在 build-extra 之後）
import fs from 'node:fs';
import { compatible, makeEvidence, normName as norm, parseCsv, street, writeRows } from './lib.mjs';
const D = JSON.parse(fs.readFileSync('data-prep/districts.geojson', 'utf8')).features.map((d) => d.properties);
// 只取檔案內最新學年度，且地址在雙北
const read = (id) => {
  const all = parseCsv(fs.readFileSync(`raw-data/schools/${id}.csv`, 'utf8').replace(/^\uFEFF/, '')), y = Math.max(...all.map((r) => Number(r['學年度'])));
  const rows = all.filter((r) => Number(r['學年度']) === y && /(臺北市|新北市)$/.test(r['縣市名稱']));
  console.log(id, '學年度', y, '雙北', rows.length);
  return rows.map((r) => {
    const address = r['地址'].replace(/^\[\d+\]/, '').normalize('NFKC').replace(/^台/, '臺').trim(), d = D.find((x) => address.startsWith(x.COUNTYNAME + x.TOWNNAME));
    if (!d) console.log('地址無法判斷行政區', r['學校名稱'], address);
    return { code: r['代碼'], name: r['學校名稱'].trim(), public: r['公/私立'] === '公立', address, d };
  }).filter((r) => r.d);
};
const place = (d) => ({ TOWNCODE: d.TOWNCODE, county: d.COUNTYNAME, town: d.TOWNNAME });
const schools = new Map();
for (const [id, level] of [[6089, '高中'], [6088, '國中'], [6087, '國小'], [28590, '國中'], [28591, '國小']]) for (const r of read(id)) {
  if (schools.has(r.code)) { const s = schools.get(r.code); if (!s.levels.includes(level)) s.levels.push(level); continue; }
  schools.set(r.code, { code: r.code, name: r.name.replace(/附設(國中|國小)(部)?$/, ''), levels: [level], public: r.public, ...place(r.d), address: r.address });
}

// 名錄沒有座標，以消防署避難收容處所的座標對應。避難所資料有錯位的列，以下不採用：
// 校名與名錄相同但門牌對不上的，以及門牌不同卻共用同一座標的
const all = JSON.parse(fs.readFileSync('data-prep/shelters.json', 'utf8')).filter((s) => s.lat !== null);
const trusted = all.filter((s) => {
  const same = [...schools.values()].filter((x) => x.TOWNCODE === s.TOWNCODE && norm(x.name) === norm(s.name));
  if (same.length && !same.some((x) => compatible(x.address, s.address))) return false;
  return !all.some((o) => o !== s && o.lat === s.lat && o.lng === s.lng && !compatible(o.address, s.address));
});
console.log('避難所座標', all.length, '可採用', trusted.length);
const locate = (r) => {
  const near = trusted.filter((s) => s.TOWNCODE === r.TOWNCODE), st = street(r.address);
  const s = near.find((x) => norm(x.name) === norm(r.name) && compatible(x.address, r.address)) ?? (st && near.find((x) => street(x.address) === st));
  return s ? { lat: s.lat, lng: s.lng } : { lat: null, lng: null };
};
for (const s of schools.values()) Object.assign(s, locate(s));
// 再以公車站、垃圾車停靠點交叉驗證，相差超過 600 公尺者不採用
const json = (f) => JSON.parse(fs.readFileSync(`data-prep/${f}`, 'utf8'));
const evidence = makeEvidence(json('districts.geojson').features, json('transit.json').filter((s) => s.type === 'bus'), json('garbage-stops.json'));
const verify = (s) => {
  const m = s.lat === null ? null : evidence(s);
  if (m > 600) { console.log('與佐證不符，留空', s.town, s.name, Math.round(m), 'm'); s.lat = s.lng = null; }
  s.coordStatus = s.lat === null ? 'missing' : m === null ? 'unverified' : 'verified';
  return s;
};
for (const s of schools.values()) verify(s);
const list = [...schools.values()];
writeRows('data-prep/schools.json', list);

const byStreet = new Map(list.filter((s) => s.lat !== null).map((s) => [s.TOWNCODE + street(s.address), s]));
const kids = read(6086).map((r) => {
  const type = /非營利/.test(r.name) ? '非營利' : r.public ? '公立' : '私立', h = byStreet.get(r.d.TOWNCODE + street(r.address)), p = h ? { lat: h.lat, lng: h.lng } : locate({ name: r.name, TOWNCODE: r.d.TOWNCODE, address: r.address });
  return verify({ code: r.code, name: r.name, type, ...place(r.d), address: r.address, ...p });
});
writeRows('data-prep/preschools.json', kids);

const rows = D.map((d) => {
  const s = list.filter((x) => x.TOWNCODE === d.TOWNCODE), k = kids.filter((x) => x.TOWNCODE === d.TOWNCODE), n = (l) => s.filter((x) => x.levels.includes(l)).length, t = (v) => k.filter((x) => x.type === v).length;
  return { ...place(d), elementary: n('國小'), juniorHigh: n('國中'), seniorHigh: n('高中'), preschoolPublic: t('公立'), preschoolNonprofit: t('非營利'), preschoolPrivate: t('私立') };
}).sort((a, b) => a.TOWNCODE.localeCompare(b.TOWNCODE));
writeRows('data-prep/schools-by-district.json', rows);
