import test from "node:test";
import assert from "node:assert/strict";
import {
  createBattleEncounter,
  resolveBattleEncounter,
  applyBattleResultToArmies,
  createMultiArmyBattleEncounter,
  resolveMultiArmyBattleEncounter,
  applyMultiArmyBattleResultToArmies, createMultiFactionBattleEncounter,
  resolveMultiFactionBattleEncounter, applyMultiFactionBattleResultToArmies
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


test("multi-army battle resolves combined faction power and preserves each army separately", () => {
  const armies = [
    army("army_a", "faction_a"),
    army("army_a2", "faction_a", { troops: { infantry: 2500, cavalry: 300 } }),
    army("army_b", "faction_b"),
    army("army_c", "faction_c")
  ];
  const allGenerals = [
    ...generals(),
    { id: "army_a2_leader", stats: { leadership: 68, war: 72 }, status: "assigned", location: { type: "army", id: "army_a2" } },
    { id: "army_a2_deputy", stats: { leadership: 52, war: 58 }, status: "assigned", location: { type: "army", id: "army_a2" } }
  ];
  const encounter = createMultiArmyBattleEncounter({
    battleId: "battle_group", locationNodeId: "node_hulao", seed: 921,
    attackerArmies: [armies[0], armies[1]], defenderArmies: [armies[2]]
  }, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(encounter.ok, true);
  const resolved = resolveMultiArmyBattleEncounter(encounter.encounter, allGenerals, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(resolved.ok, true);
  assert.deepEqual(resolved.result.sides.attacker.armyIds, ["army_a", "army_a2"]);
  assert.equal(resolved.result.sides.attacker.armies.length, 2);
  const applied = applyMultiArmyBattleResultToArmies(armies, resolved.result, allGenerals);
  assert.equal(applied.ok, true);
  assert.deepEqual(applied.armies[3], armies[3]);
  for (const side of Object.values(resolved.result.sides)) {
    for (const member of side.armies) {
      const before = armies.find((item) => item.id === member.armyId);
      const after = applied.armies.find((item) => item.id === member.armyId);
      const survivors = Object.values(after.troops).reduce((sum, count) => sum + count, 0);
      const initial = Object.values(before.troops).reduce((sum, count) => sum + count, 0);
      assert.equal(survivors + member.casualtyCount, initial);
      assert.equal(after.lastBattleId, "battle_group");
    }
  }
});

test("multi-army result rejects duplicate army participation", () => {
  const result = {
    schemaVersion: 1,
    sides: {
      attacker: { armies: [{ armyId: "army_a" }] },
      defender: { armies: [{ armyId: "army_a" }] }
    }
  };
  assert.equal(applyMultiArmyBattleResultToArmies(
    [army("army_a", "faction_a")], result, generals()
  ).error, "INVALID_MULTI_ARMY_BATTLE_PARTICIPANTS");
});


test("three-faction battle resolves one winner while retaining per-army casualties and identities", () => {
  const participants = [
    army("army_a", "faction_a"),
    army("army_b", "faction_b"),
    army("army_c", "faction_c"),
    army("army_c2", "faction_c", { troops: { infantry: 1800, cavalry: 200 } })
  ];
  const allGenerals = [
    ...generals(),
    { id: "army_c_leader", stats: { leadership: 72, war: 74 }, status: "assigned", location: { type: "army", id: "army_c" } },
    { id: "army_c_deputy", stats: { leadership: 58, war: 60 }, status: "assigned", location: { type: "army", id: "army_c" } },
    { id: "army_c2_leader", stats: { leadership: 64, war: 68 }, status: "assigned", location: { type: "army", id: "army_c2" } },
    { id: "army_c2_deputy", stats: { leadership: 52, war: 55 }, status: "assigned", location: { type: "army", id: "army_c2" } }
  ];
  const encounter = createMultiFactionBattleEncounter({
    battleId: "battle_three", locationNodeId: "node_hulao", seed: 20261225,
    factionArmies: [
      { factionId: "faction_a", armies: [participants[0]] },
      { factionId: "faction_b", armies: [participants[1]] },
      { factionId: "faction_c", armies: [participants[2], participants[3]] }
    ]
  }, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(encounter.ok, true);
  const resolved = resolveMultiFactionBattleEncounter(encounter.encounter, allGenerals, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(resolved.ok, true);
  assert.equal(resolved.result.factions.length, 3);
  assert.ok(resolved.result.winnerFactionId);
  assert.equal(resolved.result.factions.find((side) => side.factionId === "faction_c").armies.length, 2);
  const applied = applyMultiFactionBattleResultToArmies(participants, resolved.result, allGenerals);
  assert.equal(applied.ok, true);
  assert.equal(applied.reports.length, 4);
  for (const side of resolved.result.factions) for (const member of side.armies) {
    const before = participants.find((item) => item.id === member.armyId);
    const after = applied.armies.find((item) => item.id === member.armyId);
    assert.equal(Object.values(after.troops).reduce((sum, count) => sum + count, 0) + member.casualtyCount,
      Object.values(before.troops).reduce((sum, count) => sum + count, 0));
    assert.equal(after.lastBattleId, "battle_three");
  }
});

test("multi-faction resolver rejects repeated faction and repeated army records", () => {
  const sample = army("army_a", "faction_a");
  const invalid = createMultiFactionBattleEncounter({
    battleId: "bad", locationNodeId: "node_hulao",
    factionArmies: [
      { factionId: "faction_a", armies: [sample] },
      { factionId: "faction_a", armies: [army("army_b", "faction_a")] },
      { factionId: "faction_c", armies: [army("army_c", "faction_c")] }
    ]
  }, BATTLE_INTEGRATION_RULES_V1);
  assert.equal(invalid.ok, false);
});


test("single-army battle records captured officers under the victorious faction", () => {
  let captured = [];
  let captorFactionId = null;
  for (let seed = 1; seed <= 120 && captured.length === 0; seed += 1) {
    const encounter = createBattleEncounter({
      battleId: "captor_single_" + seed, locationNodeId: "node_hulao", seed,
      attackerArmy: army("army_a", "faction_a"),
      defenderArmy: army("army_b", "faction_b")
    }, BATTLE_INTEGRATION_RULES_V1).encounter;
    const resolved = resolveBattleEncounter(encounter, generals(), BATTLE_INTEGRATION_RULES_V1);
    const winningSide = resolved.result.winner;
    captorFactionId = winningSide === "attacker" ? "faction_a" : "faction_b";
    const defeatedSide = resolved.result.sides[winningSide === "attacker" ? "defender" : "attacker"];
    captured = defeatedSide.generalUpdates.filter((update) => update.status === "captured");
  }
  assert.ok(captured.length > 0, "test seeds should produce at least one captured officer");
  for (const update of captured) {
    assert.equal(update.location.type, "prisoner");
    assert.equal(update.location.id, captorFactionId);
  }
});

test("multi-army battle records captured officers under the opposing victorious faction", () => {
  let captured = [];
  let captorFactionId = null;
  for (let seed = 1; seed <= 120 && captured.length === 0; seed += 1) {
    const encounter = createMultiArmyBattleEncounter({
      battleId: "captor_multi_" + seed, locationNodeId: "node_hulao", seed,
      attackerArmies: [army("army_a", "faction_a"), army("army_a2", "faction_a")],
      defenderArmies: [army("army_b", "faction_b")]
    }, BATTLE_INTEGRATION_RULES_V1).encounter;
    const resolved = resolveMultiArmyBattleEncounter(encounter, generals(), BATTLE_INTEGRATION_RULES_V1);
    const winningSide = resolved.result.winner;
    captorFactionId = winningSide === "attacker" ? "faction_a" : "faction_b";
    const defeatedSide = resolved.result.sides[winningSide === "attacker" ? "defender" : "attacker"];
    captured = defeatedSide.armies.flatMap((member) => member.generalUpdates)
      .filter((update) => update.status === "captured");
  }
  assert.ok(captured.length > 0, "test seeds should produce at least one captured officer");
  for (const update of captured) {
    assert.equal(update.location.type, "prisoner");
    assert.equal(update.location.id, captorFactionId);
  }
});

test("multi-faction battle records every captured officer under the overall winner", () => {
  let captured = [];
  let captorFactionId = null;
  for (let seed = 1; seed <= 120 && captured.length === 0; seed += 1) {
    const encounter = createMultiFactionBattleEncounter({
      battleId: "captor_factions_" + seed, locationNodeId: "node_hulao", seed,
      factionArmies: [
        { factionId: "faction_a", armies: [army("army_a", "faction_a")] },
        { factionId: "faction_b", armies: [army("army_b", "faction_b")] },
        { factionId: "faction_c", armies: [army("army_c", "faction_c")] }
      ]
    }, BATTLE_INTEGRATION_RULES_V1).encounter;
    const resolved = resolveMultiFactionBattleEncounter(encounter, [
      ...generals(),
      { id: "army_c_leader", stats: { leadership: 70, war: 70 }, status: "assigned", location: { type: "army", id: "army_c" } },
      { id: "army_c_deputy", stats: { leadership: 55, war: 55 }, status: "assigned", location: { type: "army", id: "army_c" } }
    ], BATTLE_INTEGRATION_RULES_V1);
    captorFactionId = resolved.result.winnerFactionId;
    captured = resolved.result.factions.filter((side) => side.factionId !== captorFactionId)
      .flatMap((side) => side.armies)
      .flatMap((member) => member.generalUpdates)
      .filter((update) => update.status === "captured");
  }
  assert.ok(captured.length > 0, "test seeds should produce at least one captured officer");
  for (const update of captured) {
    assert.equal(update.location.type, "prisoner");
    assert.equal(update.location.id, captorFactionId);
  }
});


test("annihilated armies are marked destroyed in single, multi-army and multi-faction results", () => {
  const zero = { infantry: 0, cavalry: 0 };
  const one = (id, factionId) => army(id, factionId, { troops: { infantry: 100, cavalry: 0 } });
  const makeResult = (armyId) => ({
    armyId, survivors: { ...zero }, casualties: { infantry: 100, cavalry: 0 },
    casualtyCount: 100, morale: 0, retreat: true, generalUpdates: [],
    incapacitatedGeneralIds: []
  });
  const singleArmies = [one("army_a", "faction_a"), one("army_b", "faction_b")];
  const single = applyBattleResultToArmies(singleArmies, {
    schemaVersion: 1, battleId: "annihilate_single",
    sides: { attacker: makeResult("army_a"), defender: makeResult("army_b") }
  }, generals());
  assert.equal(single.ok, true);
  assert.equal(single.armies.every((item) => item.status === "destroyed"), true);

  const multiArmies = [one("army_a", "faction_a"), one("army_a2", "faction_a"), one("army_b", "faction_b")];
  const multi = applyMultiArmyBattleResultToArmies(multiArmies, {
    schemaVersion: 1, battleId: "annihilate_multi",
    sides: {
      attacker: { armies: [makeResult("army_a"), makeResult("army_a2")] },
      defender: { armies: [makeResult("army_b")] }
    }
  }, generals());
  assert.equal(multi.ok, true);
  assert.equal(multi.armies.every((item) => item.status === "destroyed"), true);

  const factionArmies = [one("army_a", "faction_a"), one("army_b", "faction_b"), one("army_c", "faction_c")];
  const factions = applyMultiFactionBattleResultToArmies(factionArmies, {
    schemaVersion: 1, battleId: "annihilate_factions",
    factions: ["faction_a", "faction_b", "faction_c"].map((factionId) => ({
      factionId, armies: [makeResult("army_" + factionId.slice(-1))]
    }))
  }, generals());
  assert.equal(factions.ok, true);
  assert.equal(factions.armies.every((item) => item.status === "destroyed"), true);
});
