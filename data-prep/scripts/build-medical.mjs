import fs from 'node:fs';
import { addressQueries, geocodeHit, inRing, parseCsv, round, writeRows } from './lib.mjs';
const read = (f) => parseCsv(fs.readFileSync(`raw-data/medical/${f}.csv`, 'utf8').replace(/^\uFEFF/, ''));
const districts = JSON.parse(fs.readFileSync('data-prep/districts.geojson', 'utf8')).features;
const inside = (lat, lng, d) => (d.geometry.type === 'Polygon' ? [d.geometry.coordinates] : d.geometry.coordinates)
  .some((p) => inRing([lng, lat], p[0]) && !p.slice(1).some((h) => inRing([lng, lat], h)));
const townOf = (addr) => { const a = addr.replace(/^台/, '臺'); return districts.find((d) => a.startsWith(d.properties.COUNTYNAME + d.properties.TOWNNAME)); };
const norm = (s) => s.normalize('NFKC').replace(/台/g, '臺').replace(/[\s()（）]/g, '').replace(/委託.*經營/, '');
const xy = (r) => {
  const v = Object.values(r), lng = v.find((s) => /^12[01]\.\d{3,}/.test(s)), lat = v.find((s) => /^2[45]\.\d{3,}/.test(s));
  return lng && lat ? { lat: Number(lat), lng: Number(lng) } : null;
};
const dist = (a, b) => Math.hypot((a.lat - b.lat) * 110800, (a.lng - b.lng) * 100900);
// 座標候選：疾管署與新北市衛生局以機構代碼對應，臺北市衛生局以名稱對應。順序即優先序
const cand = new Map(), add = (k, src, r) => { const p = xy(r); if (k && p) (cand.get(k) ?? cand.set(k, []).get(k)).push({ src, ...p }); };
for (const f of ['42783', '161301', '125100', '125069', '125795', '24468']) for (const r of read(f)) add(r.hosp_id || r.hospid || r.hospID || r['醫事機構代碼'], f, r);
for (const f of ['133342', '121182_1']) for (const r of read(f)) add(norm(r['機構名稱']), f, r);
// 同一機關的不同名冊不算獨立佐證
const AGENCY = { 42783: 'cdc', 161301: 'cdc', 24468: 'cdc', 125100: 'ntpc', 125069: 'ntpc', 125795: 'ntpc', 133342: 'taipei', '121182_1': 'taipei' };
const geoFile = 'raw-data/medical/geocode.json', geo = fs.existsSync(geoFile) ? JSON.parse(fs.readFileSync(geoFile, 'utf8')) : {};
const today = new Date().toISOString().slice(0, 10).replaceAll('-', '');
const active = (r) => !/^\d{8}$/.test(r['終止合約或歇業日期']) || r['終止合約或歇業日期'] >= today;
const LEVEL = { 39280: '醫學中心', 39281: '區域醫院', 39282: '地區醫院' };
const hospitals = [], notes = [];
for (const [id, level] of Object.entries(LEVEL)) for (const r of read(id)) {
  const d = /^([臺台]北市|新北市)/.test(r['地址']) && townOf(r['地址']);
  if (!d || !active(r)) continue;
  const all = [...(cand.get(r['醫事機構代碼']) ?? []), ...(cand.get(norm(r['醫事機構名稱'])) ?? [])];
  const ok = all.filter((p) => inside(p.lat, p.lng, d)); // 必須落在地址所屬行政區
  // 優先採用有另一個機關在 200 公尺內佐證的座標
  const agreed = ok.find((p) => ok.some((q) => AGENCY[q.src] !== AGENCY[p.src] && dist(p, q) <= 200)), official = agreed ?? ok[0];
  // 官方名冊都沒有座標時，才用 TDX 地址定位
  const hit = official ? undefined : addressQueries(r['地址'].normalize('NFKC')).map((q) => geocodeHit(geo[q])).find((p) => p && inside(p.lat, p.lng, d));
  const pick = official ?? hit;
  const others = pick ? ok.filter((q) => dist(pick, q) > 300) : [];
  const status = !pick ? 'missing' : hit ? 'geocoded' : agreed ? 'verified' : others.length ? 'conflict' : 'single';
  if (status === 'conflict') notes.push(`${r['醫事機構名稱']}：${ok.map((p) => `${p.src}(${p.lat},${p.lng})`).join(' ')}`);
  hospitals.push({ name: r['醫事機構名稱'], level, kind: r['醫事機構種類'], emergency: r['服務項目'].includes('急診業務'),
    county: d.properties.COUNTYNAME, town: d.properties.TOWNNAME, address: r['地址'].normalize('NFKC'),
    lat: pick ? round(pick.lat) : null, lng: pick ? round(pick.lng) : null, coordStatus: status });
}
const tally = (a, k) => JSON.stringify(a.reduce((s, x) => ((s[x[k]] = (s[x[k]] ?? 0) + 1), s), {}));
console.log('等級', tally(hospitals, 'level'), '座標', tally(hospitals, 'coordStatus'), '急診', hospitals.filter((h) => h.emergency).length);
console.log('缺座標：', hospitals.filter((h) => !h.lat).map((h) => h.town + h.name).join('、'));
notes.forEach((n) => console.log('來源不一致', n));
writeRows('data-prep/hospitals.json', hospitals);

const counts = new Map(districts.map((d) => [d.properties.TOWNCODE, { TOWNCODE: d.properties.TOWNCODE, county: d.properties.COUNTYNAME, town: d.properties.TOWNNAME, western: 0, dental: 0, chinese: 0 }]));
let skipped = 0, bad = 0;
for (const r of read('39283')) {
  if (!/^([臺台]北市|新北市)/.test(r['地址']) || !active(r)) continue;
  const k = r['醫事機構種類'], type = /醫院|病理/.test(k) ? null : /^牙醫/.test(k) ? 'dental' : /^中醫/.test(k) ? 'chinese' : 'western';
  if (!type) { skipped++; continue; }
  const d = townOf(r['地址']);
  if (d) counts.get(d.properties.TOWNCODE)[type]++; else bad++;
}
console.log(`診所：非診所類略過 ${skipped}，地址無法判斷行政區 ${bad}`);
writeRows('data-prep/clinics-by-district.json', [...counts.values()]);
