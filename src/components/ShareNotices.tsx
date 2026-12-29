type Props = {
  toast: string | null;
  /** 剪貼簿無法使用時，改由使用者自行複製的連結。 */
  fallbackUrl: string | null;
  onCloseFallback: () => void;
};

export default function ShareNotices({ toast, fallbackUrl, onCloseFallback }: Props) {
  return (
    <div className="notices">
      <div role="status">{toast !== null && <p className="toast">{toast}</p>}</div>
      {fallbackUrl !== null && (
        <div className="share-fallback">
          <label htmlFor="share-url">請手動複製這個連結</label>
          <input
            id="share-url"
            type="text"
            readOnly
            autoFocus
            value={fallbackUrl}
            onFocus={(event) => event.currentTarget.select()}
          />
          <button type="button" className="button" onClick={onCloseFallback}>
            關閉
          </button>
        </div>
      )}
    </div>
  );
}
