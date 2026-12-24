import test from "node:test";
import assert from "node:assert/strict";
import { detectStrategicEncounters, resolvePendingStrategicBattle } from "../src/systems/strategic-encounter-system.js";
import { BATTLE_INTEGRATION_RULES_V1 } from "../src/data/battle-integration-rules.js";

const worldMap = { nodes: [{ id: "pass_hulao", name: "虎牢關", type: "pass" }] };
function army(id, factionId, generalPrefix) {
  return {
    id, factionId, currentNodeId: "pass_hulao", commanderGeneralId: generalPrefix + "_leader",
    deputyGeneralIds: [generalPrefix + "_deputy"], troops: { infantry: 4000, cavalry: 500 },
    morale: 75, food: 900, status: "arrived"
  };
}
function state() {
  return {
    turn: { turnNumber: 3 },
    armies: [army("army_a", "faction_a", "a"), army("army_b", "faction_b", "b")],
    generals: ["a_leader", "a_deputy", "b_leader", "b_deputy"].map((id) => ({
      id, status: "assigned", location: { type: "army", id: id.startsWith("a") ? "army_a" : "army_b" },
      stats: { leadership: id.endsWith("leader") ? 75 : 55, war: 65 }
    })),
    pendingBattles: [], battleHistory: []
  };
}

test("detects one pending battle for hostile armies meeting at a pass", () => {
  const initial = state();
  const scan = detectStrategicEncounters(initial.armies, worldMap, [], 3);
  assert.equal(scan.ok, true);
  assert.equal(scan.created.length, 1);
  assert.equal(scan.created[0].battleType, "pass");
  assert.equal(detectStrategicEncounters(initial.armies, worldMap, scan.pendingBattles, 3).created.length, 0);
});

test("does not create battles between allied armies or armies at different nodes", () => {
  const initial = state();
  const allied = [initial.armies[0], { ...initial.armies[1], factionId: "faction_a" }];
  assert.equal(detectStrategicEncounters(allied, worldMap, [], 3).created.length, 0);
  const apart = [initial.armies[0], { ...initial.armies[1], currentNodeId: "another_node" }];
  assert.equal(detectStrategicEncounters(apart, worldMap, [], 3).created.length, 0);
});

test("resolves pending encounter, writes battle history, and preserves army troop accounting", () => {
  const initial = state();
  const scan = detectStrategicEncounters(initial.armies, worldMap, [], 3);
  const pendingState = { ...initial, pendingBattles: scan.pendingBattles };
  const result = resolvePendingStrategicBattle(pendingState, scan.created[0].id, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.state.pendingBattles.length, 0);
  assert.equal(result.state.battleHistory.length, 1);
  assert.equal(result.state.armies.length, 2);
  for (const armyResult of result.state.armies) {
    const oldArmy = initial.armies.find((army) => army.id === armyResult.id);
    const battleSide = Object.values(result.result.sides).find((side) => side.armyId === armyResult.id);
    const survivors = Object.values(armyResult.troops).reduce((sum, count) => sum + count, 0);
    assert.equal(survivors + battleSide.casualtyCount,
      Object.values(oldArmy.troops).reduce((sum, count) => sum + count, 0));
  }
  assert.equal(initial.armies[0].troops.infantry, 4000);
});

test("empty army lists remain valid during early-game settlements", () => {
  const scan = detectStrategicEncounters([], null, [], 1);
  assert.equal(scan.ok, true);
  assert.deepEqual(scan.pendingBattles, []);
  assert.deepEqual(scan.created, []);
});
