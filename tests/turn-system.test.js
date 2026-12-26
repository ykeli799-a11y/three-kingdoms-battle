import test from "node:test";
import assert from "node:assert/strict";
import {
  getNextTurnDate,
  previewSettlement,
  settleTurn,
  recoverWoundedGenerals
} from "../src/systems/turn-system.js";
import { ECONOMY_RULES_V1 } from "../src/data/economy-rules.js";
import { MOVEMENT_RULES_V1 } from "../src/data/movement-rules.js";
import { planArmyMovement } from "../src/systems/movement-system.js";
import { MILITARY_RULES_V1 } from "../src/data/military-rules.js";
import { CITY_DEVELOPMENT_RULES_V1 } from "../src/data/city-development-rules.js";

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


function makeFormationCity() {
  return makeCity("city_a", {
    ownerFactionId: "faction_a",
    governorGeneralId: null,
    generalIds: ["general_main", "general_deputy"],
    garrison: { infantry: 3000 },
    food: 500
  });
}

function makeFormationGenerals() {
  return [
    {
      id: "general_main", name: "General Main", factionId: "faction_a",
      stats: { leadership: 80, war: 70, intelligence: 60, politics: 50, charisma: 50 },
      officeId: null, location: { type: "city", id: "city_a" }, status: "available", traits: []
    },
    {
      id: "general_deputy", name: "General Deputy", factionId: "faction_a",
      stats: { leadership: 60, war: 65, intelligence: 55, politics: 45, charisma: 50 },
      officeId: null, location: { type: "city", id: "city_a" }, status: "available", traits: []
    }
  ];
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

test("rejects unsupported pending orders instead of silently dropping them", () => {
  const state = makeState();
  state.turn.pendingOrders = [{ type: "DECLARE_WAR" }];
  const result = settleTurn(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, false);
  assert.equal(result.error, "INVALID_COMMANDS");
  assert.equal(result.commandError, "UNSUPPORTED_COMMAND");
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

test("command preview executes recruitment without mutating the source state", () => {
  const state = makeState();
  state.turn.pendingOrders = [{
    type: "RECRUIT_TROOPS", cityId: "city_a", troopType: "infantry", count: 100
  }];
  const before = structuredClone(state);
  const result = previewSettlement(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.commandResults.length, 1);
  assert.equal(result.preparedState.cities[0].population, 99900);
  assert.equal(result.preparedState.cities[0].garrison.infantry, 3100);
  assert.equal(result.cities[0].calculation.garrisonCount, 3100);
  assert.deepEqual(state, before);
});

test("confirmed turn commits recruitment before the same turn economy calculation", () => {
  const state = makeState();
  state.turn.pendingOrders = [{
    type: "RECRUIT_TROOPS", cityId: "city_a", troopType: "infantry", count: 100
  }];
  const result = settleTurn(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.state.cities[0].population, 100019);
  assert.equal(result.state.cities[0].garrison.infantry, 3100);
  assert.equal(result.state.cities[0].gold, 1383);
  assert.equal(result.state.cities[0].food, 1138);
  assert.equal(result.state.turn.pendingOrders.length, 0);
  assert.equal(result.report.commandCount, 1);
  assert.deepEqual(state.turn.pendingOrders, [{
    type: "RECRUIT_TROOPS", cityId: "city_a", troopType: "infantry", count: 100
  }]);
});

test("move command starts marching and advances during the same quarterly settlement", () => {
  const map = makeWorldMap();
  const army = makeMarchingArmy(map);
  army.status = "stationed";
  army.currentNodeId = "city_a";
  army.destinationNodeId = null;
  army.routeNodeIds = [];
  army.routeEdgeIds = [];
  army.routeSegmentIndex = 0;
  army.routeSegmentProgressKm = 0;
  army.distanceTravelledKm = 0;
  army.food = 100;
  const state = makeState({ armies: [army] });
  state.turn.pendingOrders = [{
    type: "MOVE_ARMY", armyId: "army_1", destinationNodeId: "city_b"
  }];
  const result = settleTurn(state, ECONOMY_RULES_V1, map, MOVEMENT_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.state.armies[0].status, "arrived");
  assert.equal(result.state.armies[0].currentNodeId, "city_b");
  assert.equal(result.state.armies[0].food, 95);
  assert.equal(result.report.commandCount, 1);
  assert.equal(result.state.turn.pendingOrders.length, 0);
});

test("a failed queued command prevents all city, army and calendar settlement", () => {
  const state = makeState();
  state.turn.pendingOrders = [
    { type: "RECRUIT_TROOPS", cityId: "city_a", troopType: "infantry", count: 100 },
    { type: "UNSUPPORTED_TEST_COMMAND" }
  ];
  const before = structuredClone(state);
  const result = settleTurn(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, false);
  assert.equal(result.error, "INVALID_COMMANDS");
  assert.equal(result.commandError, "UNSUPPORTED_COMMAND");
  assert.deepEqual(state, before);
});


test("army creation preview updates temporary city and general data only", () => {
  const map = makeWorldMap();
  const state = makeState({
    cities: [makeFormationCity(), makeCity("city_b")],
    generals: makeFormationGenerals(),
    armies: []
  });
  state.turn.pendingOrders = [{
    type: "CREATE_ARMY", armyId: "army_created", cityId: "city_a",
    commanderGeneralId: "general_main", deputyGeneralIds: ["general_deputy"],
    troopAllocation: { infantry: 2000 }, foodToLoad: 100
  }];
  const before = structuredClone(state);
  const result = previewSettlement(
    state, ECONOMY_RULES_V1, map, MOVEMENT_RULES_V1, MILITARY_RULES_V1
  );
  assert.equal(result.ok, true);
  assert.equal(result.preparedState.armies.length, 1);
  assert.equal(result.preparedState.cities[0].garrison.infantry, 1000);
  assert.equal(result.preparedState.generals[0].location.type, "army");
  assert.deepEqual(state, before);
});

test("confirmed turn can create and march an army in one quarter", () => {
  const map = makeWorldMap();
  const state = makeState({
    cities: [makeFormationCity(), makeCity("city_b")],
    generals: makeFormationGenerals(),
    armies: []
  });
  state.turn.pendingOrders = [
    {
      type: "CREATE_ARMY", armyId: "army_created", cityId: "city_a",
      commanderGeneralId: "general_main", deputyGeneralIds: ["general_deputy"],
      troopAllocation: { infantry: 2000 }, foodToLoad: 100
    },
    { type: "MOVE_ARMY", armyId: "army_created", destinationNodeId: "city_b" }
  ];
  const before = structuredClone(state);
  const result = settleTurn(
    state, ECONOMY_RULES_V1, map, MOVEMENT_RULES_V1, MILITARY_RULES_V1
  );
  assert.equal(result.ok, true);
  assert.equal(result.state.armies.length, 1);
  assert.equal(result.state.armies[0].status, "arrived");
  assert.equal(result.state.armies[0].currentNodeId, "city_b");
  assert.equal(result.state.armies[0].food, 95);
  assert.equal(result.state.cities[0].garrison.infantry, 1000);
  assert.equal(result.state.cities[0].food, 1180);
  assert.equal(result.state.cities[0].gold, 1445);
  assert.equal(result.state.generals[0].location.id, "army_created");
  assert.equal(result.state.cities[0].generalIds.length, 0);
  assert.equal(result.state.turn.pendingOrders.length, 0);
  assert.equal(result.report.commandCount, 2);
  assert.deepEqual(state, before);
});

test("invalid army formation cancels the entire turn before any settlement", () => {
  const state = makeState({
    cities: [makeFormationCity(), makeCity("city_b")],
    generals: makeFormationGenerals(),
    armies: []
  });
  state.turn.pendingOrders = [{
    type: "CREATE_ARMY", armyId: "army_created", cityId: "city_a",
    commanderGeneralId: "general_main", deputyGeneralIds: [],
    troopAllocation: { infantry: 9000 }, foodToLoad: 100
  }];
  const before = structuredClone(state);
  const result = settleTurn(
    state, ECONOMY_RULES_V1, makeWorldMap(), MOVEMENT_RULES_V1, MILITARY_RULES_V1
  );
  assert.equal(result.ok, false);
  assert.equal(result.error, "INVALID_COMMANDS");
  assert.equal(result.commandError, "INVALID_ARMY_FORMATION");
  assert.deepEqual(state, before);
});




test("AI-controlled sieges automatically choose to continue when the defenders are stronger", () => {
  const map = makeWorldMap();
  const state = makeState({
    turn: { turnNumber: 2, year: 190, season: "summer", phase: "planning", pendingOrders: [] },
    playerFactionId: "faction_player",
    factions: [
      { id: "faction_player", name: "玩家", capitalCityId: "city_b" },
      { id: "faction_ai", name: "電腦勢力", capitalCityId: "city_a" }
    ],
    cities: [
      makeCity("city_a", { ownerFactionId: "faction_ai", nodeId: "city_a", garrison: { infantry: 8000 }, food: 5000 }),
      makeCity("city_b", { ownerFactionId: "faction_player", nodeId: "city_b", garrison: { infantry: 8000 }, food: 10000, fortification: 80 })
    ],
    generals: [],
    armies: [{
      id: "army_ai_siege", factionId: "faction_ai", originCityId: "city_a",
      currentNodeId: "city_b", destinationNodeId: null,
      routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
      routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
      commanderGeneralId: null, deputyGeneralIds: [],
      troops: { infantry: 1000 }, food: 2000, morale: 60, status: "besieging"
    }],
    pendingBattles: [],
    pendingSieges: [{
      id: "siege_ai_city_b", cityId: "city_b", cityNodeId: "city_b",
      attackerArmyId: "army_ai_siege", attackerFactionId: "faction_ai",
      defenderFactionId: "faction_player", startedTurn: 1,
      progress: 0, status: "active", assaultCount: 0, initialGarrison: 8000
    }]
  });
  const before = structuredClone(state);
  const result = previewSettlement(
    state, ECONOMY_RULES_V1, map, MOVEMENT_RULES_V1, MILITARY_RULES_V1, CITY_DEVELOPMENT_RULES_V1
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.aiSiegeReports.length, 1);
  assert.equal(result.aiSiegeReports[0].action, "continue");
  assert.equal(result.pendingSieges[0].progress, 8);
  assert.equal(result.preparedState.cities.find((city) => city.id === "city_b").food, 9040);
  assert.deepEqual(state, before);
});

test("player-controlled sieges remain under player control and do not auto-resolve", () => {
  const map = makeWorldMap();
  const state = makeState({
    turn: { turnNumber: 2, year: 190, season: "summer", phase: "planning", pendingOrders: [] },
    playerFactionId: "faction_player",
    factions: [
      { id: "faction_player", name: "玩家", capitalCityId: "city_a" },
      { id: "faction_ai", name: "電腦勢力", capitalCityId: "city_b" }
    ],
    cities: [
      makeCity("city_a", { ownerFactionId: "faction_player", nodeId: "city_a", garrison: { infantry: 8000 }, food: 5000 }),
      makeCity("city_b", { ownerFactionId: "faction_ai", nodeId: "city_b", garrison: { infantry: 8000 }, food: 10000 })
    ],
    generals: [],
    armies: [{
      id: "army_player_siege", factionId: "faction_player", originCityId: "city_a",
      currentNodeId: "city_b", destinationNodeId: null,
      routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
      routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
      commanderGeneralId: null, deputyGeneralIds: [],
      troops: { infantry: 9000 }, food: 2000, morale: 80, status: "besieging"
    }],
    pendingBattles: [],
    pendingSieges: [{
      id: "siege_player_city_b", cityId: "city_b", cityNodeId: "city_b",
      attackerArmyId: "army_player_siege", attackerFactionId: "faction_player",
      defenderFactionId: "faction_ai", startedTurn: 1,
      progress: 0, status: "active", assaultCount: 0, initialGarrison: 8000
    }]
  });
  const result = previewSettlement(
    state, ECONOMY_RULES_V1, map, MOVEMENT_RULES_V1, MILITARY_RULES_V1, CITY_DEVELOPMENT_RULES_V1
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.aiSiegeReports.length, 0);
  assert.equal(result.pendingSieges[0].progress, 0);
  assert.equal(result.preparedState.cities.find((city) => city.id === "city_b").food, 10000);
});


test("wounded city officers recover after a full quarter without changing other fates", () => {
  const generals = [
    { id: "injured", status: "wounded", location: { type: "city", id: "city_a" }, officeId: "governor" },
    { id: "captured", status: "captured", location: { type: "prisoner", id: "faction_player" } },
    { id: "dead", status: "dead", location: { type: "dead", id: null } }
  ];
  const cities = [{ id: "city_a", governorGeneralId: "injured", generalIds: ["injured"] }];
  const result = recoverWoundedGenerals(generals, [], cities, ["injured", "captured", "dead"]);
  assert.equal(result.generals[0].status, "assigned");
  assert.equal(result.generals[1].status, "captured");
  assert.equal(result.generals[2].status, "dead");
  assert.deepEqual(result.recovered.map((item) => item.generalId), ["injured"]);
});

test("wounded field commanders return to their army roster after recovery", () => {
  const generals = [
    { id: "former_commander", status: "wounded", location: { type: "army", id: "army_1" } },
    { id: "current_commander", status: "assigned", location: { type: "army", id: "army_1" } },
    { id: "wounded_deputy", status: "wounded", location: { type: "army", id: "army_1" } }
  ];
  const armies = [{
    id: "army_1", commanderGeneralId: "current_commander", deputyGeneralIds: ["wounded_deputy"]
  }];
  const result = recoverWoundedGenerals(generals, armies, [], ["former_commander", "wounded_deputy"]);
  assert.equal(result.generals[0].status, "assigned");
  assert.equal(result.generals[2].status, "assigned");
  assert.deepEqual(result.armies[0].deputyGeneralIds, ["wounded_deputy", "former_commander"]);
  assert.equal(result.armies[0].commanderGeneralId, "current_commander");
  assert.equal(result.recovered.length, 2);
});

test("a recovered field commander can reclaim an empty command post", () => {
  const result = recoverWoundedGenerals(
    [{ id: "commander", status: "wounded", location: { type: "army", id: "army_1" } }],
    [{ id: "army_1", commanderGeneralId: null, deputyGeneralIds: [] }],
    [],
    ["commander"]
  );
  assert.equal(result.armies[0].commanderGeneralId, "commander");
  assert.equal(result.armies[0].commandStatus, "active");
});


test("quarter settlement restores an officer who was wounded before the quarter began", () => {
  const state = makeState({
    cities: [makeCity("city_a", { generalIds: ["injured_officer"] })],
    generals: [{
      id: "injured_officer", factionId: "faction_player", name: "受傷武將",
      status: "wounded", officeId: null, location: { type: "city", id: "city_a" }
    }]
  });
  const before = structuredClone(state);
  const result = settleTurn(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.state.generals[0].status, "available");
  assert.deepEqual(result.report.recoveredGenerals.map((item) => item.generalId), ["injured_officer"]);
  assert.deepEqual(state, before);
});
