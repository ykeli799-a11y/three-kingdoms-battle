# 核心資料模型（第一版）

本文件定義跨模組共同語意與欄位，不代表所有資料已匯入。正式資料以穩定 ID 關聯，不以中文名稱當主鍵。

## 共通原則
- ID 全域唯一、不可因改名而改變。
- 數值欄位需有明確單位與上下限；金錢/糧食/兵力使用整數。
- 所有可移動實體只能有一個目前位置。
- JSON 資料與執行中狀態分離；規則常數集中在 rules 模組。
- 存檔根物件必須包含 schemaVersion。

## General（武將）
```js
{
  id: "general_liu_bei",
  name: "劉備",
  stats: { leadership: 88, war: 75, intelligence: 80, politics: 82, charisma: 99 },
  loyalty: 100,
  factionId: "faction_shu",
  location: { type: "city", id: "city_chengdu" },
  officeId: null,
  status: "available",
  traits: [],
  biographyId: null
}
```
- location.type: city | army | prisoner | traveling | unavailable
- status: available | assigned | wounded | captured | dead
- 若 location.type=army，需有唯一 armyId；不可同時留在 city roster。

## City（城池）
```js
{
  id: "city_chengdu",
  name: "成都",
  provinceId: "province_yizhou",
  position: { x: 0, y: 0 },
  ownerFactionId: "faction_shu",
  population: 100000,
  publicOrder: 75,
  gold: 5000,
  food: 12000,
  agriculture: 50,
  commerce: 50,
  defense: 20,
  governorGeneralId: null,
  generalIds: [],
  garrison: { /* 五兵種實際兵力 */ },
  wounded: { total: 0 }
}
```
範例數值純屬 schema 示意，不是歷史或平衡設定。

## Faction（勢力）
```js
{
  id: "faction_shu",
  name: "蜀",
  rulerGeneralId: "general_liu_bei",
  cityIds: [],
  generalIds: [],
  armyIds: [],
  treasury: 0,
  strategicState: "develop"
}
```

## Army（軍隊）
```js
{
  id: "army_001",
  factionId: "faction_shu",
  originCityId: "city_chengdu",
  currentPosition: { x: 0, y: 0 },
  destinationCityId: "city_hanzhong",
  routeNodeIds: [],
  routeProgress: 0,
  commanderGeneralId: "general_guan_yu",
  deputyGeneralIds: [],
  troops: { /* 五兵種實際兵力 */ },
  morale: 100,
  food: 0,
  status: "marching"
}
```
- deputyGeneralIds 最多兩人。
- 主將、副將的 location 均指向此 army。
- 軍隊兵力必須從來源城池扣除，不可複製。

## TurnState（回合）
```js
{
  turnNumber: 1,
  year: 190,
  season: "spring",
  phase: "planning",
  pendingOrders: [],
  lastSettlementId: null
}
```
一年四回合；每回合三個月。年份/季節顯示由劇本時間系統決定。

## SaveGame（存檔）
```js
{
  schemaVersion: 1,
  gameId: "save_...",
  scenarioId: "scenario_190",
  turn: {},
  playerFactionId: "faction_...",
  factions: [],
  cities: [],
  generals: [],
  armies: [],
  events: [],
  logs: []
}
```

## 模組資料介面
- 模組間只傳 ID 與明確定義的資料物件，不直接修改其他模組的內部陣列。
- 狀態變更透過明確 command/service 函式，回傳結果與錯誤原因。
- UI 只顯示/發出命令，不自行計算經濟、兵力或戰鬥結果。
