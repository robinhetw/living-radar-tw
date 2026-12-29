import type { ReactNode } from 'react';
import { AXES, MISSING_TEXT, type AxisId } from '../config/axes';
import { TRANSIT_CREDIT } from '../config/credits';
import { AQI_UNAVAILABLE, FAULT_NOTE, FLOOD_DEPTHS, FLOOD_DISCLAIMER, KIND_NAMES, LIQUEFACTION_TEXT, SLOPE_TEXT } from '../config/labels';
import { QUIET, RAIL_SEARCH_RADIUS_M, SCAN_RADIUS_M } from '../config/scoring';
import type {
  AirDetail,
  FacilityDetail,
  HazardDetail,
  KindGroup,
  NearbyItem,
  PointDetail,
} from '../engine/types';
import { roughMeters } from '../lib/geo';
import { formatDistance } from '../lib/pointName';

type Selection = { selectedId: number | null; onSelect: (id: number | null) => void };
type Props = Selection & { detail: PointDetail };

function EmptyState({ kind, children }: { kind: 'none' | 'clear' | 'missing'; children: ReactNode }) {
  return (
    <p className={`empty-state is-${kind}`}>
      <span aria-hidden="true">{{ none: '○', clear: '✓', missing: '!' }[kind]}</span>
      <span>{children}</span>
    </p>
  );
}

function ItemButton({ item, selectedId, onSelect }: Selection & { item: NearbyItem }) {
  const selected = item.id === selectedId;
  return (
    <button
      type="button"
      className="detail-item"
      aria-pressed={selected}
      title="在地圖上標示"
      onClick={() => onSelect(selected ? null : item.id)}
    >
      <span>{item.name}</span>
      <span className="detail-distance">
        {item.kind === 'mainRoad'
          ? `約 ${formatDistance(roughMeters(item.distanceM))}`
          : formatDistance(item.distanceM)}
      </span>
    </button>
  );
}

function penaltyText(points: number): string {
  if (points === 0) return '不扣分';
  const rounded = Math.round(points);
  return rounded === 0 ? '扣不到 1 分' : `扣約 ${rounded} 分`;
}

/** 類別標題旁的說明：範圍、數量，以及安靜軸各項實際扣了多少。 */
function groupNote({ kind, total, items, penalty }: KindGroup): string {
  if (kind === 'mainRoad') return total > 0 ? `只計影響最大的一條，${penaltyText(penalty!)}` : '附近沒有';
  const radius = { rail: RAIL_SEARCH_RADIUS_M, venue: QUIET.venue.radiusM }[kind as string] ?? SCAN_RADIUS_M;
  const notes = [`${radius}m 內 ${total} 處`];
  if (total > items.length) notes.push(`列出最近 ${items.length} 處`);
  if (penalty !== undefined && total > 0) {
    const other = kind === 'nightMarket' ? 'venue' : 'nightMarket';
    if (kind === 'temple') notes.push(`只計最近一處，${penaltyText(penalty)}`);
    else notes.push(penalty > 0 ? penaltyText(penalty) : `${KIND_NAMES[other]}扣分較多，此項不計`);
  }
  return notes.join('，');
}

function Facilities({ axis, detail, ...selection }: Selection & { axis: AxisId; detail: FacilityDetail }) {
  if (detail.status === 'missing') return <EmptyState kind="missing">{MISSING_TEXT}</EmptyState>;
  if (detail.status === 'empty') {
    return axis === 'transit' || axis === 'shopping' ? (
      <EmptyState kind="none">周邊尚無設施</EmptyState>
    ) : (
      <EmptyState kind="clear">
        {axis === 'quiet' ? '影響範圍' : `${SCAN_RADIUS_M}m `}內無記錄，表現良好
      </EmptyState>
    );
  }
  return detail.groups.map((group) => (
    <div key={group.kind}>
      <h4>
        {KIND_NAMES[group.kind]}
        <span>{groupNote(group)}</span>
      </h4>
      {group.items.length > 0 && (
        <ul>
          {group.items.map((item) => (
            <li key={item.id}>
              <ItemButton item={item} {...selection} />
            </li>
          ))}
        </ul>
      )}
    </div>
  ));
}

function Air({ detail, ...selection }: Selection & { detail: AirDetail }) {
  if (detail.status === 'missing') return <EmptyState kind="missing">{MISSING_TEXT}</EmptyState>;
  return (
    <>
      <h4>
        最近測站
        <span>
          近 12 個月 PM2.5 平均 {detail.pm25.avg12}、近 36 個月 {detail.pm25.avg36} μg/m³
        </span>
      </h4>
      <ItemButton item={detail.station} {...selection} />
      {detail.far && <p className="muted">測站較遠，僅供參考</p>}
      <h4>
        目前 AQI
        <span>只供參考，不計分</span>
      </h4>
      <p>
        {detail.current
          ? `${detail.current.stationName} AQI ${detail.current.aqi}，${detail.current.ageHours} 小時前的資料${detail.current.stale ? '（較舊）' : ''}`
          : AQI_UNAVAILABLE}
      </p>
      <p className="muted">
        分數由雙北各測站的近 12 個月平均依距離加權，越近的測站影響越大。各站只在 {detail.range[0]}–{detail.range[1]}{' '}
        μg/m³ 之間，差異很小。平均是月均值的簡單平均，不是官方公布的年平均。
      </p>
    </>
  );
}

function Hazard({ detail }: { detail: HazardDetail }) {
  if (detail.status === 'missing') return <EmptyState kind="missing">{MISSING_TEXT}</EmptyState>;
  return (
    <>
      <dl className="hazard">
        <div>
          <dt>淹水潛勢</dt>
          <dd>
            等級 {detail.flood}：模擬深度 {FLOOD_DEPTHS[detail.flood]}
          </dd>
        </div>
        <div>
          <dt>土壤液化</dt>
          <dd>
            等級 {detail.liquefaction}：{LIQUEFACTION_TEXT[detail.liquefaction]}
          </dd>
        </div>
        <div>
          <dt>山崩與土石流</dt>
          <dd>{SLOPE_TEXT[detail.slope]}</dd>
        </div>
      </dl>
      <p className="muted">{FLOOD_DISCLAIMER}</p>
      <p className="muted">三項都取自所選位置所在的 100 公尺方格。山崩敏感區為 2015 年公告，土石流與大規模崩塌為 115 年度資料；實際範圍以主管機關公告為準。{FAULT_NOTE}</p>
    </>
  );
}

export default function DetailsList({ detail, ...selection }: Props) {
  return (
    <section className="card">
      <h2>周邊明細</h2>
      <p className="muted">點選項目可在地圖上標示位置。</p>
      {AXES.map((axis) => (
        <div key={axis.id} className={`details-group is-${axis.id}`}>
          <h3 className={`axis-dot is-${axis.id}`}>{axis.name}</h3>
          {axis.id === 'air' ? (
            <Air detail={detail.air} {...selection} />
          ) : axis.id === 'disaster' ? (
            <Hazard detail={detail.disaster} />
          ) : (
            <Facilities axis={axis.id} detail={detail[axis.id]} {...selection} />
          )}
          {axis.id === 'transit' && <p className="muted">資料來源：{TRANSIT_CREDIT}</p>}
        </div>
      ))}
    </section>
  );
}
