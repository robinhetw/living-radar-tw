/** 分數在雙北生活圈取樣點中的相對位置。取樣方式見 RANKING（src/config/scoring.ts）。 */
import type { Score } from './score.ts';

/** 第 i 項是得 i 分的取樣點數，共 101 項。 */
export type ScoreCounts = readonly number[];

export type Rank =
  /** 優於多少（%）。同分的一半算優於，否則很多地點同分時，排名會跳得很大。 */
  | { type: 'above'; percent: number }
  /** 最高分，而且有這麼多（%）的取樣點同分。此時說「優於」會顯得偏低。 */
  | { type: 'top'; percent: number };

export function rankOf(counts: ScoreCounts, score: Score): Rank | null {
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (score === null || total === 0) return null;
  const below = counts.slice(0, score).reduce((sum, n) => sum + n, 0);
  const same = counts[score]!;
  const tied = Math.round((100 * same) / total);
  if (below + same === total && tied >= 1) return { type: 'top', percent: tied };
  return { type: 'above', percent: Math.round((100 * (below + same / 2)) / total) };
}

export function rankText(rank: Rank): string {
  const { type, percent } = rank;
  if (type === 'top') return `與約 ${percent}% 的地點同為最高分`;
  if (percent < 1) return '優於不到 1% 的地點';
  if (percent > 99) return '優於 99% 以上的地點';
  return `優於約 ${percent}% 的地點`;
}
