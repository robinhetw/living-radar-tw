import { RENT_PERIOD } from '../config/rent';

/** 樣本限制警語與官方查詢連結；凡顯示租金的地方都必須附上。 */
export default function RentNotes() {
  return (
    <>
      <p className="notice">
        樣本是「300 億元中央擴大租金補貼」的有效租約，不是全部租屋市場，也不是此地點的實際租金。樣本未達
        40 筆的類型，官方不公布。
      </p>
      <p className="muted">{RENT_PERIOD}。</p>
      <a
        className="text-link"
        href="https://moisagis.moi.gov.tw/rent/"
        target="_blank"
        rel="noopener noreferrer"
      >
        前往內政部官方查詢（另開新分頁）
      </a>
    </>
  );
}
