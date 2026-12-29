import type { PointId } from '../config/axes';
import { CALIBRATION_POINTS } from '../config/scoring';
import type { LatLng } from '../lib/geo';

type Props = { point: PointId; position: LatLng; onJump: (position: LatLng) => void };

export default function QuickJump({ point, position, onJump }: Props) {
  const current = CALIBRATION_POINTS.find((p) => p.lat === position.lat && p.lng === position.lng);

  function jump(id: string) {
    const target = CALIBRATION_POINTS.find((p) => p.id === id);
    if (target) onJump({ lat: target.lat, lng: target.lng });
  }

  return (
    <div className="quick-jump">
      <label htmlFor="quick-jump">地點 {point} 快速前往</label>
      <select id="quick-jump" value={current?.id ?? ''} onChange={(e) => jump(e.target.value)}>
        <option value="" disabled>
          選擇車站
        </option>
        {CALIBRATION_POINTS.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}
