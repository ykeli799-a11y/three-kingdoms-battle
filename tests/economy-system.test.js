import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateCityEconomy,
  calculateCityGovernance,
  calculateRecruitment,
  settleCityEconomy,
} from "../src/systems/economy-system.js";
import { ECONOMY_RULES_V1 } from "../src/data/economy-rules.js";

function makeCity(overrides = {}) {
  return {
    id: "city_test",
    population: 100000,
    publicOrder: 80,
    gold: 1000,
    food: 500,
    agriculture: 50,
    commerce: 40,
    garrison: { infantry: 3000, cavalry: 1000 },
    ...overrides
  };
}

test("calculates tax, commerce, agriculture, population and garrison economy", () => {
  const result = calculateCityEconomy(makeCity(), ECONOMY_RULES_V1);
  assert.equal(result.ok, true);
  assert.deepEqual(result.breakdown, {
    taxIncome: 100,
    commerceIncome: 400,
    goldIncome: 500,
    garrisonGoldUpkeep: 20,
    cityGoldMaintenance: 0,
    goldExpense: 20,
    agricultureFoodProduction: 1000,
    populationFoodConsumption: 200,
    garrisonFoodConsumption: 80,
    foodConsumption: 280
  });
  assert.deepEqual(result.delta, { gold: 480, food: 720 });
  assert.deepEqual(result.projected, { gold: 1480, food: 1220, population: 100120, publicOrder: 80 });
});

test("governor politics and stationed officers affect income and quarterly public order", () => {
  const city = makeCity({
    ownerFactionId: "faction_a",
    governorGeneralId: "governor",
    generalIds: ["governor", "officer_1", "officer_2"]
  });
  const generals = [
    { id: "governor", factionId: "faction_a", location: { type: "city", id: city.id },
      stats: { politics: 90, charisma: 90 } },
    { id: "officer_1", factionId: "faction_a", location: { type: "city", id: city.id },
      stats: { politics: 90, charisma: 90 } },
    { id: "officer_2", factionId: "faction_a", location: { type: "city", id: city.id },
      stats: { politics: 90, charisma: 90 } }
  ];
  const projection = calculateCityEconomy(city, ECONOMY_RULES_V1, generals);
  assert.equal(projection.ok, true);
  assert.equal(projection.governance.governed, true);
  assert.equal(projection.governance.supportOfficerCount, 2);
  assert.equal(projection.governance.incomeModifier, 1.116);
  assert.equal(projection.governance.publicOrderDelta, 2);
  const settled = settleCityEconomy(city, ECONOMY_RULES_V1, generals);
  assert.equal(settled.city.publicOrder, 82);
  assert.equal(city.publicOrder, 80);
});

test("an owned city without a governor loses income efficiency and public order", () => {
  const city = makeCity({ ownerFactionId: "faction_a", generalIds: [] });
  const projection = calculateCityEconomy(city, ECONOMY_RULES_V1, []);
  assert.equal(projection.governance.governed, false);
  assert.equal(projection.governance.incomeModifier, 0.9);
  assert.equal(projection.governance.publicOrderDelta, -1);
  const settled = settleCityEconomy(city, ECONOMY_RULES_V1, []);
  assert.equal(settled.city.publicOrder, 79);
});

test("economy calculation does not mutate the source city", () => {
  const city = makeCity();
  const before = structuredClone(city);
  calculateCityEconomy(city, ECONOMY_RULES_V1);
  assert.deepEqual(city, before);
});

test("food surplus and stable public order support capped quarterly population growth", () => {
  const city = makeCity({ population: 100000, food: 1000, agriculture: 50, publicOrder: 80 });
  const result = settleCityEconomy(city, ECONOMY_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.calculation.effects.populationGrowth, 120);
  assert.equal(result.calculation.effects.populationLoss, 0);
  assert.equal(result.city.population, 100120);
  assert.equal(city.population, 100000);
});

test("food shortage reduces public order and population instead of allowing endless growth", () => {
  const city = makeCity({
    population: 100000, publicOrder: 80, food: 0,
    agriculture: 0, garrison: { infantry: 4000 }
  });
  const result = settleCityEconomy(city, ECONOMY_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.calculation.effects.populationGrowth, 0);
  assert.equal(result.calculation.effects.populationLoss, 2000);
  assert.equal(result.city.population, 98000);
  assert.equal(result.city.publicOrder, 70);
  assert.ok(result.warnings.includes("POPULATION_DECLINE"));
  assert.ok(result.warnings.includes("PUBLIC_ORDER_DECLINE"));
});

test("stored food absorbs a seasonal deficit before hardship affects people", () => {
  const city = makeCity({
    population: 100000, publicOrder: 80, food: 500,
    agriculture: 0, garrison: { infantry: 4000 }
  });
  const result = settleCityEconomy(city, ECONOMY_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.city.food, 220);
  assert.equal(result.calculation.effects.populationLoss, 0);
  assert.equal(result.calculation.effects.foodShortagePublicOrderLoss, 0);
  assert.equal(result.city.publicOrder, 80);
});

test("low public order prevents population growth even when food is abundant", () => {
  const city = makeCity({ population: 100000, publicOrder: 40, food: 5000 });
  const result = settleCityEconomy(city, ECONOMY_RULES_V1);
  assert.equal(result.calculation.effects.populationGrowth, 0);
  assert.equal(result.city.population, 100000);
});

test("settlement clamps resources at zero and reports shortages", () => {
  const city = makeCity({ population: 0, gold: 0, food: 0, agriculture: 0, commerce: 0 });
  const result = settleCityEconomy(city, ECONOMY_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.city.gold, 0);
  assert.equal(result.city.food, 0);
  assert.ok(result.calculation.shortage.gold > 0);
  assert.ok(result.calculation.shortage.food > 0);
  assert.ok(result.warnings.includes("GOLD_SHORTAGE"));
  assert.ok(result.warnings.includes("FOOD_SHORTAGE"));
});

test("recruitment deducts population, gold and food and reduces public order", () => {
  const city = makeCity({ gold: 5000, food: 5000 });
  const result = calculateRecruitment(city, "infantry", 1000, ECONOMY_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.troopsAdded, 1000);
  assert.deepEqual(result.costs, { population: 1000, gold: 1000, food: 1000 });
  assert.equal(result.city.population, 99000);
  assert.equal(result.city.gold, 4000);
  assert.equal(result.city.food, 4000);
  assert.equal(result.city.publicOrder, 78.5);
  assert.equal(result.city.garrison.infantry, 4000);
  assert.equal(city.population, 100000);
});

test("recruitment enforces the population percentage and per-turn cap", () => {
  const result = calculateRecruitment(makeCity(), "infantry", 2500, ECONOMY_RULES_V1);
  assert.equal(result.ok, false);
  assert.equal(result.error, "RECRUITMENT_LIMIT_EXCEEDED");
  assert.equal(result.recruitmentLimit, 2000);
});

test("recruitment is all-or-nothing when resources are insufficient", () => {
  const city = makeCity({ gold: 10, food: 5000 });
  const result = calculateRecruitment(city, "infantry", 100, ECONOMY_RULES_V1);
  assert.equal(result.ok, false);
  assert.equal(result.error, "INSUFFICIENT_GOLD");
  assert.equal(city.population, 100000);
  assert.equal(city.gold, 10);
});

test("rejects invalid city and rules data", () => {
  const badCity = makeCity({ population: -1 });
  const badResult = calculateCityEconomy(badCity, ECONOMY_RULES_V1);
  assert.equal(badResult.ok, false);
  assert.equal(badResult.error, "INVALID_ECONOMY_INPUT");

  const badRules = { ...ECONOMY_RULES_V1, tax: { populationUnit: 0, goldPerUnit: -1 } };
  const badRulesResult = calculateCityEconomy(makeCity(), badRules);
  assert.equal(badRulesResult.ok, false);
  assert.equal(badRulesResult.error, "INVALID_ECONOMY_INPUT");
});


test("governor appointment comparison is a read-only projection for the selected stationed officer", () => {
  const city = makeCity({
    id: "city_compare",
    ownerFactionId: "faction_a",
    governorGeneralId: "current_governor",
    generalIds: ["current_governor", "candidate", "support"]
  });
  const generals = [
    { id: "current_governor", factionId: "faction_a", location: { type: "city", id: city.id },
      stats: { politics: 40, charisma: 40 } },
    { id: "candidate", factionId: "faction_a", location: { type: "city", id: city.id },
      stats: { politics: 90, charisma: 90 } },
    { id: "support", factionId: "faction_a", location: { type: "city", id: city.id },
      stats: { politics: 70, charisma: 70 } }
  ];
  const before = structuredClone(city);
  const current = calculateCityGovernance(city, generals);
  const candidate = calculateCityGovernance({ ...city, governorGeneralId: "candidate" }, generals);
  assert.equal(current.governorId, "current_governor");
  assert.equal(candidate.governorId, "candidate");
  assert.ok(candidate.incomeModifier > current.incomeModifier);
  assert.ok(candidate.publicOrderDelta >= current.publicOrderDelta);
  assert.equal(candidate.supportOfficerCount, 2);
  assert.deepEqual(city, before);
});
