import { AXES, type PointId } from '../config/axes';
import { RANKING_NOTE } from '../config/labels';
import type { PointState } from '../engine/useEngine';
import type { LatLng } from '../lib/geo';
import { formatPosition, isSettled } from '../lib/pointName';
import { rankText } from '../lib/rank';
import { axisReason } from '../lib/reason';
import DetailsList from './DetailsList';
import OutsideNotice from './OutsideNotice';
import RentCard from './RentCard';
import SavePlace from './SavePlace';
import ScoreLevel from './ScoreLevel';
import ScoreRadar from './ScoreRadar';
import ScoreValue from './ScoreValue';

type Props = {
  point: PointId;
  position: LatLng;
  name: string;
  /** 名稱只來自連結，任何人都能改寫，因此要標示，也不當成常用地點的預設名稱。 */
  isLinkedName: boolean;
  state: PointState;
  isSaved: boolean;
  onSave: (name: string) => boolean;
  onRemove: () => boolean;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
};

export default function PointView(props: Props) {
  const { point, position, name, isLinkedName, state, selectedId, onSelect } = props;
  const { evaluation, committed } = state;
  const scored = evaluation?.status === 'ok' ? evaluation : null;
  const scores = scored?.scores ?? null;
  const hasRanks = scored !== null && Object.values(scored.ranks).some((rank) => rank !== null);
  const detail = committed?.detail ?? null;
  return (
    <>
      <div className="place-heading">
        <span className={`point-badge is-${point.toLowerCase()}`}>{point}</span>
        <div>
          <p className="place-name">{name}</p>
          {formatPosition(position) !== name && <p className="muted">{formatPosition(position)}</p>}
          {isLinkedName && <p className="muted">名稱來自連結，未經查證</p>}
        </div>
        {detail && !state.isLive && isSettled(position, state) && (
          <SavePlace
            key={formatPosition(position)}
            name={isLinkedName ? detail.district.name : name}
            isSaved={props.isSaved}
            onSave={props.onSave}
            onRemove={props.onRemove}
          />
        )}
      </div>
      {evaluation?.status === 'outside' ? (
        <OutsideNotice />
      ) : (
        <>
          <section className="card">
            <h2>六軸評分</h2>
            <ScoreRadar point={point} name={name} scores={scores} />
            <dl className="score-list">
              {AXES.map((axis) => (
                <div key={axis.id}>
                  <dt>{axis.name}</dt>
                  <dd className="score-result">
                    <ScoreValue score={scores?.[axis.id]} />
                    <ScoreLevel score={scores?.[axis.id]} />
                  </dd>
                  <dd className="score-reason">
                    {scored && axisReason(axis.id, scored.inputs, scored.scores[axis.id])}
                  </dd>
                  {scored?.ranks[axis.id] && (
                    <dd className="score-rank">{rankText(scored.ranks[axis.id]!)}</dd>
                  )}
                </div>
              ))}
            </dl>
            <p className="muted">每軸 0–100 分，越高越好。{hasRanks && RANKING_NOTE}</p>
          </section>
          <RentCard detail={detail} />
          {detail && <DetailsList detail={detail} selectedId={selectedId} onSelect={onSelect} />}
        </>
      )}
    </>
  );
}
