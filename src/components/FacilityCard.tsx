import { useEffect, useEffectEvent } from 'react';
import type { PointId } from '../config/axes';
import { KIND_NAMES } from '../config/labels';
import type { NearbyItem } from '../engine/types';
import { formatDistance } from '../lib/pointName';

type Props = {
  point: PointId;
  items: NearbyItem[];
  /** 設施密集時，讓使用者仍能把地點設在點擊的位置。 */
  onMove: () => void;
  onClose: () => void;
};

/** 點擊地圖設施點後的資訊。點位重疊時會列出多筆，第一筆離點擊處最近。 */
export default function FacilityCard({ point, items, onMove, onClose }: Props) {
  const close = useEffectEvent(onClose);
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // 對話框開啟時，Esc 只關閉對話框。
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="facility-card">
      <ul>
        {items.map(({ id, kind, name, distanceM }) => (
          <li key={id}>
            <strong>{name}</strong>
            <span>
              {kind === 'elevatedRoad' ? '高架道路取樣點（沿路每 50m 一點）' : KIND_NAMES[kind]}
              ，距離 {point} {kind === 'elevatedRoad' && '約 '}
              {formatDistance(distanceM)}
            </span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="button facility-move"
        onClick={onMove}
        aria-label={`把地點 ${point} 移到這裡`}
      >
        移到這裡
      </button>
      <button type="button" className="button" onClick={onClose} aria-label="關閉設施資訊">
        ✕
      </button>
    </div>
  );
}
