import { AXES, type PointId } from '../config/axes';
import type { PointState } from '../engine/useEngine';
import type { LatLng } from '../lib/geo';
import { formatPosition, pointName } from '../lib/pointName';
import { axisReason } from '../lib/reason';
import DetailsList from './DetailsList';
import OutsideNotice from './OutsideNotice';
import RentCard from './RentCard';
import ScoreLevel from './ScoreLevel';
import ScoreRadar from './ScoreRadar';
import ScoreValue from './ScoreValue';

type Props = {
  point: PointId;
  position: LatLng;
  state: PointState;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
};

export default function PointView({ point, position, state, selectedId, onSelect }: Props) {
  const { evaluation, committed } = state;
  const scored = evaluation?.status === 'ok' ? evaluation : null;
  const scores = scored?.scores ?? null;
  const detail = committed?.detail ?? null;
  return (
    <>
      <div className="place-heading">
        <span className={`point-badge is-${point.toLowerCase()}`}>{point}</span>
        <div>
          <p className="place-name">{pointName(position)}</p>
          <p className="muted">{formatPosition(position)}</p>
        </div>
      </div>
      {evaluation?.status === 'outside' ? (
        <OutsideNotice />
      ) : (
        <>
          <section className="card">
            <h2>
              六軸評分 <span className="sample-tag">示意</span>
            </h2>
            <ScoreRadar point={point} scores={scores} />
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
                </div>
              ))}
            </dl>
            <p className="muted">每軸 0–100 分，越高越好。</p>
          </section>
          <RentCard detail={detail} />
          {detail && <DetailsList detail={detail} selectedId={selectedId} onSelect={onSelect} />}
        </>
      )}
    </>
  );
}
