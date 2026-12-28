type Props = { onOpenAbout: () => void };

export default function AppHeader({ onOpenAbout }: Props) {
  return (
    <header className="app-header">
      <h1>雙北居住環境雷達圖</h1>
      <div className="app-header-actions">
        <button type="button" className="button" disabled title="Stage 2 提供">
          複製分享連結
        </button>
        <button type="button" className="button" aria-haspopup="dialog" onClick={onOpenAbout}>
          關於本站
        </button>
      </div>
    </header>
  );
}
