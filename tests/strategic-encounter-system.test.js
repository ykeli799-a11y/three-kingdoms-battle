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
    const battleSide = Object.values(result.result.sides)
      .flatMap((side) => side.armies ?? [side])
      .find((side) => side.armyId === armyResult.id);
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


test("detects hostile armies crossing the same pass on the same day even when they finish elsewhere", () => {
  const initial = state();
  const armies = [
    { ...initial.armies[0], currentNodeId: "north_road",
      lastMovement: { traversedNodes: [{ nodeId: "pass_hulao", day: 12 }] } },
    { ...initial.armies[1], currentNodeId: "south_road",
      lastMovement: { traversedNodes: [{ nodeId: "pass_hulao", day: 12 }] } }
  ];
  const map = {
    nodes: [
      { id: "pass_hulao", name: "虎牢關", type: "pass" },
      { id: "north_road", name: "北路", type: "landmark" },
      { id: "south_road", name: "南路", type: "landmark" }
    ]
  };
  const scan = detectStrategicEncounters(armies, map, [], 4);
  assert.equal(scan.ok, true);
  assert.equal(scan.created.length, 1);
  assert.equal(scan.created[0].routeCrossing, true);
  assert.equal(scan.created[0].encounterDay, 12);
  assert.equal(scan.created[0].locationNodeId, "pass_hulao");
});

test("does not create a crossing encounter when armies pass the node on different days", () => {
  const initial = state();
  const armies = [
    { ...initial.armies[0], currentNodeId: "north_road",
      lastMovement: { traversedNodes: [{ nodeId: "pass_hulao", day: 12 }] } },
    { ...initial.armies[1], currentNodeId: "south_road",
      lastMovement: { traversedNodes: [{ nodeId: "pass_hulao", day: 13 }] } }
  ];
  const map = {
    nodes: [
      { id: "pass_hulao", name: "虎牢關", type: "pass" },
      { id: "north_road", name: "北路", type: "landmark" },
      { id: "south_road", name: "南路", type: "landmark" }
    ]
  };
  const scan = detectStrategicEncounters(armies, map, [], 4);
  assert.equal(scan.ok, true);
  assert.equal(scan.created.length, 0);
});

test("resolves a route-crossing battle against the recorded movement positions", () => {
  const initial = state();
  const armies = [
    { ...initial.armies[0], currentNodeId: "north_road",
      lastMovement: { traversedNodes: [{ nodeId: "pass_hulao", day: 12 }] } },
    { ...initial.armies[1], currentNodeId: "south_road",
      lastMovement: { traversedNodes: [{ nodeId: "pass_hulao", day: 12 }] } }
  ];
  const map = {
    nodes: [
      { id: "pass_hulao", name: "虎牢關", type: "pass" },
      { id: "north_road", name: "北路", type: "landmark" },
      { id: "south_road", name: "南路", type: "landmark" }
    ]
  };
  const scan = detectStrategicEncounters(armies, map, [], 4);
  const pendingState = { ...initial, armies, pendingBattles: scan.pendingBattles };
  const result = resolvePendingStrategicBattle(
    pendingState, scan.created[0].id, BATTLE_INTEGRATION_RULES_V1
  );
  assert.equal(result.ok, true);
  assert.equal(result.state.pendingBattles.length, 0);
  assert.equal(result.state.armies.find((item) => item.id === armies[0].id).currentNodeId, "north_road");
  assert.equal(result.state.armies.find((item) => item.id === armies[1].id).currentNodeId, "south_road");
});


test("groups two allied armies against one hostile army into one battle and resolves all participants", () => {
  const initial = state();
  const allied = {
    ...army("army_a2", "faction_a", "a2"),
    troops: { infantry: 2500, cavalry: 300 }
  };
  const armies = [...initial.armies, allied];
  const generalsList = [
    ...initial.generals,
    { id: "a2_leader", status: "assigned", location: { type: "army", id: allied.id }, stats: { leadership: 70, war: 75 } },
    { id: "a2_deputy", status: "assigned", location: { type: "army", id: allied.id }, stats: { leadership: 55, war: 60 } }
  ];
  const scan = detectStrategicEncounters(armies, worldMap, [], 8);
  assert.equal(scan.ok, true);
  assert.equal(scan.created.length, 1);
  assert.deepEqual(scan.created[0].attackerArmyIds, ["army_a", "army_a2"]);
  assert.deepEqual(scan.created[0].defenderArmyIds, ["army_b"]);
  const result = resolvePendingStrategicBattle({
    ...initial, armies, generals: generalsList, pendingBattles: scan.pendingBattles
  }, scan.created[0].id, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.state.pendingBattles.length, 0);
  assert.equal(result.result.sides.attacker.armies.length, 2);
  assert.equal(result.state.battleHistory.length, 1);
  for (const member of [...result.result.sides.attacker.armies, ...result.result.sides.defender.armies]) {
    const before = armies.find((item) => item.id === member.armyId);
    const after = result.state.armies.find((item) => item.id === member.armyId);
    assert.equal(Object.values(after.troops).reduce((sum, count) => sum + count, 0) +
      member.casualtyCount,
      Object.values(before.troops).reduce((sum, count) => sum + count, 0));
  }
});

test("an army already committed to one battle is not included in a second pending encounter", () => {
  const initial = state();
  const allied = { ...army("army_a2", "faction_a", "a2"), currentNodeId: "pass_hulao" };
  const hostile = { ...army("army_b2", "faction_b", "b2"), currentNodeId: "pass_hulao" };
  const armies = [...initial.armies, allied, hostile];
  const first = detectStrategicEncounters(armies.slice(0, 2), worldMap, [], 9);
  assert.equal(first.created.length, 1);
  const second = detectStrategicEncounters(armies, worldMap, first.pendingBattles, 9);
  const participating = second.created.flatMap((battle) =>
    [...battle.attackerArmyIds, ...battle.defenderArmyIds]
  );
  assert.deepEqual(participating.sort(), ["army_a2", "army_b2"]);
  const allCommitted = [
    ...first.created.flatMap((battle) => [...battle.attackerArmyIds, ...battle.defenderArmyIds]),
    ...participating
  ];
  assert.equal(new Set(allCommitted).size, allCommitted.length);
});


test("three factions meeting at one pass form one multi-faction battle and all armies resolve once", () => {
  const initial = state();
  const c = army("army_c", "faction_c", "c");
  const c2 = army("army_c2", "faction_c", "c2");
  const armies = [...initial.armies, c, c2];
  const generalsList = [
    ...initial.generals,
    ...["c_leader", "c_deputy", "c2_leader", "c2_deputy"].map((id) => ({
      id, status: "assigned", location: { type: "army", id: id.startsWith("c2") ? "army_c2" : "army_c" },
      stats: { leadership: 70, war: 72 }
    }))
  ];
  const scan = detectStrategicEncounters(armies, worldMap, [], 12);
  assert.equal(scan.created.length, 1);
  assert.equal(scan.created[0].factionArmyIds.length, 3);
  assert.equal(scan.created[0].factionArmyIds.find((side) => side.factionId === "faction_c").armyIds.length, 2);
  const result = resolvePendingStrategicBattle({
    ...initial, armies, generals: generalsList, pendingBattles: scan.pendingBattles
  }, scan.created[0].id, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.result.factions.length, 3);
  assert.equal(result.state.pendingBattles.length, 0);
  assert.equal(result.state.battleHistory.length, 1);
  assert.equal(result.reports.length, 4);
  assert.equal(new Set(result.reports.map((report) => report.armyId)).size, 4);
});

test("same-day route crossing with three factions keeps real quarter-end positions", () => {
  const initial = state();
  const armies = [
    { ...initial.armies[0], currentNodeId: "north_road", lastMovement: { traversedNodes: [{ nodeId: "pass_hulao", day: 9 }] } },
    { ...initial.armies[1], currentNodeId: "south_road", lastMovement: { traversedNodes: [{ nodeId: "pass_hulao", day: 9 }] } },
    { ...army("army_c", "faction_c", "c"), currentNodeId: "east_road",
      lastMovement: { traversedNodes: [{ nodeId: "pass_hulao", day: 9 }] } }
  ];
  const map = { nodes: [
    { id: "pass_hulao", name: "虎牢關", type: "pass" },
    { id: "north_road", name: "北路", type: "landmark" },
    { id: "south_road", name: "南路", type: "landmark" },
    { id: "east_road", name: "東路", type: "landmark" }
  ] };
  const scan = detectStrategicEncounters(armies, map, [], 13);
  assert.equal(scan.created.length, 1);
  assert.equal(scan.created[0].routeCrossing, true);
  const generalsList = [
    ...initial.generals,
    { id: "c_leader", status: "assigned", location: { type: "army", id: "army_c" }, stats: { leadership: 70, war: 70 } },
    { id: "c_deputy", status: "assigned", location: { type: "army", id: "army_c" }, stats: { leadership: 50, war: 50 } }
  ];
  const result = resolvePendingStrategicBattle({ ...initial, armies, generals: generalsList,
    pendingBattles: scan.pendingBattles }, scan.created[0].id, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(result.ok, true);
  assert.deepEqual(result.state.armies.map((item) => item.currentNodeId), ["north_road", "south_road", "east_road"]);
});


test("three factions meeting at one pass form one multi-faction battle and all armies resolve once", () => {
  const initial = state();
  const c = army("army_c", "faction_c", "c");
  const c2 = army("army_c2", "faction_c", "c2");
  const armies = [...initial.armies, c, c2];
  const generalsList = [
    ...initial.generals,
    ...["c_leader", "c_deputy", "c2_leader", "c2_deputy"].map((id) => ({
      id, status: "assigned", location: { type: "army", id: id.startsWith("c2") ? "army_c2" : "army_c" },
      stats: { leadership: 70, war: 72 }
    }))
  ];
  const scan = detectStrategicEncounters(armies, worldMap, [], 12);
  assert.equal(scan.created.length, 1);
  assert.equal(scan.created[0].factionArmyIds.length, 3);
  assert.equal(scan.created[0].factionArmyIds.find((side) => side.factionId === "faction_c").armyIds.length, 2);
  const result = resolvePendingStrategicBattle({
    ...initial, armies, generals: generalsList, pendingBattles: scan.pendingBattles
  }, scan.created[0].id, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.result.factions.length, 3);
  assert.equal(result.state.pendingBattles.length, 0);
  assert.equal(result.state.battleHistory.length, 1);
  assert.equal(result.reports.length, 4);
  assert.equal(new Set(result.reports.map((report) => report.armyId)).size, 4);
});

test("same-day route crossing with three factions keeps real quarter-end positions", () => {
  const initial = state();
  const armies = [
    { ...initial.armies[0], currentNodeId: "north_road", lastMovement: { traversedNodes: [{ nodeId: "pass_hulao", day: 9 }] } },
    { ...initial.armies[1], currentNodeId: "south_road", lastMovement: { traversedNodes: [{ nodeId: "pass_hulao", day: 9 }] } },
    { ...army("army_c", "faction_c", "c"), currentNodeId: "east_road",
      lastMovement: { traversedNodes: [{ nodeId: "pass_hulao", day: 9 }] } }
  ];
  const map = { nodes: [
    { id: "pass_hulao", name: "虎牢關", type: "pass" },
    { id: "north_road", name: "北路", type: "landmark" },
    { id: "south_road", name: "南路", type: "landmark" },
    { id: "east_road", name: "東路", type: "landmark" }
  ] };
  const scan = detectStrategicEncounters(armies, map, [], 13);
  assert.equal(scan.created.length, 1);
  assert.equal(scan.created[0].routeCrossing, true);
  const generalsList = [
    ...initial.generals,
    { id: "c_leader", status: "assigned", location: { type: "army", id: "army_c" }, stats: { leadership: 70, war: 70 } },
    { id: "c_deputy", status: "assigned", location: { type: "army", id: "army_c" }, stats: { leadership: 50, war: 50 } }
  ];
  const result = resolvePendingStrategicBattle({ ...initial, armies, generals: generalsList,
    pendingBattles: scan.pendingBattles }, scan.created[0].id, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(result.ok, true);
  assert.deepEqual(result.state.armies.map((item) => item.currentNodeId), ["north_road", "south_road", "east_road"]);
});


test("tactical battlefield report drives strategic army casualties and winner", () => {
  const initial = state();
  const scan = detectStrategicEncounters(initial.armies, worldMap, [], 3);
  const battle = {
    ...scan.created[0],
    tacticalReport: {
      schemaVersion: 1,
      battleId: scan.created[0].id,
      winnerFactionId: "faction_b",
      rounds: 4,
      armyResults: {
        army_a: { initialTroops: 4500, remainingTroops: 3375, lossRatio: 0.25, morale: 42, defeated: false },
        army_b: { initialTroops: 4500, remainingTroops: 4050, lossRatio: 0.10, morale: 91, defeated: false }
      }
    }
  };
  const result = resolvePendingStrategicBattle({ ...initial, pendingBattles: [battle] },
    battle.id, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.result.winner, "defender");
  assert.equal(result.result.rounds, 4);
  assert.equal(result.result.tacticalReport.battleId, battle.id);
  const a = result.state.armies.find((item) => item.id === "army_a");
  const b = result.state.armies.find((item) => item.id === "army_b");
  assert.equal(Object.values(a.troops).reduce((sum, count) => sum + count, 0), 3375);
  assert.equal(Object.values(b.troops).reduce((sum, count) => sum + count, 0), 4050);
  assert.equal(a.morale, 42);
  assert.equal(b.morale, 91);
  assert.equal(a.status, "retreating");
});


test("three-faction tactical result overrides the strategic winner and updates each faction report", () => {
  const initial = state();
  const third = army("army_c", "faction_c", "c");
  const armies = [...initial.armies, third];
  const generals = [...initial.generals,
    { id: "c_leader", status: "assigned", location: { type: "army", id: "army_c" }, stats: { leadership: 82, war: 88 } },
    { id: "c_deputy", status: "assigned", location: { type: "army", id: "army_c" }, stats: { leadership: 60, war: 70 } }
  ];
  const scan = detectStrategicEncounters(armies, worldMap, [], 5);
  const battle = { ...scan.created[0], tacticalReport: {
    schemaVersion: 1, battleId: scan.created[0].id, winnerFactionId: "faction_c", rounds: 6,
    armyResults: {
      army_a: { initialTroops: 4500, remainingTroops: 3000, lossRatio: 1 / 3, morale: 30, defeated: false },
      army_b: { initialTroops: 4500, remainingTroops: 2700, lossRatio: 0.4, morale: 25, defeated: false },
      army_c: { initialTroops: 4500, remainingTroops: 4200, lossRatio: 1 / 15, morale: 94, defeated: false }
    }
  } };
  const result = resolvePendingStrategicBattle({ ...initial, armies, generals, pendingBattles: [battle] },
    battle.id, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.result.winnerFactionId, "faction_c");
  assert.equal(result.result.factions.find((side) => side.factionId === "faction_c").winner, true);
  assert.equal(result.result.factions.find((side) => side.factionId === "faction_a").retreat, true);
  assert.equal(Object.values(result.state.armies.find((item) => item.id === "army_c").troops)
    .reduce((sum, count) => sum + count, 0), 4200);
});


test("tactical general incapacity is written back as wounded and removes the officer from command", () => {
  const initial = state();
  const scan = detectStrategicEncounters(initial.armies, worldMap, [], 3);
  const battle = {
    ...scan.created[0],
    tacticalReport: {
      schemaVersion: 2,
      battleId: scan.created[0].id,
      winnerFactionId: "faction_a",
      rounds: 2,
      armyResults: {
        army_a: { initialTroops: 4500, remainingTroops: 4500, lossRatio: 0, morale: 78, defeated: false },
        army_b: { initialTroops: 4500, remainingTroops: 4500, lossRatio: 0, morale: 70, defeated: false }
      },
      generalResults: {
        a_leader: { armyId: "army_a", initialHp: 100, remainingHp: 0, incapacitated: true },
        a_deputy: { armyId: "army_a", initialHp: 100, remainingHp: 76, incapacitated: false },
        b_leader: { armyId: "army_b", initialHp: 100, remainingHp: 100, incapacitated: false }
      }
    }
  };
  const result = resolvePendingStrategicBattle({ ...initial, pendingBattles: [battle] },
    battle.id, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(result.ok, true);
  const injured = result.state.generals.find((general) => general.id === "a_leader");
  assert.equal(injured.status, "wounded");
  assert.deepEqual(injured.location, { type: "army", id: "army_a" });
  const armyA = result.state.armies.find((army) => army.id === "army_a");
  assert.equal(armyA.commanderGeneralId, "a_deputy");
  assert.deepEqual(armyA.deputyGeneralIds, []);
  assert.equal(Object.values(armyA.troops).reduce((sum, count) => sum + count, 0), 4500);
});


test("annihilated tactical army assigns each living general capture or death by war and intelligence", () => {
  const initial = state();
  initial.generals = initial.generals.map((general) => ({
    ...general,
    stats: general.id === "a_leader" ? { war: 95, intelligence: 95 }
      : general.id === "a_deputy" ? { war: 10, intelligence: 10 }
      : { war: 50, intelligence: 50 }
  }));
  const scan = detectStrategicEncounters(initial.armies, worldMap, [], 3);
  const battle = {
    ...scan.created[0],
    tacticalReport: {
      schemaVersion: 2,
      battleId: scan.created[0].id,
      winnerFactionId: "faction_b",
      rounds: 8,
      armyResults: {
        army_a: { initialTroops: 4500, remainingTroops: 0, lossRatio: 1, morale: 0, defeated: true },
        army_b: { initialTroops: 4500, remainingTroops: 4500, lossRatio: 0, morale: 90, defeated: false }
      }
    }
  };
  const result = resolvePendingStrategicBattle({
    ...initial, pendingBattles: [battle]
  }, battle.id, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(result.ok, true);
  const defeated = result.result.sides.attacker.armies?.find((member) => member.armyId === "army_a") ?? result.result.sides.attacker;
  assert.equal(Object.values(defeated.survivors).reduce((sum, count) => sum + count, 0), 0);
  assert.equal(defeated.retreat, true);
  assert.equal(defeated.officerFates.length, 2);
  assert.ok(defeated.officerFates.every((fate) => ["captured", "dead"].includes(fate.status)));
  const leader = result.state.generals.find((general) => general.id === "a_leader");
  const deputy = result.state.generals.find((general) => general.id === "a_deputy");
  assert.ok(["captured", "dead"].includes(leader.status));
  assert.equal(leader.location.type, leader.status === "captured" ? "prisoner" : "dead");
  if (leader.status === "captured") assert.equal(leader.location.id, "faction_b");
  assert.ok(["captured", "dead"].includes(deputy.status));
  assert.equal(deputy.location.type, deputy.status === "captured" ? "prisoner" : "dead");
  if (deputy.status === "captured") assert.equal(deputy.location.id, "faction_b");
  assert.notEqual(leader.status, "wounded");
  assert.notEqual(deputy.status, "wounded");
});
