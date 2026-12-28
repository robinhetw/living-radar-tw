import { Fragment } from 'react';
import {
  AXES,
  NO_VALUE,
  PLACE_NAMES,
  POINT_IDS,
  RENT_PERCENTILES,
  RENT_TYPES,
  type PointId,
} from '../placeholder';
import RadarPlaceholder from './RadarPlaceholder';
import RentNotes from './RentNotes';

type Props = { activePoint: PointId };

const pointColumns = POINT_IDS.map((point) => (
  <th key={point} scope="col">
    {point}
  </th>
));

const emptyCells = POINT_IDS.map((point) => <td key={point}>{NO_VALUE}</td>);

export default function CompareView({ activePoint }: Props) {
  return (
    <>
      <section className="card">
        <h2>六軸比較</h2>
        <div className="compare-columns">
          {POINT_IDS.map((point) => (
            <div key={point} className={point === activePoint ? 'is-active' : undefined}>
              <p className="compare-place">
                <span className="point-badge">{point}</span>
                {PLACE_NAMES[point]}
              </p>
              <RadarPlaceholder point={point} compact />
              <p className="compare-state">{point === activePoint ? '目前編輯' : ''}</p>
            </div>
          ))}
        </div>
        <table>
          <caption className="visually-hidden">A 與 B 的六軸分數</caption>
          <thead>
            <tr>
              <th scope="col">項目</th>
              {pointColumns}
            </tr>
          </thead>
          <tbody>
            {AXES.map((axis) => (
              <tr key={axis.id}>
                <th scope="row">{axis.name}</th>
                {emptyCells}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>行政區租金比較</h2>
        <table>
          <caption className="visually-hidden">A 與 B 的行政區租金分位數</caption>
          <thead>
            <tr>
              <th scope="col">行政區</th>
              {POINT_IDS.map((point) => (
                <th key={point} scope="col">
                  {point} 行政區名稱
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {RENT_TYPES.map((type) => (
              <Fragment key={type}>
                <tr className="table-group">
                  <th scope="rowgroup" colSpan={3}>
                    {type}
                  </th>
                </tr>
                {RENT_PERCENTILES.map((percentile) => (
                  <tr key={percentile}>
                    <th scope="row">{percentile}</th>
                    {emptyCells}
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
