import { useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import ScoringGuide from './ScoringGuide';

type Tab = {
  id: string;
  label: string;
  text?: string;
  items?: readonly string[];
  /** 內容尚未完成。 */
  pending?: boolean;
};

/** 評分公式的內容在 ScoringGuide。 */
const TABS: readonly Tab[] = [
  {
    id: 'scoring',
    label: '評分公式',
  },
  {
    id: 'sources',
    label: '資料來源與授權',
    text: '目前的分數、租金、設施與行政區界線都是程式產生的示意資料。以下是預計採用的來源，尚未加入；實際清單、更新時間與授權會在加入時再確認。',
    items: [
      '預計用於交通：交通部 TDX 運輸資料流通服務（車站、公車、YouBike），依該平台的授權條款。',
      '預計用於採買、安靜與嫌惡設施：OpenStreetMap，開放資料庫授權（ODbL）。',
      '預計用於空氣品質與焚化廠：環境部開放資料，政府資料開放授權條款（OGDL）。',
      '預計用於災害：經濟部與水利署的土壤液化、淹水潛勢資料，政府資料開放授權條款（OGDL）。',
      '預計用於租金：內政部租金統計，政府資料開放授權條款（OGDL）。',
      '目前已使用的底圖：OpenFreeMap（OpenMapTiles 圖磚），備援為 Carto；兩者的地圖資料都來自 OpenStreetMap。',
    ],
    pending: true,
  },
  {
    id: 'privacy',
    label: '資安與隱私',
    text: '本站不需登入、不使用 Cookie，也沒有加入流量分析或廣告追蹤碼。分數在你的瀏覽器裡計算，選點不會傳到我們的伺服器（本站沒有後端）。',
    items: [
      '底圖供應商：地圖由 OpenFreeMap 提供，無法使用時改用 Carto。載入地圖時，供應商會收到你的 IP 位址，並能從請求的圖磚得知你大概在看哪個區域。本站不會把網址或選點座標傳給他們。',
      '網路狀態報告：OpenFreeMap 使用 Cloudflare 的服務，部分瀏覽器可能因此自動把連線狀況回報給 Cloudflare（a.nel.cloudflare.com）。這不是本站加入的功能，本站也無法關閉。',
      '網站代管：本站放在 GitHub Pages，GitHub 可能會記錄訪客的 IP 位址。選點後網址會帶有座標，重新整理頁面或開啟這類連結時，座標會隨網址送到 GitHub。',
      '分享連結：連結包含所選地點的座標，精度約 11 公尺。請勿分享住家的精確位置。',
    ],
  },
  {
    id: 'devlog',
    label: '開發日誌',
    text: '這裡會整理各階段的決策、踩坑與驗證結果，並連到完整日誌。',
    pending: true,
  },
];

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
          {tab.id === 'scoring' && <ScoringGuide />}
          {tab.text && <p>{tab.text}</p>}
          {tab.items && (
            <ul>
              {tab.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          {tab.pending && <p className="muted">完整內容於後續階段補上。</p>}
        </div>
      ))}
    </dialog>
  );
}
