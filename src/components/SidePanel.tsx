import type { ReactNode } from 'react';
import { AXES, OUTSIDE_TEXT, type PointId } from '../config/axes';
import type { PointState } from '../engine/useEngine';
import type { LatLng } from '../lib/geo';
import { findSaved, type SavedPlace } from '../lib/savedPlaces';
import CompareView from './CompareView';
import PointSwitch from './PointSwitch';
import PointView from './PointView';
import QuickJump from './QuickJump';
import ScoreLevel from './ScoreLevel';
import ScoreValue from './ScoreValue';

type Props = {
  points: Record<PointId, LatLng>;
  names: Record<PointId, string>;
  /** 名稱只來自連結，未經查證。 */
  linked: Record<PointId, boolean>;
  states: Record<PointId, PointState>;
  engineFailed: boolean;
  activePoint: PointId;
  onActivePointChange: (point: PointId) => void;
  /** 移動目前編輯的地點。 */
  onJump: (position: LatLng) => void;
  saved: readonly SavedPlace[];
  /** 儲存或改名目前編輯的地點。 */
  onSave: (name: string) => boolean;
  onRemove: () => boolean;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  comparing: boolean;
  onComparingChange: (comparing: boolean) => void;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  footer?: ReactNode;
};

/** 桌機為固定側欄；手機為底部抽屜，expanded 只影響手機版面（見 styles.css）。 */
export default function SidePanel(props: Props) {
  const { points, names, states, activePoint, expanded, comparing } = props;
  const { evaluation } = states[activePoint];

  function toggleCompare() {
    // 收合時看不到比較內容，所以開啟比較時一併展開抽屜。
    if (!comparing) props.onExpandedChange(true);
    props.onComparingChange(!comparing);
  }

  return (
    <aside className={expanded ? 'panel is-expanded' : 'panel'} aria-label="地點資訊">
      <button
        type="button"
        className="drawer-toggle"
        aria-expanded={expanded}
        aria-controls="panel-body"
        onClick={() => props.onExpandedChange(!expanded)}
      >
        <span className="drawer-toggle-title">
          <span className={`point-badge is-${activePoint.toLowerCase()}`}>{activePoint}</span>
          <span className="drawer-toggle-place">{names[activePoint]}</span>
          <span className="drawer-toggle-action">{expanded ? '收合 ▼' : '展開明細 ▲'}</span>
        </span>
        {evaluation?.status === 'outside' ? (
          <span className="drawer-toggle-outside">{OUTSIDE_TEXT}</span>
        ) : (
          <span className="drawer-toggle-axes">
            {AXES.map((axis) => (
              <span key={axis.id}>
                {axis.shortName}
                <b>
                  <ScoreValue score={evaluation?.scores[axis.id]} short />
                </b>
                <ScoreLevel score={evaluation?.scores[axis.id]} reserveSpace />
              </span>
            ))}
          </span>
        )}
      </button>

      <div className="panel-toolbar">
        <PointSwitch value={activePoint} onChange={props.onActivePointChange} />
        <button
          type="button"
          className="button compare-toggle"
          aria-pressed={comparing}
          onClick={toggleCompare}
        >
          {comparing ? '✓ 並排比較' : '並排比較'}
        </button>
      </div>

      {props.engineFailed && (
        <p className="panel-error" role="alert">
          評分資料載入失敗，請重新整理頁面。
        </p>
      )}

      {/* key：切換檢視時重建捲動區，兩種檢視都從頂端開始。 */}
      <div key={comparing ? 'compare' : 'point'} className="panel-body" id="panel-body">
        <QuickJump
          point={activePoint}
          position={points[activePoint]}
          saved={props.saved}
          onJump={props.onJump}
        />
        {comparing ? (
          <CompareView activePoint={activePoint} names={names} states={states} />
        ) : (
          <PointView
            point={activePoint}
            position={points[activePoint]}
            name={names[activePoint]}
            isLinkedName={props.linked[activePoint]}
            state={states[activePoint]}
            isSaved={findSaved(props.saved, points[activePoint]) !== undefined}
            onSave={props.onSave}
            onRemove={props.onRemove}
            selectedId={props.selectedId}
            onSelect={props.onSelect}
          />
        )}
        {props.footer}
      </div>
    </aside>
  );
}
