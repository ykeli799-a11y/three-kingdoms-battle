# 天下地圖與歷史地理資料規格（第一版）

## 1. 目標

建立能支援《三國志》式天下戰略的地理底層：城池、關隘、渡口、道路、河流阻隔、行軍路線與地理距離。地圖上的位置和連接關係必須有依據；不能為了讓路線連通而任意加城、加路或把直線距離當道路距離。

本規格只定義資料契約、來源要求與地圖引擎，不代表已完成東漢末年全中國地理資料。

## 2. 資料來源與授權

優先考證來源：
- CHGIS（China Historical GIS，哈佛 Fairbank Center 與復旦歷史地理研究中心）：歷代行政單位、治所、歷史地名與來源註記。官方入口：https://chgis.fas.harvard.edu/
- Temporal Gazetteer API（TGAZ）：可查詢歷史地名與 CHGIS 記錄：https://tgaz.fudan.edu.cn/tgaz/indexAPI.html
- 正史、地理志、地方志與學術歷史地圖作為交叉考證依據。

**重要授權限制：** CHGIS V6 官方頁面標示免費學術研究使用，但禁止商業用途、轉售或再散布。故不得直接複製或打包其資料到遊戲發行物、公開資料檔或程式碼庫，除非先取得明確授權。可將 CHGIS 作為研究查詢線索；遊戲正式資料須自行整理，記錄獨立考證依據與授權狀態。TGAZ API 為唯讀查詢服務；使用其資料前仍須確認適用條款，不可把可查詢等同可再散布。

## 3. 地理資料原則

1. 歷史年份是必要條件：同名城邑可能遷治、改名、升降行政層級，不能只存一個現代地點。
2. 城池 ID 穩定且不以名稱作主鍵；名稱、別名、古今對照另存。
3. 座標採 WGS84 經緯度；遊戲畫面座標由地圖投影層轉換，不直接手填畫面 x/y 當地理真值。
4. 城址座標、行政治所、現代對應地點要分清楚；現代城市中心不能自動等同漢代城址。
5. 每筆節點與道路必須有來源、考證說明、可信度與資料性質。
6. 路網距離代表沿道路/通道的估算距離，不是兩城直線距離。
7. 無法證實的路線標示為「地理重建」或「遊戲連接」，不得偽裝成史實。
8. 道路、河流、山脈、關隘需能阻隔或改變行軍成本；不能讓部隊穿山、渡河或跨越不可通行地形。
9. 地圖需支援年份區間，避免把不同時代的郡縣與道路混成同一張地圖。

## 4. 資料格式

### WorldMap
- schemaVersion：目前為 1。
- coordinateSystem：固定為 WGS84。
- nodes：城池、關隘、渡口及必要地標。
- edges：可通行路線的圖邊。

### Node
- id：全域唯一節點 ID。
- cityId：type=city 時必填，對應 City 資料。
- name：顯示名稱。
- type：city | pass | river_crossing | landmark。
- coordinates：{ lat, lon }。
- evidenceType：historical_attested | geographic_reconstruction | gameplay_connection。
- confidence：high | medium | low。
- sourceRefs：至少一筆來源，包含 sourceId、title、url；可另加 note、page、recordId。
- validFrom / validTo：可選，表示此地理記錄有效年代。

### Edge
- id：全域唯一路線 ID。
- from / to：起訖節點 ID。
- distanceKm：沿路線估算距離，必須大於零。
- routeKind：例如 major_road、regional_road、mountain_pass、river_crossing、ferry。
- bidirectional：是否雙向通行；省略時視為 true。
- evidenceType、confidence、sourceRefs：與 Node 相同。
- validFrom / validTo：可選，表示此路線有效年代。

## 5. 行軍與路線演算法邊界

- 路線搜尋使用節點/邊圖，不使用兩城直線距離直接判定可達。
- 第一版地理模組提供最短路網距離與路徑節點；軍隊每日速度、地形懲罰、季節、兵種、補給等由 MovementSystem 計算。
- 關隘與渡口是實際圖節點，可供軍事部署、封鎖、攻防事件引用。
- 單向路線可用 bidirectional=false 表示。
- 無路可走時回傳 NO_ROUTE，不可偷偷建立直線捷徑。
- 路線資料與戰場地圖資料分開：天下地圖只描述戰略層交通與地理；戰場地圖描述局部戰術地形。

## 6. 資料驗收

- 每座正式城池都需有穩定 ID、歷史名稱、年代、座標來源、可信度。
- 每條正式道路/關隘連接都需來源或明確標為地理重建。
- 同名異地、遷治、改名需能分辨。
- 不得把未核實的現代道路直接當東漢道路。
- 路線測試需涵蓋山口、河渡、斷路、單向路線與不可達情況。
- 地圖顯示、地理資料與行軍規則分層，避免 UI 自行計算地理或移動。

## 7. 實作狀態

本分支新增的 `src/map/geography.js` 提供資料驗證與最短路網距離搜尋。測試資料是明確標示的合成測試資料，不是歷史城池或道路資料。正式地理資料將在後續獨立資料任務中整理。
