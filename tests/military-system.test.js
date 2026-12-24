import test from "node:test";
import assert from "node:assert/strict";
import {
  createArmy,
  resolveArmyCommander,
  validateMilitaryRules
} from "../src/systems/military-system.js";
import { MILITARY_RULES_V1 } from "../src/data/military-rules.js";

function sourceRefs() {
  return [{ sourceId: "test_source", title: "Synthetic test fixture", url: "https://example.com/test-fixture" }];
}

function makeWorldMap() {
  return {
    schemaVersion: 1, coordinateSystem: "WGS84",
    nodes: [{
      id: "node_city_a", cityId: "city_a", name: "City A", type: "city",
      coordinates: { lat: 35, lon: 110 },
      evidenceType: "gameplay_connection", confidence: "low", sourceRefs: sourceRefs()
    }],
    edges: []
  };
}

function makeCity(overrides = {}) {
  return {
    id: "city_a", name: "City A", ownerFactionId: "faction_a",
    governorGeneralId: "general_governor",
    generalIds: ["general_main", "general_deputy_1", "general_deputy_2", "general_governor"],
    garrison: { infantry: 10000, cavalry: 3000 },
    food: 5000,
    ...overrides
  };
}

function makeGeneral(id, overrides = {}) {
  return {
    id, name: id, factionId: "faction_a",
    stats: { leadership: 70, war: 60, intelligence: 50, politics: 50, charisma: 50 },
    loyalty: 90, officeId: null,
    location: { type: "city", id: "city_a" },
    status: "available", traits: [],
    ...overrides
  };
}

function makeGenerals() {
  return [
    makeGeneral("general_main", { stats: { leadership: 80, war: 75, intelligence: 60, politics: 50, charisma: 60 }, officeId: "office_general" }),
    makeGeneral("general_deputy_1", { stats: { leadership: 60, war: 70, intelligence: 55, politics: 45, charisma: 50 } }),
    makeGeneral("general_deputy_2", { stats: { leadership: 55, war: 65, intelligence: 60, politics: 50, charisma: 45 } }),
    makeGeneral("general_governor")
  ];
}

function makeRules() {
  return {
    ...MILITARY_RULES_V1,
    officeTroopLimitBonus: { office_general: 1500 }
  };
}

function createTestArmy(overrides = {}) {
  const result = createArmy({
    armyId: "army_1",
    city: makeCity(),
    generals: makeGenerals(),
    commanderGeneralId: "general_main",
    deputyGeneralIds: ["general_deputy_1", "general_deputy_2"],
    troopAllocation: { infantry: 5000, cavalry: 1000 },
    foodToLoad: 900,
    worldMap: makeWorldMap()
  }, makeRules());
  if (!result.ok) throw new Error(result.details.join("; "));
  return { ...result.army, ...overrides };
}

test("military rules validate leadership and office bonuses", () => {
  assert.equal(validateMilitaryRules(makeRules()).valid, true);
  assert.equal(validateMilitaryRules({ ...makeRules(), troopsPerLeadershipPoint: 0 }).valid, false);
});

test("creates one commander and up to two deputies from the same city and faction", () => {
  const city = makeCity();
  const generals = makeGenerals();
  const result = createArmy({
    armyId: "army_1", city, generals,
    commanderGeneralId: "general_main",
    deputyGeneralIds: ["general_deputy_1", "general_deputy_2"],
    troopAllocation: { infantry: 5000, cavalry: 1000 },
    foodToLoad: 900,
    worldMap: makeWorldMap()
  }, makeRules());

  assert.equal(result.ok, true);
  assert.equal(result.army.commanderGeneralId, "general_main");
  assert.deepEqual(result.army.deputyGeneralIds, ["general_deputy_1", "general_deputy_2"]);
  assert.equal(result.army.currentNodeId, "node_city_a");
  assert.equal(result.army.food, 900);
  assert.equal(result.commandLimit, 9500);
  assert.equal(result.troopCount, 6000);
  assert.equal(result.city.garrison.infantry, 5000);
  assert.equal(result.city.garrison.cavalry, 2000);
  assert.equal(result.city.food, 4100);
  assert.deepEqual(result.city.generalIds, ["general_governor"]);
  assert.deepEqual(result.generals.find((general) => general.id === "general_main").location, { type: "army", id: "army_1" });
  assert.equal(result.generals.find((general) => general.id === "general_main").status, "assigned");
  assert.deepEqual(city.garrison, { infantry: 10000, cavalry: 3000 });
  assert.equal(city.food, 5000);
  assert.deepEqual(generals[0].location, { type: "city", id: "city_a" });
});

test("rejects more than two deputies and duplicate general assignments", () => {
  const input = {
    armyId: "army_1", city: makeCity(), generals: makeGenerals(),
    commanderGeneralId: "general_main",
    deputyGeneralIds: ["general_deputy_1", "general_deputy_2", "general_governor"],
    troopAllocation: { infantry: 1000 }, foodToLoad: 100, worldMap: makeWorldMap()
  };
  const tooMany = createArmy(input, makeRules());
  assert.equal(tooMany.ok, false);
  assert.ok(tooMany.details.some((message) => message.includes("no more than two")));

  const duplicate = createArmy({ ...input, deputyGeneralIds: ["general_main"] }, makeRules());
  assert.equal(duplicate.ok, false);
  assert.ok(duplicate.details.some((message) => message.includes("unique")));
});

test("rejects governor, other-faction or unavailable generals", () => {
  const city = makeCity();
  const generals = makeGenerals();
  const governor = createArmy({
    armyId: "army_1", city, generals, commanderGeneralId: "general_governor",
    deputyGeneralIds: [], troopAllocation: { infantry: 1000 }, foodToLoad: 100, worldMap: makeWorldMap()
  }, makeRules());
  assert.equal(governor.ok, false);
  assert.ok(governor.details.some((message) => message.includes("governor")));

  const wrongFaction = makeGenerals();
  wrongFaction[1].factionId = "faction_b";
  const factionResult = createArmy({
    armyId: "army_1", city, generals: wrongFaction, commanderGeneralId: "general_main",
    deputyGeneralIds: ["general_deputy_1"], troopAllocation: { infantry: 1000 },
    foodToLoad: 100, worldMap: makeWorldMap()
  }, makeRules());
  assert.equal(factionResult.ok, false);
  assert.ok(factionResult.details.some((message) => message.includes("faction")));
});

test("enforces leadership plus office troop limit and available garrison", () => {
  const base = {
    armyId: "army_1", city: makeCity(), generals: makeGenerals(),
    commanderGeneralId: "general_main", deputyGeneralIds: [],
    troopAllocation: { infantry: 10000 }, foodToLoad: 100, worldMap: makeWorldMap()
  };
  const overLimit = createArmy(base, makeRules());
  assert.equal(overLimit.ok, false);
  assert.ok(overLimit.details.some((message) => message.includes("command limit")));

  const noGarrison = createArmy({
    ...base, troopAllocation: { infantry: 10001 }
  }, makeRules());
  assert.equal(noGarrison.ok, false);
  assert.ok(noGarrison.details.some((message) => message.includes("Insufficient infantry")));
});

test("rejects insufficient food and missing geographic city node", () => {
  const base = {
    armyId: "army_1", city: makeCity({ food: 50 }), generals: makeGenerals(),
    commanderGeneralId: "general_main", deputyGeneralIds: [],
    troopAllocation: { infantry: 1000 }, foodToLoad: 100, worldMap: makeWorldMap()
  };
  const noFood = createArmy(base, makeRules());
  assert.equal(noFood.ok, false);
  assert.ok(noFood.details.some((message) => message.includes("Insufficient city food")));

  const noNode = createArmy({
    ...base, city: makeCity({ food: 5000 }),
    worldMap: { ...makeWorldMap(), nodes: [] }
  }, makeRules());
  assert.equal(noNode.ok, false);
  assert.ok(noNode.details.some((message) => message.includes("No world-map city node")));
});

test("promotes the first battle-ready deputy in roster order", () => {
  const army = createTestArmy();
  const generals = makeGenerals().map((general) => ({
    ...general,
    location: { type: "army", id: "army_1" },
    status: "assigned"
  }));
  const result = resolveArmyCommander(army, generals, ["general_main"]);
  assert.equal(result.ok, true);
  assert.equal(result.changed, true);
  assert.equal(result.successorGeneralId, "general_deputy_1");
  assert.equal(result.army.commanderGeneralId, "general_deputy_1");
  assert.deepEqual(result.army.deputyGeneralIds, ["general_deputy_2"]);
});

test("skips incapacitated first deputy and promotes the next available deputy", () => {
  const army = createTestArmy();
  const generals = makeGenerals().map((general) => ({
    ...general,
    location: { type: "army", id: "army_1" },
    status: general.id === "general_deputy_1" ? "wounded" : "assigned"
  }));
  const result = resolveArmyCommander(army, generals, ["general_main"]);
  assert.equal(result.successorGeneralId, "general_deputy_2");
  assert.deepEqual(result.army.deputyGeneralIds, ["general_deputy_1"]);
});

test("marks army leaderless when commander and all deputies are incapacitated", () => {
  const army = createTestArmy();
  const generals = makeGenerals().map((general) => ({
    ...general,
    location: { type: "army", id: "army_1" },
    status: "assigned"
  }));
  const result = resolveArmyCommander(army, generals, [
    "general_main", "general_deputy_1", "general_deputy_2"
  ]);
  assert.equal(result.ok, true);
  assert.equal(result.army.commanderGeneralId, null);
  assert.equal(result.army.commandStatus, "leaderless");
  assert.equal(result.army.status, "stationed");
});

test("does not replace a commander who can still fight", () => {
  const army = createTestArmy();
  const generals = makeGenerals().map((general) => ({
    ...general,
    location: { type: "army", id: "army_1" },
    status: "assigned"
  }));
  const result = resolveArmyCommander(army, generals, []);
  assert.equal(result.changed, false);
  assert.equal(result.army.commanderGeneralId, "general_main");
});
