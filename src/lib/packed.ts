/**
 * 資料檔的緊湊編碼（解碼端）。編碼端在 scripts/data/pack.ts。
 * 全部是 JSON 內的文字：GitHub Pages 會壓縮 JSON，但不壓縮二進位檔。
 */
import { BBOX } from '../config/scoring.ts';
import type { LatLng } from './geo.ts';

/** 座標以 1/20000 度為單位（約 5m），捨入誤差最多 3.8m。 */
export const COORD_SCALE = 20_000;

/** 每字元 6 位元：低 5 位元是數值，最高位元表示後面還有。 */
export const VLQ_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * 名稱的字元表。中文以 UTF-8 儲存時每字 3 個位元組，gzip 也壓不太下來；
 * 改為依出現次數編號，最常用的 SHORT_CODES 個字元用 1 個符號，其餘用 2 個，可再省一成以上。
 * 符號避開 JSON 需要跳脫的引號與反斜線。
 */
export const TEXT_SYMBOLS =
  "!#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_`abcdefghijklmnopqrstuvwxyz{|}~";
export const SHORT_CODES = 65;

export interface PackedText {
  /** 依出現次數由多到少，不重複的字元。 */
  chars: string;
  codes: string;
}

/** 點位排成相鄰的順序，座標只存與前一點的差。 */
export interface PackedPoints {
  /** 不重複的名稱，依首次出現的順序，以換行分隔。 */
  names: PackedText;
  /** 每點一個數字：0 為下一個新名稱，n 為最近用過的第 n 個名稱。 */
  name: string;
  lat: string;
  lng: string;
}

export interface NamedPoint extends LatLng {
  name: string;
}

/** 道路座標以 1/10000 度為單位（約 10m）；道路本身就有寬度，不需要更精確。 */
export const LINE_SCALE = 10_000;

/** 多條折線依序相連存放，座標只存與前一點的差。 */
export interface PackedLines {
  /** 每條線的點數。 */
  counts: string;
  lat: string;
  lng: string;
}

const VLQ_VALUES = new Map([...VLQ_ALPHABET].map((char, i) => [char, i]));

function decodeVlq(text: string): number[] {
  const values: number[] = [];
  let value = 0;
  let scale = 1;
  for (const char of text) {
    const digit = VLQ_VALUES.get(char);
    if (digit === undefined) throw new Error('Unexpected character in packed numbers');
    value += (digit & 31) * scale;
    scale *= 32;
    if (digit < 32) {
      values.push(value % 2 === 1 ? -(value + 1) / 2 : value / 2);
      value = 0;
      scale = 1;
    }
  }
  return values;
}

function unpackText({ chars, codes }: PackedText): string {
  const table = [...chars];
  let text = '';
  for (let i = 0; i < codes.length; i++) {
    let index = TEXT_SYMBOLS.indexOf(codes[i]!);
    if (index >= SHORT_CODES) {
      const low = i + 1 < codes.length ? TEXT_SYMBOLS.indexOf(codes[++i]!) : -1;
      index = low < 0 ? -1 : SHORT_CODES + (index - SHORT_CODES) * TEXT_SYMBOLS.length + low;
    }
    const char = table[index];
    if (char === undefined) throw new Error('Packed text is damaged');
    text += char;
  }
  return text;
}

export function unpackPoints(packed: PackedPoints): NamedPoint[] {
  const names = unpackText(packed.names).split('\n');
  const [name, lat, lng] = [packed.name, packed.lat, packed.lng].map(decodeVlq) as [
    number[],
    number[],
    number[],
  ];
  if (lat.length !== name.length || lng.length !== name.length) {
    throw new Error('Packed columns have different lengths');
  }
  const recent: string[] = [];
  let used = 0;
  let y = 0;
  let x = 0;
  return name.map((rank, i) => {
    const text = rank === 0 ? names[used++] : recent.splice(rank - 1, 1)[0];
    if (text === undefined) throw new Error('Packed name index out of range');
    recent.unshift(text);
    y += lat[i]!;
    x += lng[i]!;
    return {
      name: text,
      lat: Number((BBOX.minLat + y / COORD_SCALE).toFixed(5)),
      lng: Number((BBOX.minLng + x / COORD_SCALE).toFixed(5)),
    };
  });
}

export function unpackLines(packed: PackedLines): LatLng[][] {
  const [counts, lat, lng] = [packed.counts, packed.lat, packed.lng].map(decodeVlq) as [
    number[],
    number[],
    number[],
  ];
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (lat.length !== total || lng.length !== total || counts.some((n) => n < 2)) {
    throw new Error('Packed lines are damaged');
  }
  let at = 0;
  let y = 0;
  let x = 0;
  return counts.map((n) =>
    Array.from({ length: n }, () => {
      y += lat[at]!;
      x += lng[at++]!;
      return {
        lat: Number((BBOX.minLat + y / LINE_SCALE).toFixed(4)),
        lng: Number((BBOX.minLng + x / LINE_SCALE).toFixed(4)),
      };
    }),
  );
}

/** 由西、南、西南三格預測：區域內部與多數邊界都猜得中，只需記下猜錯的格子。 */
export function predictCell(cells: Uint8Array, i: number, cols: number): number {
  const west = i % cols > 0 ? cells[i - 1]! : 0;
  const south = i >= cols ? cells[i - cols]! : 0;
  const diagonal = i % cols > 0 && i >= cols ? cells[i - cols - 1]! : 0;
  return west === diagonal ? south : west;
}

/**
 * 由西南角起逐列記錄。每段是「連續猜中的格數（36 進位，0 省略）＋一個猜錯的格子」：
 * `-` 與西側相同、`+` 與南側相同、`*` 後接值的字元（字元碼 48 + 值）。最後可只有格數。
 */
export function unpackCells(packed: string, length: number, cols: number): Uint8Array {
  const cells = new Uint8Array(length);
  let at = 0;
  const step = /([0-9a-z]*)(?:([-+])|\*(.)|$)/gsy;
  while (step.lastIndex < packed.length) {
    const match = step.exec(packed);
    if (!match) throw new Error('Packed grid is damaged');
    const [, run, same, value] = match;
    const end = at + (run ? Number.parseInt(run, 36) : 0);
    if (end > length) throw new Error('Packed grid has a wrong length');
    for (; at < end; at++) cells[at] = predictCell(cells, at, cols);
    if (same === undefined && value === undefined) break;
    if (at >= length) throw new Error('Packed grid has a wrong length');
    if (value !== undefined) cells[at] = value.charCodeAt(0) - 48;
    else if (same === '-') cells[at] = at % cols > 0 ? cells[at - 1]! : 0;
    else cells[at] = at >= cols ? cells[at - cols]! : 0;
    at++;
  }
  if (at !== length) throw new Error('Packed grid has a wrong length');
  return cells;
}
