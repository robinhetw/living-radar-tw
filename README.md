# 雙北居住環境雷達圖

繁體中文 ｜ [English](README.en.md)

在地圖上選一個台北市或新北市的地點，查看交通、採買、空氣、安靜、嫌惡設施與災害六項分數，也能並排比較兩個地點。

**網站：https://robinhetw.github.io/living-radar-tw/**

![桌機版：左邊是西門站周邊的地圖，右邊是六軸雷達圖與分數](docs/images/desktop.png)

<img src="docs/images/mobile.png" alt="手機版：西門站與板橋站的並排比較" width="300">

## 功能

- 點地圖、拖曳大頭針、搜尋地址或選車站，都能查看該地點的分數。
- 每項分數都附上原因、周邊設施明細，以及和雙北其他生活圈相比的排名。
- A、B 兩個地點並排比較，附行政區租金。
- 常用地點只存在自己的瀏覽器；分享連結會帶座標，查到地名時也會帶地名。
- 桌機與手機都能用，不需要註冊。

## 分數怎麼算

每項 0–100 分，越高越好。六項分開呈現，不加總成一個總分。

| 項目 | 依據 |
| :--- | :--- |
| 交通便利 | 最近的車站，加上 500 公尺內的公車站與 YouBike 站 |
| 採買便利 | 500 公尺內的超市、便利商店，以及最近的傳統市場或夜市 |
| 空氣品質 | 近 12 個月的 PM2.5 平均；目前 AQI 只供參考，不計分 |
| 安靜程度 | 與主要道路、夜市、娛樂場所、商場和宮廟的距離或數量 |
| 嫌惡避雷 | 焚化廠、垃圾場、殯葬設施、變電所、加油站、電塔與回收場的距離 |
| 災害安全 | 淹水、土壤液化、山崩、土石流與大規模崩塌的潛勢 |

完整公式在網站的「關於本站」。門檻與權重集中在 [`src/config/scoring.ts`](src/config/scoring.ts)，調整的理由寫在[計分校正日誌](docs/dev-log/06-scoring-v2.md)。

### 使用前請留意

- 分數是依公開資料推估的，門檻與權重是本站的判斷，不是官方評等。
- 「安靜程度」不是實測噪音。
- 「災害安全」不含活動斷層；高分不代表沒有風險。
- OpenStreetMap 由社群維護，設施可能缺漏或過時。
- 看房或做重要決定前，請到現場確認，並查詢主管機關的資料。

## 技術

React 19、TypeScript、Vite、MapLibre GL JS、Recharts、Flatbush，部署在 GitHub Pages。

- **沒有後端**：資料先整理成靜態檔，分數在瀏覽器的 Web Worker 裡計算。
- **體積有上限**：程式與資料合計不超過 850KB（gzip，不含底圖），超過就不部署。
- **資料缺漏時不硬算**：任何一個來源載入失敗，該項顯示「資料缺漏」，不會用部分資料湊出分數。
- **AQI 自動更新**：GitHub Actions 每 4 小時抓一次。讀得到金鑰的步驟不安裝第三方套件，也和部署分開。
- **隱私**：沒有登入、Cookie 或追蹤程式。搜尋文字與選點座標會傳到 OpenStreetMap 的 Nominatim 查詢；詳見網站的「資安與隱私」。

## 在本機執行

需要 Node.js 22.12 以上。

```bash
npm ci
npm run dev
```

打開 http://localhost:5173/living-radar-tw/ 。整理好的資料已放在 `public/data/`，不需要金鑰。本機沒有 AQI 檔案時，會顯示「目前 AQI 尚未提供」。

| 指令 | 用途 |
| :--- | :--- |
| `npm test` | 單元測試 |
| `npm run build` | 型別檢查與正式建置 |
| `npm run size` | 檢查建置後的體積 |
| `npm run data` | 由原始資料重建 `public/data/`；原始檔不在版本庫裡 |

## 專案結構

```text
src/config/   計分參數、文案與資料來源
src/engine/   Web Worker 裡的資料載入與計分
src/map/      地圖圖層與大頭針
scripts/      資料整理、AQI 更新與計分報表
docs/         產品規格與開發日誌
```

## 資料來源與授權

程式碼採 [MIT 授權](LICENSE)。資料不適用 MIT，各依原本的授權：

- **交通**：[交通部運輸資料流通服務平臺](https://tdx.transportdata.tw/)，TDX 資料授權利用條款。
- **政府開放資料**：內政部、內政部國土測繪中心、經濟部水利署、經濟部地質調查及礦業管理中心、農業部、環境部、臺北市市場處、新北市政府環境保護局，[政府資料開放授權條款－第1版](https://data.gov.tw/license)。
- **設施、道路、地址搜尋與底圖資料**：© [OpenStreetMap 貢獻者](https://www.openstreetmap.org/copyright)，ODbL。
- **底圖服務**：[OpenFreeMap](https://openfreemap.org/)，© [OpenMapTiles](https://openmaptiles.org/)；備援為 [CARTO](https://carto.com/attributions)。

各資料集的名稱與版本列在網站的「關於本站」。
