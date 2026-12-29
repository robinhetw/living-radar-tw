/** 樣本限制警語與官方查詢連結；凡顯示租金的地方都必須附上。 */
export default function RentNotes() {
  return (
    <>
      <p className="notice">
        目前金額為示意，不是真實行情。正式版的樣本限制：數字為租金補貼統計的行政區分位數，不代表全部租屋市場，也不是此地點的實際租金。
      </p>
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
