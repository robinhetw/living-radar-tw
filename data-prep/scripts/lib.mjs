import fs from 'node:fs';
export const BBOX = { latMin: 24.67, latMax: 25.30, lngMin: 121.28, lngMax: 122.01 };
export const inBbox = (lat, lng) => lat >= BBOX.latMin && lat <= BBOX.latMax && lng >= BBOX.lngMin && lng <= BBOX.lngMax;
export const round = (n, d = 6) => Number(n.toFixed(d));

export function readDbf(file) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(4), head = b.readUInt16LE(8), len = b.readUInt16LE(10);
  const fields = [];
  for (let p = 32, off = 1; b[p] !== 13; p += 32) {
    fields.push([b.toString('latin1', p, p + 11).replace(/\0.*/s, ''), off, b[p + 16]]);
    off += b[p + 16];
  }
  return Array.from({ length: n }, (_, i) => Object.fromEntries(fields.map(([k, o, w]) => {
    const s = head + i * len + o;
    return [k, b.toString('utf8', s, s + w).trim()];
  })));
}

// 只支援 Polygon(5) / PolygonZ(15) / PolygonM(25)；回傳每筆的 rings
export function readShpRings(file) {
  const b = fs.readFileSync(file), out = [];
  for (let p = 100; p < b.length;) {
    const size = b.readInt32BE(p + 4) * 2, c = p + 8, type = b.readInt32LE(c), rings = [];
    if (![0, 5, 15, 25].includes(type)) throw new Error(`不支援的 shape type ${type}`);
    if (type) {
      const parts = b.readInt32LE(c + 36), pts = b.readInt32LE(c + 40), xy = c + 44 + parts * 4;
      for (let i = 0; i < parts; i++) {
        const from = b.readInt32LE(c + 44 + i * 4), to = i + 1 < parts ? b.readInt32LE(c + 48 + i * 4) : pts;
        const ring = [];
        for (let k = from; k < to; k++) ring.push([b.readDoubleLE(xy + k * 16), b.readDoubleLE(xy + k * 16 + 8)]);
        rings.push(ring);
      }
    }
    out.push(rings);
    p = c + size;
  }
  return out;
}

export const signedArea = (r) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]);
  return a / 2; // 正值為逆時針
};
export const inRing = ([x, y], r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
};

// SHP 外環為順時針、洞為逆時針；輸出符合 RFC 7946（外環逆時針）。project 把原始座標轉為 [lng, lat]
export function ringsToGeometry(rings, project = (p) => p) {
  const outers = [], holes = [];
  for (const r of rings) (signedArea(r) < 0 ? outers : holes).push(r);
  const polys = outers.map((r) => ({ r, area: -signedArea(r), holes: [] }));
  let orphan = 0;
  for (const h of holes) {
    // 用洞的第一條邊向洞內側微移的點判斷，避免頂點剛好落在外環上
    const [a, b] = [h[0], h.find((p) => p[0] !== h[0][0] || p[1] !== h[0][1])];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), e = L * 1e-3;
    const pt = [(a[0] + b[0]) / 2 - ((b[1] - a[1]) / L) * e, (a[1] + b[1]) / 2 + ((b[0] - a[0]) / L) * e];
    const host = polys.filter((p) => inRing(pt, p.r)).sort((p, q) => p.area - q.area)[0];
    if (host) host.holes.push(h); else orphan++;
  }
  const conv = (r) => r.map((p) => project(p).map((v) => round(v))).reverse();
  const coords = polys.map((p) => [conv(p.r), ...p.holes.map(conv)]);
  return { orphan, geometry: coords.length === 1 ? { type: 'Polygon', coordinates: coords[0] } : { type: 'MultiPolygon', coordinates: coords } };
}

// TWD97 TM2（中央經線 121，GRS80）轉經緯度；TWD97 與 WGS84 差異在公尺以下，視為相同
export function tm2ToLngLat([x, y]) {
  const a = 6378137, f = 1 / 298.257222101, k0 = 0.9999, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const mu = y / k0 / (a * (1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256));
  const p = mu + ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) + ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu)
    + ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) + ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const s = Math.sin(p), c = Math.cos(p), t = Math.tan(p), C = ep2 * c * c, T = t * t;
  const N = a / Math.sqrt(1 - e2 * s * s), R = (a * (1 - e2)) / (1 - e2 * s * s) ** 1.5, D = (x - 250000) / (N * k0);
  const lat = p - ((N * t) / R) * (D ** 2 / 2 - ((5 + 3 * T + 10 * C - 4 * C * C - 9 * ep2) * D ** 4) / 24 + ((61 + 90 * T + 298 * C + 45 * T * T - 252 * ep2 - 3 * C * C) * D ** 6) / 720);
  const lng = (D - ((1 + 2 * T + C) * D ** 3) / 6 + ((5 - 2 * C + 28 * T - 3 * C * C + 8 * ep2 + 24 * T * T) * D ** 5) / 120) / c;
  return [121 + (lng * 180) / Math.PI, (lat * 180) / Math.PI];
}

export function writeGeojson(file, features) {
  fs.writeFileSync(file, `{"type":"FeatureCollection","features":[\n${features.map((f) => JSON.stringify(f)).join(',\n')}\n]}\n`);
  report(file, features.length);
}
export function writeRows(file, rows) {
  fs.writeFileSync(file, `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
  report(file, rows.length);
}
const report = (file, n) => console.log(`${file}: ${n} 筆, ${(fs.statSync(file).size / 1048576).toFixed(2)} MB`);

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((k, i) => [k.trim(), (r[i] ?? '').trim()])));
}

// 多個門牌只取第一個，去掉樓層
export const cleanAddress = (a) => { const m = a.split('號')[0].match(/^(.*?)(\d+(?:之\d+)?)((?:[、,-]\d+)*)$/); return m ? `${m[1]}${m[2]}號` : a; };
export const dropVillage = (a) => a.replace(/(區)[^區里\d]{1,4}里/, '$1');
// 地址定位結果須精確到門牌，只回傳行政區中心點的不算
export const geocodeHit = (r) => { const m = /號$/.test(r?.[0]?.Address ?? '') && r[0].Geometry.match(/POINT \(([\d.]+) ([\d.]+)\)/); return m ? { lng: Number(m[1]), lat: Number(m[2]) } : null; };
// 「7-18號」可能是 7 到 18 號，也可能是 7之18號；依序嘗試：第一個門牌、去掉里名、「之」號
export const addressQueries = (a) => { const q = cleanAddress(a), m = a.split('號')[0].match(/^(.*\D\d+)-(\d+)$/); return [...new Set([q, dropVillage(q), ...(m ? [`${m[1]}之${m[2]}號`] : [])])]; };

const polys = (d) => (d.geometry.type === 'Polygon' ? [d.geometry.coordinates] : d.geometry.coordinates);
export const insideDistrict = (p, d) => polys(d).some((r) => inRing([p.lng, p.lat], r[0]) && !r.slice(1).some((h) => inRing([p.lng, p.lat], h)));
// 點到行政區邊界的距離（公尺）
const gap = (p, d) => {
  let m = Infinity;
  for (const poly of polys(d)) for (const r of poly) for (let i = 1; i < r.length; i++) {
    const [ax, ay, bx, by] = [r[i - 1], r[i]].flatMap((q) => [(q[0] - p.lng) * 100900, (q[1] - p.lat) * 110800]);
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    m = Math.min(m, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return m;
};
// 座標須落在所屬行政區，或離區界 200 公尺內；經緯度填反時對調；其餘視為錯誤並留空
export const checkPoint = (lng, lat, d, name) => {
  let p = { lng: Number(lng), lat: Number(lat) };
  if (p.lng > 20 && p.lng < 30 && p.lat > 100) { p = { lng: p.lat, lat: p.lng }; console.log('經緯度對調', name); }
  const near = insideDistrict(p, d) ? 0 : gap(p, d);
  if (near <= 200) { if (near) console.log('區界附近，保留', name, Math.round(near), 'm'); return { lat: round(p.lat), lng: round(p.lng) }; }
  console.log('座標錯誤，留空', d.properties.TOWNNAME, name, `${Math.round(near)} m`);
  return { lat: null, lng: null };
};

// 校名、機構名稱的統一寫法
export const normName = (s) => s.normalize('NFKC').replace(/台/g, '臺').replace(/[\s()]/g, '').replace(/^(臺北市|新北市)?(.{1,3}區)?(國立|市立|私立|縣立)?/, '').replace(/高級中等學校|高級中學/, '高中').replace(/國民小學/, '國小').replace(/國民中學/, '國中');
// 路名門牌：統一異體字與數字，去掉郵遞區號、縣市、行政區、里、鄰，只取第一個門牌
export const street = (a) => a.normalize('NFKC').replace(/台/g, '臺').replace(/褔/g, '福').replace(/脚/g, '腳').replace(/\s/g, '').replace(/^\d{3,6}/, '').replace(/^(臺北市|新北市|臺北縣)?(.{1,3}[區市])?/, '').replace(/^[^\d路街]{1,4}里(?=.)/, '').replace(/\d+鄰/, '').replace(/([一二三四五六七八九])(?=[段路街])/g, (c) => '一二三四五六七八九'.indexOf(c) + 1).replace(/(\d)-(\d)/, '$1之$2').match(/^.*?\d+(之\d+)?(?=號)/)?.[0];
const edits = (a, b) => {
  let p = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; }
  return p[b.length];
};
// 門牌相容：最後的號碼相同，且其餘最多差兩個字（容許錯字）
export const compatible = (a, b) => { const x = street(a), y = street(b); return Boolean(x && y) && x.match(/\d+$/)[0] === y.match(/\d+$/)[0] && edits(x, y) <= 2; };

// 座標交叉驗證：與同區內同名的公車站、垃圾車停靠點，或同路段門牌相差 20 號內的停靠點比較。
// 回傳最近佐證的距離（公尺），沒有佐證則為 null
export const makeEvidence = (districts, bus, garbage) => {
  const at = new Map(districts.map((d) => [d.properties.TOWNCODE, { d, bus: null, stops: [] }]));
  const road = (s) => s.replace(/\d+(之\d+)?$/, ''), num = (s) => Number(s.match(/(\d+)(之\d+)?$/)[1]);
  for (const g of garbage) if (g.lat !== null) at.get(g.TOWNCODE).stops.push({ ...g, st: g.name.includes('號') ? street(g.name) : null });
  return (r) => {
    const t = at.get(r.TOWNCODE), st = street(r.address);
    t.bus ??= bus.filter((b) => insideDistrict(b, t.d));
    const key = normName(r.name).replace(/(實驗|實)?(國中|國小|高中).*$/, (m) => m.match(/國中|國小|高中/)[0]);
    const named = (x) => key.length >= 4 && x.name.includes(key);
    const near = [...t.bus.filter(named), ...t.stops.filter((g) => named(g) || (g.st && st && road(g.st) === road(st) && Math.abs(num(g.st) - num(st)) <= 20))];
    return near.length ? Math.min(...near.map((x) => Math.hypot((x.lat - r.lat) * 110800, (x.lng - r.lng) * 100900))) : null;
  };
};
