import { AXES, NO_VALUE, type AxisId } from '../placeholder';

type AxisDetails = { rows: string[] } | { state: 'none' | 'clear' | 'missing'; text: string };

const DETAILS: Record<AxisId, AxisDetails> = {
  transit: { rows: ['最近軌道車站', '公車站牌', 'YouBike 站點'] },
  shopping: { state: 'none', text: '周邊尚無設施' },
  air: { state: 'missing', text: '資料缺漏' },
  quiet: { rows: ['高架道路', '夜市', '宮廟'] },
  nuisance: { state: 'clear', text: '500m 內無記錄，表現良好' },
  disaster: { rows: ['淹水潛勢', '土壤液化潛勢'] },
};

const STATE_ICONS = { none: '○', clear: '✓', missing: '!' } as const;

export default function DetailsList() {
  return (
    <section className="card">
      <h2>周邊明細</h2>
      {AXES.map((axis) => {
        const details = DETAILS[axis.id];
        return (
          <div key={axis.id} className="details-group">
            <h3>{axis.name}</h3>
            {'rows' in details ? (
              <ul>
                {details.rows.map((row) => (
                  <li key={row}>
                    <span>{row}</span>
                    <span>{NO_VALUE}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={`empty-state is-${details.state}`}>
                <span aria-hidden="true">{STATE_ICONS[details.state]}</span>
                <span>{details.text}</span>
                <span className="sample-tag">示意</span>
              </p>
            )}
          </div>
        );
      })}
    </section>
  );
}
