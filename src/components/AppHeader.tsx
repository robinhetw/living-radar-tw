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
      <p className="demo-notice">
        <strong>示意資料</strong>：分數、租金與地點皆非真實
      </p>
    </header>
  );
}
