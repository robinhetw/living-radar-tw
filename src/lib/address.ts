/** 把使用者輸入的地址整理成 Nominatim 查得到的寫法。 */

export interface AddressQuery {
  query: string;
  /** 有門牌時才有：去掉門牌的路段，以及門牌的比對值（見 houseKey）。 */
  house: { road: string; key: string } | null;
}

/**
 * 路段（含巷弄）＋門牌。路名後面直接接「數字＋號」才算門牌，因此「國道1號」「8號公園」
 * 「5號出口」都不會被拆開。門牌後只接受樓層或說明，Nominatim 遇到樓層會查不到，所以捨棄。
 */
const HOUSE =
  /^(.*(?:大道|[路街段巷弄]))\s*(\d+)\s*(?:[-之]\s*(\d+)\s*號|號(?:\s*[-之]\s*(\d+)(?![\d樓fF]))?)\s*(?:$|[,(、].*|(?:地下)?\s*b?[\d一二三四五六七八九十]+\s*(?:樓|層|f|室).*|b\d.*|地下室.*)$/i;

/** 比對門牌時不分「之」與「-」。 */
export function houseKey(houseNumber: string): string {
  return houseNumber.replace(/號$/, '').replace('之', '-');
}

/**
 * 實測（2026-12-29）：
 * - 「復興南路一段390號」查不到，「復興南路一段 390 號」查得到。
 * - 巷弄要與路名相連：「民生東路五段69巷 21 號」查得到，「五段 69 巷 21 號」查不到。
 * - 「1段」與「一段」結果相同，不需要轉換。
 * - 開頭的郵遞區號與結尾的樓層都會讓查詢落空。
 */
export function parseAddress(input: string): AddressQuery {
  const text = input
    .normalize('NFKC')
    .replace(/[\p{C}\s]+/gu, ' ')
    .replace(/[‐-―−]/g, '-')
    .trim()
    .replace(/^\d{3}(?:\d{2,3})?\s*(?=\D{2}[市縣區])/, '')
    .replace(/(?<=區)\s*(?:[^\d\s]{1,4}里)?\s*\d+\s*鄰\s*/, '')
    .replace(/(?<=[路街段巷弄道])\s*(\d+)\s*(?=[段巷弄])/g, '$1')
    .replace(/(?<=\d)\s+(?=[段巷弄])/g, '')
    .replace(/(?<=[路街道])\s+(?=[一二三四五六七八九十]+段)/g, '');
  const match = HOUSE.exec(text);
  if (!match) return { query: text, house: null };
  const road = match[1]!.trim();
  const sub = match[3] ?? match[4];
  return {
    query: `${road} ${match[2]}${sub ? ` 之 ${sub}` : ''} 號`,
    house: { road, key: sub ? `${match[2]}-${sub}` : match[2]! },
  };
}
