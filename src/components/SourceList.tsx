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
        本站把下列資料整理成較小的檔案，與網站一起提供，因此不會即時更新。座標經過簡化，誤差最多約 4
        公尺；淹水、液化與行政區轉成 100 公尺方格，靠近邊界時可能與原始圖資不同。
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
