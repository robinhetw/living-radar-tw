import { GEOCODER_ENABLED } from '../config/geocoder';
import { DATA_CREDITS, type DataCredit } from '../config/credits';
import { PENDING_SOURCES } from '../config/sources';

function Credits({ credits }: { credits: readonly DataCredit[] }) {
  return (
    <ul>
      {credits.map(({ use, agency, dataset, version, license, licenseUrl }) => (
        <li key={use}>
          <strong>{use}</strong>：{agency}「{dataset}」{version && `，${version}`}。授權：
          <a className="text-link" href={licenseUrl} target="_blank" rel="noopener noreferrer">
            {license}
          </a>
        </li>
      ))}
    </ul>
  );
}

export default function SourceList() {
  const isPending = ({ source }: DataCredit) => source !== undefined && PENDING_SOURCES.includes(source);
  const pending = DATA_CREDITS.filter(isPending);
  return (
    <>
      <p>
        本站把下列資料整理成較小的檔案，與網站一起提供，因此不會即時更新；{GEOCODER_ENABLED ? '底圖、地址搜尋與路名' : '底圖'}除外。車站、商店等設施的座標誤差最多約
        4 公尺；淹水、液化與行政區轉成 100 公尺方格，靠近邊界時可能與原始圖資不同。
      </p>
      <p>
        道路的誤差較大，因為並行的車道合併成一條線，彎曲處也經過簡化。與原始資料相比，到道路的距離通常差
        20 公尺以內，抽查中最多差約 50 公尺；安靜程度因此平均差不到 1 分，最多差約 11 分。
      </p>
      <Credits credits={DATA_CREDITS.filter((c) => !isPending(c))} />
      {pending.length > 0 && (
        <>
          <h4>尚未接入</h4>
          <p>下列資料還沒加入，用到的項目目前顯示「資料缺漏」。</p>
          <Credits credits={pending} />
        </>
      )}
      <p className="muted">
        各提供機關沒有參與本站，也沒有為本站的分數背書。資料可能有缺漏或過時，請以主管機關公布的內容為準。
      </p>
    </>
  );
}
