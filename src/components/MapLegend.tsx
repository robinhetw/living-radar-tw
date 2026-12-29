import { useState } from 'react';
import { AXES, type AxisId } from '../config/axes';
import { SCAN_RADIUS_M } from '../config/scoring';
import { isDrawerLayout } from '../lib/layout';

/** 災害軸以網格計算，地圖上沒有對應的點。 */
const ITEMS: Partial<Record<AxisId, string>> = {
  transit: '車站、公車、YouBike',
  shopping: '超市、便利商店',
  air: '測站',
  quiet: '高架道路、夜市、宮廟',
  nuisance: '焚化廠、殯葬、變電所、加油站',
};

export default function MapLegend({ dotsVisible }: { dotsVisible: boolean }) {
  // 手機地圖小，預設收合。
  const [initiallyOpen] = useState(() => !isDrawerLayout());
  return (
    <details className="map-legend" open={initiallyOpen}>
      <summary>圖例．圓圈 {SCAN_RADIUS_M}m</summary>
      {!dotsVisible && <p className="map-legend-note">目前比例太小，放大地圖後才會顯示設施點。</p>}
      <ul>
        {AXES.filter(({ id }) => ITEMS[id]).map(({ id, shortName }) => (
          <li key={id} className={`axis-dot is-${id}`}>
            <span>
              <b>{shortName}</b> {ITEMS[id]}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
