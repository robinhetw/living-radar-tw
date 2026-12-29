import { SCORE_LEVELS } from '../config/scoring.ts';

export type ScoreLevel = (typeof SCORE_LEVELS)[number];

/** 只供顯示。分數為 0–100 的整數，因此一定有對應的分級。 */
export function scoreLevel(score: number): ScoreLevel {
  return SCORE_LEVELS.find((level) => score >= level.min) ?? SCORE_LEVELS[SCORE_LEVELS.length - 1]!;
}
