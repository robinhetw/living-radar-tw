// 用法：node data-prep/scripts/download-liquefaction.mjs
// 以雙北 bbox 查詢 ArcGIS 圖層（分頁）存到 raw-data/liquefaction/raw.geojson
import fs from 'node:fs';
const url = 'https://gis.liquid.net.tw/arcgis/rest/services/P04032/Soil_cgs_2026/MapServer/0/query';
const common = { where: '1=1', geometry: '121.28,24.67,122.01,25.30', geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects' };
const q = async (p) => {
  const r = await fetch(`${url}?${new URLSearchParams({ ...common, ...p })}`, { signal: AbortSignal.timeout(90000) });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(`HTTP ${r.status} ${JSON.stringify(j.error ?? '')}`);
  return j;
};
const { count } = await q({ returnCountOnly: 'true', f: 'json' });
const features = [];
while (features.length < count) {
  const j = await q({ outFields: 'OBJECTID,TYPE,Yr', outSR: '4326', f: 'geojson', orderByFields: 'OBJECTID', resultOffset: features.length, resultRecordCount: 10 });
  if (!j.features?.length) break;
  features.push(...j.features);
}
if (features.length !== count) throw new Error(`筆數不符 ${features.length}/${count}`);
fs.mkdirSync('raw-data/liquefaction', { recursive: true });
fs.writeFileSync('raw-data/liquefaction/raw.geojson', JSON.stringify({ type: 'FeatureCollection', features }));
const tally = {};
for (const f of features) { const k = `${f.properties.TYPE}/${f.properties.Yr}`; tally[k] = (tally[k] ?? 0) + 1; }
console.log(`液化: ${features.length} 筆`, tally);
