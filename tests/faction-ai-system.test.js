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
import { WORLD_GEOGRAPHY_190 } from "../src/data/world-geography.js";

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

test("AI prioritizes resupplying a stranded army at a friendly city while preserving the city reserve", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  city.nodeId = "node_ai";
  city.food = 5000;
  state.armies = [{
    id: "army_stranded", factionId: "faction_ai", status: "out_of_supply",
    currentNodeId: "node_ai", destinationNodeId: "node_player",
    troops: { infantry: 1000 }, food: 0, morale: 45,
    routeNodeIds: ["node_ai", "node_player"], routeEdgeIds: ["road_ai_player"],
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    routeDistanceKm: 100
  }];
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      { id: "node_ai", cityId: "city_ai", name: "AI城", type: "city", coordinates: { lat: 35, lon: 110 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs },
      { id: "node_player", cityId: "city_player", name: "玩家城", type: "city", coordinates: { lat: 35, lon: 111 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs }
    ],
    edges: [{ id: "road_ai_player", from: "node_ai", to: "node_player", distanceKm: 100, routeKind: "major_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs }]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  assert.equal(plan.ok, true);
  assert.equal(plan.orders[0].type, "SUPPLY_ARMY");
  assert.equal(plan.orders[0].armyId, "army_stranded");
  assert.equal(plan.orders[0].foodAmount, 90);
  assert.equal(plan.decisions[0].priority, 120);
  const executed = executeTurnOrders(state, [plan.orders[0]], {
    worldMap, movementRules: MOVEMENT_RULES_V1, actorFactionId: "faction_ai"
  });
  assert.equal(executed.ok, true);
  assert.equal(executed.state.armies[0].food, 90);
  assert.equal(executed.state.cities.find((item) => item.id === "city_ai").food, 4910);
});

test("AI does not use its strategic food reserve to resupply a stranded army", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  city.nodeId = "node_ai";
  city.food = FACTION_AI_RULES_V1.armyFoodReserve;
  state.armies = [{
    id: "army_stranded", factionId: "faction_ai", status: "out_of_supply",
    currentNodeId: "node_ai", troops: { infantry: 1000 }, food: 0
  }];
  const { worldMap } = makeAIMilitaryContext();
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  assert.equal(plan.ok, true);
  assert.equal(plan.orders.some((order) => order.type === "SUPPLY_ARMY"), false);
});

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


test("AI sends a capable stationed army toward the nearest viable hostile city by road", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  const enemyCity = state.cities.find((city) => city.id === "city_player");
  ownCity.id = "city_luoyang";
  ownCity.nodeId = "node_luoyang";
  ownCity.ownerFactionId = "faction_ai";
  ownCity.garrison = { infantry: 0, cavalry: 0 };
  enemyCity.id = "city_chenliu";
  enemyCity.nodeId = "node_chenliu";
  enemyCity.ownerFactionId = "faction_player";
  enemyCity.garrison = { infantry: 1500, cavalry: 0 };
  enemyCity.fortification = 25;
  state.armies = [{
    id: "army_ai_main", factionId: "faction_ai", originCityId: "city_luoyang",
    currentNodeId: "node_luoyang", destinationNodeId: null,
    routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: "general_ai_commander", deputyGeneralIds: [],
    troops: { infantry: 5000, cavalry: 500 }, food: 3000, morale: 80, status: "stationed"
  }];
  state.generals = [{
    id: "general_ai_commander", factionId: "faction_ai", status: "assigned",
    location: { type: "army", id: "army_ai_main" }, stats: { leadership: 82, war: 78 }
  }];
  state.pendingBattles = [];
  state.pendingSieges = [];
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, WORLD_GEOGRAPHY_190
  );
  assert.equal(plan.orders[0].type, "MOVE_ARMY");
  assert.equal(plan.orders[0].armyId, "army_ai_main");
  assert.equal(plan.orders[0].destinationNodeId, "node_chenliu");
  const execution = executeTurnOrders(state, [plan.orders[0]], {
    actorFactionId: "faction_ai", worldMap: WORLD_GEOGRAPHY_190,
    movementRules: MOVEMENT_RULES_V1
  });
  assert.equal(execution.ok, true, JSON.stringify(execution));
  assert.equal(execution.state.armies[0].status, "marching");
  assert.equal(execution.state.armies[0].destinationNodeId, "node_chenliu");
});

test("AI does not order an understrength army to attack a heavily defended hostile city", () => {
  const state = makeState();
  state.cities[0] = { ...state.cities[0], id: "city_luoyang", nodeId: "node_luoyang", ownerFactionId: "faction_ai", garrison: { infantry: 0, cavalry: 0 } };
  state.cities[1] = { ...state.cities[1], id: "city_chenliu", nodeId: "node_chenliu", ownerFactionId: "faction_player", garrison: { infantry: 12000, cavalry: 2000 }, fortification: 90 };
  state.armies = [{
    id: "army_ai_weak", factionId: "faction_ai", originCityId: "city_luoyang",
    currentNodeId: "node_luoyang", destinationNodeId: null, routeNodeIds: [], routeEdgeIds: [],
    routeDistanceKm: 0, routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: "general_ai_weak", deputyGeneralIds: [],
    troops: { infantry: 500, cavalry: 0 }, food: 1000, morale: 50, status: "stationed"
  }];
  state.generals = [{ id: "general_ai_weak", factionId: "faction_ai", status: "assigned", location: { type: "army", id: "army_ai_weak" }, stats: { leadership: 40, war: 35 } }];
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, WORLD_GEOGRAPHY_190
  );
  assert.ok(plan.orders.every((order) => order.type !== "MOVE_ARMY"));
});

test("AI coordinates multiple field armies toward different viable enemy cities", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  const firstEnemy = state.cities.find((city) => city.id === "city_player");
  ownCity.id = "city_luoyang";
  ownCity.nodeId = "node_luoyang";
  ownCity.ownerFactionId = "faction_ai";
  ownCity.garrison = { infantry: 0, cavalry: 0 };
  firstEnemy.id = "city_chenliu";
  firstEnemy.nodeId = "node_chenliu";
  firstEnemy.ownerFactionId = "faction_player";
  firstEnemy.garrison = { infantry: 1000, cavalry: 0 };
  firstEnemy.fortification = 10;
  const secondEnemy = {
    ...makeCity("city_ye", "faction_player", {
      garrison: { infantry: 1000, cavalry: 0 }, fortification: 10
    }),
    nodeId: "node_ye"
  };
  state.cities.push(secondEnemy);
  state.armies = ["army_ai_west", "army_ai_east"].map((id, index) => ({
    id, factionId: "faction_ai", originCityId: "city_luoyang",
    currentNodeId: "node_luoyang", destinationNodeId: null,
    routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: "general_" + id, deputyGeneralIds: [],
    troops: { infantry: 5000 - index * 500, cavalry: 0 },
    food: 3000, morale: 80, status: "stationed"
  }));
  state.generals = state.armies.map((army) => ({
    id: army.commanderGeneralId, factionId: "faction_ai", status: "assigned",
    location: { type: "army", id: army.id }, stats: { leadership: 80, war: 75 }
  }));
  state.pendingBattles = [];
  state.pendingSieges = [];
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, WORLD_GEOGRAPHY_190
  );
  const moves = plan.orders.filter((order) => order.type === "MOVE_ARMY");
  assert.equal(moves.length, 2);
  assert.equal(new Set(moves.map((order) => order.destinationNodeId)).size, 2);
});

test("AI does not send a second army to a city already assigned as a marching destination", () => {
  const state = makeState();
  state.cities[0] = { ...state.cities[0], id: "city_luoyang", nodeId: "node_luoyang", ownerFactionId: "faction_ai", garrison: { infantry: 0, cavalry: 0 } };
  state.cities[1] = { ...state.cities[1], id: "city_chenliu", nodeId: "node_chenliu", ownerFactionId: "faction_player", garrison: { infantry: 1000, cavalry: 0 }, fortification: 10 };
  state.cities.push(makeCity("city_ye", "faction_player", { garrison: { infantry: 1000, cavalry: 0 }, fortification: 10, nodeId: "node_ye" }));
  const makeArmy = (id, status, destinationNodeId = null) => ({
    id, factionId: "faction_ai", originCityId: "city_luoyang",
    currentNodeId: "node_luoyang", destinationNodeId,
    routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: "general_" + id, deputyGeneralIds: [],
    troops: { infantry: 4000, cavalry: 0 }, food: 3000, morale: 80, status
  });
  state.armies = [makeArmy("army_marching", "marching", "node_chenliu"), makeArmy("army_ready", "stationed")];
  state.generals = state.armies.map((army) => ({
    id: army.commanderGeneralId, factionId: "faction_ai", status: "assigned",
    location: { type: "army", id: army.id }, stats: { leadership: 80, war: 75 }
  }));
  state.pendingBattles = [];
  state.pendingSieges = [];
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, WORLD_GEOGRAPHY_190
  );
  const moves = plan.orders.filter((order) => order.type === "MOVE_ARMY");
  assert.equal(moves.length, 1);
  assert.notEqual(moves[0].destinationNodeId, "node_chenliu");
});


test("AI recalls a field army to defend an owned city threatened by an enemy march", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  const enemyCity = state.cities.find((city) => city.id === "city_player");
  ownCity.nodeId = "node_own";
  ownCity.garrison = { infantry: 100, cavalry: 0 };
  enemyCity.nodeId = "node_enemy";
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      { id: "node_own", cityId: "city_ai", name: "Own City", type: "city", coordinates: { lat: 35, lon: 110 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }] },
      { id: "node_enemy", cityId: "city_player", name: "Enemy City", type: "city", coordinates: { lat: 35, lon: 111 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }] },
      { id: "node_field", name: "Field", type: "landmark", coordinates: { lat: 35.5, lon: 110.5 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }] }
    ],
    edges: [
      { id: "edge_enemy_field", from: "node_enemy", to: "node_field", distanceKm: 40, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }], bidirectional: true },
      { id: "edge_field_own", from: "node_field", to: "node_own", distanceKm: 40, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }], bidirectional: true }
    ]
  };
  state.armies = [
    { id: "army_ai_defender", factionId: "faction_ai", originCityId: "city_ai", currentNodeId: "node_field", destinationNodeId: null, routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0, routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0, commanderGeneralId: "general_ai_defender", deputyGeneralIds: [], troops: { infantry: 3000, cavalry: 0 }, food: 2000, morale: 75, status: "stationed" },
    { id: "army_player_attack", factionId: "faction_player", originCityId: "city_player", currentNodeId: "node_enemy", destinationNodeId: "node_own", routeNodeIds: ["node_enemy", "node_field", "node_own"], routeEdgeIds: ["edge_enemy_field", "edge_field_own"], routeDistanceKm: 80, routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0, commanderGeneralId: "general_player_attack", deputyGeneralIds: [], troops: { infantry: 9000, cavalry: 0 }, food: 3000, morale: 90, status: "marching" }
  ];
  state.generals = [
    { id: "general_ai_defender", factionId: "faction_ai", status: "assigned", location: { type: "army", id: "army_ai_defender" }, stats: { leadership: 80, war: 75 } },
    { id: "general_player_attack", factionId: "faction_player", status: "assigned", location: { type: "army", id: "army_player_attack" }, stats: { leadership: 80, war: 80 } }
  ];
  state.pendingBattles = [];
  state.pendingSieges = [];
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  assert.equal(plan.orders[0].type, "MOVE_ARMY");
  assert.equal(plan.orders[0].armyId, "army_ai_defender");
  assert.equal(plan.orders[0].destinationNodeId, "node_own");
  assert.match(plan.decisions[0].reason, /回防/);
});

test("AI leaves a city alone when its field army and garrison already outweigh the approaching enemy", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  ownCity.nodeId = "node_own";
  ownCity.garrison = { infantry: 12000, cavalry: 0 };
  const enemyCity = state.cities.find((city) => city.id === "city_player");
  enemyCity.nodeId = "node_enemy";
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      { id: "node_own", cityId: "city_ai", name: "Own City", type: "city", coordinates: { lat: 35, lon: 110 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }] },
      { id: "node_enemy", cityId: "city_player", name: "Enemy City", type: "city", coordinates: { lat: 35, lon: 111 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }] },
      { id: "node_field", name: "Field", type: "landmark", coordinates: { lat: 35.5, lon: 110.5 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }] }
    ],
    edges: [
      { id: "edge_enemy_field", from: "node_enemy", to: "node_field", distanceKm: 40, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }], bidirectional: true },
      { id: "edge_field_own", from: "node_field", to: "node_own", distanceKm: 40, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }], bidirectional: true }
    ]
  };
  state.armies = [
    { id: "army_ai_safe", factionId: "faction_ai", originCityId: "city_ai", currentNodeId: "node_field", destinationNodeId: null, routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0, routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0, commanderGeneralId: "general_ai_safe", deputyGeneralIds: [], troops: { infantry: 10000, cavalry: 0 }, food: 2000, morale: 80, status: "stationed" },
    { id: "army_enemy", factionId: "faction_player", originCityId: "city_player", currentNodeId: "node_enemy", destinationNodeId: "node_own", routeNodeIds: ["node_enemy", "node_field", "node_own"], routeEdgeIds: ["edge_enemy_field", "edge_field_own"], routeDistanceKm: 80, routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0, commanderGeneralId: "general_enemy", deputyGeneralIds: [], troops: { infantry: 2000, cavalry: 0 }, food: 2000, morale: 60, status: "marching" }
  ];
  state.generals = [
    { id: "general_ai_safe", factionId: "faction_ai", status: "assigned", location: { type: "army", id: "army_ai_safe" }, stats: { leadership: 80, war: 80 } },
    { id: "general_enemy", factionId: "faction_player", status: "assigned", location: { type: "army", id: "army_enemy" }, stats: { leadership: 50, war: 50 } }
  ];
  state.pendingBattles = [];
  state.pendingSieges = [];
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  assert.ok(plan.orders.every((order) => order.destinationNodeId !== "node_own"));
});


test("AI sends a defeated retreating army to the nearest friendly city before it can attack again", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  ownCity.nodeId = "node_home";
  ownCity.name = "本方城";
  ownCity.garrison = { infantry: 500, cavalry: 0 };
  const enemyCity = state.cities.find((city) => city.id === "city_player");
  enemyCity.nodeId = "node_enemy";
  enemyCity.name = "敵方城";
  enemyCity.garrison = { infantry: 0, cavalry: 0 };
  state.armies = [{
    id: "army_ai_retreat", factionId: "faction_ai", originCityId: "city_ai",
    currentNodeId: "node_field", destinationNodeId: null, routeNodeIds: [], routeEdgeIds: [],
    routeDistanceKm: 0, routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: "general_ai_retreat", deputyGeneralIds: [],
    troops: { infantry: 1800, cavalry: 0 }, food: 800, morale: 18, status: "retreating"
  }];
  state.generals = [{
    id: "general_ai_retreat", factionId: "faction_ai", status: "assigned",
    location: { type: "army", id: "army_ai_retreat" }, stats: { leadership: 65, war: 70 }
  }];
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      { id: "node_home", cityId: "city_ai", name: "本方城", type: "city", coordinates: { lat: 35, lon: 110 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }] },
      { id: "node_enemy", cityId: "city_player", name: "敵方城", type: "city", coordinates: { lat: 35, lon: 111 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }] },
      { id: "node_field", name: "戰場", type: "landmark", coordinates: { lat: 35.5, lon: 110.5 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }] }
    ],
    edges: [
      { id: "edge_field_home", from: "node_field", to: "node_home", distanceKm: 30, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }], bidirectional: true },
      { id: "edge_field_enemy", from: "node_field", to: "node_enemy", distanceKm: 5, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }], bidirectional: true }
    ]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  assert.equal(plan.orders[0].type, "MOVE_ARMY");
  assert.equal(plan.orders[0].armyId, "army_ai_retreat");
  assert.equal(plan.orders[0].destinationNodeId, "node_home");
  assert.match(plan.decisions[0].reason, /整補/);
});


test("AI preserves a larger garrison reserve at a city near a hostile city", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  city.nodeId = "node_ai";
  city.generalIds = ["general_commander", "general_deputy_1", "general_deputy_2", "general_governor"];
  city.garrison = { infantry: 5000, cavalry: 0 };
  city.food = 5000;
  state.cities.find((item) => item.id === "city_player").nodeId = "node_enemy";
  state.generals = [
    { id: "general_commander", factionId: "faction_ai", location: { type: "city", id: "city_ai" }, status: "available", stats: { leadership: 80, war: 80, politics: 30 } },
    { id: "general_deputy_1", factionId: "faction_ai", location: { type: "city", id: "city_ai" }, status: "available", stats: { leadership: 70, war: 70, politics: 40 } },
    { id: "general_deputy_2", factionId: "faction_ai", location: { type: "city", id: "city_ai" }, status: "available", stats: { leadership: 60, war: 60, politics: 35 } },
    { id: "general_governor", factionId: "faction_ai", location: { type: "city", id: "city_ai" }, status: "available", isRuler: false, stats: { leadership: 40, war: 30, politics: 95 } }
  ];
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      { id: "node_ai", cityId: "city_ai", name: "AI City", type: "city", coordinates: { lat: 35, lon: 110 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }] },
      { id: "node_enemy", cityId: "city_player", name: "Enemy City", type: "city", coordinates: { lat: 35, lon: 111 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }] }
    ],
    edges: [{ id: "edge_front", from: "node_ai", to: "node_enemy", distanceKm: 80, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }], bidirectional: true }]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  const createArmy = plan.orders.find((order) => order.type === "CREATE_ARMY");
  assert.ok(createArmy);
  assert.equal(Object.values(createArmy.troopAllocation).reduce((sum, count) => sum + count, 0), 3040);
  const result = executeTurnOrders(state, plan.orders, {
    actorFactionId: "faction_ai", worldMap, militaryRules: MILITARY_RULES_V1
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  const remaining = result.state.cities.find((item) => item.id === "city_ai").garrison;
  assert.equal(remaining.infantry + remaining.cavalry, 1960);
});

test("AI keeps a minimum reserve even when mobilizing from a rear city", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  city.nodeId = "node_ai";
  city.generalIds = ["general_commander", "general_deputy_1", "general_deputy_2", "general_governor"];
  city.garrison = { infantry: 3000, cavalry: 0 };
  city.food = 5000;
  state.generals = [
    { id: "general_commander", factionId: "faction_ai", location: { type: "city", id: "city_ai" }, status: "available", stats: { leadership: 80, war: 80, politics: 30 } },
    { id: "general_deputy_1", factionId: "faction_ai", location: { type: "city", id: "city_ai" }, status: "available", stats: { leadership: 70, war: 70, politics: 40 } },
    { id: "general_deputy_2", factionId: "faction_ai", location: { type: "city", id: "city_ai" }, status: "available", stats: { leadership: 60, war: 60, politics: 35 } },
    { id: "general_governor", factionId: "faction_ai", location: { type: "city", id: "city_ai" }, status: "available", isRuler: false, stats: { leadership: 40, war: 30, politics: 95 } }
  ];
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [{ id: "node_ai", cityId: "city_ai", name: "AI City", type: "city", coordinates: { lat: 35, lon: 110 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [{ sourceId: "test", title: "Fixture", url: "https://example.com/test" }] }],
    edges: []
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  const createArmy = plan.orders.find((order) => order.type === "CREATE_ARMY");
  assert.ok(createArmy);
  assert.equal(Object.values(createArmy.troopAllocation).reduce((sum, count) => sum + count, 0), 2440);
  const result = executeTurnOrders(state, plan.orders, {
    actorFactionId: "faction_ai", worldMap, militaryRules: MILITARY_RULES_V1
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  const remaining = result.state.cities.find((item) => item.id === "city_ai").garrison;
  assert.equal(remaining.infantry + remaining.cavalry, 560);
});


test("AI restores governance in a newly captured city by transferring and appointing a road-reachable officer", () => {
  const state = makeState();
  const target = state.cities.find((city) => city.id === "city_ai");
  target.nodeId = "node_ai_target";
  target.generalIds = [];
  const source = makeCity("city_ai_rear", "faction_ai", { nodeId: "node_ai_rear", governorGeneralId: "general_rear_governor", generalIds: ["general_rear", "general_rear_governor"], garrison: { infantry: 0, cavalry: 0 } });
  state.cities.push(source);
  state.generals = [
    { id: "general_rear", factionId: "faction_ai", location: { type: "city", id: "city_ai_rear" }, status: "available", isRuler: false, stats: { politics: 91, leadership: 60 } },
    { id: "general_rear_governor", factionId: "faction_ai", location: { type: "city", id: "city_ai_rear" }, status: "assigned", officeId: "governor", isRuler: false, stats: { politics: 70, leadership: 55 } }
  ];
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      { id: "node_ai_target", cityId: "city_ai", name: "Captured City", type: "city", coordinates: { lat: 35, lon: 110 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs },
      { id: "node_ai_rear", cityId: "city_ai_rear", name: "Rear City", type: "city", coordinates: { lat: 35.2, lon: 110.3 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs }
    ],
    edges: [{ id: "road_fixture", from: "node_ai_rear", to: "node_ai_target", distanceKm: 40, routeKind: "test road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs }]
  };
  const plan = planFactionOrders(state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1, FACTION_AI_RULES_V1, null, null, worldMap);
  assert.equal(plan.orders[0].type, "MOVE_GENERAL");
  assert.equal(plan.orders[0].generalId, "general_rear");
  assert.equal(plan.orders[1].type, "APPOINT_GOVERNOR");
  assert.equal(plan.orders[1].generalId, "general_rear");
  const execution = executeTurnOrders(state, plan.orders.slice(0, 2), { actorFactionId: "faction_ai" });
  assert.equal(execution.ok, true);
  const updatedTarget = execution.state.cities.find((city) => city.id === "city_ai");
  assert.deepEqual(updatedTarget.generalIds, ["general_rear"]);
  assert.equal(updatedTarget.governorGeneralId, "general_rear");
  assert.deepEqual(execution.state.generals[0].location, { type: "city", id: "city_ai" });
  assert.deepEqual(execution.state.cities.find((city) => city.id === "city_ai_rear").generalIds, ["general_rear_governor"]);
});

test("AI does not invent a transfer route for a governor when friendly cities are disconnected", () => {
  const state = makeState();
  const target = state.cities.find((city) => city.id === "city_ai");
  target.nodeId = "node_ai";
  const source = makeCity("city_ai_rear", "faction_ai", { nodeId: "node_rear", generalIds: ["general_rear"] });
  state.cities.push(source);
  state.generals = [{ id: "general_rear", factionId: "faction_ai", location: { type: "city", id: "city_ai_rear" }, status: "available", isRuler: false, stats: { politics: 90, leadership: 60 } }];
  const { worldMap } = makeAIMilitaryContext();
  const plan = planFactionOrders(state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1, FACTION_AI_RULES_V1, null, null, worldMap);
  assert.equal(plan.orders.some((order) => order.type === "MOVE_GENERAL" && order.toCityId === "city_ai"), false);
});


test("AI prioritizes agriculture and suspends recruitment when projected food reserves are unsafe", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  city.food = 1800;
  city.agriculture = 0;
  city.garrison = { infantry: 1000, cavalry: 0 };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1, FACTION_AI_RULES_V1
  );
  assert.equal(plan.orders[0].type, "DEVELOP_AGRICULTURE");
  assert.equal(plan.orders.some((order) => order.type === "RECRUIT_TROOPS"), false);
  assert.match(plan.decisions[0].reason, /糧食儲備不足/);
});

test("AI restores public order before recruiting in an unsettled city", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  city.publicOrder = 35;
  city.garrison = { infantry: 1000, cavalry: 0 };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1, FACTION_AI_RULES_V1
  );
  assert.equal(plan.orders[0].type, "RESTORE_PUBLIC_ORDER");
  assert.equal(plan.orders.some((order) => order.type === "RECRUIT_TROOPS"), false);
});

test("AI develops commerce when a city's quarterly treasury flow is negative", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  city.gold = 3000;
  city.commerce = 0;
  city.garrison = { infantry: 20000, cavalry: 0 };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1, FACTION_AI_RULES_V1
  );
  assert.equal(plan.orders[0].type, "DEVELOP_COMMERCE");
  assert.match(plan.decisions[0].reason, /財政支出超過收入/);
});


test("AI fortifies a road-connected frontline city before expanding its garrison", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  const enemyCity = state.cities.find((city) => city.id === "city_player");
  ownCity.nodeId = "node_ai";
  ownCity.fortification = 20;
  ownCity.gold = 5000;
  ownCity.food = 8000;
  ownCity.publicOrder = 70;
  enemyCity.nodeId = "node_enemy";
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      { id: "node_ai", cityId: "city_ai", name: "AI City", type: "city", coordinates: { lat: 35, lon: 110 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs },
      { id: "node_enemy", cityId: "city_player", name: "Enemy City", type: "city", coordinates: { lat: 35.2, lon: 110.3 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs }
    ],
    edges: [{ id: "road_front", from: "node_ai", to: "node_enemy", distanceKm: 80, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs }]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, null, null, worldMap
  );
  assert.equal(plan.orders[0].type, "UPGRADE_FORTIFICATION");
  assert.equal(plan.orders[0].cityId, "city_ai");
  assert.match(plan.decisions[0].reason, /敵對勢力道路威脅/);
  const execution = executeTurnOrders(state, [plan.orders[0]], {
    actorFactionId: "faction_ai",
    economyRules: ECONOMY_RULES_V1,
    cityDevelopmentRules: CITY_DEVELOPMENT_RULES_V1
  });
  assert.equal(execution.ok, true, JSON.stringify(execution));
  assert.equal(execution.state.cities.find((city) => city.id === "city_ai").fortification, 25);
});

test("AI does not spend on frontline fortification when the city is beyond road threat range", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  const enemyCity = state.cities.find((city) => city.id === "city_player");
  ownCity.nodeId = "node_ai";
  ownCity.fortification = 20;
  enemyCity.nodeId = "node_enemy";
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      { id: "node_ai", cityId: "city_ai", name: "AI City", type: "city", coordinates: { lat: 35, lon: 110 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs },
      { id: "node_enemy", cityId: "city_player", name: "Enemy City", type: "city", coordinates: { lat: 35.2, lon: 110.3 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs }
    ],
    edges: [{ id: "road_rear", from: "node_ai", to: "node_enemy", distanceKm: 240, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs }]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, null, null, worldMap
  );
  assert.equal(plan.orders.some((order) => order.type === "UPGRADE_FORTIFICATION"), false);
});


test("AI selects a reachable campaign target only when the army can carry enough food for the road journey", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  const farEnemy = state.cities.find((city) => city.id === "city_player");
  ownCity.nodeId = "node_ai";
  ownCity.garrison = { infantry: 0, cavalry: 0 };
  farEnemy.nodeId = "node_far_enemy";
  farEnemy.garrison = { infantry: 1000, cavalry: 0 };
  farEnemy.fortification = 10;
  const nearEnemy = makeCity("city_near_enemy", "faction_player", {
    nodeId: "node_near_enemy",
    garrison: { infantry: 1000, cavalry: 0 },
    fortification: 10
  });
  state.cities.push(nearEnemy);
  state.armies = [{
    id: "army_ai_supply", factionId: "faction_ai", originCityId: "city_ai",
    currentNodeId: "node_ai", destinationNodeId: null,
    routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: "general_ai_supply", deputyGeneralIds: [],
    troops: { infantry: 5000, cavalry: 0 }, food: 20, morale: 80, status: "stationed"
  }];
  state.generals = [{
    id: "general_ai_supply", factionId: "faction_ai", status: "assigned",
    location: { type: "army", id: "army_ai_supply" }, stats: { leadership: 80, war: 80 }
  }];
  state.pendingBattles = [];
  state.pendingSieges = [];
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const node = (id, cityId) => ({
    id, cityId, name: id, type: "city",
    coordinates: { lat: 35, lon: 110 },
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      node("node_ai", "city_ai"),
      node("node_near_enemy", "city_near_enemy"),
      node("node_far_enemy", "city_player")
    ],
    edges: [
      { id: "road_near", from: "node_ai", to: "node_near_enemy", distanceKm: 50, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs },
      { id: "road_far", from: "node_ai", to: "node_far_enemy", distanceKm: 1000, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs }
    ]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  const move = plan.orders.find((order) => order.type === "MOVE_ARMY" && order.armyId === "army_ai_supply");
  assert.ok(move, JSON.stringify(plan));
  assert.equal(move.destinationNodeId, "node_near_enemy");
  assert.match(plan.decisions.find((decision) => decision.order?.armyId === "army_ai_supply")?.reason ?? "", /道路距離/);
});

test("AI does not dispatch a field army when its food cannot cover even the nearest campaign route", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  const enemyCity = state.cities.find((city) => city.id === "city_player");
  ownCity.nodeId = "node_ai";
  ownCity.garrison = { infantry: 0, cavalry: 0 };
  enemyCity.nodeId = "node_enemy";
  enemyCity.garrison = { infantry: 1000, cavalry: 0 };
  enemyCity.fortification = 10;
  state.armies = [{
    id: "army_ai_starved", factionId: "faction_ai", originCityId: "city_ai",
    currentNodeId: "node_ai", destinationNodeId: null,
    routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: "general_ai_starved", deputyGeneralIds: [],
    troops: { infantry: 5000, cavalry: 0 }, food: 1, morale: 80, status: "stationed"
  }];
  state.generals = [{
    id: "general_ai_starved", factionId: "faction_ai", status: "assigned",
    location: { type: "army", id: "army_ai_starved" }, stats: { leadership: 80, war: 80 }
  }];
  state.pendingBattles = [];
  state.pendingSieges = [];
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      { id: "node_ai", cityId: "city_ai", name: "AI City", type: "city", coordinates: { lat: 35, lon: 110 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs },
      { id: "node_enemy", cityId: "city_player", name: "Enemy City", type: "city", coordinates: { lat: 35.2, lon: 110.3 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs }
    ],
    edges: [{ id: "road_enemy", from: "node_ai", to: "node_enemy", distanceKm: 50, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs }]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  assert.equal(plan.orders.some((order) => order.type === "MOVE_ARMY" && order.armyId === "army_ai_starved"), false);
});


test("AI mobilizes from the road-threatened frontline city before drawing troops from the rear", () => {
  const state = makeState();
  const frontline = state.cities.find((city) => city.id === "city_ai");
  frontline.nodeId = "node_front";
  frontline.governorGeneralId = "front_governor";
  frontline.generalIds = ["front_commander", "front_deputy_1", "front_deputy_2", "front_governor"];
  frontline.garrison = { infantry: 5000, cavalry: 0 };
  frontline.food = 8000;

  const rear = makeCity("city_ai_rear", "faction_ai", {
    nodeId: "node_rear",
    governorGeneralId: "rear_governor",
    generalIds: ["rear_commander", "rear_deputy_1", "rear_deputy_2", "rear_governor"],
    garrison: { infantry: 3000, cavalry: 0 },
    food: 8000
  });
  state.cities.push(rear);
  const enemy = state.cities.find((city) => city.id === "city_player");
  enemy.nodeId = "node_enemy";

  const officersFor = (prefix, cityId) => [
    { id: prefix + "_commander", factionId: "faction_ai", location: { type: "city", id: cityId }, status: "available", stats: { leadership: 80, war: 80, politics: 30 } },
    { id: prefix + "_deputy_1", factionId: "faction_ai", location: { type: "city", id: cityId }, status: "available", stats: { leadership: 70, war: 70, politics: 40 } },
    { id: prefix + "_deputy_2", factionId: "faction_ai", location: { type: "city", id: cityId }, status: "available", stats: { leadership: 60, war: 60, politics: 35 } },
    { id: prefix + "_governor", factionId: "faction_ai", location: { type: "city", id: cityId }, status: "assigned", officeId: "governor", stats: { leadership: 40, war: 30, politics: 95 } }
  ];
  state.generals = [
    ...officersFor("front", "city_ai"),
    ...officersFor("rear", "city_ai_rear")
  ];
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const node = (id, cityId) => ({
    id, cityId, name: id, type: "city",
    coordinates: { lat: 35, lon: 110 },
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      node("node_front", "city_ai"),
      node("node_rear", "city_ai_rear"),
      node("node_enemy", "city_player")
    ],
    edges: [
      { id: "front_road", from: "node_front", to: "node_enemy", distanceKm: 60, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs },
      { id: "rear_road", from: "node_rear", to: "node_enemy", distanceKm: 240, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs }
    ]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  const mobilizations = plan.orders.filter((order) => order.type === "CREATE_ARMY");
  assert.equal(mobilizations[0]?.cityId, "city_ai");
  assert.equal(mobilizations[0]?.troopAllocation.infantry, 3040);
  assert.equal(mobilizations[1]?.cityId, "city_ai_rear");
  assert.equal(mobilizations[1]?.troopAllocation.infantry, 2440);
  assert.match(plan.decisions.find((decision) => decision.order.type === "CREATE_ARMY" && decision.cityId === "city_ai")?.reason ?? "", /前線城池/);
  assert.match(plan.decisions.find((decision) => decision.order.type === "CREATE_ARMY" && decision.cityId === "city_ai_rear")?.reason ?? "", /後方城池/);
});


test("AI prioritizes a strategic main theater when the faction order budget is limited", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  ownCity.nodeId = "node_ai";
  ownCity.garrison = { infantry: 0, cavalry: 0 };
  const capital = state.cities.find((city) => city.id === "city_player");
  capital.nodeId = "node_capital";
  capital.name = "敵方首府";
  capital.garrison = { infantry: 5000, cavalry: 0 };
  capital.fortification = 30;
  state.factions.find((faction) => faction.id === "faction_player").capitalCityId = capital.id;
  const weakCity = makeCity("city_weak_enemy", "faction_player", {
    nodeId: "node_weak_enemy",
    name: "側翼弱城",
    garrison: { infantry: 1000, cavalry: 0 },
    fortification: 10
  });
  state.cities.push(weakCity);

  const army = (id, generalId) => ({
    id, factionId: "faction_ai", originCityId: "city_ai",
    currentNodeId: "node_ai", destinationNodeId: null,
    routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: generalId, deputyGeneralIds: [],
    troops: { infantry: 3000, cavalry: 0 }, food: 3000, morale: 80, status: "stationed"
  });
  state.armies = [
    army("army_main_a", "general_main_a"),
    army("army_main_b", "general_main_b"),
    army("army_main_c", "general_main_c")
  ];
  state.generals = state.armies.map((item) => ({
    id: item.commanderGeneralId, factionId: "faction_ai", status: "assigned",
    location: { type: "army", id: item.id }, stats: { leadership: 80, war: 80 }
  }));
  state.pendingBattles = [];
  state.pendingSieges = [];
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const node = (id, cityId) => ({
    id, cityId, name: id, type: "city",
    coordinates: { lat: 35, lon: 110 },
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      node("node_ai", "city_ai"),
      node("node_capital", "city_player"),
      node("node_weak_enemy", "city_weak_enemy")
    ],
    edges: [
      { id: "road_capital", from: "node_ai", to: "node_capital", distanceKm: 35, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs },
      { id: "road_weak", from: "node_ai", to: "node_weak_enemy", distanceKm: 80, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs }
    ]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  const moves = plan.orders.filter((order) => order.type === "MOVE_ARMY");
  assert.equal(moves.length, 2, JSON.stringify(plan));
  assert.deepEqual(
    moves.filter((order) => order.destinationNodeId === "node_capital").map((order) => order.armyId).sort(),
    ["army_main_a", "army_main_b"]
  );
  assert.equal(moves.filter((order) => order.destinationNodeId === "node_weak_enemy").length, 0);
  assert.ok(plan.decisions.filter((decision) => decision.order?.destinationNodeId === "node_capital")
    .every((decision) => /主攻方向/.test(decision.reason)));
});


test("AI reinforces an understrength campaign already marching toward an enemy city", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  const enemyCity = state.cities.find((city) => city.id === "city_player");
  ownCity.nodeId = "node_ai";
  ownCity.garrison = { infantry: 0, cavalry: 0 };
  enemyCity.nodeId = "node_enemy";
  enemyCity.garrison = { infantry: 5000, cavalry: 0 };
  enemyCity.fortification = 0;
  enemyCity.publicOrder = 60;
  state.armies = [
    {
      id: "army_campaign_main", factionId: "faction_ai", originCityId: "city_ai",
      currentNodeId: "node_ai", destinationNodeId: "node_enemy",
      routeNodeIds: ["node_ai", "node_enemy"], routeEdgeIds: ["road_campaign"],
      routeDistanceKm: 50, routeSegmentIndex: 0, routeSegmentProgressKm: 0,
      distanceTravelledKm: 0, commanderGeneralId: "general_campaign_main",
      deputyGeneralIds: [], troops: { infantry: 3000, cavalry: 0 },
      food: 1000, morale: 80, status: "marching"
    },
    {
      id: "army_campaign_support", factionId: "faction_ai", originCityId: "city_ai",
      currentNodeId: "node_ai", destinationNodeId: null,
      routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
      routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
      commanderGeneralId: "general_campaign_support", deputyGeneralIds: [],
      troops: { infantry: 2000, cavalry: 0 }, food: 1000, morale: 80, status: "stationed"
    }
  ];
  state.generals = state.armies.map((army) => ({
    id: army.commanderGeneralId, factionId: "faction_ai", status: "assigned",
    location: { type: "army", id: army.id }, stats: { leadership: 80, war: 80 }
  }));
  state.pendingBattles = [];
  state.pendingSieges = [];
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const node = (id, cityId) => ({
    id, cityId, name: id, type: "city",
    coordinates: { lat: 35, lon: 110 },
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [node("node_ai", "city_ai"), node("node_enemy", "city_player")],
    edges: [{
      id: "road_campaign", from: "node_ai", to: "node_enemy",
      distanceKm: 50, routeKind: "regional_road",
      evidenceType: "gameplay_connection", confidence: "low", sourceRefs
    }]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  const supportOrder = plan.orders.find((order) =>
    order.type === "MOVE_ARMY" && order.armyId === "army_campaign_support"
  );
  assert.ok(supportOrder, JSON.stringify(plan));
  assert.equal(supportOrder.destinationNodeId, "node_enemy");
  assert.match(
    plan.decisions.find((decision) => decision.order?.armyId === "army_campaign_support")?.reason ?? "",
    /側翼援軍支援/
  );
});

test("AI does not reinforce a campaign whose marching force already meets the defense threshold", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  const enemyCity = state.cities.find((city) => city.id === "city_player");
  ownCity.nodeId = "node_ai";
  ownCity.garrison = { infantry: 0, cavalry: 0 };
  enemyCity.nodeId = "node_enemy";
  enemyCity.garrison = { infantry: 3000, cavalry: 0 };
  enemyCity.fortification = 0;
  state.armies = [
    {
      id: "army_campaign_sufficient", factionId: "faction_ai", originCityId: "city_ai",
      currentNodeId: "node_ai", destinationNodeId: "node_enemy",
      routeNodeIds: ["node_ai", "node_enemy"], routeEdgeIds: ["road_campaign"],
      routeDistanceKm: 50, routeSegmentIndex: 0, routeSegmentProgressKm: 0,
      distanceTravelledKm: 0, commanderGeneralId: "general_campaign_sufficient",
      deputyGeneralIds: [], troops: { infantry: 10000, cavalry: 0 },
      food: 2000, morale: 80, status: "marching"
    },
    {
      id: "army_campaign_reserve", factionId: "faction_ai", originCityId: "city_ai",
      currentNodeId: "node_ai", destinationNodeId: null,
      routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
      routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
      commanderGeneralId: "general_campaign_reserve", deputyGeneralIds: [],
      troops: { infantry: 2000, cavalry: 0 }, food: 1000, morale: 80, status: "stationed"
    }
  ];
  state.generals = state.armies.map((army) => ({
    id: army.commanderGeneralId, factionId: "faction_ai", status: "assigned",
    location: { type: "army", id: army.id }, stats: { leadership: 80, war: 80 }
  }));
  state.pendingBattles = [];
  state.pendingSieges = [];
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const node = (id, cityId) => ({
    id, cityId, name: id, type: "city",
    coordinates: { lat: 35, lon: 110 },
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [node("node_ai", "city_ai"), node("node_enemy", "city_player")],
    edges: [{
      id: "road_campaign", from: "node_ai", to: "node_enemy",
      distanceKm: 50, routeKind: "regional_road",
      evidenceType: "gameplay_connection", confidence: "low", sourceRefs
    }]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  assert.equal(plan.orders.some((order) =>
    order.type === "MOVE_ARMY" && order.armyId === "army_campaign_reserve"
  ), false);
});


test("AI counts an active siege force before deciding whether to commit reserves", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  const enemyCity = state.cities.find((city) => city.id === "city_player");
  ownCity.nodeId = "node_ai";
  ownCity.garrison = { infantry: 0, cavalry: 0 };
  enemyCity.nodeId = "node_enemy";
  enemyCity.garrison = { infantry: 3000, cavalry: 0 };
  enemyCity.fortification = 0;
  state.armies = [
    {
      id: "army_active_siege", factionId: "faction_ai", originCityId: "city_ai",
      currentNodeId: "node_enemy", destinationNodeId: null,
      routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
      routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 50,
      commanderGeneralId: "general_active_siege", deputyGeneralIds: [],
      troops: { infantry: 10000, cavalry: 0 }, food: 2000, morale: 80, status: "besieging"
    },
    {
      id: "army_siege_reserve", factionId: "faction_ai", originCityId: "city_ai",
      currentNodeId: "node_ai", destinationNodeId: null,
      routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
      routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
      commanderGeneralId: "general_siege_reserve", deputyGeneralIds: [],
      troops: { infantry: 2000, cavalry: 0 }, food: 1000, morale: 80, status: "stationed"
    }
  ];
  state.generals = state.armies.map((army) => ({
    id: army.commanderGeneralId, factionId: "faction_ai", status: "assigned",
    location: { type: "army", id: army.id }, stats: { leadership: 80, war: 80 }
  }));
  state.pendingBattles = [];
  state.pendingSieges = [{
    id: "siege_active", cityId: "city_player",
    attackerArmyId: "army_active_siege", status: "active"
  }];
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const node = (id, cityId) => ({
    id, cityId, name: id, type: "city",
    coordinates: { lat: 35, lon: 110 },
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [node("node_ai", "city_ai"), node("node_enemy", "city_player")],
    edges: [{
      id: "road_siege", from: "node_ai", to: "node_enemy",
      distanceKm: 50, routeKind: "regional_road",
      evidenceType: "gameplay_connection", confidence: "low", sourceRefs
    }]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  assert.equal(plan.orders.some((order) =>
    order.type === "MOVE_ARMY" && order.armyId === "army_siege_reserve"
  ), false);
});


test("AI keeps one capable rear army as a strategic reserve while the frontline attacks", () => {
  const state = makeState();
  const frontCity = state.cities.find((city) => city.id === "city_ai");
  const enemyCity = state.cities.find((city) => city.id === "city_player");
  frontCity.nodeId = "node_front";
  frontCity.garrison = { infantry: 0, cavalry: 0 };
  enemyCity.nodeId = "node_enemy";
  enemyCity.garrison = { infantry: 7000, cavalry: 0 };
  enemyCity.fortification = 0;
  const rearCity = makeCity("city_rear_reserve", "faction_ai", {
    nodeId: "node_rear",
    name: "後方預備城",
    garrison: { infantry: 0, cavalry: 0 }
  });
  state.cities.push(rearCity);
  const army = (id, generalId, nodeId) => ({
    id, factionId: "faction_ai", originCityId: nodeId === "node_rear" ? "city_rear_reserve" : "city_ai",
    currentNodeId: nodeId, destinationNodeId: null,
    routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: generalId, deputyGeneralIds: [],
    troops: { infantry: 3000, cavalry: 0 }, food: 3000, morale: 80, status: "stationed"
  });
  state.armies = [
    army("army_front_a", "general_front_a", "node_front"),
    army("army_front_b", "general_front_b", "node_front"),
    army("army_rear_reserve", "general_rear_reserve", "node_rear")
  ];
  state.generals = state.armies.map((item) => ({
    id: item.commanderGeneralId, factionId: "faction_ai", status: "assigned",
    location: { type: "army", id: item.id }, stats: { leadership: 80, war: 80 }
  }));
  state.pendingBattles = [];
  state.pendingSieges = [];
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const node = (id, cityId) => ({
    id, cityId, name: id, type: "city",
    coordinates: { lat: 35, lon: 110 },
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const edge = (id, from, to, distanceKm) => ({
    id, from, to, distanceKm, routeKind: "regional_road",
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      node("node_front", "city_ai"),
      node("node_rear", "city_rear_reserve"),
      node("node_enemy", "city_player")
    ],
    edges: [
      edge("road_front_enemy", "node_front", "node_enemy", 50),
      edge("road_rear_front", "node_rear", "node_front", 150)
    ]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  const moves = plan.orders.filter((order) => order.type === "MOVE_ARMY");
  assert.deepEqual(
    moves.map((order) => order.armyId).sort(),
    ["army_front_a", "army_front_b"]
  );
  assert.equal(moves.some((order) => order.armyId === "army_rear_reserve"), false);
  assert.ok(moves.every((order) => order.destinationNodeId === "node_enemy"));
});

test("AI can still deploy its rear reserve to defend an owned city under immediate threat", () => {
  const state = makeState();
  const frontCity = state.cities.find((city) => city.id === "city_ai");
  const enemyCity = state.cities.find((city) => city.id === "city_player");
  frontCity.nodeId = "node_front";
  frontCity.garrison = { infantry: 0, cavalry: 0 };
  enemyCity.nodeId = "node_enemy";
  enemyCity.garrison = { infantry: 0, cavalry: 0 };
  const rearCity = makeCity("city_rear_reserve", "faction_ai", {
    nodeId: "node_rear",
    name: "後方預備城",
    garrison: { infantry: 0, cavalry: 0 }
  });
  const threatenedCity = makeCity("city_threatened_rear", "faction_ai", {
    nodeId: "node_threatened",
    name: "遭威脅後方城",
    garrison: { infantry: 0, cavalry: 0 }
  });
  state.cities.push(rearCity, threatenedCity);
  const army = (id, generalId, nodeId, faction = "faction_ai", destinationNodeId = null) => ({
    id, factionId: faction, originCityId: nodeId === "node_rear" ? "city_rear_reserve" : "city_ai",
    currentNodeId: nodeId, destinationNodeId,
    routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: generalId, deputyGeneralIds: [],
    troops: { infantry: 3000, cavalry: 0 }, food: 3000, morale: 80,
    status: destinationNodeId ? "marching" : "stationed"
  });
  state.armies = [
    army("army_a_reserve", "general_a_reserve", "node_rear"),
    army("army_b_rear", "general_b_rear", "node_rear"),
    army("army_c_rear", "general_c_rear", "node_rear"),
    army("army_enemy_threat", "general_enemy_threat", "node_enemy", "faction_player", "node_threatened")
  ];
  state.generals = state.armies.map((item) => ({
    id: item.commanderGeneralId, factionId: item.factionId, status: "assigned",
    location: { type: "army", id: item.id }, stats: { leadership: 80, war: 80 }
  }));
  state.pendingBattles = [];
  state.pendingSieges = [];
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const node = (id, cityId) => ({
    id, cityId, name: id, type: "city",
    coordinates: { lat: 35, lon: 110 },
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const edge = (id, from, to, distanceKm) => ({
    id, from, to, distanceKm, routeKind: "regional_road",
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      node("node_front", "city_ai"),
      node("node_rear", "city_rear_reserve"),
      node("node_threatened", "city_threatened_rear"),
      node("node_enemy", "city_player")
    ],
    edges: [
      edge("road_front_enemy", "node_front", "node_enemy", 50),
      edge("road_rear_front", "node_rear", "node_front", 150),
      edge("road_rear_threatened", "node_rear", "node_threatened", 50)
    ]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  const reserveOrder = plan.orders.find((order) =>
    order.type === "MOVE_ARMY" && order.armyId === "army_a_reserve"
  );
  assert.ok(reserveOrder, JSON.stringify(plan));
  assert.equal(reserveOrder.destinationNodeId, "node_threatened");
  assert.match(
    plan.decisions.find((decision) => decision.order?.armyId === "army_a_reserve")?.reason ?? "",
    /回防/
  );
});


test("AI combines multiple incoming enemy columns and dispatches the minimum defending group", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  const enemyCity = state.cities.find((city) => city.id === "city_player");
  ownCity.nodeId = "node_own";
  ownCity.garrison = { infantry: 100, cavalry: 0 };
  enemyCity.nodeId = "node_enemy";
  const sourceRefs = [{ sourceId: "test", title: "Synthetic fixture", url: "https://example.com/test" }];
  const node = (id, cityId = null, type = "landmark") => ({
    id, ...(cityId ? { cityId } : {}), name: id, type,
    coordinates: { lat: 35, lon: 110 },
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const edge = (id, from, to, distanceKm) => ({
    id, from, to, distanceKm, routeKind: "regional_road",
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs,
    bidirectional: true
  });
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      node("node_own", "city_ai", "city"),
      node("node_enemy", "city_player", "city"),
      node("node_field")
    ],
    edges: [
      edge("edge_enemy_field", "node_enemy", "node_field", 40),
      edge("edge_field_own", "node_field", "node_own", 40)
    ]
  };
  const army = (id, factionId, nodeId, destinationNodeId, troops, commanderId, status) => ({
    id, factionId, originCityId: factionId === "faction_ai" ? "city_ai" : "city_player",
    currentNodeId: nodeId, destinationNodeId,
    routeNodeIds: destinationNodeId ? ["node_enemy", "node_field", "node_own"] : [],
    routeEdgeIds: destinationNodeId ? ["edge_enemy_field", "edge_field_own"] : [],
    routeDistanceKm: destinationNodeId ? 80 : 0,
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: commanderId, deputyGeneralIds: [],
    troops: { infantry: troops, cavalry: 0 }, food: 5000, morale: 90, status
  });
  state.armies = [
    army("army_ai_west", "faction_ai", "node_field", null, 5000, "general_ai_west", "stationed"),
    army("army_ai_east", "faction_ai", "node_field", null, 5000, "general_ai_east", "stationed"),
    army("army_enemy_west", "faction_player", "node_enemy", "node_own", 4000, "general_enemy_west", "marching"),
    army("army_enemy_east", "faction_player", "node_enemy", "node_own", 4000, "general_enemy_east", "marching")
  ];
  state.generals = state.armies.map((item) => ({
    id: item.commanderGeneralId, factionId: item.factionId, status: "assigned",
    location: { type: "army", id: item.id }, stats: { leadership: 80, war: 80 }
  }));
  state.pendingBattles = [];
  state.pendingSieges = [];
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  const defenseOrders = plan.orders.filter((order) =>
    order.type === "MOVE_ARMY" && ["army_ai_west", "army_ai_east"].includes(order.armyId)
  );
  assert.equal(defenseOrders.length, 2, JSON.stringify(plan));
  assert.ok(defenseOrders.every((order) => order.destinationNodeId === "node_own"));
  assert.equal(
    plan.decisions.filter((decision) => /合力回防/.test(decision.reason ?? "")).length,
    2
  );
});

test("AI aggregates multiple hostile siege columns without double-counting the same army", () => {
  const state = makeState();
  const ownCity = state.cities.find((city) => city.id === "city_ai");
  ownCity.nodeId = "node_own";
  ownCity.garrison = { infantry: 100, cavalry: 0 };
  const sourceRefs = [{ sourceId: "test", title: "Synthetic fixture", url: "https://example.com/test" }];
  const node = (id, cityId = null, type = "landmark") => ({
    id, ...(cityId ? { cityId } : {}), name: id, type,
    coordinates: { lat: 35, lon: 110 },
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const edge = (id, from, to) => ({
    id, from, to, distanceKm: 40, routeKind: "regional_road",
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs,
    bidirectional: true
  });
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [node("node_own", "city_ai", "city"), node("node_enemy"), node("node_field")],
    edges: [edge("edge_enemy_field", "node_enemy", "node_field"), edge("edge_field_own", "node_field", "node_own")]
  };
  const enemy = (id, troops, commanderId) => ({
    id, factionId: "faction_player", originCityId: "city_player",
    currentNodeId: "node_enemy", destinationNodeId: null,
    routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: commanderId, deputyGeneralIds: [],
    troops: { infantry: troops, cavalry: 0 }, food: 5000, morale: 90, status: "besieging"
  });
  state.armies = [
    enemy("army_enemy_a", 4000, "general_enemy_a"),
    enemy("army_enemy_b", 4000, "general_enemy_b")
  ];
  state.generals = state.armies.map((item) => ({
    id: item.commanderGeneralId, factionId: item.factionId, status: "assigned",
    location: { type: "army", id: item.id }, stats: { leadership: 80, war: 80 }
  }));
  state.pendingBattles = [];
  state.pendingSieges = [
    { id: "siege_a", cityId: "city_ai", attackerArmyId: "army_enemy_a", status: "active" },
    { id: "siege_b", cityId: "city_ai", attackerArmyId: "army_enemy_b", status: "active" }
  ];
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  assert.equal(plan.ok, true);
  assert.equal(plan.orders.some((order) => order.type === "MOVE_ARMY"), false);
});


test("AI intercepts a hostile column at a nearby pass when its army can arrive first", () => {
  const state = makeState();
  state.cities.find((city) => city.id === "city_ai").nodeId = "node_ai";
  state.cities.find((city) => city.id === "city_player").nodeId = "node_enemy";
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const node = (id, type = "landmark", cityId = null) => ({
    id, name: id, type, ...(cityId ? { cityId } : {}),
    coordinates: { lat: 35, lon: 110 },
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const edge = (id, from, to, distanceKm) => ({
    id, from, to, distanceKm, routeKind: "major_road", bidirectional: true,
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      node("node_ai", "city", "city_ai"),
      node("node_enemy", "city", "city_player"),
      node("node_pass", "pass"),
      node("node_target")
    ],
    edges: [
      edge("road_ai_pass", "node_ai", "node_pass", 20),
      edge("road_enemy_pass", "node_enemy", "node_pass", 40),
      edge("road_pass_target", "node_pass", "node_target", 80)
    ]
  };
  const friendly = {
    id: "army_interceptor", factionId: "faction_ai", originCityId: "city_ai",
    currentNodeId: "node_ai", destinationNodeId: null,
    routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: "general_interceptor", deputyGeneralIds: [],
    troops: { infantry: 5000, cavalry: 0 }, food: 5000, morale: 90, status: "stationed"
  };
  const enemy = {
    id: "army_hostile_column", factionId: "faction_player", originCityId: "city_player",
    currentNodeId: "node_enemy", destinationNodeId: "node_target",
    routeNodeIds: ["node_enemy", "node_pass", "node_target"],
    routeEdgeIds: ["road_enemy_pass", "road_pass_target"], routeDistanceKm: 120,
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: "general_hostile", deputyGeneralIds: [],
    troops: { infantry: 3000, cavalry: 0 }, food: 5000, morale: 90, status: "marching"
  };
  state.armies = [friendly, enemy];
  state.generals = [
    { id: "general_interceptor", factionId: "faction_ai", status: "assigned",
      location: { type: "army", id: friendly.id }, stats: { leadership: 80, war: 80 } },
    { id: "general_hostile", factionId: "faction_player", status: "assigned",
      location: { type: "army", id: enemy.id }, stats: { leadership: 80, war: 80 } }
  ];
  state.pendingBattles = [];
  state.pendingSieges = [];
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  const order = plan.orders.find((item) =>
    item.type === "MOVE_ARMY" && item.armyId === friendly.id
  );
  assert.ok(order, JSON.stringify(plan));
  assert.equal(order.destinationNodeId, "node_pass");
  assert.match(
    plan.decisions.find((decision) => decision.order?.armyId === friendly.id)?.reason ?? "",
    /提前設伏截擊/
  );
});

test("AI does not send an understrength or late army to intercept a hostile pass crossing", () => {
  const state = makeState();
  state.cities.find((city) => city.id === "city_ai").nodeId = "node_ai";
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const node = (id, type = "landmark", cityId = null) => ({
    id, name: id, type, ...(cityId ? { cityId } : {}),
    coordinates: { lat: 35, lon: 110 },
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const edge = (id, from, to, distanceKm) => ({
    id, from, to, distanceKm, routeKind: "major_road", bidirectional: true,
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs
  });
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [node("node_ai", "city", "city_ai"), node("node_enemy"), node("node_pass", "pass"), node("node_target")],
    edges: [
      edge("road_ai_pass", "node_ai", "node_pass", 80),
      edge("road_enemy_pass", "node_enemy", "node_pass", 40),
      edge("road_pass_target", "node_pass", "node_target", 80)
    ]
  };
  const friendly = {
    id: "army_weak_interceptor", factionId: "faction_ai", originCityId: "city_ai",
    currentNodeId: "node_ai", destinationNodeId: null, routeNodeIds: [], routeEdgeIds: [],
    routeDistanceKm: 0, routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: "general_weak", deputyGeneralIds: [],
    troops: { infantry: 1000, cavalry: 0 }, food: 5000, morale: 80, status: "stationed"
  };
  const enemy = {
    id: "army_hostile_column", factionId: "faction_player", originCityId: "city_player",
    currentNodeId: "node_enemy", destinationNodeId: "node_target",
    routeNodeIds: ["node_enemy", "node_pass", "node_target"],
    routeEdgeIds: ["road_enemy_pass", "road_pass_target"], routeDistanceKm: 120,
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: "general_hostile", deputyGeneralIds: [],
    troops: { infantry: 3000, cavalry: 0 }, food: 5000, morale: 90, status: "marching"
  };
  state.armies = [friendly, enemy];
  state.generals = [
    { id: "general_weak", factionId: "faction_ai", status: "assigned",
      location: { type: "army", id: friendly.id }, stats: { leadership: 50, war: 50 } },
    { id: "general_hostile", factionId: "faction_player", status: "assigned",
      location: { type: "army", id: enemy.id }, stats: { leadership: 80, war: 80 } }
  ];
  state.pendingBattles = [];
  state.pendingSieges = [];
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, worldMap
  );
  assert.equal(plan.orders.some((item) =>
    item.type === "MOVE_ARMY" && item.armyId === friendly.id
  ), false);
});


test("AI assigns the best locally stationed specialist to its city development order", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  city.food = 1800;
  city.agriculture = 0;
  city.governorGeneralId = "general_governor";
  city.generalIds = ["general_governor", "general_low", "general_high"];
  state.generals = [
    { id: "general_governor", name: "太守", factionId: "faction_ai", location: { type: "city", id: city.id }, status: "assigned", stats: { politics: 50, charisma: 50, intelligence: 50 } },
    { id: "general_low", name: "低政武將", factionId: "faction_ai", location: { type: "city", id: city.id }, status: "available", stats: { politics: 45, charisma: 95, intelligence: 40 } },
    { id: "general_high", name: "高政武將", factionId: "faction_ai", location: { type: "city", id: city.id }, status: "available", stats: { politics: 92, charisma: 40, intelligence: 70 } }
  ];
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1, FACTION_AI_RULES_V1
  );
  const agriculture = plan.orders.find((order) => order.type === "DEVELOP_AGRICULTURE");
  assert.ok(agriculture);
  assert.equal(agriculture.generalId, "general_high");
  assert.match(plan.decisions.find((item) => item.order.type === "DEVELOP_AGRICULTURE").reason, /高政武將主持/);
  const execution = executeTurnOrders(state, [agriculture], {
    actorFactionId: "faction_ai", cityDevelopmentRules: CITY_DEVELOPMENT_RULES_V1
  });
  assert.equal(execution.ok, true);
  assert.equal(execution.state.cities.find((item) => item.id === city.id).agriculture, 6);
});

test("AI never assigns one officer to two city development projects in the same quarter", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  const enemy = state.cities.find((item) => item.id === "city_player");
  city.nodeId = "node_ai";
  enemy.nodeId = "node_enemy";
  city.gold = 3000;
  city.food = 8000;
  city.commerce = 0;
  city.fortification = 20;
  city.garrison = { infantry: 20000, cavalry: 0 };
  city.governorGeneralId = "general_specialist";
  city.generalIds = ["general_specialist"];
  state.generals = [{
    id: "general_specialist", name: "專才", factionId: "faction_ai",
    location: { type: "city", id: city.id }, status: "assigned", officeId: "governor",
    stats: { politics: 60, charisma: 95, intelligence: 90 }
  }];
  const sourceRefs = [{ sourceId: "fixture", title: "Synthetic test fixture", url: "https://example.com/fixture" }];
  const worldMap = {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [
      { id: "node_ai", cityId: "city_ai", name: "AI City", type: "city", coordinates: { lat: 35, lon: 110 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs },
      { id: "node_enemy", cityId: "city_player", name: "Enemy City", type: "city", coordinates: { lat: 35.2, lon: 110.3 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs }
    ],
    edges: [{ id: "road_front", from: "node_ai", to: "node_enemy", distanceKm: 80, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs }]
  };
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, null, null, worldMap
  );
  const projects = plan.orders.filter((order) =>
    ["DEVELOP_COMMERCE", "UPGRADE_FORTIFICATION"].includes(order.type)
  );
  assert.ok(projects.length >= 2);
  assert.equal(projects.filter((order) => order.generalId === "general_specialist").length, 1);
  assert.equal(projects.find((order) => order.generalId === "general_specialist").type, "UPGRADE_FORTIFICATION");
});


test("AI replaces a weak governor when a stationed officer materially improves projected governance", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  city.governorGeneralId = "governor_weak";
  city.generalIds = ["governor_weak", "governor_strong", "officer_support"];
  state.generals = [
    { id: "governor_weak", factionId: "faction_ai", location: { type: "city", id: city.id },
      status: "assigned", officeId: "governor", stats: { politics: 35, charisma: 35 } },
    { id: "governor_strong", factionId: "faction_ai", location: { type: "city", id: city.id },
      status: "available", stats: { politics: 92, charisma: 90 } },
    { id: "officer_support", factionId: "faction_ai", location: { type: "city", id: city.id },
      status: "available", stats: { politics: 70, charisma: 70 } }
  ];
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1, FACTION_AI_RULES_V1
  );
  const appointment = plan.orders.find((order) =>
    order.type === "APPOINT_GOVERNOR" && order.cityId === city.id
  );
  assert.ok(appointment);
  assert.equal(appointment.generalId, "governor_strong");
  assert.match(plan.decisions.find((item) => item.order === appointment).reason, /治理預估明顯優於現任太守/);
  const result = executeTurnOrders(state, [appointment], { actorFactionId: "faction_ai" });
  assert.equal(result.ok, true);
  assert.equal(result.state.cities.find((item) => item.id === city.id).governorGeneralId, "governor_strong");
});

test("AI does not churn governor appointments when a candidate offers no material governance improvement", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  city.governorGeneralId = "governor_current";
  city.generalIds = ["governor_current", "governor_candidate"];
  state.generals = [
    { id: "governor_current", factionId: "faction_ai", location: { type: "city", id: city.id },
      status: "assigned", officeId: "governor", stats: { politics: 75, charisma: 75 } },
    { id: "governor_candidate", factionId: "faction_ai", location: { type: "city", id: city.id },
      status: "available", stats: { politics: 76, charisma: 75 } }
  ];
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1, FACTION_AI_RULES_V1
  );
  assert.equal(plan.orders.some((order) =>
    order.type === "APPOINT_GOVERNOR" && order.cityId === city.id
  ), false);
});


test("AI economic planning includes the same governor and stationed-officer modifiers as settlement", () => {
  const state = makeState();
  const city = state.cities.find((item) => item.id === "city_ai");
  city.gold = 2430;
  city.commerce = 0;
  city.garrison = { infantry: 1000, cavalry: 0 };
  city.governorGeneralId = "governor_efficient";
  city.generalIds = ["governor_efficient", "support_officer"];
  state.generals = [
    { id: "governor_efficient", factionId: "faction_ai",
      location: { type: "city", id: city.id }, status: "assigned",
      stats: { politics: 100, charisma: 100 } },
    { id: "support_officer", factionId: "faction_ai",
      location: { type: "city", id: city.id }, status: "available",
      stats: { politics: 100, charisma: 100 } }
  ];
  const plan = planFactionOrders(
    state, "faction_ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1, FACTION_AI_RULES_V1
  );
  assert.equal(plan.ok, true);
  assert.equal(plan.orders.some((order) => order.type === "DEVELOP_COMMERCE"), false);
  assert.equal(plan.orders.some((order) => order.type === "RECRUIT_TROOPS"), true);
  const settlement = previewSettlement(
    state, ECONOMY_RULES_V1, null, null, null, CITY_DEVELOPMENT_RULES_V1
  );
  assert.equal(settlement.ok, true);
  const aiReport = settlement.aiFactionReports.find((report) => report.factionId === "faction_ai");
  assert.ok(aiReport);
  assert.equal(aiReport.decisions.some((decision) => decision.order.type === "DEVELOP_COMMERCE"), false);
});
