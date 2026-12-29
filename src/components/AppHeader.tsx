import { PENDING_AXES } from '../config/sources';

type Props = { onShare: () => void; onOpenAbout: () => void };

export default function AppHeader({ onShare, onOpenAbout }: Props) {
  return (
    <header className="app-header">
      <div className="app-header-bar">
        <h1>雙北居住環境雷達圖</h1>
        <div className="app-header-actions">
          <button type="button" className="button" onClick={onShare}>
            複製分享連結
          </button>
          <button type="button" className="button" aria-haspopup="dialog" onClick={onOpenAbout}>
            關於本站
          </button>
        </div>
      </div>
      {PENDING_AXES.length > 0 && (
        <p className="pending-notice">
          <strong>部分資料尚未接入</strong>：{PENDING_AXES.map((axis) => axis.shortName).join('、')}
          暫不計分
        </p>
      )}
    </header>
  );
}
