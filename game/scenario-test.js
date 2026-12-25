import { WORLD_GEOGRAPHY_190 } from "../src/data/world-geography.js";

/** Synthetic sandbox values for UI integration only; not historical statistics. */
export const TEST_SCENARIO_METADATA = Object.freeze({
  id: "sandbox-central-plains-190",
  name: "190年・中原測試劇本",
  year: 190,
  description: "使用已考證地理節點；城池資源與兵力為遊戲測試樣本，非史實。",
  playerFactionId: "faction_player"
});

const CITY_TEST_VALUES = {
  city_luoyang: { population: 85000, publicOrder: 72, gold: 8000, food: 12000, agriculture: 58, commerce: 65, garrison: { infantry: 6000, cavalry: 1200 }, fortification: 65, ownerFactionId: "faction_player" },
  city_chenliu: { population: 76000, publicOrder: 68, gold: 5200, food: 8500, agriculture: 55, commerce: 48, garrison: { infantry: 3500, cavalry: 500 }, fortification: 45, ownerFactionId: null },
  city_xu: { population: 61000, publicOrder: 75, gold: 4300, food: 9200, agriculture: 63, commerce: 42, garrison: { infantry: 2800, cavalry: 300 }, fortification: 40, ownerFactionId: null },
  city_zhongmu: { population: 49000, publicOrder: 70, gold: 3600, food: 7000, agriculture: 51, commerce: 39, garrison: { infantry: 1800, cavalry: 200 }, fortification: 35, ownerFactionId: null },
  city_ye: { population: 69000, publicOrder: 70, gold: 4800, food: 9000, agriculture: 61, commerce: 52, garrison: { infantry: 3000, cavalry: 500 }, fortification: 48, ownerFactionId: null },
  city_yangzhai: { population: 58000, publicOrder: 70, gold: 3900, food: 7600, agriculture: 58, commerce: 46, garrison: { infantry: 0, cavalry: 0 }, fortification: 38, ownerFactionId: null },
  city_wan: { population: 82000, publicOrder: 72, gold: 5600, food: 10400, agriculture: 68, commerce: 61, garrison: { infantry: 0, cavalry: 0 }, fortification: 46, ownerFactionId: null },
  city_huai: { population: 57000, publicOrder: 70, gold: 3800, food: 7800, agriculture: 59, commerce: 42, garrison: { infantry: 0, cavalry: 0 }, fortification: 36, ownerFactionId: null },
  city_pingyu: { population: 66000, publicOrder: 70, gold: 4200, food: 8600, agriculture: 66, commerce: 43, garrison: { infantry: 0, cavalry: 0 }, fortification: 37, ownerFactionId: null },
  city_liyang: { population: 54000, publicOrder: 69, gold: 3600, food: 7400, agriculture: 57, commerce: 44, garrison: { infantry: 0, cavalry: 0 }, fortification: 37, ownerFactionId: null },
  city_puyang: { population: 72000, publicOrder: 70, gold: 4700, food: 8900, agriculture: 60, commerce: 55, garrison: { infantry: 0, cavalry: 0 }, fortification: 42, ownerFactionId: null }
};

export function createTestScenarioState() {
  const cities = WORLD_GEOGRAPHY_190.nodes
    .filter((node) => node.type === "city" && node.cityId)
    .map((node) => ({
      id: node.cityId,
      name: node.name,
      nodeId: node.id,
      ownerFactionId: CITY_TEST_VALUES[node.cityId].ownerFactionId,
      governorGeneralId: null,
      generalIds: [],
      ...structuredClone(CITY_TEST_VALUES[node.cityId])
    }));

  return {
    scenarioId: TEST_SCENARIO_METADATA.id,
    factions: [{ id: "faction_player", name: "中原軍", rulerGeneralId: null, capitalCityId: "city_luoyang" }],
    turn: { turnNumber: 1, year: 190, season: "spring", phase: "planning", pendingOrders: [], lastSettlementId: null },
    cities,
    generals: [],
    armies: [],
    events: [{ id: "event_start", text: "測試劇本開始：玩家控制雒陽，其他城池目前為中立。" }]
  };
}