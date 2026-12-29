import { lazy, Suspense } from 'react';
import { AXES, MISSING_TEXT, type PointId } from '../config/axes';
import type { Scores } from '../engine/types';

const RadarPlot = lazy(() =>
  import('./RadarPlot').catch(() => ({
    default: () => <p className="radar-error">圖表載入失敗，分數請見下方數字。</p>,
  })),
);

type Props = { point: PointId; name: string; scores: Scores | null; compact?: boolean };

export default function ScoreRadar(props: Props) {
  const { point, name, scores, compact = false } = props;
  const summary = scores
    ? AXES.map((axis) => `${axis.name} ${scores[axis.id] ?? MISSING_TEXT}`).join('、')
    : '尚未載入分數';
  return (
    <div
      className={compact ? 'radar is-compact' : 'radar'}
      role="img"
      aria-label={`地點 ${point}（${name}）的六軸雷達圖：${summary}`}
    >
      <Suspense fallback={null}>
        <RadarPlot {...props} />
      </Suspense>
    </div>
  );
}
