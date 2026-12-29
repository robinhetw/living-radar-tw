import type { PointId } from '../config/axes';
import { CALIBRATION_POINTS } from '../config/scoring';
import type { LatLng } from '../lib/geo';
import { formatPosition } from '../lib/pointName';
import { findSaved, type SavedPlace } from '../lib/savedPlaces';

type Props = {
  point: PointId;
  position: LatLng;
  saved: readonly SavedPlace[];
  onJump: (position: LatLng) => void;
};

/** 選項的值都用座標。車站也存成常用時，選取顯示在前面的常用地點。 */
export default function QuickJump({ point, position, saved, onJump }: Props) {
  const all: readonly LatLng[] = [...saved, ...CALIBRATION_POINTS];
  const preset = CALIBRATION_POINTS.find((p) => p.lat === position.lat && p.lng === position.lng);
  const current = findSaved(saved, position) ?? preset;

  function jump(value: string) {
    const target = all.find((p) => formatPosition(p) === value);
    if (target) onJump({ lat: target.lat, lng: target.lng });
  }

  const options = (places: readonly (LatLng & { name: string })[]) =>
    places.map((place) => (
      <option key={formatPosition(place)} value={formatPosition(place)}>
        {place.name}
      </option>
    ));

  return (
    <div className="quick-jump">
      <label htmlFor="quick-jump">地點 {point} 快速前往</label>
      <select
        id="quick-jump"
        value={current ? formatPosition(current) : ''}
        onChange={(e) => jump(e.target.value)}
      >
        <option value="" disabled>
          選擇地點
        </option>
        {saved.length > 0 && <optgroup label="我的常用地點">{options(saved)}</optgroup>}
        <optgroup label="車站">{options(CALIBRATION_POINTS)}</optgroup>
      </select>
    </div>
  );
}
