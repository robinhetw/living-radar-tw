export const RENT_TYPES = [
  { id: 'wholeUnit', name: '整層住家' },
  { id: 'studio', name: '獨立套房' },
] as const;

export const RENT_PERCENTILES = ['25%', '50%', '75%'] as const;

export function formatRent(amount: number | undefined): string {
  return amount === undefined ? '--' : amount.toLocaleString('zh-TW');
}
