# Stage 3 交接說明

來源與授權見 `SOURCES.md`。GeoJSON 座標順序為 `[lng, lat]`，外環逆時針（液化檔除外，沿用來源服務的輸出）。

## 欄位

**`districts.geojson`**：`TOWNCODE`、`COUNTYNAME`、`TOWNNAME`。臺北市 12 區、新北市 29 區。未簡化。

**`flood.geojson`**：每個行政區、每個深度級距一筆。某區沒有某級距就沒有該筆。
- `depth`：`0.3-0.5`、`0.5-1.0`、`1.0-2.0`、`2.0-3.0`、`>3.0`（公尺）；`class`：對應的 1 到 5
- `COUNTYNAME`、`TOWNNAME`、`TOWNCODE`
- 級距以原始 `Class` 欄位對應。全國原始檔有部分 `flood_dept` 文字損壞，雙北的部分沒有。

- **畫面必須加註**：「淹水潛勢圖為經濟部水利署依 24 小時降雨 500 毫米情境模擬的結果，不代表實際淹水情形；僅供防災參考，不得作為土地使用管制或土地開發限制的判定依據。」

**`liquefaction.geojson`**：`TYPE`、`Yr`
- `HIGH` 高潛勢、`MED` 中潛勢、`LOW` 低潛勢
- 已濾除官方未著色的 `TYPE = NOT`（多為岩盤／山坡／台地或未調查區），只保留 `HIGH`、`MED`、`LOW`
- 轉網格時，落於紅黃綠三區之外的點位不扣分，畫面標示為「未列於液化潛勢分級區（多為岩盤／山坡／台地或未調查區）」，不要直接標成「保證安全」
- `Yr`：`2021`、`2026` 或 `null`
- 只以 bbox 篩選，沒有裁切。部分圖形超出雙北。

**`incinerators.json`**：`name`、`address`、`lat`、`lng`。來源的經緯度欄位標反，已修正。
基隆天外天焚化廠在 bbox 內但不屬於雙北，未收錄。

**`rent.json`**：`county`、`town`、`rentalType`（`整戶(層)`／`獨立套房`）、`count` 契約數、`p25`／`p50`／`p75` 月租金總價（元）、`missing`
- 每區固定兩筆。`missing: true` 時數值皆為 `null`，沒有補值。
- 樣本是「300億元中央擴大租金補貼」的有效租約，不是全體租屋市場。畫面上應註明。

**`transit.json`**：`name`、`type`、`lat`、`lng`

| type | 筆數 | 內容 |
|---|---|---|
| `metro_trtc` | 109 | 北捷 |
| `metro_ntmc` | 26 | 新北捷 |
| `metro_tymc` | 10 | 機捷（bbox 外的 12 站已去除） |
| `thsr` | 3 | 高鐵：南港、台北、板橋 |
| `tra` | 50 | 台鐵，含基隆、桃園、宜蘭境內的車站 |
| `bus` | 8,808 | 臺北市與新北市公車站牌 |
| `youbike` | 3,480 | 名稱保留 `YouBike2.0_` 等前綴 |

- 去重規則：同類型、同名稱且距離在門檻內只留第一筆。捷運、高鐵、台鐵 300 m、公車 30 m、YouBike 10 m。
- 公車對向站牌相距 30 m 內會合併，超過則各留一筆。適合算「附近有沒有站」，不適合算路線數或班次。
- 只以 bbox 篩選，含桃園市、基隆市、宜蘭縣境內的點。
- 同一車站的不同系統各留一筆（例如板橋有北捷、新北捷、高鐵、台鐵）；計分時若不想重複計算，請自行合併。
- 台鐵票務用虛擬站「臺北-環島」已併入臺北站。

**`air-quality.json`**：雙北 18 個測站
- `siteId`、`name`、`county`、`town`、`siteType`、`lat`、`lng`
- `pm25`、`pm10`（μg/m³）、`no2`、`o3`（ppb）各含 `avg12`（2025-12 至 2026-11）、`avg36`（2023-12 至 2026-11）及有效月數
- 平均是月均值的簡單平均，不是官方公布的年平均。官方資料缺 2024-08，所以 36 個月最多只有 35 個月。
- `siteType` 為「交通站」（大同、三重、永和）的數值反映路邊狀況，「背景站」（富貴角）與「公園站」（陽明）反映郊區，估算住家空品時建議以「一般站」為主。

**`landslide.geojson`**：山崩與地滑地質敏感區。`zoneId`、`COUNTYNAME`
- 以 3 公尺容許誤差簡化，總面積減少約 1%。

**`debris-flow.geojson`**、**`large-landslide.geojson`**：土石流與大規模崩塌的影響範圍
- `id`、`COUNTYNAME`、`TOWNNAME`、`village`、`risk`（低、中、高、持續觀察）
- 來源含保全住戶的住家地址，基於隱私已移除，請勿加回。

**`hospitals.json`**：`name`、`level`（醫學中心／區域醫院／地區醫院）、`kind`、`emergency`（是否有急診業務）、`county`、`town`、`address`、`lat`、`lng`、`coordStatus`
- `verified` 28 家：兩個不同機關的座標相距 200 公尺內
- `single` 37 家：只有一個機關提供，可能有數百公尺誤差
- `conflict` 4 家：來源相差超過 300 公尺，採優先來源，使用前請人工確認（台大醫院、台北長庚、樂生、台大金山分院）
- `geocoded` 13 家：都在新北市，官方名冊沒有座標，以 TDX 地址定位取得，並確認精確到門牌且落在所屬行政區
- `missing` 1 家：三芝區台安醫院，TDX 查不到門牌，`lat`、`lng` 為 `null`
- 已排除合約終止日已過的 7 家。

**`clinics-by-district.json`**：各區健保特約診所數。`western` 西醫、`dental` 牙醫、`chinese` 中醫
- 不提供診所點位：臺北市有座標，但新北市 4,000 多家只有約 12% 有座標，放在一起比較會不公平。
- 是家數不是密度，跨區比較前請先除以人口或面積。

**`population.json`**：`TOWNCODE`、`county`、`town`、`year`、`population`、`areaKm2`、`density`（人／平方公里）
- 可用 `TOWNCODE` 與 `clinics-by-district.json`、`parks-by-district.json` 對應，換算每萬人家數。
- 是戶籍人口，不是實際居住人口。

**`shelters.json`**：`name`、`TOWNCODE`、`county`、`town`、`address`、`lat`、`lng`、`capacity`、`hazards`（適用災害）、`indoor`、`outdoor`、`accessible`（適合避難弱者）
- 務必依 `hazards` 篩選：不是每處都適用淹水或土石流。
- `coordStatus`：`verified` 514 處有公車站或垃圾車停靠點佐證；`unverified` 238 處無佐證資料；`rejected` 57 處與佐證相差超過 600 公尺；`missing` 6 處來源座標明顯錯誤。後兩者 `lat`、`lng` 為 `null`。
- **新莊區整區沒有座標**：來源的點雖在區內，但有佐證的 31 處中 26 處不符，研判整區錯位，因此全部不採用。
- 來源含管理人姓名與電話，已移除，請勿加回。

**`parks.json`**：公園點位。`name`、`type`、`TOWNCODE`、`county`、`town`、`lat`、`lng`、`areaM2`
- **新北市只有河濱公園有點位**，一般公園官方沒有座標。不可用這份計算「離最近公園的距離」來比較兩市。
- `areaM2` 只有臺北市公園清單有。環東公園來源座標錯誤，為 `null`。

**`parks-by-district.json`**：各區公園數。`listed` 官方清單全部筆數、`namedPark` 名稱含「公園」的筆數
- 兩市清單收錄範圍不同（新北含綠帶、行政大樓等），跨市比較請用 `namedPark`，並註明只是概略比較。

**`police.json`**：`name`、`type`（分局／派出所，分駐所併入派出所）、`TOWNCODE`、`county`、`town`、`address`、`lat`、`lng`
- **臺北市 104 處都沒有座標**（官方只提供地址），`lat`、`lng` 為 `null`；新北市另有 3 處。補齊前不可計算「離最近派出所的距離」。
- `coordStatus`：`conflict` 8 處與公車站或垃圾車停靠點相差超過 600 公尺，保留官方座標，使用前請人工確認。
- 不含大隊、交通分隊、拖吊保管場等非一般服務據點。

**`fire-stations.json`**：消防分隊，欄位同上，兩市都有座標。臺北市原始座標為 TWD97 平面座標，已轉換。`coordStatus` 為 `conflict` 的有 4 處。

**`garbage-stops.json`**：垃圾車停靠點。`name`、`TOWNCODE`、`county`、`town`、`lat`、`lng`、`stops`
- `stops` 每項是一個班次：`time` 抵達、`until` 離開（只有臺北市有）、`days` 一般垃圾與 `recycling` 資源回收的收運星期（0 為週日）
- **臺北市來源沒有收運星期**，`days`、`recycling` 為 `null`，畫面請顯示「請查詢環保局」，不要當成每天都收。
- `00:xx` 是午夜過後的班次。檔案較大（約 4.5 MB），前端建議依行政區拆開載入。

**`schools.json`**：國小、國中、高中。`code`、`name`、`levels`（可有多個，例如高中附設國中）、`public`、`TOWNCODE`、`county`、`town`、`address`、`lat`、`lng`、`coordStatus`
- 616 校中 479 校有座標，137 校為 `null`（臺北 62、新北 75），新莊區 24 校全部缺漏。**補齊前不要計算「離最近學校的距離」**，否則缺座標的地區會被低估。
- 國中小併校在名錄中分列兩筆（例如桃子腳國中(小)），座標相同。
- 不含特殊教育學校、進修學校與外國僑民學校。

**`preschools.json`**：幼兒園。`type` 為公立／非營利／私立，其餘欄位同上
- 1,727 園只有 359 園有座標，且多為公立學校附設，不適合做點位或距離分析，請用各區統計。
- `type` 的「非營利」依園名判斷。

**`schools-by-district.json`**：各區校數與園數。`elementary`、`juniorHigh`、`seniorHigh`、`preschoolPublic`、`preschoolNonprofit`、`preschoolPrivate`
- 高中附設國中同時計入國中與高中。跨區比較請搭配 `population.json` 換算。

## 已知缺漏

**活動斷層沒有資料。** 官方的活動斷層分布圖（data.gov.tw 6697）只提供圖片服務（WMS），沒有找到可下載的向量檔；活動斷層地質敏感區清單中也沒有雙北的斷層。
沒有資料不代表沒有斷層，畫面上請勿顯示成「無斷層風險」。


租金未公布的組合共 16 筆（官方只公布樣本達 40 筆以上者）：
- 兩種型態都沒有：石碇、坪林、石門、平溪、雙溪、貢寮、烏來
- 只缺獨立套房：瑞芳、金山

## 待確認

1. 官方說明淹水潛勢圖「僅供防災相關業務使用」。已決定以畫面加註處理（文字見上方 `flood.geojson`）；若要更確定，可向水利署確認。
2. 活動斷層：可向地質調查及礦業管理中心詢問是否提供山腳斷層等的向量檔。
3. 三芝區台安醫院（新北市三芝區興華里楓子林路42之5號）的座標需人工補上。
4. 診所點位若要補，約 3,600 筆地址定位需約 18 點 TDX 點數，超過免費會員每月 3 點。
5. 新北市一般公園約 1,000 筆沒有座標，且多數地址沒有門牌，地址定位效果可能有限。
6. 臺北市 104 處、新北市 3 處警察據點的座標，是否用 TDX 地址定位補上（約 0.5 點）。
7. `shelters.json` 新莊區座標錯位，可向消防署或新北市政府反映。
8. `police.json`、`fire-stations.json` 標為 `conflict` 的 12 處需人工確認。

## 網站必須標示的來源

- 交通資料來源：交通部運輸資料流通服務平臺（未標示者視為未取得授權）
- 其他各份：標示 `SOURCES.md` 所列的提供機關與資料名稱，並附[政府資料開放授權條款](https://data.gov.tw/license)連結

## 重新產生

需要 Node.js 20 以上、`unzip`、`pdftotext`（後兩者 Git for Windows 內附）。在 `data-prep/` 的上一層執行，`.env` 需有
`MOENV_API_KEY`、`TDX_CLIENT_ID`、`TDX_CLIENT_SECRET`：

```sh
node --env-file=.env data-prep/scripts/download-basic.mjs
node data-prep/scripts/download-files.mjs
node data-prep/scripts/download-liquefaction.mjs
node --env-file=.env data-prep/scripts/download-tdx.mjs   # 已有檔案會略過；要更新請先刪 raw-data/tdx/
node data-prep/scripts/build-districts.mjs                # 要先於 build-rent
node data-prep/scripts/build-flood.mjs
node data-prep/scripts/build-liquefaction.mjs
node data-prep/scripts/build-incinerators.mjs
node data-prep/scripts/build-rent.mjs
node data-prep/scripts/build-transit.mjs
node data-prep/scripts/download-services.mjs              # 警察、消防、垃圾車
node data-prep/scripts/build-services.mjs                 # 要在 build-districts、build-transit 之後
node data-prep/scripts/download-extra.mjs                 # 人口密度、避難收容處所、公園
node data-prep/scripts/build-extra.mjs                    # 要在 build-services 之後
node data-prep/scripts/download-schools.mjs
node data-prep/scripts/build-schools.mjs                  # 要在 build-extra 之後
node --env-file=.env data-prep/scripts/download-air.mjs
node data-prep/scripts/build-air.mjs
node data-prep/scripts/download-slope.mjs                 # RAR 需要 bsdtar，Windows 內建
node data-prep/scripts/build-slope.mjs
node data-prep/scripts/download-medical.mjs
node data-prep/scripts/build-medical.mjs                  # 要在 build-districts 之後
node --env-file=.env data-prep/scripts/geocode-hospitals.mjs   # 補醫院座標，查完再跑一次 build-medical
node data-prep/scripts/build-medical.mjs
```
