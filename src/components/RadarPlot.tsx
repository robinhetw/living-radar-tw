import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart } from 'recharts';
import { AXES, MISSING_TEXT, type PointId } from '../config/axes';
import type { Scores } from '../engine/types';

type Props = { point: PointId; scores: Scores | null; compact?: boolean };

type Vertex = { x: number; y: number };
type TickProps = { x: number | string; y: number | string; index: number; textAnchor: 'start' | 'middle' | 'end' | 'inherit' };

/** 上下兩個軸名往外移，滿分時才不會壓到頂點。 */
const TICK_DY = ['-0.1em', '0.35em', '0.35em', '0.9em', '0.35em', '0.35em'];

/**
 * 資料缺漏的軸沒有頂點，相鄰的邊也不畫，外框因此留下缺口；
 * 只有六軸齊全時才填色，避免缺漏看起來像 0 分。
 */
function ScoreShape({ point, points }: { point: PointId; points: Vertex[] }) {
  const vertices = points.slice(0, AXES.length);
  const isValid = (v: Vertex | undefined): v is Vertex =>
    v !== undefined && Number.isFinite(v.x) && Number.isFinite(v.y);
  const edges = vertices.flatMap((from, i) => {
    const to = vertices[(i + 1) % vertices.length];
    return isValid(from) && isValid(to) ? [`M${from.x},${from.y}L${to.x},${to.y}`] : [];
  });
  const complete = vertices.every(isValid);
  return (
    <g className={`radar-series is-${point.toLowerCase()}`}>
      {complete && <polygon points={vertices.map((v) => `${v.x},${v.y}`).join(' ')} />}
      <path d={edges.join('')} />
      {vertices.map((v, i) =>
        !isValid(v) ? null : point === 'A' ? (
          <circle key={i} cx={v.x} cy={v.y} r={4} />
        ) : (
          <rect key={i} x={v.x - 3.5} y={v.y - 3.5} width={7} height={7} />
        ),
      )}
    </g>
  );
}

/** compact 用於並排比較的窄欄，只顯示兩字軸名。 */
export default function RadarPlot({ point, scores, compact = false }: Props) {
  const size = compact
    ? { width: 136, height: 160, outerRadius: 42 }
    : { width: 300, height: 224, outerRadius: 78 };
  const data = AXES.map((axis) => ({ axis: axis.id, score: scores?.[axis.id] ?? null }));

  function renderTick({ x, y, index, textAnchor }: TickProps) {
    const axis = AXES[index];
    if (!axis) return <g />;
    const missing = scores !== null && scores[axis.id] === null;
    return (
      <text x={x} y={y} dy={TICK_DY[index]} textAnchor={textAnchor}>
        {compact ? axis.shortName : axis.name}
        {missing && (
          <tspan className="radar-missing" x={x} dy="1.2em">
            {compact ? '缺漏' : MISSING_TEXT}
          </tspan>
        )}
      </text>
    );
  }

  return (
    <RadarChart
      {...size}
      data={data}
      margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
      accessibilityLayer={false}
    >
      <PolarGrid />
      <PolarAngleAxis dataKey="axis" tick={renderTick} tickLine={false} axisLine={false} />
      <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
      <Radar
        dataKey="score"
        isAnimationActive={false}
        shape={({ points }: { points: Vertex[] }) => <ScoreShape point={point} points={points} />}
      />
    </RadarChart>
  );
}
