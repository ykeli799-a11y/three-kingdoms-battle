import test from "node:test";
import assert from "node:assert/strict";
import { planFactionOrders } from "../src/systems/faction-ai-system.js";
import { ECONOMY_RULES_V1 } from "../src/data/economy-rules.js";
import { CITY_DEVELOPMENT_RULES_V1 } from "../src/data/city-development-rules.js";
import { FACTION_AI_RULES_V1 } from "../src/data/faction-ai-rules.js";
import { MILITARY_RULES_V1 } from "../src/data/military-rules.js";
import { MOVEMENT_RULES_V1 } from "../src/data/movement-rules.js";

const source = { sourceId: "test", title: "Synthetic fixture", url: "https://example.com/test" };
function city(id, ownerFactionId, nodeId, troops, fortification = 0) {
  return { id, name: id, ownerFactionId, nodeId, population: 50000, publicOrder: 70,
    gold: 1000, food: 5000, agriculture: 50, commerce: 40,
    garrison: { infantry: troops, cavalry: 0 }, fortification, generalIds: [] };
}
function makeScenario(troopCounts, defenderCount = 9000, fortification = 70) {
  const nodes = [
    { id: "home", cityId: "home", name: "home", type: "city", coordinates: { lat: 35, lon: 110 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [source] },
    { id: "target", cityId: "target", name: "target", type: "city", coordinates: { lat: 35, lon: 111 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [source] }
  ];
  const worldMap = { schemaVersion: 1, coordinateSystem: "WGS84", nodes,
    edges: [{ id: "road", from: "home", to: "target", distanceKm: 80, routeKind: "regional_road", evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [source], bidirectional: true }] };
  const armies = troopCounts.map((count, index) => ({
    id: "army_" + index, factionId: "ai", originCityId: "home", currentNodeId: "home",
    destinationNodeId: null, routeNodeIds: [], routeEdgeIds: [], routeDistanceKm: 0,
    routeSegmentIndex: 0, routeSegmentProgressKm: 0, distanceTravelledKm: 0,
    commanderGeneralId: "general_" + index, deputyGeneralIds: [],
    troops: { infantry: count, cavalry: 0 }, food: 2000, morale: 80, status: "stationed"
  }));
  const generals = armies.map((army) => ({
    id: army.commanderGeneralId, factionId: "ai", status: "assigned",
    location: { type: "army", id: army.id }, stats: { leadership: 80, war: 80 }
  }));
  const state = {
    playerFactionId: "player",
    factions: [{ id: "player", name: "Player" }, { id: "ai", name: "AI" }],
    turn: { turnNumber: 1, year: 190, season: "spring", phase: "planning", pendingOrders: [] },
    cities: [city("home", "ai", "home", 0), city("target", "player", "target", defenderCount, fortification)],
    generals, armies, events: [], pendingBattles: [], pendingSieges: []
  };
  return { state, worldMap };
}
function plan(scenario) {
  return planFactionOrders(scenario.state, "ai", ECONOMY_RULES_V1, CITY_DEVELOPMENT_RULES_V1,
    FACTION_AI_RULES_V1, MILITARY_RULES_V1, MOVEMENT_RULES_V1, scenario.worldMap);
}

test("AI concentrates two capable armies when neither can safely attack alone", () => {
  const scenario = makeScenario([5000, 5000], 9000, 70);
  const moves = plan(scenario).orders.filter((order) => order.type === "MOVE_ARMY");
  assert.equal(moves.length, 2);
  assert.deepEqual(new Set(moves.map((order) => order.destinationNodeId)), new Set(["target"]));
});

test("AI does not send an isolated weak army against a fortified city", () => {
  const scenario = makeScenario([1800], 12000, 90);
  const moves = plan(scenario).orders.filter((order) => order.type === "MOVE_ARMY");
  assert.equal(moves.length, 0);
});

test("AI does not concentrate when combined force is still below the safety margin", () => {
  const scenario = makeScenario([2500, 2500], 12000, 90);
  const moves = plan(scenario).orders.filter((order) => order.type === "MOVE_ARMY");
  assert.equal(moves.length, 0);
});

test("AI prioritizes a strategically valuable city over a slightly closer low-value city", () => {
  const scenario = makeScenario([5000], 1000, 10);
  const valuable = city("target_2", "player", "target_2", 1000, 10);
  valuable.population = 100000;
  valuable.gold = 10000;
  valuable.food = 20000;
  valuable.agriculture = 90;
  valuable.commerce = 90;
  scenario.state.cities.push(valuable);
  scenario.worldMap.nodes.push({ id: "target_2", cityId: "target_2", name: "target_2", type: "city",
    coordinates: { lat: 35, lon: 112 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [source] });
  scenario.worldMap.edges.push({ id: "road_2", from: "home", to: "target_2", distanceKm: 100, routeKind: "regional_road",
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [source], bidirectional: true });
  const moves = plan(scenario).orders.filter((order) => order.type === "MOVE_ARMY");
  assert.equal(moves.length, 1);
  assert.equal(moves[0].destinationNodeId, "target_2");
});

test("AI keeps separate fronts when each army can independently take a weak city", () => {
  const scenario = makeScenario([5000, 4500], 1000, 10);
  const second = city("target_2", "player", "target_2", 1000, 10);
  scenario.state.cities.push(second);
  scenario.worldMap.nodes.push({ id: "target_2", cityId: "target_2", name: "target_2", type: "city",
    coordinates: { lat: 35, lon: 112 }, evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [source] });
  scenario.worldMap.edges.push({ id: "road_2", from: "home", to: "target_2", distanceKm: 120, routeKind: "regional_road",
    evidenceType: "gameplay_connection", confidence: "low", sourceRefs: [source], bidirectional: true });
  const moves = plan(scenario).orders.filter((order) => order.type === "MOVE_ARMY");
  assert.equal(moves.length, 2);
  assert.equal(new Set(moves.map((order) => order.destinationNodeId)).size, 2);
});
