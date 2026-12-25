import test from "node:test";
import assert from "node:assert/strict";
import { executeTurnOrders } from "../src/systems/command-system.js";
import { planArmyMovement, advanceArmyMovement } from "../src/systems/movement-system.js";
import { ECONOMY_RULES_V1 } from "../src/data/economy-rules.js";
import { MOVEMENT_RULES_V1 } from "../src/data/movement-rules.js";
import { MILITARY_RULES_V1 } from "../src/data/military-rules.js";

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


function makeFormationCity() {
  return makeCity("city_a", {
    ownerFactionId: "faction_a",
    governorGeneralId: null,
    generalIds: ["general_main", "general_deputy"],
    garrison: { infantry: 5000, cavalry: 1000 },
    food: 5000
  });
}

function makeGeneral(id, leadership = 80) {
  return {
    id, name: id, factionId: "faction_a",
    stats: { leadership, war: 70, intelligence: 60, politics: 50, charisma: 50 },
    officeId: null, loyalty: 90,
    location: { type: "city", id: "city_a" },
    status: "available", traits: []
  };
}

function makeFormationState() {
  return {
    cities: [makeFormationCity()],
    generals: [makeGeneral("general_main"), makeGeneral("general_deputy", 60)],
    armies: []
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

test("resupplies a stationed friendly army from its city without creating food", () => {
  const map = makeWorldMap();
  const city = makeCity("city_a", { ownerFactionId: "faction_a", food: 1200 });
  const army = makeArmy({ factionId: "faction_a", food: 100, troops: { infantry: 10000 } });
  const state = { playerFactionId: "faction_a", cities: [city], armies: [army] };
  const result = executeTurnOrders(state, [{
    type: "SUPPLY_ARMY", armyId: "army_1", cityId: "city_a", foodAmount: 150
  }], { worldMap: map, movementRules: MOVEMENT_RULES_V1 });
  assert.equal(result.ok, true);
  assert.equal(result.state.armies[0].food, 250);
  assert.equal(result.state.cities[0].food, 1050);
  assert.equal(result.results[0].foodTransferred, 150);
  assert.equal(state.armies[0].food, 100);
  assert.equal(state.cities[0].food, 1200);
});

test("a stranded army can resupply at a friendly city and resume its exact route", () => {
  const map = makeWorldMap();
  const city = makeCity("city_a", { ownerFactionId: "faction_a", food: 500 });
  const army = makeArmy({ factionId: "faction_a", food: 0, troops: { infantry: 1000 } });
  const planned = planArmyMovement(army, map, "city_b", MOVEMENT_RULES_V1);
  assert.equal(planned.ok, true);
  const stranded = advanceArmyMovement(planned.army, map, MOVEMENT_RULES_V1);
  assert.equal(stranded.army.status, "out_of_supply");
  assert.equal(stranded.army.currentNodeId, "city_a");
  assert.equal(stranded.army.routeSegmentIndex, 0);

  const supplied = executeTurnOrders(
    { playerFactionId: "faction_a", cities: [city], armies: [stranded.army] },
    [{ type: "SUPPLY_ARMY", armyId: "army_1", cityId: "city_a", foodAmount: 10 }],
    { worldMap: map, movementRules: MOVEMENT_RULES_V1 }
  );
  assert.equal(supplied.ok, true);
  assert.equal(supplied.state.armies[0].status, "out_of_supply");
  assert.equal(supplied.state.armies[0].food, 10);
  assert.equal(supplied.state.cities[0].food, 490);
  assert.equal(supplied.state.armies[0].routeSegmentIndex, 0);

  const resumed = advanceArmyMovement(supplied.state.armies[0], map, MOVEMENT_RULES_V1);
  assert.equal(resumed.ok, true);
  assert.equal(resumed.army.status, "arrived");
  assert.equal(resumed.army.currentNodeId, "city_b");
  assert.equal(resumed.army.food, 4);
  assert.equal(resumed.army.distanceTravelledKm, 100);
});

test("army resupply cannot exceed the ninety-day carrying capacity", () => {
  const map = makeWorldMap();
  const state = {
    playerFactionId: "faction_a",
    cities: [makeCity("city_a", { ownerFactionId: "faction_a", food: 5000 })],
    armies: [makeArmy({ factionId: "faction_a", food: 80, troops: { infantry: 1000 } })]
  };
  const result = executeTurnOrders(state, [{
    type: "SUPPLY_ARMY", armyId: "army_1", cityId: "city_a", foodAmount: 11
  }], { worldMap: map, movementRules: MOVEMENT_RULES_V1 });
  assert.equal(result.ok, false);
  assert.equal(result.error, "ARMY_SUPPLY_CAPACITY_EXCEEDED");
});

test("army resupply requires a friendly city at the army's current location", () => {
  const map = makeWorldMap();
  const state = {
    playerFactionId: "faction_a",
    cities: [makeCity("city_a", { ownerFactionId: "faction_a", food: 5000 })],
    armies: [makeArmy({ factionId: "faction_a", status: "marching" })]
  };
  const result = executeTurnOrders(state, [{
    type: "SUPPLY_ARMY", armyId: "army_1", cityId: "city_a", foodAmount: 100
  }], { worldMap: map, movementRules: MOVEMENT_RULES_V1 });
  assert.equal(result.ok, false);
  assert.equal(result.error, "ARMY_NOT_AT_SUPPLY_CITY");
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

test("creates an army through the military formation service", () => {
  const map = makeWorldMap();
  const state = makeFormationState();
  const result = executeTurnOrders(state, [{
    type: "CREATE_ARMY",
    armyId: "army_created",
    cityId: "city_a",
    commanderGeneralId: "general_main",
    deputyGeneralIds: ["general_deputy"],
    troopAllocation: { infantry: 3000 },
    foodToLoad: 500
  }], { worldMap: map, militaryRules: MILITARY_RULES_V1 });

  assert.equal(result.ok, true);
  assert.equal(result.state.armies.length, 1);
  assert.equal(result.state.armies[0].id, "army_created");
  assert.equal(result.state.armies[0].commanderGeneralId, "general_main");
  assert.deepEqual(result.state.armies[0].deputyGeneralIds, ["general_deputy"]);
  assert.equal(result.state.cities[0].garrison.infantry, 2000);
  assert.equal(result.state.cities[0].food, 4500);
  assert.deepEqual(result.state.cities[0].generalIds, []);
  assert.deepEqual(result.state.generals[0].location, { type: "army", id: "army_created" });
  assert.equal(result.results[0].troopCount, 3000);
  assert.equal(state.cities[0].garrison.infantry, 5000);
  assert.equal(state.generals[0].location.type, "city");
});

test("creates and then moves the new army in the same command batch", () => {
  const map = makeWorldMap();
  const state = makeFormationState();
  const result = executeTurnOrders(state, [
    {
      type: "CREATE_ARMY",
      armyId: "army_created",
      cityId: "city_a",
      commanderGeneralId: "general_main",
      deputyGeneralIds: ["general_deputy"],
      troopAllocation: { infantry: 3000 },
      foodToLoad: 500
    },
    { type: "MOVE_ARMY", armyId: "army_created", destinationNodeId: "city_b" }
  ], { worldMap: map, militaryRules: MILITARY_RULES_V1, movementRules: MOVEMENT_RULES_V1 });
  assert.equal(result.ok, true);
  assert.equal(result.state.armies[0].status, "marching");
  assert.deepEqual(result.state.armies[0].routeNodeIds, ["city_a", "city_b"]);
  assert.equal(result.executedCount, 2);
});

test("army creation failure rolls back city, general and army state", () => {
  const map = makeWorldMap();
  const state = makeFormationState();
  const before = structuredClone(state);
  const result = executeTurnOrders(state, [{
    type: "CREATE_ARMY",
    armyId: "army_created",
    cityId: "city_a",
    commanderGeneralId: "general_main",
    deputyGeneralIds: ["general_deputy"],
    troopAllocation: { infantry: 9000 },
    foodToLoad: 500
  }], { worldMap: map, militaryRules: MILITARY_RULES_V1 });
  assert.equal(result.ok, false);
  assert.equal(result.error, "INVALID_ARMY_FORMATION");
  assert.equal("state" in result, false);
  assert.deepEqual(state, before);
});

test("army creation requires general and military context", () => {
  const state = makeFormationState();
  const command = [{
    type: "CREATE_ARMY", armyId: "army_created", cityId: "city_a",
    commanderGeneralId: "general_main", deputyGeneralIds: [],
    troopAllocation: { infantry: 1000 }, foodToLoad: 100
  }];
  const missingGenerals = executeTurnOrders({ cities: state.cities }, command, {
    worldMap: makeWorldMap(), militaryRules: MILITARY_RULES_V1
  });
  assert.equal(missingGenerals.error, "MISSING_GENERAL_DATA");

  const missingContext = executeTurnOrders(state, command, {});
  assert.equal(missingContext.error, "MISSING_MILITARY_CONTEXT");
});



function makePersonnelState() {
  const cityA = makeCity("city_a", {
    ownerFactionId: "faction_a",
    governorGeneralId: "general_old",
    generalIds: ["general_old", "general_new"]
  });
  const cityB = makeCity("city_b", {
    ownerFactionId: "faction_a",
    governorGeneralId: null,
    generalIds: []
  });
  const cityEnemy = makeCity("city_enemy", {
    ownerFactionId: "faction_enemy",
    governorGeneralId: null,
    generalIds: ["general_enemy"]
  });
  const cityEnemyB = makeCity("city_enemy_b", {
    ownerFactionId: "faction_enemy",
    governorGeneralId: null,
    generalIds: []
  });
  const general = (id, overrides = {}) => ({
    id, name: id, factionId: "faction_a",
    stats: { leadership: 50, war: 50, intelligence: 50, politics: 50, charisma: 50 },
    loyalty: 80, officeId: null, status: "available",
    location: { type: "city", id: "city_a" }, traits: [], ...overrides
  });
  return {
    playerFactionId: "faction_a",
    cities: [cityA, cityB, cityEnemy, cityEnemyB],
    generals: [
      general("general_old", { officeId: "governor", status: "assigned" }),
      general("general_new"),
      general("general_enemy", {
        factionId: "faction_enemy",
        location: { type: "city", id: "city_enemy" }
      })
    ]
  };
}

test("appoints a governor from the city's own roster without stat thresholds", () => {
  const state = makePersonnelState();
  const result = executeTurnOrders(state, [{
    type: "APPOINT_GOVERNOR", cityId: "city_a", generalId: "general_new"
  }]);
  assert.equal(result.ok, true);
  assert.equal(result.state.cities[0].governorGeneralId, "general_new");
  assert.equal(result.state.generals.find((g) => g.id === "general_new").officeId, "governor");
  assert.equal(result.state.generals.find((g) => g.id === "general_old").officeId, null);
  assert.equal(result.state.generals.find((g) => g.id === "general_old").status, "available");
  assert.equal(state.cities[0].governorGeneralId, "general_old");
});

test("moves a general between friendly cities and vacates the old governor post", () => {
  const state = makePersonnelState();
  const result = executeTurnOrders(state, [{
    type: "MOVE_GENERAL", generalId: "general_old", fromCityId: "city_a", toCityId: "city_b"
  }]);
  assert.equal(result.ok, true);
  assert.deepEqual(result.state.cities[0].generalIds, ["general_new"]);
  assert.deepEqual(result.state.cities[1].generalIds, ["general_old"]);
  assert.equal(result.state.cities[0].governorGeneralId, null);
  assert.deepEqual(result.state.generals.find((g) => g.id === "general_old").location, { type: "city", id: "city_b" });
  assert.equal(result.state.generals.find((g) => g.id === "general_old").officeId, null);
  assert.deepEqual(state.cities[0].generalIds, ["general_old", "general_new"]);
});

test("does not allow moving a general into an enemy city", () => {
  const state = makePersonnelState();
  const before = structuredClone(state);
  const result = executeTurnOrders(state, [{
    type: "MOVE_GENERAL", generalId: "general_new", fromCityId: "city_a", toCityId: "city_enemy"
  }]);
  assert.equal(result.ok, false);
  assert.equal(result.error, "CITY_NOT_CONTROLLED_BY_ACTOR");
  assert.deepEqual(state, before);
});

test("appointing a general not stationed in the city fails atomically", () => {
  const state = makePersonnelState();
  const before = structuredClone(state);
  const result = executeTurnOrders(state, [{
    type: "APPOINT_GOVERNOR", cityId: "city_b", generalId: "general_new"
  }]);
  assert.equal(result.ok, false);
  assert.equal(result.error, "GENERAL_NOT_IN_CITY");
  assert.deepEqual(state, before);
});

test("personnel commands require general records", () => {
  const result = executeTurnOrders({ cities: [makeCity()] }, [{
    type: "APPOINT_GOVERNOR", cityId: "city_a", generalId: "general_a"
  }]);
  assert.equal(result.ok, false);
  assert.equal(result.error, "MISSING_GENERAL_DATA");
});


test("player cannot appoint governors in an enemy city", () => {
  const state = makePersonnelState();
  const result = executeTurnOrders(state, [{
    type: "APPOINT_GOVERNOR", cityId: "city_enemy", generalId: "general_enemy"
  }]);
  assert.equal(result.ok, false);
  assert.equal(result.error, "CITY_NOT_CONTROLLED_BY_ACTOR");
});

test("player cannot transfer officers between enemy cities", () => {
  const state = makePersonnelState();
  const result = executeTurnOrders(state, [{
    type: "MOVE_GENERAL", generalId: "general_enemy", fromCityId: "city_enemy", toCityId: "city_enemy_b"
  }]);
  assert.equal(result.ok, false);
  assert.equal(result.error, "CITY_NOT_CONTROLLED_BY_ACTOR");
});

test("player cannot form an army in an enemy city", () => {
  const state = makeFormationState();
  state.playerFactionId = "faction_player";
  const result = executeTurnOrders(state, [{
    type: "CREATE_ARMY", armyId: "enemy_city_army", cityId: "city_a",
    commanderGeneralId: "general_main", deputyGeneralIds: [],
    troopAllocation: { infantry: 1000 }, foodToLoad: 100
  }], { worldMap: makeWorldMap(), militaryRules: MILITARY_RULES_V1 });
  assert.equal(result.ok, false);
  assert.equal(result.error, "CITY_NOT_CONTROLLED_BY_ACTOR");
});

test("player cannot move an enemy army", () => {
  const state = {
    playerFactionId: "faction_player",
    cities: [makeCity()],
    armies: [makeArmy({ factionId: "faction_enemy" })]
  };
  const result = executeTurnOrders(state, [{
    type: "MOVE_ARMY", armyId: "army_1", destinationNodeId: "city_b"
  }], { worldMap: makeWorldMap(), movementRules: MOVEMENT_RULES_V1 });
  assert.equal(result.ok, false);
  assert.equal(result.error, "ARMY_NOT_CONTROLLED_BY_ACTOR");
});
