import type { KeyboardEvent } from 'react';

type Props = {
  /** 目前是常用地點，複製前先確認。 */
  isConfirming: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  toast: string | null;
  /** 剪貼簿無法使用時，改由使用者自行複製的連結。 */
  fallbackUrl: string | null;
  onCloseFallback: () => void;
};

export default function ShareNotices(props: Props) {
  const { toast, fallbackUrl, onCloseFallback } = props;
  return (
    <div className="notices">
      <div role="status">{toast !== null && <p className="toast">{toast}</p>}</div>
      {props.isConfirming && (
        <div
          className="share-fallback"
          role="alertdialog"
          aria-labelledby="share-confirm"
          onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && props.onCancel()}
        >
          <p id="share-confirm">連結會包含這個地點的位置</p>
          <button type="button" className="button" autoFocus onClick={props.onConfirm}>
            複製連結
          </button>
          <button type="button" className="button" onClick={props.onCancel}>
            取消
          </button>
        </div>
      )}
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
