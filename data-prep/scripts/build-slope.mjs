import fs from 'node:fs';
import { readDbf, readShpRings, ringsToGeometry, tm2ToLngLat, writeGeojson } from './lib.mjs';
const find = (dir) => { const f = fs.readdirSync(dir, { recursive: true }).find((x) => x.endsWith('.shp')); return `${dir}/${f}`.replaceAll('\\', '/').slice(0, -4); };
// Douglas-Peucker 簡化（單位公尺）；環以離起點最遠的點切成兩段處理，過小的環保留原樣
const dp = (p, a, b, e, keep) => {
  const st = [[a, b]];
  while (st.length) {
    const [s, t] = st.pop(), [x1, y1] = p[s], dx = p[t][0] - x1, dy = p[t][1] - y1, L = Math.hypot(dx, dy) || 1;
    let m = 0, k = -1;
    for (let i = s + 1; i < t; i++) { const d = Math.abs((p[i][0] - x1) * dy - (p[i][1] - y1) * dx) / L; if (d > m) { m = d; k = i; } }
    if (m > e) { keep[k] = 1; st.push([s, k], [k, t]); }
  }
};
const simplify = (r, e) => {
  let f = 0, m = 0;
  r.forEach((q, i) => { const d = Math.hypot(q[0] - r[0][0], q[1] - r[0][1]); if (d > m) { m = d; f = i; } });
  const keep = new Uint8Array(r.length); keep[0] = keep[f] = keep[r.length - 1] = 1;
  dp(r, 0, f, e, keep); dp(r, f, r.length - 1, e, keep);
  const o = r.filter((_, i) => keep[i]);
  return o.length >= 4 ? o : r;
};
const build = (base, pick, props, tol = 0) => {
  const rows = readDbf(`${base}.dbf`), shapes = readShpRings(`${base}.shp`);
  let orphan = 0, before = 0, after = 0;
  const out = rows.flatMap((r, i) => {
    if (!shapes[i].length || !pick(r)) return [];
    const rings = tol ? shapes[i].map((x) => simplify(x, tol)) : shapes[i];
    before += shapes[i].reduce((s, x) => s + x.length, 0); after += rings.reduce((s, x) => s + x.length, 0);
    const g = ringsToGeometry(rings, tm2ToLngLat); orphan += g.orphan;
    return [{ type: 'Feature', properties: props(r), geometry: g.geometry }];
  });
  console.log(`${base.split('/').at(-1)}：頂點 ${before} → ${after}，無法歸屬的洞 ${orphan}`);
  return out;
};
const ours = (r) => /^([臺台]北市|新北市)/.test(r.County);
writeGeojson('data-prep/landslide.geojson', [['L0001', '臺北市'], ['L0007', '新北市']].flatMap(([id, c]) => build(find(`raw-data/geo/${id}`), () => true, () => ({ zoneId: id, COUNTYNAME: c }), 3)));
// 來源含保全住戶地址，屬個人住家資訊，不輸出
writeGeojson('data-prep/debris-flow.geojson', build(find('raw-data/geo/debris'), ours, (r) => ({ id: r.Debrisno, COUNTYNAME: r.County, TOWNNAME: r.Town, village: r.Vill, risk: r.Risk })));
const ls = build(find('raw-data/geo/lsimpact'), ours, (r) => ({ id: r.lslno ?? r.Islno, COUNTYNAME: r.County, TOWNNAME: r.Town, village: r.Vill, risk: r.Risk }));
console.log('大規模崩塌影響範圍，雙北：', ls.length);
if (ls.length) writeGeojson('data-prep/large-landslide.geojson', ls);
