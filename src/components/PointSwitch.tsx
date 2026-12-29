import { POINT_IDS, type PointId } from '../config/axes';

type Props = { value: PointId; onChange: (point: PointId) => void };

export default function PointSwitch({ value, onChange }: Props) {
  return (
    <fieldset className="point-switch">
      <legend className="visually-hidden">目前編輯的地點</legend>
      {POINT_IDS.map((point) => (
        <label key={point}>
          <input
            type="radio"
            name="active-point"
            className="visually-hidden"
            value={point}
            aria-label={`地點 ${point}`}
            checked={point === value}
            onChange={() => onChange(point)}
          />
          <span className={`point-switch-option is-${point.toLowerCase()}`}>
            {point === value && '✓ '}
            {point}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
