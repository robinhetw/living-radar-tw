import { useState } from 'react';
import { AXES, type AxisId } from '../config/axes';
import { SCAN_RADIUS_M } from '../config/scoring';
import { PENDING_SOURCES } from '../config/sources';
import { KIND_SOURCE, type Kind } from '../engine/types';
import { isDrawerLayout } from '../lib/layout';

/** 災害軸以網格計算，地圖上沒有對應的點。主要道路畫成線，其餘是點。 */
const ITEMS: Partial<Record<AxisId, readonly [kind: Kind, label: string][]>> = {
  transit: [['rail', '車站'], ['bus', '公車'], ['youbike', 'YouBike']],
  shopping: [['supermarket', '超市'], ['convenience', '便利商店'], ['market', '市場']],
  air: [['airStation', '測站']],
  quiet: [
    ['mainRoad', '道路（線）'],
    ['nightMarket', '夜市'],
    ['venue', '娛樂與商場'],
    ['temple', '宮廟'],
  ],
  nuisance: [
    ['incinerator', '焚化廠'],
    ['landfill', '垃圾場'],
    ['funeral', '殯葬'],
    ['substation', '變電所'],
    ['gasStation', '加油站'],
    ['powerTower', '電塔'],
    ['recycling', '回收場'],
  ],
};

/** 來源尚未接入的類別不會出現在地圖上，也不列在圖例。 */
const LEGEND = AXES.map(({ id, shortName }) => ({
  id,
  shortName,
  labels: (ITEMS[id] ?? [])
    .filter(([kind]) => !PENDING_SOURCES.includes(KIND_SOURCE[kind]))
    .map(([, label]) => label),
})).filter(({ labels }) => labels.length > 0);

export default function MapLegend({ dotsVisible }: { dotsVisible: boolean }) {
  // 手機地圖小，預設收合。
  const [initiallyOpen] = useState(() => !isDrawerLayout());
  return (
    <details className="map-legend" open={initiallyOpen}>
      <summary>圖例．圓圈 {SCAN_RADIUS_M}m</summary>
      {!dotsVisible && <p className="map-legend-note">目前比例太小，放大地圖後才會顯示設施點。</p>}
      <ul>
        {LEGEND.map(({ id, shortName, labels }) => (
          <li key={id} className={`axis-dot is-${id}`}>
            <span>
              <b>{shortName}</b> {labels.join('、')}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
