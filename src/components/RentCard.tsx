import { MISSING_TEXT } from '../config/axes';
import { formatRent, RENT_NOT_PUBLISHED, RENT_PERCENTILES, RENT_TYPES } from '../config/rent';
import type { PointDetail } from '../engine/types';
import RentNotes from './RentNotes';

export default function RentCard({ detail }: { detail: PointDetail | null }) {
  const rent = detail?.rent;
  return (
    <section className="card">
      <h2>行政區租金</h2>
      {detail && (
        <p className="muted">
          {detail.district.city}
          {detail.district.name}，單位：元／月。靠近區界時，可能顯示隔壁區的租金。
        </p>
      )}
      {detail && !rent ? (
        <p className="empty-state is-missing">
          <span aria-hidden="true">!</span>
          {MISSING_TEXT}
        </p>
      ) : (
        <table>
          <caption className="visually-hidden">行政區租金分位數</caption>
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
            {RENT_TYPES.map((type) => {
              const entry = rent?.[type.id];
              return (
                <tr key={type.id}>
                  <th scope="row">
                    {type.name}
                    {entry && <span className="rent-count">{formatRent(entry.count)} 筆租約</span>}
                  </th>
                  {entry === null ? (
                    <td colSpan={RENT_PERCENTILES.length} className="rent-unpublished">
                      {RENT_NOT_PUBLISHED}
                    </td>
                  ) : (
                    RENT_PERCENTILES.map((percentile, i) => (
                      <td key={percentile}>{formatRent(entry?.percentiles[i])}</td>
                    ))
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <RentNotes />
    </section>
  );
}
