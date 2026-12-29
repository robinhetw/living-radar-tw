/** officialName 為內政部統計表的寫法。 */
export const RENT_TYPES = [
  { id: 'wholeUnit', name: '整戶（層）', officialName: '整戶(層)' },
  { id: 'studio', name: '獨立套房', officialName: '獨立套房' },
] as const;

export const RENT_PERCENTILES = ['25%', '50%', '75%'] as const;

/** 更新 rent.json 時要一起修改。 */
export const RENT_PERIOD = '115 年上半年租金統計，2026-08-13 公布，統計至 2026-03-31';

export const RENT_NOT_PUBLISHED = '官方未公布';

export function formatRent(amount: number | undefined): string {
  return amount === undefined ? '--' : amount.toLocaleString('zh-TW');
}
