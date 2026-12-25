import test from "node:test";
import assert from "node:assert/strict";
import { applyCityDevelopment, validateCityDevelopmentRules } from "../src/systems/city-development-system.js";
import { CITY_DEVELOPMENT_RULES_V1 } from "../src/data/city-development-rules.js";
import { executeTurnOrders } from "../src/systems/command-system.js";

function makeCity(overrides = {}) {
  return { id: "city_test", gold: 5000, agriculture: 40, commerce: 30, publicOrder: 70, fortification: 20, ...overrides };
}

test("development rules validate and all four city orders update their intended values", () => {
  assert.equal(validateCityDevelopmentRules(CITY_DEVELOPMENT_RULES_V1).valid, true);
  const cases = [
    ["DEVELOP_AGRICULTURE", "agriculture", 45, 500],
    ["DEVELOP_COMMERCE", "commerce", 35, 600],
    ["RESTORE_PUBLIC_ORDER", "publicOrder", 80, 300],
    ["UPGRADE_FORTIFICATION", "fortification", 25, 700]
  ];
  for (const [type, field, expected, cost] of cases) {
    const result = applyCityDevelopment(makeCity(), { type, levels: 1 }, CITY_DEVELOPMENT_RULES_V1);
    assert.equal(result.ok, true, type);
    assert.equal(result.city[field], expected, type);
    assert.equal(result.city.gold, 5000 - cost, type);
    assert.equal(result.result.goldCost, cost, type);
  }
});

test("a capable governor reduces development cost while an ungoverned owned city pays a surcharge", () => {
  const capable = applyCityDevelopment(makeCity(), { type: "DEVELOP_AGRICULTURE", levels: 1 },
    CITY_DEVELOPMENT_RULES_V1, 0.92);
  assert.equal(capable.ok, true);
  assert.equal(capable.result.goldCost, 460);
  assert.equal(capable.result.governanceCostModifier, 0.92);
  const ungoverned = applyCityDevelopment(makeCity(), { type: "DEVELOP_AGRICULTURE", levels: 1 },
    CITY_DEVELOPMENT_RULES_V1, 1.1);
  assert.equal(ungoverned.ok, true);
  assert.equal(ungoverned.result.goldCost, 550);
});

test("development is atomic and does not mutate the source city", () => {
  const city = makeCity();
  const before = structuredClone(city);
  const result = applyCityDevelopment(city, { type: "DEVELOP_AGRICULTURE", levels: 2 }, CITY_DEVELOPMENT_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.city.agriculture, 50);
  assert.deepEqual(city, before);
});

test("rejects insufficient gold, cap overflow, invalid levels and unknown orders", () => {
  assert.equal(
    applyCityDevelopment(makeCity({ gold: 100 }), { type: "DEVELOP_COMMERCE", levels: 1 }, CITY_DEVELOPMENT_RULES_V1).error,
    "INSUFFICIENT_GOLD"
  );
  assert.equal(
    applyCityDevelopment(makeCity({ agriculture: 95 }), { type: "DEVELOP_AGRICULTURE", levels: 2 }, CITY_DEVELOPMENT_RULES_V1).error,
    "DEVELOPMENT_CAP_REACHED"
  );
  assert.equal(
    applyCityDevelopment(makeCity(), { type: "DEVELOP_AGRICULTURE", levels: 0 }, CITY_DEVELOPMENT_RULES_V1).error,
    "INVALID_DEVELOPMENT_LEVELS"
  );
  assert.equal(
    applyCityDevelopment(makeCity(), { type: "UNKNOWN", levels: 1 }, CITY_DEVELOPMENT_RULES_V1).error,
    "UNSUPPORTED_DEVELOPMENT"
  );
});

test("command executor derives construction cost from the stationed governor", () => {
  const city = makeCity({ ownerFactionId: "faction_a", governorGeneralId: "governor" });
  const state = {
    playerFactionId: "faction_a",
    cities: [city],
    generals: [{
      id: "governor", factionId: "faction_a", location: { type: "city", id: city.id },
      stats: { politics: 90 }
    }]
  };
  const result = executeTurnOrders(state, [
    { type: "DEVELOP_AGRICULTURE", cityId: "city_test", levels: 1 }
  ], { cityDevelopmentRules: CITY_DEVELOPMENT_RULES_V1 });
  assert.equal(result.ok, true);
  assert.equal(result.results[0].goldCost, 460);
  assert.equal(result.state.cities[0].gold, 4540);
});

test("command executor applies development orders and rolls back the whole batch on failure", () => {
  const state = { cities: [makeCity()] };
  const context = { cityDevelopmentRules: CITY_DEVELOPMENT_RULES_V1 };
  const result = executeTurnOrders(state, [
    { type: "DEVELOP_AGRICULTURE", cityId: "city_test", levels: 1 },
    { type: "RESTORE_PUBLIC_ORDER", cityId: "city_test", levels: 1 }
  ], context);
  assert.equal(result.ok, true);
  assert.equal(result.state.cities[0].agriculture, 45);
  assert.equal(result.state.cities[0].publicOrder, 80);
  assert.equal(result.state.cities[0].gold, 4200);
  assert.equal(state.cities[0].agriculture, 40);

  const lowState = { cities: [makeCity({ gold: 2000 })] };
  const failed = executeTurnOrders(lowState, [
    { type: "DEVELOP_AGRICULTURE", cityId: "city_test", levels: 1 },
    { type: "DEVELOP_COMMERCE", cityId: "city_test", levels: 3 }
  ], context);
  assert.equal(failed.ok, false);
  assert.equal(failed.error, "INSUFFICIENT_GOLD");
  assert.equal(lowState.cities[0].agriculture, 40);
  assert.equal(lowState.cities[0].gold, 2000);
});

test("a stationed specialist improves the matching city development result", () => {
  const city = makeCity({
    ownerFactionId: "faction_a",
    generalIds: ["farmer"],
  });
  const officer = {
    id: "farmer",
    factionId: "faction_a",
    location: { type: "city", id: city.id },
    status: "available",
    stats: { politics: 90, charisma: 40, intelligence: 30 }
  };
  const result = executeTurnOrders(
    { playerFactionId: "faction_a", cities: [city], generals: [officer] },
    [{ type: "DEVELOP_AGRICULTURE", cityId: city.id, levels: 1, generalId: officer.id }],
    { cityDevelopmentRules: CITY_DEVELOPMENT_RULES_V1 }
  );
  assert.equal(result.ok, true);
  assert.equal(result.state.cities[0].agriculture, 46);
  assert.equal(result.results[0].officerId, "farmer");
  assert.equal(result.results[0].officerStat, "politics");
  assert.equal(result.results[0].officerSkill, 90);
  assert.equal(result.results[0].officerGainModifier, 1.2);
});

test("one officer cannot lead multiple development projects in the same quarter", () => {
  const city = makeCity({ ownerFactionId: "faction_a", generalIds: ["officer"] });
  const officer = {
    id: "officer", factionId: "faction_a",
    location: { type: "city", id: city.id }, status: "available",
    stats: { politics: 70, charisma: 70, intelligence: 70 }
  };
  const result = executeTurnOrders(
    { playerFactionId: "faction_a", cities: [city], generals: [officer] },
    [
      { type: "DEVELOP_AGRICULTURE", cityId: city.id, levels: 1, generalId: officer.id },
      { type: "DEVELOP_COMMERCE", cityId: city.id, levels: 1, generalId: officer.id }
    ],
    { cityDevelopmentRules: CITY_DEVELOPMENT_RULES_V1 }
  );
  assert.equal(result.ok, false);
  assert.equal(result.error, "DEVELOPMENT_OFFICER_ALREADY_USED");
});

test("a development officer must belong to the controlled city roster", () => {
  const city = makeCity({ ownerFactionId: "faction_a", generalIds: [] });
  const officer = {
    id: "away", factionId: "faction_a",
    location: { type: "city", id: "city_elsewhere" }, status: "available",
    stats: { politics: 90, charisma: 90, intelligence: 90 }
  };
  const result = executeTurnOrders(
    { playerFactionId: "faction_a", cities: [city], generals: [officer] },
    [{ type: "DEVELOP_AGRICULTURE", cityId: city.id, levels: 1, generalId: officer.id }],
    { cityDevelopmentRules: CITY_DEVELOPMENT_RULES_V1 }
  );
  assert.equal(result.ok, false);
  assert.equal(result.error, "DEVELOPMENT_OFFICER_NOT_STATIONED");
});


test("commerce, public-order and fortification projects use their matching officer specialties", () => {
  const cases = [
    ["DEVELOP_COMMERCE", "charisma", "commerce", 36],
    ["RESTORE_PUBLIC_ORDER", "charisma", "publicOrder", 82],
    ["UPGRADE_FORTIFICATION", "intelligence", "fortification", 26]
  ];
  for (const [type, specialty, field, expected] of cases) {
    const officer = { id: "specialist", stats: { politics: 0, charisma: 0, intelligence: 0 } };
    officer.stats[specialty] = 100;
    const result = applyCityDevelopment(
      makeCity(), { type, levels: 1 }, CITY_DEVELOPMENT_RULES_V1, 1, officer
    );
    assert.equal(result.ok, true, type);
    assert.equal(result.city[field], expected, type);
    assert.equal(result.result.officerStat, specialty, type);
    assert.equal(result.result.officerGainModifier, 1.25, type);
  }
});
