// 用法：node data-prep/scripts/build-extra.mjs（要在 build-districts、build-transit、build-services 之後）
import fs from 'node:fs';
import { checkPoint as check, makeEvidence, insideDistrict as inside, parseCsv, writeRows, round } from './lib.mjs';
const read = (id) => parseCsv(fs.readFileSync(`raw-data/extra/${id}.csv`, 'utf8').replace(/^\uFEFF/, ''));
const D = JSON.parse(fs.readFileSync('data-prep/districts.geojson', 'utf8')).features;
const find = (full) => { const n = full.replace(/[\s　]/g, '').replace(/^台/, '臺'); return D.find((d) => d.properties.COUNTYNAME + d.properties.TOWNNAME === n); };
const ours = (s) => /^([臺台]北市|新北市)./.test(s);
const place = (d) => ({ TOWNCODE: d.properties.TOWNCODE, county: d.properties.COUNTYNAME, town: d.properties.TOWNNAME });
const population = read(8410).filter((r) => ours(r.site_id)).map((r) => ({ ...place(find(r.site_id)), year: Number(r.statistic_yyy) + 1911, population: Number(r.people_total), areaKm2: Number(r.area), density: Math.round(Number(r.population_density)) }));
writeRows('data-prep/population.json', population.sort((a, b) => a.TOWNCODE.localeCompare(b.TOWNCODE)));

// 來源含管理人姓名與電話，不輸出
const yes = (v) => (v === '是' ? true : v === '否' ? false : null);
const shelters = read(73242).filter((r) => ours(r['縣市及鄉鎮市區'])).map((r) => {
  const d = find(r['縣市及鄉鎮市區']), name = r['避難收容處所名稱'].trim();
  return { name, ...place(d), address: r['避難收容處所地址'].trim(), ...check(r['經度'], r['緯度'], d, name), capacity: Number(r['預計收容人數']) || null,
    hazards: r['適用災害類別'].split(/[,，、]/).map((s) => s.trim()).filter(Boolean), indoor: yes(r['室內']), outdoor: yes(r['室外']), accessible: yes(r['適合避難弱者安置']) };
});
// 來源有整區座標錯位的情形（點仍在區內），因此再以公車站與垃圾車停靠點交叉驗證
const json = (f) => JSON.parse(fs.readFileSync(`data-prep/${f}.json`, 'utf8'));
const evidence = makeEvidence(D, json('transit').filter((s) => s.type === 'bus'), json('garbage-stops'));
const gaps = new Map(shelters.filter((s) => s.lat !== null).map((s) => [s, evidence(s)]));
const FAR = 600, tally = {};
for (const [s, m] of gaps) if (m !== null) { const t = (tally[s.county + s.town] ??= { ok: 0, bad: 0 }); t[m > FAR ? 'bad' : 'ok']++; }
// 有佐證者過半不符的行政區，整區座標都不採用
const broken = new Set(Object.entries(tally).filter(([, t]) => t.bad >= 5 && t.bad > t.ok).map(([k]) => k));
console.log('整區不採用', [...broken].map((k) => `${k} ${JSON.stringify(tally[k])}`).join() || '無', '；其他不符的區', Object.entries(tally).filter(([k, t]) => t.bad && !broken.has(k)).map(([k, t]) => `${k}${t.bad}/${t.bad + t.ok}`).join(' '));
for (const s of shelters) {
  const m = gaps.get(s);
  s.coordStatus = s.lat === null ? 'missing' : broken.has(s.county + s.town) || m > FAR ? 'rejected' : m === null ? 'unverified' : 'verified';
  if (s.coordStatus === 'rejected') s.lat = s.lng = null;
}
writeRows('data-prep/shelters.json', shelters);

const taipei = JSON.parse(fs.readFileSync('raw-data/extra/128366.csv', 'utf8')), ntpc = read(124566), river = read(123705);
const parks = taipei.map((p) => {
  const d = find(`臺北市${p.pm_regions}`), name = p.pm_name.trim();
  return { name, type: p.pm_type, ...place(d), ...check(p.pm_Longitude, p.pm_Latitude, d, name), areaM2: Number(String(p.pm_LandPublicArea).replaceAll(',', '')) || null };
});
// 河濱公園清單涵蓋兩市；臺北市已在公園清單內的（同名）不重複列入
const known = new Set(parks.map((p) => p.name)), dup = [];
for (const r of river) {
  const p = { lat: Number(r.latitude), lng: Number(r.longitude) }, d = D.find((x) => inside(p, x)), name = r.name.trim();
  if (!d) { console.log('河濱公園不在雙北，略過', name); continue; }
  if (known.has(name)) { dup.push(name); continue; }
  parks.push({ name, type: '河濱公園', ...place(d), lat: round(p.lat), lng: round(p.lng), areaM2: null });
}
console.log('河濱公園與臺北公園清單同名：', dup.join('、') || '無');
writeRows('data-prep/parks.json', parks);

// 兩市清單收錄範圍不同，另外只計名稱含「公園」者以便比較
const count = new Map(D.map((d) => [d.properties.TOWNCODE, { ...place(d), listed: 0, namedPark: 0 }]));
const add = (d, name) => { const c = count.get(d.properties.TOWNCODE); c.listed++; if (name.includes('公園')) c.namedPark++; };
for (const p of taipei) add(find(`臺北市${p.pm_regions}`), p.pm_name);
const seen = new Set();
for (const r of ntpc) { const k = [r.area, r.name, r.address].join('|'); if (!seen.has(k)) { seen.add(k); add(find(`新北市${r.area.trim()}`), r.name); } }
const rows = [...count.values()].sort((a, b) => a.TOWNCODE.localeCompare(b.TOWNCODE));
for (const c of ['臺北市', '新北市']) { const x = rows.filter((r) => r.county === c); console.log(c, '清單', x.reduce((s, r) => s + r.listed, 0), '名稱含公園', x.reduce((s, r) => s + r.namedPark, 0)); }
writeRows('data-prep/parks-by-district.json', rows);
