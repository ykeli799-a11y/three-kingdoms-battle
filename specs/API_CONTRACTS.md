# 模組介面契約（第一版）

## 架構原則
使用原生 HTML/CSS/JavaScript，GitHub Pages 可直接部署。先採 ES modules；不引入必須付費或需要伺服器的依賴。資料、規則、服務、UI 分層。

## 建議目錄（新增系統使用）
```
src/
  app.js
  core/
    state.js
    commands.js
    save.js
    event-bus.js
  data/
    generals.js
    cities.js
    factions.js
    scenarios/
  systems/
    turn-system.js
    economy-system.js
    personnel-system.js
    military-system.js
    movement-system.js
    battle-system.js
    ai-system.js
  map/
    world-map.js
    geography.js
  ui/
    shell.js
    panels/
tests/
  ...
specs/
  ...
```
這是目標結構，不代表檔案已建立。不得因此搬動根目錄既有原型。

## 唯一狀態入口
- getGameState()：取得唯讀狀態快照。
- dispatch(command)：執行狀態變更命令，回傳 { ok, state?, error? }。
- 系統服務不得直接操作 DOM。
- UI 不得自行直接改寫 game state。

## 第一批服務契約（預定）
- TurnSystem.previewSettlement(state)：回傳下回合收入、支出、人口/民心變化、行軍進度與警告，不修改狀態。
- TurnSystem.settleTurn(state)：執行一次完整回合結算，回傳新狀態與結算紀錄。
- EconomySystem.calculateCityEconomy(city, rules)：回傳金錢/糧食產出、人口消耗與維護成本。
- PersonnelSystem.assignGovernor(cityId, generalId)：驗證武將位置/勢力後任命太守。
- PersonnelSystem.moveGeneral(generalId, destination)：在城池/軍隊/俘虜等位置間轉移，保證唯一性。
- MilitarySystem.createArmy({ cityId, commanderId, deputyIds, troopAllocation })：驗證主副將、帶兵上限與可用守軍後建立軍隊並扣除城池兵力。
- MovementSystem.calculateRoute(originId, destinationId, mapGraph)：依道路/地形圖計算路線與成本。
- SaveSystem.serialize(state) / SaveSystem.load(data)：驗證 schemaVersion、ID 關係與資源守恆。

以上為介面方向；實作前可提出具體型別修訂，但需同步更新本文件並通過主控審核。

## 事件格式
```js
{ type: "CITY_CAPTURED", turn: 3, payload: { cityId, oldFactionId, newFactionId } }
```
事件只描述已發生事實；不可用 UI 文案作為狀態資料。

## 錯誤處理
服務遇到無效命令時回傳明確錯誤碼與可讀訊息，不可靜默忽略。所有消耗資源的操作必須先驗證，再一次性提交，避免扣款成功但建立軍隊失敗。
