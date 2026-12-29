import { scoreLevel } from '../lib/level';
import type { Score } from '../lib/score';

type Props = {
  score: Score | undefined;
  /** 沒有分級時仍保留高度，載入完成後版面才不會跳動。 */
  reserveSpace?: boolean;
};

/** 尚未載入與資料缺漏都沒有分級。 */
export default function ScoreLevel({ score, reserveSpace = false }: Props) {
  if (score === undefined || score === null) {
    return reserveSpace ? <span className="score-level" aria-hidden="true">{'\u00a0'}</span> : null;
  }
  const { id, name } = scoreLevel(score);
  return <span className={`score-level is-${id}`}>{name}</span>;
}
