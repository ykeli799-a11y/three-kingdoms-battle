import test from "node:test";
import assert from "node:assert/strict";
import { planFactionOrders } from "../src/systems/faction-ai-system.js";
import { ECONOMY_RULES_V1 } from "../src/data/economy-rules.js";
import { CITY_DEVELOPMENT_RULES_V1 } from "../src/data/city-development-rules.js";
import { FACTION_AI_RULES_V1 } from "../src/data/faction-ai-rules.js";
import { MILITARY_RULES_V1 } from "../src/data/military-rules.js";
import { MOVEMENT_RULES_V1 } from "../src/data/movement-rules.js";
import { previewSettlement, settleTurn } from "../src/systems/turn-system.js";
import { executeTurnOrders } from "../src/systems/command-system.js";

function makeCity(id, ownerFactionId, overrides = {}) {
  return {
    id, ownerFactionId, population: 70000, publicOrder: 70,
    gold: 5000, food: 8000, agriculture: 55, commerce: 45,
    garrison: { infantry: 2000, cavalry: 0 }, fortification: 40,
    generalIds: [], ...overrides
  };
}
function makeState() {
  return {
    playerFactionId: "faction_player",
    factions: [
      { id: "faction_player", name: "玩家" },
      { id: "faction_ai", name: "電腦勢力" }
    ],
    turn: { turnNumber: 1, year: 190, season: "spring", phase: "planning", pendingOrders: [] },
    cities: [
      makeCity("city_player", "faction_player"),
      makeCity("city_ai", "faction_ai", { garrison: { infantry: 1000, cavalry: 0 } })
    ],
    generals: [], armies: [], events: []
  };
}

test("AI planner is deterministic, faction-scoped and does not mutate state", () => {
  const state = makeState();
  const before = structuredClone(state);
  const first = planFactionOrders(state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1, FACTION_AI_RULES_V1);
  const second = planFactionOrders(state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1, FACTION_AI_RULES_V1);
  assert.equal(first.ok, true);
  assert.deepEqual(first, second);
  assert.ok(first.orders.length > 0);
  assert.ok(first.orders.every((order) => order.cityId === "city_ai"));
  assert.deepEqual(state, before);
});

test("AI planner does not issue orders for the player's faction", () => {
  const state = makeState();
  const result = planFactionOrders(state, "faction_player", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1, FACTION_AI_RULES_V1);
  assert.equal(result.ok, true);
  assert.deepEqual(result.orders, []);
});

test("quarter preview applies rival AI recruitment only to its own city", () => {
  const state = makeState();
  const before = structuredClone(state);
  const result = previewSettlement(state, ECONOMY_RULES_V1, null, null, null, CITY_DEVELOPMENT_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.preparedState.cities.find((city) => city.id === "city_ai").garrison.infantry, 2200);
  assert.equal(result.preparedState.cities.find((city) => city.id === "city_player").garrison.infantry, 2000);
  assert.equal(result.aiFactionReports.length, 1);
  assert.equal(result.aiFactionReports[0].factionId, "faction_ai");
  assert.deepEqual(state, before);
});

test("player cannot recruit troops in a rival faction city", () => {
  const state = makeState();
  const result = executeTurnOrders(state, [{
    type: "RECRUIT_TROOPS", cityId: "city_ai", troopType: "infantry", count: 100
  }], { economyRules: ECONOMY_RULES_V1 });
  assert.equal(result.ok, false);
  assert.equal(result.error, "CITY_NOT_CONTROLLED_BY_ACTOR");
});

test("confirmed quarter persists the AI governance result", () => {
  const state = makeState();
  const result = settleTurn(state, ECONOMY_RULES_V1, null, null, null, CITY_DEVELOPMENT_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.state.cities.find((city) => city.id === "city_ai").garrison.infantry, 2200);
  assert.equal(result.report.aiCommandCount, 1);
  assert.equal(result.state.turn.turnNumber, 2);
});

test("AI appoints the most politically capable available officer as governor", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  city.generalIds = ["general_ai_low", "general_ai_high"];
  state.generals = [
    { id: "general_ai_low", factionId: "faction_ai", location: { type: "city", id: "city_ai" }, status: "available", isRuler: false, stats: { politics: 45, leadership: 70 } },
    { id: "general_ai_high", factionId: "faction_ai", location: { type: "city", id: "city_ai" }, status: "available", isRuler: false, stats: { politics: 88, leadership: 40 } }
  ];
  const plan = planFactionOrders(state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1, FACTION_AI_RULES_V1);
  assert.equal(plan.orders[0].type, "APPOINT_GOVERNOR");
  assert.equal(plan.orders[0].generalId, "general_ai_high");
  const execution = executeTurnOrders(state, [plan.orders[0]], { actorFactionId: "faction_ai" });
  assert.equal(execution.ok, true);
  assert.equal(execution.state.cities.find((item) => item.id === "city_ai").governorGeneralId, "general_ai_high");
  assert.equal(execution.state.generals.find((item) => item.id === "general_ai_high").officeId, "governor");
});

function makeAIMilitaryContext() {
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [{
      id: "node_ai", cityId: "city_ai", name: "AI City", type: "city",
      coordinates: { lat: 35, lon: 110 }, evidenceType: "gameplay_connection",
      confidence: "low",
      sourceRefs: [{ sourceId: "test_source", title: "Synthetic test fixture", url: "https://example.com/test-fixture" }]
    }],
    edges: []
  };
  return { worldMap };
}

test("AI forms a supplied field army from its own garrison and available officers", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  city.nodeId = "node_ai";
  city.generalIds = ["general_commander", "general_deputy_1", "general_deputy_2", "general_governor"];
  city.garrison = { infantry: 5000, cavalry: 1000 };
  city.food = 5000;
  state.generals = [
    { id: "general_commander", factionId: "faction_ai", location: { type: "city", id: "city_ai" }, status: "available", stats: { leadership: 80, war: 80, politics: 30 } },
    { id: "general_deputy_1", factionId: "faction_ai", location: { type: "city", id: "city_ai" }, status: "available", stats: { leadership: 70, war: 70, politics: 40 } },
    { id: "general_deputy_2", factionId: "faction_ai", location: { type: "city", id: "city_ai" }, status: "available", stats: { leadership: 60, war: 60, politics: 35 } },
    { id: "general_governor", factionId: "faction_ai", location: { type: "city", id: "city_ai" }, status: "available", isRuler: false, stats: { leadership: 40, war: 30, politics: 95 } }
  ];
  const { worldMap } = makeAIMilitaryContext();
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  assert.equal(plan.orders[0].type, "APPOINT_GOVERNOR");
  assert.equal(plan.orders[1].type, "CREATE_ARMY");
  assert.equal(plan.orders[1].commanderGeneralId, "general_commander");
  assert.deepEqual(plan.orders[1].deputyGeneralIds, ["general_deputy_1", "general_deputy_2"]);
  const result = executeTurnOrders(state, plan.orders, {
    actorFactionId: "faction_ai",
    worldMap,
    militaryRules: MILITARY_RULES_V1
  });
  assert.equal(result.ok, true);
  assert.equal(result.state.armies.length, 1);
  assert.equal(result.state.armies[0].troops.infantry, 5000);
  assert.equal(result.state.armies[0].food, 180);
  assert.equal(result.state.cities.find((item) => item.id === "city_ai").garrison.infantry, 0);
  assert.equal(result.state.cities.find((item) => item.id === "city_ai").food, 4820);
  assert.equal(result.state.generals.find((item) => item.id === "general_governor").officeId, "governor");
});

test("AI does not form a field army without its own officers or a strategic map node", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  city.garrison = { infantry: 5000, cavalry: 0 };
  city.nodeId = "node_missing";
  const { worldMap } = makeAIMilitaryContext();
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  assert.ok(plan.orders.every((order) => order.type !== "CREATE_ARMY"));
});
