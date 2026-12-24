# 軍隊行軍與補給系統（第一版）

## 1. 目標與邊界

MovementSystem 將天下地圖的道路圖轉成可執行的軍隊移動。路線只使用 `src/map/geography.js` 的 `findRoute`；沒有道路連接就回傳 `NO_ROUTE`，不使用直線距離補路。

本版提供可測試的移動/補給服務，尚未整合 UI、軍隊建立、人事任命、戰鬥、AI 或完整回合結算。主回合系統可在玩家確認結算後呼叫 `advanceArmiesForTurn`。

## 2. 每回合時間

- `MOVEMENT_RULES_V1.daysPerTurn = 90`，最多推進 90 個行軍日。
- 長距離軍隊可跨多個三個月回合持續行軍。
- 呼叫端可傳入較少天數作測試或特殊結算，但不可超過 rules.daysPerTurn。

## 3. 路線與速度

- `planArmyMovement(army, worldMap, destinationNodeId, rules)` 使用地理路網最短距離尋路。
- 路段速度 = 基礎每日速度 × routeKind 速度係數。
- 初始平衡參數：基礎 20 km/日；主要道路 1.0、區域道路 0.85、山口 0.55、渡河 0.65、渡船 0.7；未知路段使用 0.75 預設係數。
- 這些數字是遊戲平衡起點，不是歷史行軍速度。正式地理資料與實際遊玩後再調整。
- 每日速度預算可跨越多個相連路段；每段依自身係數消耗時間。

## 4. 軍隊糧食

- 軍隊糧食存在 `army.food`，不會從城池糧食或城池守軍再次扣除。
- 每日耗糧 = ceil(軍隊總兵力 / 1000 × 每千兵每日耗糧)。
- 初始參數每千兵每日 0.25 糧。
- 只有能支付完整一天糧食時才移動並扣糧；不足時狀態變成 `out_of_supply`，不會負糧或繼續移動。
- 補充糧食後可再次呼叫推進，從原路段進度繼續。

## 5. Army 行軍欄位

`planArmyMovement` 會在新物件上建立/更新：
- `currentNodeId`：目前抵達的圖節點。
- `destinationNodeId`：行軍目的地。
- `routeNodeIds` / `routeEdgeIds`：路線節點與道路 ID。
- `routeDistanceKm`：路線總長。
- `routeSegmentIndex`：目前路段索引。
- `routeSegmentProgressKm`：目前路段已走距離。
- `distanceTravelledKm`：此趟行軍累計距離。
- `status`：`marching`、`out_of_supply`、`arrived` 等。

既有的 `currentPosition` 等欄位可並存；本模組不自行推算螢幕座標。

## 6. API

- `validateMovementRules(rules)`
- `planArmyMovement(army, worldMap, destinationNodeId, rules)`
- `advanceArmyMovement(army, worldMap, rules, daysAvailable)`
- `advanceArmiesForTurn(armies, worldMap, rules, daysAvailable)`

所有函式均回傳新物件，不修改傳入軍隊。批次推進遇到任何一支無效軍隊會整批失敗，避免部分軍隊已走、其他軍隊未走。

## 7. 尚未完成

- 城池出征時扣除守軍、主副將位置轉移與統率帶兵上限。
- 回合結算整合：目前 `turn-system.js` 尚未呼叫 MovementSystem。
- 糧隊、補給線、斷糧事件、季節/天候、兵種速度、地形封鎖、敵軍攔截。
- 到達城池後的駐軍/攻城/野戰轉換。
