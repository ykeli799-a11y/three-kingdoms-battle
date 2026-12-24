import test from "node:test";
import assert from "node:assert/strict";
import {
  getNextTurnDate,
  previewSettlement,
  settleTurn
} from "../src/systems/turn-system.js";
import { ECONOMY_RULES_V1 } from "../src/data/economy-rules.js";
import { MOVEMENT_RULES_V1 } from "../src/data/movement-rules.js";
import { planArmyMovement } from "../src/systems/movement-system.js";

function makeCity(id, overrides = {}) {
  return {
    id,
    population: 100000,
    publicOrder: 80,
    gold: 1000,
    food: 500,
    agriculture: 50,
    commerce: 40,
    garrison: { infantry: 3000 },
    ...overrides
  };
}

function sourceRefs() {
  return [{ sourceId: "test_source", title: "Synthetic test fixture", url: "https://example.com/test-fixture" }];
}

function makeWorldMap() {
  return {
    schemaVersion: 1,
    coordinateSystem: "WGS84",
    nodes: ["city_a", "city_b"].map((id) => ({
      id, cityId: id, name: id, type: "city",
      coordinates: { lat: 35, lon: 110 },
      evidenceType: "gameplay_connection", confidence: "low", sourceRefs: sourceRefs()
    })),
    edges: [{
      id: "road_a_b", from: "city_a", to: "city_b", distanceKm: 100,
      routeKind: "major_road", evidenceType: "gameplay_connection",
      confidence: "low", sourceRefs: sourceRefs()
    }]
  };
}

function makeMarchingArmy(worldMap = makeWorldMap(), overrides = {}) {
  const baseArmy = {
    id: "army_1",
    troops: { infantry: 1000 },
    food: 100,
    status: "stationed",
    currentNodeId: "city_a",
    destinationNodeId: null,
    routeNodeIds: [],
    routeEdgeIds: [],
    routeSegmentIndex: 0,
    routeSegmentProgressKm: 0,
    distanceTravelledKm: 0
  };
  const planned = planArmyMovement({ ...baseArmy, ...overrides }, worldMap, "city_b", MOVEMENT_RULES_V1);
  if (!planned.ok) throw new Error("Test army route could not be planned.");
  return planned.army;
}

function makeState(overrides = {}) {
  return {
    turn: {
      turnNumber: 1,
      year: 190,
      season: "spring",
      phase: "planning",
      pendingOrders: [],
      lastSettlementId: null
    },
    cities: [makeCity("city_a"), makeCity("city_b", { population: 50000 })],
    ...overrides
  };
}

test("advances through four seasons and rolls winter into the next year", () => {
  assert.deepEqual(getNextTurnDate({ turnNumber: 1, year: 190, season: "spring" }), {
    ok: true, turnNumber: 2, year: 190, season: "summer"
  });
  assert.deepEqual(getNextTurnDate({ turnNumber: 2, year: 190, season: "summer" }), {
    ok: true, turnNumber: 3, year: 190, season: "autumn"
  });
  assert.deepEqual(getNextTurnDate({ turnNumber: 3, year: 190, season: "autumn" }), {
    ok: true, turnNumber: 4, year: 190, season: "winter"
  });
  assert.deepEqual(getNextTurnDate({ turnNumber: 4, year: 190, season: "winter" }), {
    ok: true, turnNumber: 5, year: 191, season: "spring"
  });
});

test("preview includes every city and does not mutate game state", () => {
  const state = makeState();
  const before = structuredClone(state);
  const result = previewSettlement(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.cities.length, 2);
  assert.equal(result.armies.length, 0);
  assert.equal(result.to.season, "summer");
  assert.deepEqual(state, before);
});

test("settlement applies every city economy and advances one quarter", () => {
  const state = makeState();
  const result = settleTurn(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.state.turn.turnNumber, 2);
  assert.equal(result.state.turn.year, 190);
  assert.equal(result.state.turn.season, "summer");
  assert.equal(result.state.turn.lastSettlementId, "settlement_1");
  assert.equal(result.state.cities[0].gold, 1485);
  assert.equal(result.state.cities[0].food, 1240);
  assert.equal(result.report.cityCount, 2);
  assert.equal(result.report.armyCount, 0);
  assert.equal(state.turn.turnNumber, 1);
  assert.equal(state.cities[0].gold, 1000);
});

test("winter settlement advances to spring of the following year", () => {
  const state = makeState({
    turn: {
      turnNumber: 4,
      year: 190,
      season: "winter",
      phase: "planning",
      pendingOrders: []
    }
  });
  const result = settleTurn(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.state.turn.year, 191);
  assert.equal(result.state.turn.season, "spring");
});

test("one invalid city aborts the entire settlement without partial changes", () => {
  const state = makeState();
  state.cities[1].population = -5;
  const before = structuredClone(state);
  const result = settleTurn(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, false);
  assert.equal(result.error, "INVALID_CITY_DATA");
  assert.deepEqual(state, before);
});

test("rejects pending orders until a command resolver is available", () => {
  const state = makeState();
  state.turn.pendingOrders = [{ type: "MOVE_ARMY", armyId: "army_1" }];
  const result = settleTurn(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, false);
  assert.equal(result.error, "INVALID_TURN_STATE");
  assert.ok(result.details.some((message) => message.includes("Pending orders")));
});

test("rejects invalid phases and seasons", () => {
  const badPhase = makeState();
  badPhase.turn.phase = "settling";
  assert.equal(previewSettlement(badPhase, ECONOMY_RULES_V1).ok, false);

  const badSeason = makeState();
  badSeason.turn.season = "monsoon";
  assert.equal(previewSettlement(badSeason, ECONOMY_RULES_V1).ok, false);
});

test("movement preview requires a map and movement rules when armies exist", () => {
  const map = makeWorldMap();
  const state = makeState({ armies: [makeMarchingArmy(map)] });
  const result = previewSettlement(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, false);
  assert.equal(result.error, "MISSING_MOVEMENT_CONTEXT");
});

test("preview projects army movement and supply without changing the source state", () => {
  const map = makeWorldMap();
  const state = makeState({ armies: [makeMarchingArmy(map)] });
  const before = structuredClone(state);
  const result = previewSettlement(state, ECONOMY_RULES_V1, map, MOVEMENT_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.armyReports.length, 1);
  assert.equal(result.armyReports[0].armyId, "army_1");
  assert.equal(result.armyReports[0].status, "arrived");
  assert.equal(result.armyReports[0].foodConsumed, 5);
  assert.equal(result.armies[0].currentNodeId, "city_b");
  assert.deepEqual(state, before);
});

test("confirmed settlement commits city economy, army movement and calendar together", () => {
  const map = makeWorldMap();
  const state = makeState({ armies: [makeMarchingArmy(map)] });
  const before = structuredClone(state);
  const result = settleTurn(state, ECONOMY_RULES_V1, map, MOVEMENT_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.state.cities[0].gold, 1485);
  assert.equal(result.state.armies[0].currentNodeId, "city_b");
  assert.equal(result.state.armies[0].food, 95);
  assert.equal(result.state.armies[0].status, "arrived");
  assert.equal(result.state.turn.turnNumber, 2);
  assert.equal(result.report.armyCount, 1);
  assert.equal(result.report.armies[0].arrived, true);
  assert.deepEqual(state, before);
});

test("an invalid army aborts the entire turn without partial city or army changes", () => {
  const map = makeWorldMap();
  const validArmy = makeMarchingArmy(map);
  const invalidArmy = { ...makeMarchingArmy(map, { id: "army_2" }), food: -1 };
  const state = makeState({ armies: [validArmy, invalidArmy] });
  const before = structuredClone(state);
  const result = settleTurn(state, ECONOMY_RULES_V1, map, MOVEMENT_RULES_V1);
  assert.equal(result.ok, false);
  assert.equal(result.error, "INVALID_ARMY_MOVEMENT");
  assert.deepEqual(state, before);
});

test("army shortage appears in the preview and stops the army", () => {
  const map = makeWorldMap();
  const army = makeMarchingArmy(map, { food: 1 });
  const state = makeState({ armies: [army] });
  const result = previewSettlement(state, ECONOMY_RULES_V1, map, MOVEMENT_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.armies[0].status, "out_of_supply");
  assert.ok(result.warnings.some((warning) => warning.code === "ARMY_OUT_OF_SUPPLY"));
});

test("rejects a non-array army collection", () => {
  const state = makeState({ armies: {} });
  const result = previewSettlement(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, false);
  assert.equal(result.error, "INVALID_TURN_STATE");
});
