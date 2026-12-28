import fs from 'node:fs';
import { inBbox, round, writeRows } from './lib.mjs';
// 去重：同類型、同名稱，且距離在門檻（公尺）內者只留第一筆
const SRC = [
  ['metro_TRTC', 'metro_trtc', 'StationName', 'StationPosition', 300], ['metro_NTMC', 'metro_ntmc', 'StationName', 'StationPosition', 300],
  ['rail_THSR', 'thsr', 'StationName', 'StationPosition', 300], ['rail_TRA', 'tra', 'StationName', 'StationPosition', 300],
  ['metro_TYMC', 'metro_tymc', 'StationName', 'StationPosition', 300], ['bus_Taipei', 'bus', 'StopName', 'StopPosition', 30],
  ['bus_NewTaipei', 'bus', 'StopName', 'StopPosition', 30], ['bike_Taipei', 'youbike', 'StationName', 'StationPosition', 10],
  ['bike_NewTaipei', 'youbike', 'StationName', 'StationPosition', 10],
];
const dist = (a, b) => Math.hypot((a.lat - b.lat) * 110800, (a.lng - b.lng) * 100900);
const seen = new Map(), out = [];
for (const [file, type, nameKey, posKey, limit] of SRC) {
  const s = { raw: 0, bad: 0, outside: 0, dup: 0, kept: 0 };
  const body = JSON.parse(fs.readFileSync(`raw-data/tdx/${file}.json`, 'utf8'));
  for (const r of Array.isArray(body) ? body : body.Stations) {
    s.raw++;
    // 台鐵「臺北-環島」是臺北站的票務用虛擬站，去掉後綴後由去重規則合併
    const name = r[nameKey]?.Zh_tw?.trim().replace(/-環島$/, ''), lat = r[posKey]?.PositionLat, lng = r[posKey]?.PositionLon;
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lng) || !lat || !lng) { s.bad++; continue; }
    if (!inBbox(lat, lng)) { s.outside++; continue; }
    const row = { name, type, lat: round(lat), lng: round(lng) }, key = `${type}|${name}`;
    const group = seen.get(key) ?? seen.set(key, []).get(key);
    if (group.some((g) => dist(g, row) <= limit)) { s.dup++; continue; }
    group.push(row); out.push(row); s.kept++;
  }
  console.log(file, JSON.stringify(s));
}
writeRows('data-prep/transit.json', out);
