import { MISSING_TEXT, NO_VALUE } from '../config/axes';
import type { Score } from '../lib/score';

/** undefined 為尚未載入，null 為資料缺漏；兩者都不能顯示成 0。 */
export default function ScoreValue({ score, short = false }: { score: Score | undefined; short?: boolean }) {
  if (score === undefined) return NO_VALUE;
  if (score === null) {
    return <span className="score-missing">{short ? '缺漏' : MISSING_TEXT}</span>;
  }
  return score;
}
