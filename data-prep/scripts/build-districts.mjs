import { readDbf, readShpRings, ringsToGeometry, writeGeojson } from './lib.mjs';
const src = 'raw-data/districts/x/TOWN_MOI_1140318';
const rows = readDbf(`${src}.dbf`), shapes = readShpRings(`${src}.shp`);
const features = rows.flatMap((r, i) => {
  if (!['臺北市', '新北市'].includes(r.COUNTYNAME)) return [];
  const { orphan, geometry } = ringsToGeometry(shapes[i]);
  if (orphan) throw new Error(`${r.TOWNNAME} 有無法歸屬的洞`);
  return [{ type: 'Feature', properties: { TOWNCODE: r.TOWNCODE, COUNTYNAME: r.COUNTYNAME, TOWNNAME: r.TOWNNAME }, geometry }];
}).sort((a, b) => a.properties.TOWNCODE.localeCompare(b.properties.TOWNCODE));
const n = (c) => features.filter((f) => f.properties.COUNTYNAME === c).length;
if (n('臺北市') !== 12 || n('新北市') !== 29) throw new Error(`區數不符 ${n('臺北市')}/${n('新北市')}`);
writeGeojson('data-prep/districts.geojson', features);
