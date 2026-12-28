import fs from 'node:fs';
import { round, writeGeojson } from './lib.mjs';
const { features } = JSON.parse(fs.readFileSync('raw-data/liquefaction/raw.geojson', 'utf8'));
// 官方圖例只對 HIGH、MED、LOW 上色；NOT（未著色，多為岩盤、山坡、台地或未調查區）不輸出
const LEVELS = new Set(['HIGH', 'MED', 'LOW']);
const conv = (c) => (typeof c[0] === 'number' ? [round(c[0]), round(c[1])] : c.map(conv));
writeGeojson('data-prep/liquefaction.geojson', features.filter((f) => LEVELS.has(f.properties.TYPE)).map((f) => ({
  type: 'Feature', properties: { TYPE: f.properties.TYPE, Yr: f.properties.Yr },
  geometry: { type: f.geometry.type, coordinates: conv(f.geometry.coordinates) },
})));
