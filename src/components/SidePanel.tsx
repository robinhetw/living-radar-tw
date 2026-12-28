import { useState } from 'react';
import { AXES, NO_VALUE, PLACE_NAMES, type PointId } from '../placeholder';
import CompareView from './CompareView';
import PointSwitch from './PointSwitch';
import PointView from './PointView';

type Props = {
  activePoint: PointId;
  onActivePointChange: (point: PointId) => void;
};

/** 桌機為固定側欄；手機為底部抽屜，expanded 只影響手機版面（見 styles.css）。 */
export default function SidePanel({ activePoint, onActivePointChange }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [comparing, setComparing] = useState(false);

  function toggleCompare() {
    // 收合時看不到比較內容，所以開啟比較時一併展開抽屜。
    if (!comparing) setExpanded(true);
    setComparing(!comparing);
  }

  return (
    <aside className={expanded ? 'panel is-expanded' : 'panel'} aria-label="地點資訊">
      <button
        type="button"
        className="drawer-toggle"
        aria-expanded={expanded}
        aria-controls="panel-body"
        onClick={() => setExpanded(!expanded)}
      >
        <span className="drawer-toggle-title">
          <span className="point-badge">{activePoint}</span>
          <span className="drawer-toggle-place">{PLACE_NAMES[activePoint]}</span>
          <span className="drawer-toggle-action">{expanded ? '收合 ▼' : '展開明細 ▲'}</span>
        </span>
        <span className="drawer-toggle-axes">
          {AXES.map((axis) => (
            <span key={axis.id}>
              {axis.shortName} <b>{NO_VALUE}</b>
            </span>
          ))}
        </span>
      </button>

      <div className="panel-toolbar">
        <PointSwitch value={activePoint} onChange={onActivePointChange} />
        <button
          type="button"
          className="button compare-toggle"
          aria-pressed={comparing}
          onClick={toggleCompare}
        >
          {comparing ? '✓ 並排比較' : '並排比較'}
        </button>
      </div>

      <div className="panel-body" id="panel-body">
        {comparing ? <CompareView activePoint={activePoint} /> : <PointView point={activePoint} />}
      </div>
    </aside>
  );
}
