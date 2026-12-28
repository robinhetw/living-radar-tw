import fs from 'node:fs';
import { inBbox, round, writeRows } from './lib.mjs';
const raw = JSON.parse(fs.readFileSync('raw-data/incinerators/gisepa_p_11.json', 'utf8'));
const rows = (Array.isArray(raw) ? raw : raw.records).filter((r) => /^[臺台]北市|^新北市/.test(r.address)).map((r) => {
  // 來源的 coor_lat / coor_lon 標反，依數值判斷：臺灣緯度 < 30 < 經度
  const [lat, lng] = [Number(r.coor_lat), Number(r.coor_lon)].sort((a, b) => a - b);
  if (!inBbox(lat, lng)) throw new Error(`${r.inciner_na} 座標超出範圍`);
  return { name: r.inciner_na, address: r.address, lat: round(lat), lng: round(lng) };
});
writeRows('data-prep/incinerators.json', rows);
