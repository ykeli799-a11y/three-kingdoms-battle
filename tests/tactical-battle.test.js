import test from "node:test";
import assert from "node:assert/strict";
import {
  createTacticalBattle, selectTacticalUnit, moveTacticalUnit, attackTacticalUnit,
  endTacticalPlayerTurn, waitTacticalUnit, tacticalBattleReport, renderTacticalBattle, selectTacticalHero, moveTacticalHero, attackTacticalHero, waitTacticalHero
} from "../game/tactical-battle.js";

function army(id, factionId, overrides = {}) {
  return { id, factionId, currentNodeId: "node_hulao",
    commanderGeneralId: id + "_chief", deputyGeneralIds: [id + "_deputy1", id + "_deputy2"],
    troops: { infantry: 4000, archers: 1000 }, morale: 78, status: "arrived", ...overrides };
}
function generalsFor(armies) {
  return armies.flatMap((army) => [army.commanderGeneralId, ...army.deputyGeneralIds].map((id, index) => ({
    id, name: id, stats: { war: 65 + index * 3, leadership: 70 + index * 2 }
  })));
}
function setup(sideCount = 2) {
  const armies = [];
  const sides = [];
  for (let i = 0; i < sideCount; i += 1) {
    const item = army("army_" + i, "faction_" + i);
    armies.push(item);
    sides.push({ factionId: item.factionId, armyIds: [item.id] });
  }
  const battle = { id: "battle_tactical_test", locationNodeId: "node_hulao",
    battleType: "pass", seed: 6490, factionArmyIds: sides };
  const result = createTacticalBattle(battle, armies, generalsFor(armies),
    sides.map((side) => ({ id: side.factionId, name: side.factionId })), "faction_0");
  assert.equal(result.ok, true);
  return { state: result.state, armies };
}

test("tactical deployment keeps each army and its commander plus up to two deputies together", () => {
  const { state } = setup(3);
  assert.equal(state.units.length, 3);
  assert.equal(new Set(state.units.map((unit) => unit.armyId)).size, 3);
  assert.equal(new Set(state.units.map((unit) => unit.factionId)).size, 3);
  assert.deepEqual(state.units[0].deputyGeneralIds, ["army_0_deputy1", "army_0_deputy2"]);
  assert.equal(state.width, 28);
  assert.equal(state.height, 18);
});

test("player army can be selected, move once, and retain its original army identity", () => {
  const { state } = setup();
  const unit = state.units.find((item) => item.factionId === state.playerFactionId);
  assert.equal(selectTacticalUnit(state, unit.id).ok, true);
  let destination = null;
  for (let y = 1; y < state.height - 1 && !destination; y += 1) {
    for (let x = 1; x < state.width - 1; x += 1) {
      if (Math.abs(x - unit.x) + Math.abs(y - unit.y) > 0 &&
          Math.abs(x - unit.x) + Math.abs(y - unit.y) <= unit.moveRange &&
          state.terrain[y][x] !== 3 &&
          !state.units.some((other) => other.hp > 0 && other.id !== unit.id && other.x === x && other.y === y)) {
        destination = { x, y }; break;
      }
    }
  }
  assert.ok(destination);
  const moved = moveTacticalUnit(state, unit.id, destination.x, destination.y);
  assert.equal(moved.ok, true);
  assert.equal(unit.acted, true);
  assert.equal(unit.id, "army_0");
  assert.equal(moveTacticalUnit(state, unit.id, unit.x, unit.y).ok, false);
});

test("player can attack an adjacent hostile army and damage is deterministic", () => {
  const first = setup();
  const second = setup();
  const attackerA = first.state.units.find((unit) => unit.factionId === "faction_0");
  const defenderA = first.state.units.find((unit) => unit.factionId === "faction_1");
  const attackerB = second.state.units.find((unit) => unit.factionId === "faction_0");
  const defenderB = second.state.units.find((unit) => unit.factionId === "faction_1");
  defenderA.x = attackerA.x + 1; defenderA.y = attackerA.y;
  defenderB.x = attackerB.x + 1; defenderB.y = attackerB.y;
  const before = defenderA.hp;
  const resultA = attackTacticalUnit(first.state, attackerA.id, defenderA.id);
  const resultB = attackTacticalUnit(second.state, attackerB.id, defenderB.id);
  assert.equal(resultA.ok, true);
  assert.equal(resultB.ok, true);
  assert.ok(defenderA.hp < before);
  assert.equal(defenderA.hp, defenderB.hp);
  assert.equal(attackerA.acted, true);
});

test("end player turn runs opposing factions and tactical result records per-army losses", () => {
  const { state } = setup(3);
  state.units.filter((unit) => unit.factionId === state.playerFactionId).forEach((unit) => { unit.acted = true; });
  state.heroes.filter((hero) => hero.factionId === state.playerFactionId).forEach((hero) => { hero.acted = true; });
  state.round = 8;
  const turn = endTacticalPlayerTurn(state);
  assert.equal(turn.ok, true);
  assert.equal(state.finished, true);
  const report = tacticalBattleReport(state);
  assert.equal(report.ok, true);
  assert.equal(report.report.battleId, "battle_tactical_test");
  assert.equal(Object.keys(report.report.armyResults).length, 3);
  for (const result of Object.values(report.report.armyResults)) {
    assert.ok(result.remainingTroops >= 0);
    assert.ok(result.remainingTroops <= result.initialTroops);
    assert.ok(result.lossRatio >= 0 && result.lossRatio <= 1);
  }
});


test("a selected army can stand by so the player can complete the turn", () => {
  const { state } = setup();
  const unit = state.units.find((item) => item.factionId === state.playerFactionId);
  assert.equal(selectTacticalUnit(state, unit.id).ok, true);
  assert.equal(waitTacticalUnit(state, unit.id).ok, true);
  assert.equal(unit.acted, true);
  assert.equal(state.selectedUnitId, null);
  state.heroes.filter((hero) => hero.factionId === state.playerFactionId).forEach((hero) => { hero.acted = true; });
  assert.equal(endTacticalPlayerTurn(state).ok, true);
});


test("pass and river-crossing battles receive distinct tactical terrain layouts", () => {
  const armies = [army("pass_a", "faction_a"), army("pass_b", "faction_b")];
  const generals = generalsFor(armies);
  const sides = [{ factionId: "faction_a", armyIds: ["pass_a"] }, { factionId: "faction_b", armyIds: ["pass_b"] }];
  const pass = createTacticalBattle({ id: "pass_battle", locationNodeId: "pass_hulao", battleType: "pass", seed: 11,
    factionArmyIds: sides }, armies, generals, [], "faction_a").state;
  const river = createTacticalBattle({ id: "river_battle", locationNodeId: "river_node", battleType: "river_crossing", seed: 11,
    factionArmyIds: sides }, armies, generals, [], "faction_a").state;
  assert.equal(pass.terrain[3][13], 4);
  assert.equal(pass.terrain[8][13], 0);
  assert.equal(river.terrain[8][3], 3);
  assert.equal(river.terrain[8][6], 0);
});


test("pass cliffs block movement except through the central gate", () => {
  const { state } = setup();
  const unit = state.units.find((item) => item.factionId === state.playerFactionId);
  unit.x = 12; unit.y = 3;
  assert.equal(state.terrain[3][13], 4);
  assert.equal(moveTacticalUnit(state, unit.id, 14, 3).ok, false);
  unit.acted = false;
  unit.x = 12; unit.y = 8;
  assert.equal(state.terrain[8][13], 0);
  assert.equal(moveTacticalUnit(state, unit.id, 14, 8).ok, true);
});

test("individual hero deployment preserves one army and its three-person roster", () => {
  const { state } = setup();
  const armyUnit = state.units[0];
  const roster = state.heroes.filter((hero) => hero.armyId === armyUnit.armyId);
  assert.equal(roster.length, 3);
  assert.deepEqual(roster.map((hero) => hero.role), ["commander", "deputy", "deputy"]);
  assert.equal(state.units.filter((unit) => unit.armyId === armyUnit.armyId).length, 1);
});
test("commander incapacity transfers command to the first able deputy", () => {
  const { state } = setup();
  const commander = state.heroes.find((hero) => hero.role === "commander" && hero.factionId !== state.playerFactionId);
  const deputy = state.heroes.find((hero) => hero.armyId === commander.armyId && hero.role === "deputy");
  commander.hp = 10;
  const playerHero = state.heroes.find((hero) => hero.factionId === state.playerFactionId);
  const hostile = state.heroes.find((hero) => hero.factionId !== state.playerFactionId);
  playerHero.x = hostile.x - 1; playerHero.y = hostile.y;
  playerHero.acted = false; commander.hp = 10;
  assert.equal(attackTacticalHero(state, playerHero.id, commander.id).ok, true);
  assert.equal(commander.hp, 0);
  assert.equal(state.units.find((unit) => unit.armyId === commander.armyId).activeCommanderGeneralId, deputy.id);
});
test("individual general combat does not deduct the army troop pool", () => {
  const { state } = setup();
  const hero = state.heroes.find((item) => item.factionId === state.playerFactionId);
  const target = state.heroes.find((item) => item.factionId !== state.playerFactionId);
  const armyUnit = state.units.find((unit) => unit.armyId === hero.armyId);
  const before = armyUnit.hp;
  target.x = hero.x + 1; target.y = hero.y;
  assert.equal(selectTacticalHero(state, hero.id).ok, true);
  assert.equal(attackTacticalHero(state, hero.id, target.id).ok, true);
  assert.ok(target.hp < 100);
  assert.equal(armyUnit.hp, before);
});
test("hero can move independently across a valid path and wait without changing army identity", () => {
  const { state } = setup();
  const hero = state.heroes.find((item) => item.factionId === state.playerFactionId);
  const armyId = hero.armyId;
  hero.x = 5; hero.y = 5;
  for (let y = 3; y <= 8; y += 1) for (let x = 3; x <= 8; x += 1) state.terrain[y][x] = 0;
  assert.equal(selectTacticalHero(state, hero.id).ok, true);
  assert.equal(moveTacticalHero(state, hero.id, 7, 5).ok, true);
  assert.equal(hero.armyId, armyId);
  const other = state.heroes.find((item) => item.factionId === state.playerFactionId && item.id !== hero.id);
  assert.equal(waitTacticalHero(state, other.id).ok, true);
});

test("hero movement cannot cross an impassable cliff wall", () => {
  const { state } = setup();
  const hero = state.heroes.find((item) => item.factionId === state.playerFactionId);
  hero.x = 5; hero.y = 5;
  for (let y = 1; y < state.height - 1; y += 1) state.terrain[y][6] = 4;
  state.terrain[5][7] = 0;
  assert.equal(moveTacticalHero(state, hero.id, 7, 5).ok, false);
  assert.equal(hero.x, 5);
  assert.equal(hero.y, 5);
  assert.equal(hero.acted, false);
});

test("computer generals advance up to three passable cells instead of moving one cell", () => {
  const { state } = setup();
  const playerHero = state.heroes.find((hero) => hero.factionId === state.playerFactionId);
  const enemyHero = state.heroes.find((hero) => hero.factionId !== state.playerFactionId);
  playerHero.x = 10; playerHero.y = 8;
  enemyHero.x = 20; enemyHero.y = 8;
  for (let y = 5; y <= 11; y += 1) for (let x = 9; x <= 22; x += 1) state.terrain[y][x] = 0;
  const before = Math.abs(enemyHero.x - playerHero.x) + Math.abs(enemyHero.y - playerHero.y);
  state.units.filter((unit) => unit.factionId === state.playerFactionId).forEach((unit) => { unit.acted = true; });
  state.heroes.filter((hero) => hero.factionId === state.playerFactionId).forEach((hero) => { hero.acted = true; });
  assert.equal(endTacticalPlayerTurn(state).ok, true);
  const after = Math.abs(enemyHero.x - playerHero.x) + Math.abs(enemyHero.y - playerHero.y);
  assert.equal(before - after, 3);
});


test("tactical roster shows all three generals, individual stamina, and the active successor", () => {
  const { state } = setup();
  const armyUnit = state.units.find((unit) => unit.factionId === state.playerFactionId);
  const roster = state.heroes.filter((hero) => hero.armyId === armyUnit.armyId);
  roster[0].hp = 0;
  armyUnit.activeCommanderGeneralId = roster[1].generalId;
  const container = { innerHTML: "" };
  renderTacticalBattle(container, state, { factionName: (id) => id });
  assert.match(container.innerHTML, /tactical-general-roster/);
  assert.match(container.innerHTML, /失去戰力/);
  assert.match(container.innerHTML, /現任指揮/);
  for (const hero of roster) assert.ok(container.innerHTML.includes(hero.name));
  assert.match(container.innerHTML, /體力 100\/100/);
});


test("tactical general roster uses existing San11 portrait URLs and graceful initials fallback", () => {
  const { state } = setup();
  const armyUnit = state.units.find((unit) => unit.factionId === state.playerFactionId);
  const roster = state.heroes.filter((hero) => hero.armyId === armyUnit.armyId);
  const container = { innerHTML: "", querySelectorAll: () => [] };
  renderTacticalBattle(container, state, {
    factionName: (id) => id,
    generalPortraitUrl: (id) => id === roster[0].generalId
      ? "https://example.test/portrait.jpg"
      : ""
  });
  assert.match(container.innerHTML, /tactical-general-portrait/);
  assert.match(container.innerHTML, /https:\/\/example\.test\/portrait\.jpg/);
  assert.match(container.innerHTML, /tactical-general-avatar-fallback/);
  assert.match(container.innerHTML, /alt="army_0_chief肖像"/);
});

test("high ground improves attacks and forest or high ground protects defending generals", () => {
  const highAttack = setup();
  const flatAttack = setup();
  const highHero = highAttack.state.heroes.find((hero) => hero.factionId === "faction_0");
  const highTarget = highAttack.state.heroes.find((hero) => hero.factionId === "faction_1");
  const flatHero = flatAttack.state.heroes.find((hero) => hero.factionId === "faction_0");
  const flatTarget = flatAttack.state.heroes.find((hero) => hero.factionId === "faction_1");
  highHero.x = 5; highHero.y = 5; highTarget.x = 6; highTarget.y = 5;
  flatHero.x = 5; flatHero.y = 5; flatTarget.x = 6; flatTarget.y = 5;
  highAttack.state.terrain[5][5] = 2; highAttack.state.terrain[5][6] = 0;
  flatAttack.state.terrain[5][5] = 0; flatAttack.state.terrain[5][6] = 0;
  assert.equal(attackTacticalHero(highAttack.state, highHero.id, highTarget.id).ok, true);
  assert.equal(attackTacticalHero(flatAttack.state, flatHero.id, flatTarget.id).ok, true);
  assert.ok(100 - highTarget.hp > 100 - flatTarget.hp);

  const exposed = setup();
  const sheltered = setup();
  const exposedHero = exposed.state.heroes.find((hero) => hero.factionId === "faction_0");
  const exposedTarget = exposed.state.heroes.find((hero) => hero.factionId === "faction_1");
  const shelteredHero = sheltered.state.heroes.find((hero) => hero.factionId === "faction_0");
  const shelteredTarget = sheltered.state.heroes.find((hero) => hero.factionId === "faction_1");
  for (const [state, attacker, target, terrain] of [
    [exposed.state, exposedHero, exposedTarget, 0],
    [sheltered.state, shelteredHero, shelteredTarget, 1]
  ]) {
    attacker.x = 5; attacker.y = 5; target.x = 6; target.y = 5;
    state.terrain[5][5] = 0; state.terrain[5][6] = terrain;
    assert.equal(attackTacticalHero(state, attacker.id, target.id).ok, true);
  }
  assert.ok(100 - exposedTarget.hp > 100 - shelteredTarget.hp);
});

test("army attacks gain high-ground advantage while forest and high ground reduce incoming damage", () => {
  const high = setup(), flat = setup();
  const highUnit = high.state.units.find((unit) => unit.factionId === "faction_0");
  const highTarget = high.state.units.find((unit) => unit.factionId === "faction_1");
  const flatUnit = flat.state.units.find((unit) => unit.factionId === "faction_0");
  const flatTarget = flat.state.units.find((unit) => unit.factionId === "faction_1");
  highUnit.x = 5; highUnit.y = 5; highUnit.terrain = 2;
  highTarget.x = 6; highTarget.y = 5; highTarget.terrain = 0;
  flatUnit.x = 5; flatUnit.y = 5; flatUnit.terrain = 0;
  flatTarget.x = 6; flatTarget.y = 5; flatTarget.terrain = 0;
  assert.equal(attackTacticalUnit(high.state, highUnit.id, highTarget.id).ok, true);
  assert.equal(attackTacticalUnit(flat.state, flatUnit.id, flatTarget.id).ok, true);
  assert.ok(highTarget.hp < flatTarget.hp);
});
