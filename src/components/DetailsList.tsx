import type { ReactNode } from 'react';
import { AXES, MISSING_TEXT, type AxisId } from '../config/axes';
import { TRANSIT_CREDIT } from '../config/credits';
import { FLOOD_DEPTHS, FLOOD_DISCLAIMER, KIND_NAMES, LIQUEFACTION_TEXT } from '../config/labels';
import { RAIL_SEARCH_RADIUS_M, SCAN_RADIUS_M } from '../config/scoring';
import type {
  AirDetail,
  FacilityDetail,
  HazardDetail,
  NearbyItem,
  PointDetail,
} from '../engine/types';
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
      <span className="detail-distance">{formatDistance(item.distanceM)}</span>
    </button>
  );
}

function Facilities({ axis, detail, ...selection }: Selection & { axis: AxisId; detail: FacilityDetail }) {
  if (detail.status === 'missing') return <EmptyState kind="missing">{MISSING_TEXT}</EmptyState>;
  if (detail.status === 'empty') {
    return axis === 'transit' || axis === 'shopping' ? (
      <EmptyState kind="none">周邊尚無設施</EmptyState>
    ) : (
      <EmptyState kind="clear">500m 內無記錄，表現良好</EmptyState>
    );
  }
  return detail.groups.map(({ kind, total, items }) => (
    <div key={kind}>
      <h4>
        {KIND_NAMES[kind]}
        <span>
          {kind === 'rail' ? RAIL_SEARCH_RADIUS_M : SCAN_RADIUS_M}m 內
          {kind === 'elevatedRoad' && total > 0 ? '最近一點' : ` ${total} 處`}
          {total > items.length && `，列出最近 ${items.length} 處`}
        </span>
      </h4>
      {items.length > 0 && (
        <ul>
          {items.map((item) => (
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
          AQI {detail.aqi}，{detail.ageHours} 小時前的資料
        </span>
      </h4>
      <ItemButton item={detail.station} {...selection} />
      {detail.far && <p className="muted">測站較遠，僅供參考</p>}
      {detail.stale && <p className="muted">資料較舊</p>}
      {detail.pm25 && (
        <>
          <h4>同測站 PM2.5 長期平均</h4>
          <p>
            近 12 個月 {detail.pm25.avg12}、近 36 個月 {detail.pm25.avg36} μg/m³
          </p>
          <p className="muted">
            只供參考，不列入計分。數字是月均值的簡單平均（有效月數 {detail.pm25.months12} 與{' '}
            {detail.pm25.months36}），不是官方公布的年平均。
          </p>
        </>
      )}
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
      </dl>
      <p className="muted">{FLOOD_DISCLAIMER}</p>
      <p className="muted">兩項都取自所選位置所在的 100 公尺方格。不含山崩、土石流與斷層。</p>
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
