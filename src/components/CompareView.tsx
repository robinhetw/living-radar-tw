import { Fragment } from 'react';
import { AXES, MISSING_TEXT, NO_VALUE, OUTSIDE_TEXT, POINT_IDS, type PointId } from '../config/axes';
import { formatRent, RENT_NOT_PUBLISHED, RENT_PERCENTILES, RENT_TYPES } from '../config/rent';
import type { PointState } from '../engine/useEngine';
import type { RentRecord } from '../lib/rent';
import { RANKING_NOTE } from '../config/labels';
import { rankText } from '../lib/rank';
import RentNotes from './RentNotes';
import ScoreLevel from './ScoreLevel';
import ScoreRadar from './ScoreRadar';
import ScoreValue from './ScoreValue';

type Props = {
  activePoint: PointId;
  names: Record<PointId, string>;
  states: Record<PointId, PointState>;
};

function Badge({ point }: { point: PointId }) {
  return <span className={`point-badge is-${point.toLowerCase()}`}>{point}</span>;
}

function rentText(rent: RentRecord | null, type: keyof RentRecord, percentile: number): string {
  if (!rent) return MISSING_TEXT;
  const entry = rent[type];
  return entry ? formatRent(entry.percentiles[percentile]) : RENT_NOT_PUBLISHED;
}

export default function CompareView({ activePoint, names, states }: Props) {
  const columns = POINT_IDS.map((point) => {
    const { evaluation, committed } = states[point];
    const outside = evaluation?.status === 'outside';
    return {
      point,
      outside,
      scores: evaluation?.status === 'ok' ? evaluation.scores : null,
      ranks: evaluation?.status === 'ok' ? evaluation.ranks : null,
      detail: outside ? null : (committed?.detail ?? null),
    };
  });

  return (
    <>
      <section className="card">
        <h2>六軸比較</h2>
        <div className="compare-columns">
          {columns.map(({ point, outside, scores }) => (
            <div key={point} className={point === activePoint ? 'is-active' : undefined}>
              <p className="compare-place">
                <Badge point={point} />
                <span>{names[point]}</span>
              </p>
              {outside ? (
                <p className="compare-outside">{OUTSIDE_TEXT}</p>
              ) : (
                <ScoreRadar point={point} name={names[point]} scores={scores} compact />
              )}
              <p className="compare-state">{point === activePoint ? '目前編輯' : ''}</p>
            </div>
          ))}
        </div>
        <table>
          <caption className="visually-hidden">A 與 B 的六軸分數</caption>
          <thead>
            <tr>
              <th scope="col">項目</th>
              {POINT_IDS.map((point) => (
                <th key={point} scope="col">
                  <Badge point={point} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {AXES.map((axis) => (
              <tr key={axis.id}>
                <th scope="row">{axis.name}</th>
                {columns.map(({ point, scores, ranks }) => (
                  <td key={point} className="compare-score">
                    <ScoreValue score={scores?.[axis.id]} /> <ScoreLevel score={scores?.[axis.id]} />
                    {ranks?.[axis.id] && <p className="score-rank">{rankText(ranks[axis.id]!)}</p>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {columns.some(({ ranks }) => ranks && Object.values(ranks).some((rank) => rank !== null)) && (
          <p className="muted">{RANKING_NOTE}</p>
        )}
      </section>

      <section className="card">
        <h2>行政區租金比較</h2>
        <table>
          <caption className="visually-hidden">A 與 B 的行政區租金分位數</caption>
          <thead>
            <tr>
              <th scope="col">元／月</th>
              {columns.map(({ point, detail }) => (
                <th key={point} scope="col">
                  <Badge point={point} /> {detail ? detail.district.name : NO_VALUE}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {RENT_TYPES.map((type) => (
              <Fragment key={type.id}>
                <tr className="table-group">
                  <th scope="rowgroup" colSpan={3}>
                    {type.name}
                  </th>
                </tr>
                {RENT_PERCENTILES.map((percentile, i) => (
                  <tr key={percentile}>
                    <th scope="row">{percentile}</th>
                    {columns.map(({ point, detail }) => (
                      <td key={point}>
                        {detail ? rentText(detail.rent, type.id, i) : NO_VALUE}
                      </td>
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
        <RentNotes />
      </section>
    </>
  );
}
