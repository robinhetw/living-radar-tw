import { NO_VALUE, RENT_PERCENTILES, RENT_TYPES } from '../placeholder';
import RentNotes from './RentNotes';

export default function RentCard() {
  return (
    <section className="card">
      <h2>行政區租金</h2>
      <p>行政區名稱（示意）</p>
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
          {RENT_TYPES.map((type) => (
            <tr key={type}>
              <th scope="row">{type}</th>
              {RENT_PERCENTILES.map((percentile) => (
                <td key={percentile}>{NO_VALUE}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <RentNotes />
    </section>
  );
}
