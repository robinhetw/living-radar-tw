import { useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { GEOCODER_ENABLED } from '../config/geocoder';
import ScoringGuide from './ScoringGuide';
import SourceList from './SourceList';

type Tab = {
  id: string;
  label: string;
  text?: string;
  items?: readonly string[];
  /** 內容尚未完成。 */
  pending?: boolean;
};

const GEOCODER_PRIVACY =
  '地址搜尋與路名：按下搜尋後，輸入的文字會傳到 OpenStreetMap 的 Nominatim 服務。點地圖、移動大頭針或開啟含座標的連結時，選點座標（精度約 11 公尺）也會傳過去查路名；車站、常用地點和搜尋選到的地點不用再查，但重新整理後，如果網址沒有帶地名，會再查一次。對方也會收到你的 IP 位址和本站的網域，但不會收到完整網址。查詢的文字、座標和結果會暫存在這個分頁，關閉分頁後通常就會清除；用瀏覽器復原分頁時可能一併還原。';

/** 評分公式的內容在 ScoringGuide，資料來源在 SourceList。 */
const TABS: readonly Tab[] = [
  {
    id: 'scoring',
    label: '評分公式',
  },
  {
    id: 'sources',
    label: '資料來源與授權',
  },
  {
    id: 'privacy',
    label: '資安與隱私',
    text: '本站不需登入、不使用 Cookie，也沒有加入流量分析或廣告追蹤碼。分數在你的瀏覽器裡計算。本站沒有後端，不會收到你的選點或搜尋內容，但使用下列功能時，外部服務會收到部分資料。',
    items: [
      ...(GEOCODER_ENABLED ? [GEOCODER_PRIVACY] : []),
      '底圖供應商：地圖由 OpenFreeMap 提供，無法使用時改用 Carto。載入地圖時，供應商會收到你的 IP 位址，並能從請求的圖磚得知你大概在看哪個區域。本站不會把網址或選點座標傳給他們。',
      '網路狀態報告：OpenFreeMap 使用 Cloudflare 的服務，部分瀏覽器可能因此自動把連線狀況回報給 Cloudflare（a.nel.cloudflare.com）。這不是本站加入的功能，本站也無法關閉。',
      '網站代管：本站放在 GitHub Pages，GitHub 可能會記錄訪客的 IP 位址。選點後網址會帶有座標，查到地名時也會帶地名；重新整理頁面或開啟這類連結時，兩者會隨網址送到 GitHub。',
      '常用地點：名稱和整份清單只存在這個瀏覽器，不會上傳，也不會放進分享連結；但分享的地點若是常用地點，連結會包含它的座標，以及已經查到的公開地名。刪除常用地點後，如果網址仍帶有它的座標，重新整理會再查一次路名，座標會傳到 OpenStreetMap。用同一個瀏覽器的人，以及同樣放在 robinhetw.github.io 的其他網頁，都能讀取這些資料。清除網站資料後會一起刪除。',
      '分享連結：連結包含所選地點的座標，精度約 11 公尺，也可能包含地名或門牌。連結裡的地名任何人都能改寫，請以座標為準。請勿分享住家的精確位置。',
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
          {tab.id === 'sources' && <SourceList />}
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
