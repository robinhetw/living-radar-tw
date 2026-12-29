export type Percentiles = readonly [p25: number, p50: number, p75: number];

export interface RentEntry {
  percentiles: Percentiles;
  /** 樣本數（有效租約）。 */
  count: number;
}

/** 某行政區的租金；null 為官方未公布（樣本不足），不可補值。 */
export interface RentRecord {
  wholeUnit: RentEntry | null;
  studio: RentEntry | null;
}

/** 各來源混用「臺」與「台」，比對前先統一。 */
export function normalizeTai(text: string): string {
  return text.replaceAll('臺', '台').trim();
}
