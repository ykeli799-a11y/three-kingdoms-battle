import test from "node:test";
import assert from "node:assert/strict";
import {
  createBattleEncounter,
  resolveBattleEncounter,
  applyBattleResultToArmies
} from "../src/systems/battle-integration-system.js";
import { BATTLE_INTEGRATION_RULES_V1 } from "../src/data/battle-integration-rules.js";

function army(id, factionId, overrides = {}) {
  return {
    id, factionId, currentNodeId: "node_hulao",
    commanderGeneralId: id + "_leader", deputyGeneralIds: [id + "_deputy"],
    troops: { infantry: 6000, cavalry: 1000 }, food: 1200, morale: 80,
    status: "arrived", ...overrides
  };
}
function generals() {
  return [
    { id: "army_a_leader", stats: { leadership: 82, war: 78 }, status: "assigned", location: { type: "army", id: "army_a" } },
    { id: "army_a_deputy", stats: { leadership: 60, war: 65 }, status: "assigned", location: { type: "army", id: "army_a" } },
    { id: "army_b_leader", stats: { leadership: 55, war: 52 }, status: "assigned", location: { type: "army", id: "army_b" } },
    { id: "army_b_deputy", stats: { leadership: 58, war: 62 }, status: "assigned", location: { type: "army", id: "army_b" } }
  ];
}

test("encounter requires hostile armies at the same strategic node", () => {
  const valid = createBattleEncounter({
    battleId: "battle_1", locationNodeId: "node_hulao",
    attackerArmy: army("army_a", "faction_a"),
    defenderArmy: army("army_b", "faction_b")
  }, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(valid.ok, true);
  const invalid = createBattleEncounter({
    battleId: "battle_2", locationNodeId: "node_hulao",
    attackerArmy: army("army_a", "faction_a"),
    defenderArmy: army("army_b", "faction_a")
  }, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(invalid.ok, false);
});

test("same encounter resolves deterministically and returns troop accounting", () => {
  const encounter = createBattleEncounter({
    battleId: "battle_1", locationNodeId: "node_hulao", seed: 6490,
    attackerArmy: army("army_a", "faction_a"),
    defenderArmy: army("army_b", "faction_b")
  }, BATTLE_INTEGRATION_RULES_V1).encounter;
  const first = resolveBattleEncounter(structuredClone(encounter), generals(), BATTLE_INTEGRATION_RULES_V1);
  const second = resolveBattleEncounter(structuredClone(encounter), generals(), BATTLE_INTEGRATION_RULES_V1);
  assert.deepEqual(first, second);
  assert.equal(first.ok, true);
  for (const side of Object.values(first.result.sides)) {
    const initial = encounter[side.armyId === "army_a" ? "attacker" : "defender"].troops;
    for (const type of Object.keys(initial)) {
      assert.equal(side.survivors[type] + side.casualties[type], initial[type]);
    }
  }
});

test("result application changes only participating armies and prevents double accounting", () => {
  const armies = [army("army_a", "faction_a"), army("army_b", "faction_b"), army("army_c", "faction_c")];
  const encounter = createBattleEncounter({
    battleId: "battle_1", locationNodeId: "node_hulao", seed: 6490,
    attackerArmy: armies[0], defenderArmy: armies[1]
  }, BATTLE_INTEGRATION_RULES_V1).encounter;
  const resolved = resolveBattleEncounter(encounter, generals(), BATTLE_INTEGRATION_RULES_V1);
  const applied = applyBattleResultToArmies(armies, resolved.result, generals());
  assert.equal(applied.ok, true);
  assert.deepEqual(applied.armies[2], armies[2]);
  assert.equal(Object.values(applied.armies[0].troops).reduce((a, b) => a + b, 0) +
    resolved.result.sides.attacker.casualtyCount,
    Object.values(armies[0].troops).reduce((a, b) => a + b, 0));
  assert.equal(armies[0].troops.infantry, 6000);
});

test("result rejects altered troop totals instead of silently duplicating soldiers", () => {
  const armies = [army("army_a", "faction_a"), army("army_b", "faction_b")];
  const encounter = createBattleEncounter({
    battleId: "battle_1", locationNodeId: "node_hulao",
    attackerArmy: armies[0], defenderArmy: armies[1]
  }, BATTLE_INTEGRATION_RULES_V1).encounter;
  const result = resolveBattleEncounter(encounter, generals(), BATTLE_INTEGRATION_RULES_V1).result;
  result.sides.attacker.survivors.infantry += 1;
  assert.equal(applyBattleResultToArmies(armies, result, generals()).ok, false);
});
