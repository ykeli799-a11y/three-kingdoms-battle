import { WORLD_GEOGRAPHY_190 } from "../src/data/world-geography.js";
import { SCENARIO_190_ROSTER_ASSIGNMENTS } from "../src/data/scenario-190-rosters.js";

export const SCENARIO_190_METADATA = Object.freeze({
  id: "scenario_190_anti_dong_zhuo_local",
  name: "初平元年・反董卓聯軍",
  year: 190,
  startLabel: "初平元年正月",
  description: "初平元年河內、中原、潁川、南陽與汝南戰略區。只設定史料可支持的勢力與城池歸屬；未能確認190年控制權的城池保持中立。",
  playableFactionIds: Object.freeze(["faction_dong_zhuo", "faction_zhang_miao", "faction_han_fu"])
});

export const SCENARIO_190_FACTIONS = Object.freeze([
  Object.freeze({
    id: "faction_dong_zhuo",
    name: "董卓軍",
    rulerName: "董卓",
    rulerGeneralId: "general_san11_0494",
    rulerTitle: "太師",
    capitalCityId: "city_luoyang",
    sourceIds: Object.freeze(["sanguozhi_wudi_ji", "houhanshu_xiaoxiandi_ji"])
  }),
  Object.freeze({
    id: "faction_zhang_miao",
    name: "張邈軍",
    rulerName: "張邈",
    rulerGeneralId: "general_san11_0431",
    rulerTitle: "陳留太守",
    capitalCityId: "city_chenliu",
    sourceIds: Object.freeze(["sanguozhi_wudi_ji"])
  }),
  Object.freeze({
    id: "faction_han_fu",
    name: "韓馥軍",
    rulerName: "韓馥",
    rulerGeneralId: "general_san11_0121",
    rulerTitle: "冀州牧",
    capitalCityId: "city_ye",
    sourceIds: Object.freeze(["sanguozhi_wudi_ji", "zizhi_tongjian_han_51"])
  })
]);

// All resource, population, fortification and garrison figures below are
// gameplay balance values, not claims about attested 190 CE statistics.
const CITY_BALANCE = Object.freeze({
  city_luoyang: Object.freeze({
    population: 85000, publicOrder: 72, gold: 8000, food: 12000,
    agriculture: 58, commerce: 65, garrison: Object.freeze({ infantry: 6000, cavalry: 1200 }),
    fortification: 65, ownerFactionId: "faction_dong_zhuo"
  }),
  city_chenliu: Object.freeze({
    population: 76000, publicOrder: 68, gold: 5200, food: 8500,
    agriculture: 55, commerce: 48, garrison: Object.freeze({ infantry: 3500, cavalry: 500 }),
    fortification: 45, ownerFactionId: "faction_zhang_miao"
  }),
  city_ye: Object.freeze({
    population: 69000, publicOrder: 70, gold: 4800, food: 9000,
    agriculture: 61, commerce: 52, garrison: Object.freeze({ infantry: 3000, cavalry: 500 }),
    fortification: 48, ownerFactionId: "faction_han_fu"
  }),
  city_xu: Object.freeze({
    population: 61000, publicOrder: 75, gold: 4300, food: 9200,
    agriculture: 63, commerce: 42, garrison: Object.freeze({ infantry: 0, cavalry: 0 }),
    fortification: 40, ownerFactionId: null
  }),
  city_zhongmu: Object.freeze({
    population: 49000, publicOrder: 70, gold: 3600, food: 7000,
    agriculture: 51, commerce: 39, garrison: Object.freeze({ infantry: 0, cavalry: 0 }),
    fortification: 35, ownerFactionId: null
  }),
  city_yangzhai: Object.freeze({
    population: 58000, publicOrder: 70, gold: 3900, food: 7600,
    agriculture: 58, commerce: 46, garrison: Object.freeze({ infantry: 0, cavalry: 0 }),
    fortification: 38, ownerFactionId: null
  }),
  city_wan: Object.freeze({
    population: 82000, publicOrder: 72, gold: 5600, food: 10400,
    agriculture: 68, commerce: 61, garrison: Object.freeze({ infantry: 0, cavalry: 0 }),
    fortification: 46, ownerFactionId: null
  }),
  city_huai: Object.freeze({
    population: 57000, publicOrder: 70, gold: 3800, food: 7800,
    agriculture: 59, commerce: 42, garrison: Object.freeze({ infantry: 0, cavalry: 0 }),
    fortification: 36, ownerFactionId: null
  }),
  city_pingyu: Object.freeze({
    population: 66000, publicOrder: 70, gold: 4200, food: 8600,
    agriculture: 66, commerce: 43, garrison: Object.freeze({ infantry: 0, cavalry: 0 }),
    fortification: 37, ownerFactionId: null
  }),
  city_liyang: Object.freeze({
    population: 54000, publicOrder: 69, gold: 3600, food: 7400,
    agriculture: 57, commerce: 44, garrison: Object.freeze({ infantry: 0, cavalry: 0 }),
    fortification: 37, ownerFactionId: null
  }),
  city_puyang: Object.freeze({
    population: 72000, publicOrder: 70, gold: 4700, food: 8900,
    agriculture: 60, commerce: 55, garrison: Object.freeze({ infantry: 0, cavalry: 0 }),
    fortification: 42, ownerFactionId: null
  })
});

function makeScenarioGeneral(sourceGeneral, factionId, cityId, officeId, isRuler) {
  return {
    ...structuredClone(sourceGeneral),
    factionId,
    loyalty: 100,
    officeId,
    isRuler,
    location: { type: "city", id: cityId },
    status: officeId ? "assigned" : "available",
    traits: []
  };
}

export function createScenario190State(generalDatabase, playerFactionId = "faction_dong_zhuo") {
  if (!Array.isArray(generalDatabase)) throw new Error("SCENARIO_GENERAL_DATABASE_REQUIRED");
  if (!SCENARIO_190_METADATA.playableFactionIds.includes(playerFactionId)) {
    throw new Error("SCENARIO_FACTION_NOT_PLAYABLE");
  }

  const generalById = new Map(generalDatabase.map((general) => [general.id, general]));
  const generals = [];
  const rosterIdsByFaction = new Map(SCENARIO_190_FACTIONS.map((faction) => [faction.id, [faction.rulerGeneralId]]));
  const factions = SCENARIO_190_FACTIONS.map((faction) => {
    const sourceGeneral = generalById.get(faction.rulerGeneralId);
    if (!sourceGeneral) throw new Error("SCENARIO_GENERAL_NOT_FOUND:" + faction.rulerGeneralId);
    const officeId = faction.id === "faction_zhang_miao" ? "governor" : null;
    generals.push(makeScenarioGeneral(sourceGeneral, faction.id, faction.capitalCityId, officeId, true));
    return { ...faction, sourceIds: [...faction.sourceIds], generalIds: rosterIdsByFaction.get(faction.id) };
  });

  for (const assignment of SCENARIO_190_ROSTER_ASSIGNMENTS) {
    const sourceGeneral = generalById.get(assignment.id);
    if (!sourceGeneral) throw new Error("SCENARIO_GENERAL_NOT_FOUND:" + assignment.id);
    if (!rosterIdsByFaction.has(assignment.factionId)) throw new Error("SCENARIO_ROSTER_FACTION_NOT_FOUND:" + assignment.factionId);
    if (!CITY_BALANCE[assignment.cityId] || CITY_BALANCE[assignment.cityId].ownerFactionId !== assignment.factionId) {
      throw new Error("SCENARIO_ROSTER_CITY_NOT_CONTROLLED:" + assignment.cityId);
    }
    generals.push({
      ...makeScenarioGeneral(sourceGeneral, assignment.factionId, assignment.cityId, null, false),
      historicalAffiliation: { evidence: assignment.evidence, confidence: assignment.confidence, sourceDataset: assignment.sourceDataset },
      scenarioPlacement: assignment.placementType
    });
    rosterIdsByFaction.get(assignment.factionId).push(assignment.id);
  }

  const cities = WORLD_GEOGRAPHY_190.nodes
    .filter((node) => node.type === "city" && node.cityId)
    .map((node) => {
      const balance = CITY_BALANCE[node.cityId];
      if (!balance) throw new Error("SCENARIO_CITY_BALANCE_MISSING:" + node.cityId);
      const cityGenerals = generals.filter((general) => general.location.id === node.cityId);
      return {
        id: node.cityId,
        name: node.name,
        nodeId: node.id,
        ...structuredClone(balance),
        garrison: { ...balance.garrison },
        governorGeneralId: cityGenerals.find((general) => general.officeId === "governor")?.id ?? null,
        generalIds: cityGenerals.map((general) => general.id)
      };
    });

  return {
    scenarioId: SCENARIO_190_METADATA.id,
    scenarioName: SCENARIO_190_METADATA.name,
    playerFactionId,
    factions,
    turn: {
      turnNumber: 1,
      year: 190,
      season: "spring",
      phase: "planning",
      pendingOrders: [],
      lastSettlementId: null
    },
    cities,
    generals,
    armies: [],
    events: [{
      id: "event_190_opening",
      text: "初平元年正月：關東州郡起兵討董。玩家可選擇董卓、張邈或留鄴的冀州牧韓馥；本區以外的聯軍駐地先列於史事情報，不虛構為本地城池。"
    }]
  };
}
