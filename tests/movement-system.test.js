import test from "node:test";
import assert from "node:assert/strict";
import {
  planArmyMovement,
  advanceArmyMovement,
  advanceArmiesForTurn,
  validateMovementRules
} from "../src/systems/movement-system.js";
import { MOVEMENT_RULES_V1 } from "../src/data/movement-rules.js";

function sourceRefs() {
  return [{ sourceId: "test_source", title: "Synthetic test fixture", url: "https://example.com/test-fixture" }];
}

function makeNode(id, type = "city") {
  return {
    id, cityId: type === "city" ? id : undefined, name: id, type,
    coordinates: { lat: 35, lon: 110 },
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs: sourceRefs()
  };
}

function makeMap() {
  return {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [makeNode("city_a"), makeNode("pass_x", "pass"), makeNode("city_b"), makeNode("city_c")],
    edges: [
      { id: "road_a_pass", from: "city_a", to: "pass_x", distanceKm: 100, routeKind: "major_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs: sourceRefs() },
      { id: "road_pass_b", from: "pass_x", to: "city_b", distanceKm: 100, routeKind: "mountain_pass", evidenceType: "gameplay_connection", confidence: "low", sourceRefs: sourceRefs() },
      { id: "road_a_c", from: "city_a", to: "city_c", distanceKm: 500, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs: sourceRefs() },
      { id: "road_c_b", from: "city_c", to: "city_b", distanceKm: 500, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs: sourceRefs() }
    ]
  };
}

function makeArmy(overrides = {}) {
  return {
    id: "army_1", troops: { infantry: 3000, cavalry: 1000 }, food: 1000,
    status: "stationed", currentNodeId: "city_a", destinationNodeId: null,
    routeNodeIds: [], routeEdgeIds: [], routeSegmentIndex: 0,
    routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    ...overrides
  };
}

test("movement rules validate the 90-day quarter and tunable rates", () => {
  assert.equal(validateMovementRules(MOVEMENT_RULES_V1).valid, true);
  assert.equal(validateMovementRules({ ...MOVEMENT_RULES_V1, daysPerTurn: 91 }).valid, false);
});

test("plans the shortest road route and does not use straight-line fallback", () => {
  const map = makeMap();
  const planned = planArmyMovement(makeArmy(), map, "city_b", MOVEMENT_RULES_V1);
  assert.equal(planned.ok, true);
  assert.deepEqual(planned.route.nodeIds, ["city_a", "pass_x", "city_b"]);
  assert.deepEqual(planned.route.edgeIds, ["road_a_pass", "road_pass_b"]);
  assert.equal(planned.army.status, "marching");

  const isolatedMap = { ...map, edges: map.edges.filter((edge) => edge.id === "road_a_pass") };
  const noRoute = planArmyMovement(makeArmy(), isolatedMap, "city_b", MOVEMENT_RULES_V1);
  assert.equal(noRoute.ok, false);
  assert.equal(noRoute.error, "NO_ROUTE");
});

test("single-direction road cannot be traversed in reverse", () => {
  const map = makeMap();
  const oneWay = {
    ...map,
    edges: [{
      id: "one_way", from: "city_a", to: "city_b", distanceKm: 100,
      routeKind: "major_road", bidirectional: false,
      evidenceType: "gameplay_connection", confidence: "low", sourceRefs: sourceRefs()
    }]
  };
  const army = makeArmy({ currentNodeId: "city_b" });
  const result = planArmyMovement(army, oneWay, "city_a", MOVEMENT_RULES_V1);
  assert.equal(result.ok, false);
  assert.equal(result.error, "NO_ROUTE");
});

test("advances only up to 90 days and applies slower mountain-pass speed", () => {
  const map = makeMap();
  const planned = planArmyMovement(makeArmy(), map, "city_b", MOVEMENT_RULES_V1);
  const result = advanceArmyMovement(planned.army, map, MOVEMENT_RULES_V1, 90);
  assert.equal(result.ok, true);
  assert.equal(result.report.daysMoved, 15);
  assert.equal(result.report.foodConsumed, 15);
  assert.equal(result.army.food, 985);
  assert.equal(result.army.status, "arrived");
  assert.equal(result.army.currentNodeId, "city_b");
  assert.equal(result.report.totalDistanceTravelledKm, 200);
});

test("a force continues its route across multiple quarterly turns", () => {
  const map = makeMap();
  const longMap = {
    ...map,
    edges: [{
      id: "long_road", from: "city_a", to: "city_b", distanceKm: 2500,
      routeKind: "major_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs: sourceRefs()
    }]
  };
  const planned = planArmyMovement(makeArmy(), longMap, "city_b", MOVEMENT_RULES_V1);
  const firstTurn = advanceArmyMovement(planned.army, longMap, MOVEMENT_RULES_V1);
  assert.equal(firstTurn.army.status, "marching");
  assert.equal(firstTurn.report.totalDistanceTravelledKm, 1800);
  const secondTurn = advanceArmyMovement(firstTurn.army, longMap, MOVEMENT_RULES_V1);
  assert.equal(secondTurn.army.status, "arrived");
  assert.equal(secondTurn.army.currentNodeId, "city_b");
  assert.equal(secondTurn.report.totalDistanceTravelledKm, 2500);
});

test("insufficient daily supply stops movement without negative food", () => {
  const map = makeMap();
  const planned = planArmyMovement(makeArmy({ food: 2 }), map, "city_b", MOVEMENT_RULES_V1);
  const result = advanceArmyMovement(planned.army, map, MOVEMENT_RULES_V1, 90);
  assert.equal(result.army.status, "out_of_supply");
  assert.equal(result.report.daysMoved, 2);
  assert.equal(result.army.food, 0);
  assert.equal(result.report.foodConsumed, 2);
  assert.ok(result.report.remainingDistanceKm > 0);
});

test("a supplied army resumes from its exact road progress and cannot be rerouted mid-route", () => {
  const map = makeMap();
  const planned = planArmyMovement(makeArmy({ food: 2 }), map, "city_b", MOVEMENT_RULES_V1);
  const stopped = advanceArmyMovement(planned.army, map, MOVEMENT_RULES_V1, 90);
  assert.equal(stopped.army.status, "out_of_supply");
  const reroute = planArmyMovement(stopped.army, map, "city_c", MOVEMENT_RULES_V1);
  assert.equal(reroute.ok, false);
  assert.equal(reroute.error, "ARMY_ALREADY_MARCHING");

  const resuppliedArmy = { ...stopped.army, food: 100 };
  const resumed = advanceArmyMovement(resuppliedArmy, map, MOVEMENT_RULES_V1, 90);
  assert.equal(resumed.ok, true);
  assert.equal(resumed.army.status, "arrived");
  assert.equal(resumed.army.currentNodeId, "city_b");
  assert.equal(resumed.report.totalDistanceTravelledKm, 200);
});

test("arrived armies do not consume more food in later turns", () => {
  const map = makeMap();
  const planned = planArmyMovement(makeArmy(), map, "city_b", MOVEMENT_RULES_V1);
  const arrived = advanceArmyMovement(planned.army, map, MOVEMENT_RULES_V1);
  const nextTurn = advanceArmyMovement(arrived.army, map, MOVEMENT_RULES_V1);
  assert.equal(nextTurn.army.food, arrived.army.food);
  assert.equal(nextTurn.report.foodConsumed, 0);
  assert.equal(nextTurn.army.status, "arrived");
});

test("batch movement is atomic when one army is invalid", () => {
  const map = makeMap();
  const planned = planArmyMovement(makeArmy(), map, "city_b", MOVEMENT_RULES_V1);
  const invalid = makeArmy({ id: "army_2", troops: { infantry: -1 } });
  const before = structuredClone(planned.army);
  const result = advanceArmiesForTurn([planned.army, invalid], map, MOVEMENT_RULES_V1);
  assert.equal(result.ok, false);
  assert.equal(result.error, "ARMY_BATCH_ABORTED");
  assert.deepEqual(planned.army, before);
});

test("movement functions never mutate their input army", () => {
  const map = makeMap();
  const army = makeArmy();
  const before = structuredClone(army);
  const planned = planArmyMovement(army, map, "city_b", MOVEMENT_RULES_V1);
  assert.equal(planned.ok, true);
  assert.deepEqual(army, before);
});


test("movement records the exact day armies cross strategic nodes", () => {
  const map = makeMap();
  const planned = planArmyMovement(makeArmy(), map, "city_b", MOVEMENT_RULES_V1);
  const moved = advanceArmyMovement(planned.army, map, MOVEMENT_RULES_V1);
  assert.equal(moved.ok, true);
  assert.deepEqual(moved.report.traversedNodes, [
    { nodeId: "pass_x", day: 5 },
    { nodeId: "city_b", day: 15 }
  ]);
  assert.deepEqual(moved.army.lastMovement.traversedNodes, moved.report.traversedNodes);
});

test("stationed armies clear prior-quarter crossing records", () => {
  const map = makeMap();
  const stationary = makeArmy({
    lastMovement: { traversedNodes: [{ nodeId: "pass_x", day: 5 }] }
  });
  const moved = advanceArmyMovement(stationary, map, MOVEMENT_RULES_V1);
  assert.deepEqual(moved.army.lastMovement.traversedNodes, []);
});


test("destroyed armies remain in records but are safely skipped by quarterly movement", () => {
  const map = makeMap();
  const destroyed = makeArmy({
    id: "army_destroyed",
    troops: { infantry: 0, cavalry: 0 },
    status: "destroyed",
    food: 0
  });
  const moved = advanceArmyMovement(destroyed, map, MOVEMENT_RULES_V1);
  assert.equal(moved.ok, true);
  assert.equal(moved.army.status, "destroyed");
  assert.equal(moved.report.daysMoved, 0);
  assert.equal(moved.report.foodConsumed, 0);
  assert.deepEqual(moved.army.troops, { infantry: 0, cavalry: 0 });

  const batch = advanceArmiesForTurn([destroyed, makeArmy()], map, MOVEMENT_RULES_V1);
  assert.equal(batch.ok, true);
  assert.equal(batch.armies[0].status, "destroyed");
  assert.equal(batch.reports[0].status, "destroyed");
});
