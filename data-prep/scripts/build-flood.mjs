import { readDbf, readShpRings, ringsToGeometry, tm2ToLngLat, writeGeojson } from './lib.mjs';
const src = 'raw-data/flood/x/Flood_500mm_24HR';
// 原始檔 flood_dept 有部分標籤在製作時被取代壞掉（如 0.3-0.>3.0），Class 完整，以 Class 對應級距
const DEPTH = { 1: '0.3-0.5', 2: '0.5-1.0', 3: '1.0-2.0', 4: '2.0-3.0', 5: '>3.0' };
const rows = readDbf(`${src}.dbf`), shapes = readShpRings(`${src}.shp`);
let orphans = 0, fixed = 0;
const features = rows.flatMap((r, i) => {
  if (!['63000', '65000'].includes(r.City) || !shapes[i].length) return [];
  if (!DEPTH[r.Class]) throw new Error(`未知 Class ${r.Class}`);
  if (r.flood_dept !== DEPTH[r.Class]) fixed++;
  const { orphan, geometry } = ringsToGeometry(shapes[i], tm2ToLngLat);
  orphans += orphan;
  return [{ type: 'Feature', properties: { depth: DEPTH[r.Class], class: Number(r.Class), COUNTYNAME: r.CityName, TOWNNAME: r.TownName, TOWNCODE: r.Town }, geometry }];
});
console.log(`無法歸屬的洞 ${orphans}，修正標籤 ${fixed}`);
writeGeojson('data-prep/flood.geojson', features);
