import test from "node:test";
import assert from "node:assert/strict";
import { detectCitySieges, resolvePendingSiege } from "../src/systems/siege-system.js";

const worldMap = { nodes: [
  { id: "node_city_a", type: "city", cityId: "city_a" },
  { id: "node_city_b", type: "city", cityId: "city_b" }
] };
function makeState() {
  return {
    turn: { turnNumber: 2 },
    factions: [{ id: "red", cityIds: ["city_a"] }, { id: "blue", cityIds: ["city_b"] }],
    cities: [
      { id: "city_a", ownerFactionId: "red", nodeId: "node_city_a", garrison: { infantry: 0, cavalry: 0 }, generalIds: [], food: 500, fortification: 20 },
      { id: "city_b", ownerFactionId: "blue", nodeId: "node_city_b", garrison: { infantry: 1200, cavalry: 100 }, generalIds: ["defender"], governorGeneralId: "defender", food: 1000, fortification: 30, publicOrder: 70 }
    ],
    armies: [{
      id: "army_red", factionId: "red", currentNodeId: "node_city_b", originCityId: "city_a",
      commanderGeneralId: "attacker", deputyGeneralIds: [], troops: { infantry: 5000, cavalry: 500 },
      morale: 80, food: 1000, status: "arrived"
    }],
    generals: [
      { id: "attacker", factionId: "red", status: "assigned", location: { type: "army", id: "army_red" }, stats: { leadership: 85, war: 80 } },
      { id: "defender", factionId: "blue", status: "assigned", location: { type: "city", id: "city_b" }, stats: { leadership: 60, war: 55 } }
    ],
    pendingSieges: [], pendingBattles: [], battleHistory: []
  };
}

test("enemy army arrival creates a siege but friendly city arrival does not", () => {
  const state = makeState();
  const scan = detectCitySieges(state.armies, state.cities, worldMap, [], 2);
  assert.equal(scan.ok, true);
  assert.equal(scan.created.length, 1);
  assert.equal(scan.created[0].cityId, "city_b");
  assert.equal(scan.armies[0].status, "besieging");
  const friendly = detectCitySieges([{ ...state.armies[0], factionId: "blue" }], state.cities, worldMap, [], 2);
  assert.equal(friendly.created.length, 0);
});

test("empty garrison city is captured without inventing defenders", () => {
  const state = makeState();
  const city = { ...state.cities[1], garrison: { infantry: 0, cavalry: 0 }, generalIds: [], governorGeneralId: null };
  state.cities[1] = city;
  const scan = detectCitySieges(state.armies, state.cities, worldMap, [], 2);
  const pending = { ...state, armies: scan.armies, pendingSieges: scan.pendingSieges };
  const result = resolvePendingSiege(pending, scan.created[0].id, "assault");
  assert.equal(result.ok, true);
  assert.equal(result.outcome, "captured");
  assert.equal(result.state.cities.find((item) => item.id === "city_b").ownerFactionId, "red");
  assert.deepEqual(result.state.factions.find((item) => item.id === "red").cityIds, ["city_a", "city_b"]);
  assert.equal(result.state.armies.length, 1);
});

test("continued siege consumes city food and starves garrison only when food is exhausted", () => {
  const state = makeState();
  const scan = detectCitySieges(state.armies, state.cities, worldMap, [], 2);
  const pending = { ...state, armies: scan.armies, pendingSieges: scan.pendingSieges };
  const result = resolvePendingSiege(pending, scan.created[0].id, "continue");
  assert.equal(result.ok, true);
  assert.equal(result.outcome, "continued");
  assert.ok(result.state.cities.find((item) => item.id === "city_b").food < 1000);
  const repeated = resolvePendingSiege(result.state, scan.created[0].id, "continue");
  assert.equal(repeated.ok, false);
  assert.equal(repeated.error, "SIEGE_ALREADY_ADVANCED_THIS_TURN");
  assert.equal(state.cities[1].food, 1000);
});

test("assault records battle history and writes defender survivors back to city garrison", () => {
  const state = makeState();
  const scan = detectCitySieges(state.armies, state.cities, worldMap, [], 2);
  const pending = { ...state, armies: scan.armies, pendingSieges: scan.pendingSieges };
  const result = resolvePendingSiege(pending, scan.created[0].id, "assault");
  assert.equal(result.ok, true);
  assert.equal(result.state.battleHistory.length, 1);
  const garrison = result.state.cities.find((item) => item.id === "city_b").garrison;
  assert.ok(Object.values(garrison).every((count) => count >= 0));
  assert.equal(result.state.armies.length, 1);
  assert.equal(state.cities[1].garrison.infantry, 1200);
});

test("a repulsed assault breaks the siege and sends the attacker into retreat", () => {
  const state = makeState();
  state.armies[0].troops = { infantry: 1000, cavalry: 0 };
  state.generals.find((general) => general.id === "attacker").stats = { leadership: 10, war: 10 };
  state.cities[1].garrison = { infantry: 30000, cavalry: 5000 };
  state.cities[1].fortification = 100;
  state.cities[1].publicOrder = 100;
  const scan = detectCitySieges(state.armies, state.cities, worldMap, [], 2);
  const pending = { ...state, armies: scan.armies, pendingSieges: scan.pendingSieges };
  const result = resolvePendingSiege(pending, scan.created[0].id, "assault");
  assert.equal(result.ok, true);
  assert.equal(result.result.winner, "defender");
  assert.equal(result.outcome, "assault_repulsed");
  assert.equal(result.state.pendingSieges.length, 0);
  assert.equal(result.state.armies[0].status, "retreating");
  assert.ok(Object.values(result.state.cities[1].garrison).reduce((sum, count) => sum + count, 0) > 0);
});

test("withdraw removes siege and releases army from besieging status", () => {
  const state = makeState();
  const scan = detectCitySieges(state.armies, state.cities, worldMap, [], 2);
  const pending = { ...state, armies: scan.armies, pendingSieges: scan.pendingSieges };
  const result = resolvePendingSiege(pending, scan.created[0].id, "withdraw");
  assert.equal(result.ok, true);
  assert.equal(result.state.pendingSieges.length, 0);
  assert.equal(result.state.armies[0].status, "retreating");
  const nextScan = detectCitySieges(result.state.armies, result.state.cities, worldMap, result.state.pendingSieges, 3);
  assert.equal(nextScan.created.length, 0, "a withdrawn army must not immediately re-enter siege at the same city");
});


test("city capture updates faction territory, captures the governor, and resolves competing sieges", () => {
  const state = makeState();
  state.factions.push({ id: "green", cityIds: [] });
  state.armies.push({
    id: "army_green", factionId: "green", currentNodeId: "node_city_b", originCityId: "city_a",
    commanderGeneralId: "green_commander", deputyGeneralIds: [], troops: { infantry: 1800 },
    morale: 65, food: 500, status: "arrived"
  });
  state.generals.push({ id: "green_commander", factionId: "green", status: "assigned", location: { type: "army", id: "army_green" }, stats: { leadership: 55, war: 55 } });
  state.cities[1].garrison = { infantry: 0, cavalry: 0 };
  const scan = detectCitySieges(state.armies, state.cities, worldMap, [], 2);
  assert.equal(scan.created.length, 2);
  const pending = { ...state, armies: scan.armies, pendingSieges: scan.pendingSieges };
  const capture = resolvePendingSiege(pending, scan.created[0].id, "assault");
  assert.equal(capture.ok, true);
  assert.equal(capture.state.cities.find((city) => city.id === "city_b").ownerFactionId, "red");
  assert.deepEqual(capture.state.factions.find((faction) => faction.id === "red").cityIds, ["city_a", "city_b"]);
  assert.deepEqual(capture.state.factions.find((faction) => faction.id === "blue").cityIds, []);
  const capturedCity = capture.state.cities.find((city) => city.id === "city_b");
  assert.equal(capturedCity.governorGeneralId, null);
  assert.deepEqual(capturedCity.generalIds, []);
  const capturedGovernor = capture.state.generals.find((general) => general.id === "defender");
  assert.equal(capturedGovernor.status, "captured");
  assert.deepEqual(capturedGovernor.location, { type: "prisoner", id: "red" });
  assert.equal(capture.state.armies.find((army) => army.id === "army_red").status, "stationed");
  assert.equal(capture.state.armies.find((army) => army.id === "army_green").status, "retreating");
  assert.equal(capture.state.pendingSieges.length, 0);
});
