import test from "node:test";
import assert from "node:assert/strict";
import { createScenario190State } from "../game/scenario-190.js";
import { SCENARIO_190_ROSTER_ASSIGNMENTS, validateScenario190RosterAssignments } from "../src/data/scenario-190-rosters.js";

function makeGeneral(id, name = id) {
  return {
    id, name, stats: { leadership: 50, war: 50, intelligence: 50, politics: 50, charisma: 50 },
    portraitId: "portrait_" + id
  };
}

test("190 opening roster includes only explicitly evidenced officers in playable capitals", () => {
  const rulerIds = ["general_san11_0494", "general_san11_0431", "general_san11_0121"];
  const ids = [...rulerIds, ...SCENARIO_190_ROSTER_ASSIGNMENTS.map((entry) => entry.id)];
  const names = new Map(SCENARIO_190_ROSTER_ASSIGNMENTS.map((entry) => [entry.id, entry.sourceName]));
  const database = ids.map((id) => makeGeneral(id, names.get(id) || id));
  assert.deepEqual(validateScenario190RosterAssignments(database), { valid: true, errors: [] });
  const state = createScenario190State(database, "faction_dong_zhuo");

  const dongZhuo = state.factions.find((faction) => faction.id === "faction_dong_zhuo");
  const zhangMiao = state.factions.find((faction) => faction.id === "faction_zhang_miao");
  const hanFu = state.factions.find((faction) => faction.id === "faction_han_fu");
  assert.equal(dongZhuo.generalIds.length, 10);
  assert.equal(zhangMiao.generalIds.length, 1);
  assert.equal(hanFu.generalIds.length, 2);
  assert.equal(state.generals.length, 13);
  assert.deepEqual(
    state.cities.find((city) => city.id === "city_luoyang").generalIds,
    dongZhuo.generalIds
  );
  assert.deepEqual(
    state.cities.find((city) => city.id === "city_ye").generalIds,
    hanFu.generalIds
  );
});

test("roster setup preserves original portrait IDs and records historical evidence separately from gameplay placement", () => {
  const ids = ["general_san11_0494", "general_san11_0431", "general_san11_0121", ...SCENARIO_190_ROSTER_ASSIGNMENTS.map((entry) => entry.id)];
  const names = new Map(SCENARIO_190_ROSTER_ASSIGNMENTS.map((entry) => [entry.id, entry.sourceName]));
  const state = createScenario190State(ids.map((id) => makeGeneral(id, names.get(id) || id)), "faction_han_fu");
  const panFeng = state.generals.find((general) => general.id === "general_san11_0528");
  assert.equal(panFeng.portraitId, "portrait_general_san11_0528");
  assert.equal(panFeng.historicalAffiliation.evidence, "bio_explicit_han_fu_subordinate");
  assert.equal(panFeng.scenarioPlacement, "opening_capital_roster");
  assert.deepEqual(panFeng.location, { type: "city", id: "city_ye" });
});
