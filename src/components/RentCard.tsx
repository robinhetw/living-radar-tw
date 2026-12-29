import { formatRent, RENT_PERCENTILES, RENT_TYPES } from '../config/rent';
import type { PointDetail } from '../engine/types';
import RentNotes from './RentNotes';

export default function RentCard({ detail }: { detail: PointDetail | null }) {
  const rent = detail?.rent;
  return (
    <section className="card">
      <h2>
        行政區租金 <span className="sample-tag">示意</span>
      </h2>
      {detail && (
        <p className="muted">
          {detail.district.city}
          {detail.district.name}，單位：元／月
        </p>
      )}
      {detail && !rent ? (
        <p className="empty-state is-missing">
          <span aria-hidden="true">!</span>此行政區沒有租金統計資料
        </p>
      ) : (
        <table>
          <caption className="visually-hidden">行政區租金分位數（示意資料）</caption>
          <thead>
            <tr>
              <th scope="col">類型</th>
              {RENT_PERCENTILES.map((percentile) => (
                <th key={percentile} scope="col">
                  {percentile}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {RENT_TYPES.map((type) => (
              <tr key={type.id}>
                <th scope="row">{type.name}</th>
                {RENT_PERCENTILES.map((percentile, i) => (
                  <td key={percentile}>{formatRent(rent?.[type.id][i])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <RentNotes />
    </section>
  );
}
