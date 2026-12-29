import type { District } from '../config/districts.ts';

export type Percentiles = readonly [p25: number, p50: number, p75: number];

export interface RentRecord {
  city: string;
  district: string;
  /** 整層住家 */
  wholeUnit: Percentiles;
  /** 獨立套房 */
  studio: Percentiles;
}

/** 各來源混用「臺」與「台」，比對前先統一。 */
export function normalizeTai(text: string): string {
  return text.replaceAll('臺', '台').trim();
}

export function findRent(records: readonly RentRecord[], district: District): RentRecord | null {
  const key = (city: string, name: string) => normalizeTai(city) + normalizeTai(name);
  const wanted = key(district.city, district.name);
  return records.find((r) => key(r.city, r.district) === wanted) ?? null;
}
