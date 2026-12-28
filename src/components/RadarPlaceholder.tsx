import { AXES, NO_VALUE, type PointId } from '../placeholder';

type Props = { point: PointId; compact?: boolean };

/** compact 用於並排比較的窄欄，只顯示兩字軸名。 */
export default function RadarPlaceholder({ point, compact = false }: Props) {
  const { width, height, radius, labelRadius } = compact
    ? { width: 160, height: 160, radius: 44, labelRadius: 62 }
    : { width: 320, height: 250, radius: 80, labelRadius: 104 };

  /** 第 index 軸方向上、距中心 r 的座標；第 0 軸朝正上方，順時針排列。 */
  function position(index: number, r: number) {
    const angle = (Math.PI / 3) * index - Math.PI / 2;
    return { x: width / 2 + r * Math.cos(angle), y: height / 2 + r * Math.sin(angle) };
  }

  function hexagon(r: number) {
    return AXES.map((_, index) => {
      const { x, y } = position(index, r);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
  }

  return (
    <svg
      className={compact ? 'radar is-compact' : 'radar'}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`地點 ${point} 的六軸雷達圖，尚無分數：${AXES.map((axis) => axis.name).join('、')}`}
    >
      {[1 / 3, 2 / 3, 1].map((ratio) => (
        <polygon key={ratio} points={hexagon(radius * ratio)} />
      ))}
      {AXES.map((axis, index) => {
        const end = position(index, radius);
        const label = position(index, labelRadius);
        // 左右兩側的標籤往外排，避免壓到六角形。
        const side = Math.round(label.x - width / 2);
        const anchor = compact || side === 0 ? 'middle' : side > 0 ? 'start' : 'end';
        const x = anchor === 'middle' ? label.x : end.x + Math.sign(side) * 8;
        return (
          <g key={axis.id}>
            <line x1={width / 2} y1={height / 2} x2={end.x} y2={end.y} />
            <text x={x} y={label.y - 2} textAnchor={anchor}>
              {compact ? axis.shortName : axis.name}
              <tspan className="radar-value" x={x} dy="1.2em">
                {NO_VALUE}
              </tspan>
            </text>
          </g>
        );
      })}
    </svg>
  );
}
