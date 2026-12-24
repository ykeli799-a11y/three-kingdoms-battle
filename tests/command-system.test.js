import test from "node:test";
import assert from "node:assert/strict";
import { executeTurnOrders } from "../src/systems/command-system.js";
import { ECONOMY_RULES_V1 } from "../src/data/economy-rules.js";
import { MOVEMENT_RULES_V1 } from "../src/data/movement-rules.js";

function makeCity(id = "city_a", overrides = {}) {
  return {
    id, population: 100000, publicOrder: 80, gold: 10000, food: 10000,
    agriculture: 50, commerce: 40, garrison: { infantry: 1000 },
    ...overrides
  };
}

function sourceRefs() {
  return [{ sourceId: "test_source", title: "Synthetic test fixture", url: "https://example.com/test-fixture" }];
}

function makeWorldMap() {
  return {
    schemaVersion: 1, coordinateSystem: "WGS84",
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

function makeArmy(overrides = {}) {
  return {
    id: "army_1", troops: { infantry: 1000 }, food: 100,
    status: "stationed", currentNodeId: "city_a", destinationNodeId: null,
    routeNodeIds: [], routeEdgeIds: [], routeSegmentIndex: 0,
    routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    ...overrides
  };
}

test("executes a recruitment order through the economy service", () => {
  const state = { cities: [makeCity()] };
  const result = executeTurnOrders(state, [{
    type: "RECRUIT_TROOPS", cityId: "city_a", troopType: "archers", count: 100
  }], { economyRules: ECONOMY_RULES_V1 });
  assert.equal(result.ok, true);
  assert.equal(result.state.cities[0].garrison.archers, 100);
  assert.equal(result.state.cities[0].population, 99900);
  assert.equal(result.state.cities[0].gold, 9900);
  assert.equal(result.state.cities[0].food, 9900);
  assert.equal(result.results[0].troopsAdded, 100);
});

test("executes a movement order through the road graph", () => {
  const map = makeWorldMap();
  const state = { cities: [makeCity()], armies: [makeArmy()] };
  const result = executeTurnOrders(state, [{
    type: "MOVE_ARMY", armyId: "army_1", destinationNodeId: "city_b"
  }], { worldMap: map, movementRules: MOVEMENT_RULES_V1 });
  assert.equal(result.ok, true);
  assert.equal(result.state.armies[0].status, "marching");
  assert.deepEqual(result.state.armies[0].routeNodeIds, ["city_a", "city_b"]);
  assert.equal(result.results[0].route.distanceKm, 100);
});

test("executes commands sequentially against the temporary state", () => {
  const state = { cities: [makeCity()] };
  const result = executeTurnOrders(state, [
    { type: "RECRUIT_TROOPS", cityId: "city_a", troopType: "infantry", count: 100 },
    { type: "RECRUIT_TROOPS", cityId: "city_a", troopType: "cavalry", count: 100 }
  ], { economyRules: ECONOMY_RULES_V1 });
  assert.equal(result.ok, true);
  assert.equal(result.state.cities[0].garrison.infantry, 1100);
  assert.equal(result.state.cities[0].garrison.cavalry, 100);
  assert.equal(result.executedCount, 2);
});

test("an invalid later command rolls back earlier successful commands", () => {
  const state = { cities: [makeCity()] };
  const before = structuredClone(state);
  const result = executeTurnOrders(state, [
    { type: "RECRUIT_TROOPS", cityId: "city_a", troopType: "infantry", count: 100 },
    { type: "RECRUIT_TROOPS", cityId: "city_missing", troopType: "infantry", count: 100 }
  ], { economyRules: ECONOMY_RULES_V1 });
  assert.equal(result.ok, false);
  assert.equal(result.error, "CITY_NOT_FOUND");
  assert.equal(result.failedCommandIndex, 1);
  assert.equal("state" in result, false);
  assert.deepEqual(state, before);
});

test("insufficient recruitment resources fail the entire order batch", () => {
  const state = { cities: [makeCity("city_a", { gold: 5 })] };
  const result = executeTurnOrders(state, [{
    type: "RECRUIT_TROOPS", cityId: "city_a", troopType: "infantry", count: 10
  }], { economyRules: ECONOMY_RULES_V1 });
  assert.equal(result.ok, false);
  assert.equal(result.error, "INSUFFICIENT_GOLD");
});

test("rejects movement orders without map context", () => {
  const state = { cities: [makeCity()], armies: [makeArmy()] };
  const result = executeTurnOrders(state, [{
    type: "MOVE_ARMY", armyId: "army_1", destinationNodeId: "city_b"
  }], {});
  assert.equal(result.ok, false);
  assert.equal(result.error, "MISSING_MOVEMENT_CONTEXT");
});

test("rejects unknown commands instead of silently ignoring them", () => {
  const result = executeTurnOrders({ cities: [makeCity()] }, [{ type: "DECLARE_WAR" }]);
  assert.equal(result.ok, false);
  assert.equal(result.error, "UNSUPPORTED_COMMAND");
});

test("a repeated move order for the same army fails atomically", () => {
  const map = makeWorldMap();
  const state = { cities: [makeCity()], armies: [makeArmy()] };
  const before = structuredClone(state);
  const result = executeTurnOrders(state, [
    { type: "MOVE_ARMY", armyId: "army_1", destinationNodeId: "city_b" },
    { type: "MOVE_ARMY", armyId: "army_1", destinationNodeId: "city_a" }
  ], { worldMap: map, movementRules: MOVEMENT_RULES_V1 });
  assert.equal(result.ok, false);
  assert.equal(result.error, "ARMY_ALREADY_MARCHING");
  assert.deepEqual(state, before);
});

test("command execution never mutates the source state", () => {
  const state = { cities: [makeCity()], armies: [makeArmy()] };
  const before = structuredClone(state);
  executeTurnOrders(state, [{
    type: "RECRUIT_TROOPS", cityId: "city_a", troopType: "infantry", count: 100
  }], { economyRules: ECONOMY_RULES_V1 });
  assert.deepEqual(state, before);
});
