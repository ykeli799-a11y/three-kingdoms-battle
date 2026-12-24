import test from "node:test";
import assert from "node:assert/strict";
import { planFactionOrders } from "../src/systems/faction-ai-system.js";
import { ECONOMY_RULES_V1 } from "../src/data/economy-rules.js";
import { CITY_DEVELOPMENT_RULES_V1 } from "../src/data/city-development-rules.js";
import { FACTION_AI_RULES_V1 } from "../src/data/faction-ai-rules.js";
import { previewSettlement } from "../src/systems/turn-system.js";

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
