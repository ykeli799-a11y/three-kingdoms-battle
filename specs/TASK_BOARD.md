# AI 協作任務看板

## 協作規則
- 主控 GPT：總架構、規格維護、資料整合、戰場整合、審查 PR。
- 協作 GPT：依本看板領取明確任務，獨立分支、獨立檔案範圍、PR 交付。
- 不同 GPT 不可同時修改相同檔案；跨模組需求先回報主控調整任務範圍。
- 任務分支以 feature/<task-slug> 命名；基於最新 main 建立。
- 不可直接推送 main；PR 未經主控審查不得合併。

## 現有資產（保留）
- 根目錄 index.html、data.js：既有 Canvas 戰場原型。
- battle-map-source/ 四檔：獨立戰場地形/戰役原型。
- 這些檔案不在新手任務修改範圍內。

## 任務狀態

### T001 — 建立武將資料清理/正規化模組
**狀態：進行中（協作 GPT）**
- 目標：建立可擴充、穩定 ID 的武將資料載入與驗證模組，為後續全量資料匯入做準備。
- 允許新增/修改：
  - src/data/generals.js
  - src/data/general-schema.js
  - tests/general-schema.test.js
  - 如需測試入口，只可新增 tests/README.md，不可改根目錄入口。
- 禁止修改：根目錄 index.html、data.js；battle-map-source/**；specs/**；其他 src/**。
- 規格：遵守 DATA_SCHEMA.md；武將 ID 唯一；能力欄位完整性需驗證；缺漏值不可默默編造；保留來源資料與來源標記；資料與顯示名稱分離。
- 驗收：至少含 8 名既有戰場原型武將的轉換測試；不改變原型資料；重複 ID/無效能力/缺少名稱需回報錯誤；可由其他模組 import。
- 交付：獨立分支 + PR，列出資料來源與測試結果。

### T002 — 天下地圖地理資料與路網引擎
**狀態：引擎第一版已合併，正式地理資料待考證**
- 已合併 PR #4：地理節點/道路資料驗證、來源與可信度檢查、最短路網距離與單向路線處理。
- 規格：specs/WORLD_GEOGRAPHY.md。
- 正式地理資料另由 Issue #3 進行；不可把合成測試資料當歷史資料，也不可違反 CHGIS 授權限制。

### T003 — 城池經濟與徵兵計算系統
**狀態：主控 GPT 開發中**
- 目標：以可調整規則實作農業、商業、人口、糧食、金錢、駐軍維護與徵兵計算。
- 允許檔案：src/systems/economy-system.js、src/data/economy-rules.js、tests/economy-system.test.js、specs/ECONOMY_SYSTEM.md、specs/TASK_BOARD.md。
- 所有公式參數由 rules 注入；純計算，不修改輸入；資源不足要回報短缺；徵兵採全有全無。
- 交付 PR 與自動測試。

### T004 — 建立回合與行軍時間系統
**狀態：待規劃（主控 GPT）**
每回合三個月；預覽、確認、結算；軍隊行軍持續推進。

## 任務認領格式
協作 GPT 開始前先在 PR/Issue 說明任務編號、精確檔案清單、新分支名稱、規格疑問與驗收測試計畫。完成後不得直接合併，交由主控審查。
