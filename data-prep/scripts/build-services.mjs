// 用法：node data-prep/scripts/build-services.mjs（要在 build-districts、build-transit 之後）
import fs from 'node:fs';
import { checkPoint, makeEvidence, parseCsv, tm2ToLngLat, writeRows } from './lib.mjs';
const read = (id) => parseCsv(fs.readFileSync(`raw-data/services/${id}.csv`, 'utf8').replace(/^\uFEFF/, ''));
const D = JSON.parse(fs.readFileSync('data-prep/districts.geojson', 'utf8')).features;
const byAddress = (a) => { const s = a.trim().replace(/^\d+/, '').replace(/^台/, '臺'); return D.find((d) => s.startsWith(d.properties.COUNTYNAME + d.properties.TOWNNAME)); };
const place = (d) => ({ TOWNCODE: d.properties.TOWNCODE, county: d.properties.COUNTYNAME, town: d.properties.TOWNNAME });
const row = (name, type, address, lng, lat) => {
  const d = byAddress(address);
  if (!d) { console.log('地址無法判斷行政區，略過', name, address); return []; }
  return [{ name, type, ...place(d), address: address.trim(), ...(lng ? checkPoint(lng, lat, d, name) : { lat: null, lng: null }) }];
};

// 警察：只收民眾會用到的分局與派出所（含分駐所），不收大隊、保管場等
const policeType = (n) => (/分局$/.test(n) ? '分局' : /(派出所|分駐所)$/.test(n) ? '派出所' : null);
const police = [], skipped = [];
for (const r of read(130095)) { const n = r.name.trim(), t = policeType(n); if (t) police.push(...row(n, t, r.display_addr)); else skipped.push(n); }
for (const r of read(124567)) { const n = r.unit2.trim(), t = policeType(n); if (t) police.push(...row(n, t, r.address.trim().replace(/^(?=\D{1,3}區)(?!.{0,2}市)/, '新北市'), r.lon_dd, r.lat_dd)); else if (n) skipped.push(n); }
console.log('警察略過', skipped.length, skipped.join('、').slice(0, 500));

// 消防：只收分隊。臺北市來源的「經度、緯度」欄實為 TWD97 TM2 座標
const fire = [];
for (const r of read(128008)) if (/分隊$/.test(r['分隊名稱'].trim())) { const [lng, lat] = tm2ToLngLat([Number(r['經度']), Number(r['緯度'])]); fire.push(...row(r['分隊名稱'].trim(), '分隊', r['地址'], lng, lat)); }
for (const r of read(123899)) if (/分隊$/.test(r.firestrongholds.trim())) fire.push(...row(r.firestrongholds.trim().replace(/^.*-/, ''), '分隊', r.address, r.coordinatelongitude, r.coordinatelatitude));

// 垃圾車：同一地點合併，stops 為各班次。星期 0 為週日；臺北市來源沒有收運星期，days 為 null
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const days = (r, kind) => DAYS.flatMap((d, i) => (r[kind + d] === 'Y' ? [i] : []));
// 24xx 是午夜過後，改寫成 00:xx
const hhmm = (t) => { const s = t.replace(/^24/, '00'); const m = s.match(/^(\d\d):?(\d\d)$/); if (!m || m[1] > 23 || m[2] > 59) { console.log('時間異常', s); return null; } return `${m[1]}:${m[2]}`; };
const points = new Map();
const addStop = (county, town, name, lng, lat, stop) => {
  const d = D.find((x) => x.properties.COUNTYNAME === county && x.properties.TOWNNAME === town.trim());
  const k = [town, name, lng, lat].join('|');
  if (!points.has(k)) points.set(k, { name: name.trim(), ...place(d), ...checkPoint(lng, lat, d, name), stops: [] });
  const p = points.get(k);
  if (!p.stops.some((s) => JSON.stringify(s) === JSON.stringify(stop))) p.stops.push(stop);
};
for (const r of read(136515)) addStop('臺北市', r['行政區'], r['地點'], r['經度'], r['緯度'], { time: hhmm(r['抵達時間']), until: hhmm(r['離開時間']), days: null, recycling: null });
for (const r of read(125664)) addStop('新北市', r.city, r.name, r.longitude, r.latitude, { time: hhmm(r.time), until: null, days: days(r, 'garbage'), recycling: days(r, 'recycling') });
writeRows('data-prep/garbage-stops.json', [...points.values()]);

// 警察與消防座標以公車站、垃圾車停靠點交叉驗證；相差超過 600 公尺者保留座標並標為 conflict
const evidence = makeEvidence(D, JSON.parse(fs.readFileSync('data-prep/transit.json', 'utf8')).filter((s) => s.type === 'bus'), [...points.values()]);
for (const [file, rows] of [['police', police], ['fire-stations', fire]]) {
  for (const r of rows) { const m = r.lat === null ? null : evidence(r); r.coordStatus = r.lat === null ? 'missing' : m === null ? 'unverified' : m > 600 ? 'conflict' : 'verified'; }
  writeRows(`data-prep/${file}.json`, rows);
}
