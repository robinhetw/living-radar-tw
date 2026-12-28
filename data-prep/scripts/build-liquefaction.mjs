import fs from 'node:fs';
import { round, writeGeojson } from './lib.mjs';
const { features } = JSON.parse(fs.readFileSync('raw-data/liquefaction/raw.geojson', 'utf8'));
const conv = (c) => (typeof c[0] === 'number' ? [round(c[0]), round(c[1])] : c.map(conv));
writeGeojson('data-prep/liquefaction.geojson', features.map((f) => ({
  type: 'Feature', properties: { TYPE: f.properties.TYPE, Yr: f.properties.Yr },
  geometry: { type: f.geometry.type, coordinates: conv(f.geometry.coordinates) },
})));
