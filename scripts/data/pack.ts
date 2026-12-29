/** 資料檔的緊湊編碼（編碼端），格式見 src/lib/packed.ts。相同輸入必定得到相同輸出。 */
import { BBOX } from '../../src/config/scoring.ts';
import type { LatLng } from '../../src/lib/geo.ts';
import {
  COORD_SCALE,
  LINE_SCALE,
  predictCell,
  SHORT_CODES,
  TEXT_SYMBOLS,
  VLQ_ALPHABET,
  type NamedPoint,
  type PackedLines,
  type PackedPoints,
  type PackedText,
} from '../../src/lib/packed.ts';

function encodeVlq(n: number): string {
  let rest = n < 0 ? -2 * n - 1 : 2 * n;
  let text = '';
  do {
    const digit = rest % 32;
    rest = (rest - digit) / 32;
    text += VLQ_ALPHABET[digit + (rest > 0 ? 32 : 0)];
  } while (rest > 0);
  return text;
}

function packText(text: string): PackedText {
  const counts = new Map<string, number>();
  for (const char of text) counts.set(char, (counts.get(char) ?? 0) + 1);
  const chars = [...counts]
    .sort(([a, m], [b, n]) => n - m || (a < b ? -1 : 1))
    .map(([char]) => char);
  const size = TEXT_SYMBOLS.length;
  if (chars.length > SHORT_CODES + (size - SHORT_CODES) * size) throw new Error('字元種類太多，無法編碼');
  const codes = new Map(
    chars.map((char, i) => {
      const rest = i - SHORT_CODES;
      return [
        char,
        rest < 0
          ? TEXT_SYMBOLS[i]!
          : TEXT_SYMBOLS[SHORT_CODES + Math.floor(rest / size)]! + TEXT_SYMBOLS[rest % size]!,
      ];
    }),
  );
  return { chars: chars.join(''), codes: [...text].map((char) => codes.get(char)).join('') };
}

interface QuantisedPoint {
  name: string;
  x: number;
  y: number;
}

/**
 * 由西南角開始，每次接最近的下一點：座標差最小，沿道路的取樣點也會接成一線。
 * 筆數最多約 1.6 萬，直接逐點比較即可。
 */
function chain(points: QuantisedPoint[]): QuantisedPoint[] {
  const rest = [...points].sort(
    (a, b) => a.y - b.y || a.x - b.x || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );
  const chained: QuantisedPoint[] = [];
  let current = { x: 0, y: 0 };
  while (rest.length > 0) {
    let nearest = 0;
    let shortest = Infinity;
    for (let i = 0; i < rest.length; i++) {
      const distance = (rest[i]!.x - current.x) ** 2 + (rest[i]!.y - current.y) ** 2;
      if (distance < shortest) {
        shortest = distance;
        nearest = i;
      }
    }
    const next = rest[nearest]!;
    rest.splice(nearest, 1);
    chained.push(next);
    current = next;
  }
  return chained;
}

export function packPoints(points: readonly NamedPoint[]): PackedPoints {
  const ordered = chain(
    points.map((p) => ({
      name: p.name,
      x: Math.round((p.lng - BBOX.minLng) * COORD_SCALE),
      y: Math.round((p.lat - BBOX.minLat) * COORD_SCALE),
    })),
  );
  const names: string[] = [];
  /** 最近用過的名稱在最前面。 */
  const recent: string[] = [];
  const packed = { name: '', lat: '', lng: '' };
  let previous = { x: 0, y: 0 };
  for (const point of ordered) {
    const rank = recent.indexOf(point.name);
    packed.name += encodeVlq(rank + 1);
    if (rank < 0) names.push(point.name);
    else recent.splice(rank, 1);
    recent.unshift(point.name);
    packed.lat += encodeVlq(point.y - previous.y);
    packed.lng += encodeVlq(point.x - previous.x);
    previous = point;
  }
  return { names: packText(names.join('\n')), ...packed };
}

/** 排序的帶寬，約 2 公里：同一帶內由西到東，前後兩條線才會相近。 */
const BAND = 200;

export function packLines(lines: readonly (readonly LatLng[])[]): PackedLines {
  const quantised = lines
    .map((line) =>
      line
        .map((p) => ({
          x: Math.round((p.lng - BBOX.minLng) * LINE_SCALE),
          y: Math.round((p.lat - BBOX.minLat) * LINE_SCALE),
        }))
        .filter((p, i, all) => i === 0 || p.x !== all[i - 1]!.x || p.y !== all[i - 1]!.y),
    )
    .filter((line) => line.length > 1)
    .sort(([a], [b]) => Math.floor(a!.y / BAND) - Math.floor(b!.y / BAND) || a!.x - b!.x || a!.y - b!.y);
  const packed = { counts: '', lat: '', lng: '' };
  let previous = { x: 0, y: 0 };
  for (const line of quantised) {
    packed.counts += encodeVlq(line.length);
    for (const point of line) {
      packed.lat += encodeVlq(point.y - previous.y);
      packed.lng += encodeVlq(point.x - previous.x);
      previous = point;
    }
  }
  return packed;
}

export function packCells(cells: Uint8Array, cols: number): string {
  let packed = '';
  let run = 0;
  const flush = () => {
    if (run > 0) packed += run.toString(36);
    run = 0;
  };
  cells.forEach((value, i) => {
    if (value === predictCell(cells, i, cols)) {
      run++;
      return;
    }
    flush();
    if (value === (i % cols > 0 ? cells[i - 1] : 0)) packed += '-';
    else if (value === (i >= cols ? cells[i - cols] : 0)) packed += '+';
    else packed += `*${String.fromCharCode(48 + value)}`;
  });
  flush();
  return packed;
}
