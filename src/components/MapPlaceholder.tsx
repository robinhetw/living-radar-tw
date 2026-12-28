import type { PointId } from '../placeholder';

type Props = { activePoint: PointId };

export default function MapPlaceholder({ activePoint }: Props) {
  return (
    <main className="map" aria-label="地圖">
      {/* map-stage 是沒有被頁首與抽屜蓋住的可視範圍，大頭針以它置中。 */}
      <div className="map-stage">
        <p className="map-note">地圖區（Stage 2 接入）</p>
        <div className="map-radius">
          <span className="map-radius-label">500m</span>
          <svg className="map-pin" viewBox="0 0 32 42" role="img" aria-label={`地點 ${activePoint}`}>
            <path d="M16 41C16 41 30 25 30 15A14 14 0 0 0 2 15C2 25 16 41 16 41Z" />
            <text x="16" y="21" textAnchor="middle">
              {activePoint}
            </text>
          </svg>
        </div>
      </div>
    </main>
  );
}
