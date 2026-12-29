import { classify, type OsmKind, type Tags } from './rules.ts';

/**
 * filters.txt 的比對方式，逐行對照 osmium-tool v1.16.0 的 src/util.cpp（get_filter_expression、
 * get_tag_matcher、get_string_matcher）與 src/command_tags_filter.cpp（read_expressions_file）。
 *
 * 順序很重要：osmium 先看開頭或結尾有沒有 *，有就把整串當成一個字串，不再以逗號分開。
 * 所以 name=*甲,*乙 找的是「甲,*乙」這幾個字，永遠不會符合；手冊也寫明逗號與 * 不能並用。
 *
 * 只實作 filters.txt 用到的語法；用到 a/、!= 或沒有等號的寫法時丟出錯誤，不自行猜測。
 */
export interface FilterLine {
  text: string;
  /** 值的條件帶有 *。 */
  wildcard: boolean;
  matches: (id: string, tags: Tags) => boolean;
}

const stripSpaces = (text: string) => text.replace(/^ +| +$/g, '');

export function stringMatcher(expression: string): (text: string) => boolean {
  const text = stripSpaces(expression);
  if (text === '*') return () => true;
  if (!text.startsWith('*') && !text.endsWith('*')) {
    const list = text.split(',').map(stripSpaces);
    return (value) => list.includes(value);
  }
  if (!text.startsWith('*')) return (value) => value.startsWith(text.slice(0, -1));
  const middle = text.slice(1).replace(/\*$/, '');
  return (value) => value.includes(middle);
}

/** osmium export 的編號 → 物件類型；面的編號是路徑 ×2 或關係 ×2+1（libosmium osm/area.hpp）。 */
const objectType = (id: string) => (id[0] !== 'a' ? id[0]! : Number(id.slice(1)) % 2 === 0 ? 'w' : 'r');

export function parseFilters(file: string): FilterLine[] {
  return file
    .split('\n')
    .map((line) => line.replace(/#.*/, '').replace(/\r$/, ''))
    .filter((line) => line.trim() !== '')
    .map((text) => {
      const parts = /^([nwr]+)\/([^=]*[^=!])=(.*)$/.exec(text);
      if (!parts) throw new Error(`filters.txt 有不支援的寫法：${text}`);
      const [types, key, value] = [parts[1]!, stringMatcher(parts[2]!), stringMatcher(parts[3]!)];
      return {
        text: stripSpaces(text),
        wildcard: parts[3]!.includes('*'),
        matches: (id, tags) =>
          types.includes(objectType(id)) && Object.entries(tags).some(([k, v]) => v !== undefined && key(k) && value(v)),
      };
    });
}

/**
 * 只有名稱條件（帶 * 的行）能解釋的設施數，依類別計。features 是 osmium 篩選後的輸出。
 *
 * 名稱條件寫錯、或這裡對 osmium 的理解有誤時，這些設施會整批消失，但總數只少幾個百分比，
 * PLACE_RANGE 看不出來。分類別計數就能發現，又不必假設特定設施一直存在或不改名。
 */
export function countNameOnly(lines: readonly FilterLine[]) {
  const byTag = lines.filter(({ wildcard }) => !wildcard);
  const counts: Partial<Record<OsmKind, number>> = {};
  return {
    counts,
    see(id: string, tags: Tags): void {
      const kind = classify(tags)?.kind;
      if (kind !== undefined && !byTag.some((line) => line.matches(id, tags))) counts[kind] = (counts[kind] ?? 0) + 1;
    },
  };
}
