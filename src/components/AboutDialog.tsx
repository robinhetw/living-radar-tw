import { useRef, useState, type KeyboardEvent, type RefObject } from 'react';

const TABS = [
  {
    id: 'scoring',
    label: '評分公式',
    text: '這裡會說明六軸如何換算成 0–100 分，以及各項目的權重、封頂值與已知限制。本站不計算六軸總分。',
  },
  {
    id: 'sources',
    label: '資料來源與授權',
    text: '這裡會列出各資料來源、更新時間與授權條款，包含 OpenStreetMap（ODbL）、政府資料開放授權條款（OGDL）與 Carto。',
  },
  {
    id: 'privacy',
    label: '資安與隱私',
    text: '這裡會說明本站不需登入、不使用 Cookie、不做第三方追蹤，以及分享連結包含的座標資訊。',
  },
  {
    id: 'devlog',
    label: '開發日誌',
    text: '這裡會整理各階段的決策、踩坑與驗證結果，並連到完整日誌。',
  },
] as const;

type Props = { ref: RefObject<HTMLDialogElement | null> };

/** 由外部以 ref.showModal() 開啟；Esc 與關閉後焦點返回由原生 dialog 處理。 */
export default function AboutDialog({ ref }: Props) {
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function handleKeyDown(event: KeyboardEvent) {
    const last = TABS.length - 1;
    let next: number;
    if (event.key === 'ArrowRight') next = selected === last ? 0 : selected + 1;
    else if (event.key === 'ArrowLeft') next = selected === 0 ? last : selected - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    else return;
    event.preventDefault();
    setSelected(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <dialog ref={ref} className="about" aria-labelledby="about-title">
      <div className="about-header">
        <h2 id="about-title">關於本站</h2>
        <button type="button" className="button" onClick={() => ref.current?.close()}>
          關閉
        </button>
      </div>
      <div className="about-tabs" role="tablist" aria-labelledby="about-title" onKeyDown={handleKeyDown}>
        {TABS.map((tab, index) => (
          <button
            key={tab.id}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`about-tab-${tab.id}`}
            aria-controls={`about-panel-${tab.id}`}
            aria-selected={index === selected}
            tabIndex={index === selected ? 0 : -1}
            onClick={() => setSelected(index)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {TABS.map((tab, index) => (
        <div
          key={tab.id}
          className="about-panel"
          role="tabpanel"
          id={`about-panel-${tab.id}`}
          aria-labelledby={`about-tab-${tab.id}`}
          tabIndex={0}
          hidden={index !== selected}
        >
          <h3>{tab.label}</h3>
          <p>{tab.text}</p>
          <p className="muted">內容於後續階段補上。</p>
        </div>
      ))}
    </dialog>
  );
}
