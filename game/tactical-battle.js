const WIDTH = 28;
const HEIGHT = 18;
const MAX_ROUNDS = 8;
function rng(seed) { let value = (Number(seed) || 1) >>> 0; return () => { value = (value + 0x6D2B79F5) >>> 0; let t = value; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function totalTroops(troops) { return Object.values(troops ?? {}).reduce((sum, count) => sum + count, 0); }
function escapeHtml(value) { return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;"); }
function buildTerrain(seed, battleType) {
  const grid = Array.from({ length: HEIGHT }, (_, y) => Array.from({ length: WIDTH }, (_, x) => terrainAt(x, y, seed)));
  for (let y = 2; y < HEIGHT - 2; y++) for (let x = 2; x < WIDTH - 2; x++) if (x % 5 === 0 || y % 6 === 0) grid[y][x] = Math.min(grid[y][x], 1);
  if (battleType === "pass") {
    for (let y = 1; y < HEIGHT - 1; y++) {
      grid[y][13] = y >= 7 && y <= 10 ? 0 : 4;
      if (y < 7 || y > 10) { grid[y][12] = 2; grid[y][14] = 2; }
    }
  } else if (battleType === "river_crossing") {
    for (let x = 2; x < WIDTH - 2; x++) { grid[8][x] = 3; grid[9][x] = 3; }
    for (const x of [6, 7, 20, 21]) { grid[8][x] = 0; grid[9][x] = 0; }
  } else if (battleType === "city_siege") {
    for (let x = 9; x <= 18; x++) { grid[5][x] = 4; grid[12][x] = 4; }
    for (let y = 5; y <= 12; y++) { grid[y][9] = 4; grid[y][18] = 4; }
    for (const x of [13, 14]) { grid[5][x] = 0; grid[12][x] = 0; }
  }
  return grid;
}
function terrainAt(x, y, seed) {
  if (x === 0 || y === 0 || x === WIDTH - 1 || y === HEIGHT - 1) return 0;
  const a = Math.sin((x + seed * 0.001) * 0.37) * 0.28;
  const b = Math.cos((y - seed * 0.002) * 0.41) * 0.28;
  const c = Math.sin((x + y + seed * 0.003) * 0.19) * 0.24;
  const d = Math.cos((x * 0.6 - y * 0.3 + seed * 0.005) * 0.31) * 0.20;
  const value = (a + b + c + d + 1) * 50;
  if (value < 13) return 3;
  if (value < 31) return 2;
  if (value < 49) return 1;
  return 0;
}
function manhattan(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
function aliveFactions(state) { return [...new Set(state.units.filter((unit) => unit.hp > 0).map((unit) => unit.factionId))]; }
function unitById(state, id) { return state.units.find((unit) => unit.id === id) ?? null; }
function cellOccupied(state, x, y, exceptId = null) { return state.units.some((unit) => unit.hp > 0 && unit.id !== exceptId && unit.x === x && unit.y === y); }
function finishIfDecided(state) {
  const factions = aliveFactions(state);
  if (factions.length <= 1) { state.finished = true; state.winnerFactionId = factions[0] ?? null; state.phase = "finished"; state.log.unshift(factions.length ? "戰場已分出勝負。" : "雙方部隊均失去戰力。"); }
  else if (state.round > MAX_ROUNDS) { const totals = new Map(); state.units.filter((unit) => unit.hp > 0).forEach((unit) => totals.set(unit.factionId, (totals.get(unit.factionId) ?? 0) + unit.hp)); const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); state.winnerFactionId = ranked[0]?.[0] ?? null; state.finished = true; state.phase = "finished"; state.log.unshift("戰場進入僵持，依剩餘兵力判定戰果。"); }
  return state;
}
function nearestEnemy(state, unit) { return state.units.filter((other) => other.hp > 0 && other.factionId !== unit.factionId).sort((a, b) => manhattan(unit, a) - manhattan(unit, b) || a.id.localeCompare(b.id))[0] ?? null; }
function terrainDefense(terrain) { return terrain === 2 ? 1.22 : terrain === 1 ? 1.12 : 1; }
function terrainAttackBonus(terrain) { return terrain === 2 ? 1.12 : 1; }
function attackDamage(unit, target, random) {
  const defense = terrainDefense(target.terrain);
  const advantage = terrainAttackBonus(unit.terrain);
  return Math.max(40, Math.round(unit.attack * (0.65 + unit.morale / 250) * (0.88 + random() * 0.24) * advantage / defense));
}
function heroCombatDamage(state, attacker, target) {
  const attack = Math.max(18, Math.round(18 + attacker.war * 0.42));
  const advantage = terrainAttackBonus(state.terrain[attacker.y]?.[attacker.x] ?? 0);
  const defense = terrainDefense(state.terrain[target.y]?.[target.x] ?? 0);
  return Math.max(12, Math.round(attack * advantage / defense));
}
function performAttack(state, attacker, target, random) { const damage = Math.min(target.hp, attackDamage(attacker, target, random)); target.hp = Math.max(0, target.hp - damage); attacker.acted = true; attacker.morale = Math.max(0, attacker.morale - 1); target.morale = Math.max(0, target.morale - (target.hp === 0 ? 16 : 4)); state.log.unshift(attacker.name + "攻擊" + target.name + "，造成 " + damage + " 兵力損失。"); if (target.hp === 0) state.log.unshift(target.name + "所部失去戰力。"); finishIfDecided(state); return state; }
function walkable(state, x, y) { return x >= 1 && y >= 1 && x < WIDTH - 1 && y < HEIGHT - 1 && state.terrain[y][x] !== 3 && state.terrain[y][x] !== 4; }
function findSpawnCell(terrain, units, originX, originY) {
  for (let radius = 0; radius < Math.max(WIDTH, HEIGHT); radius += 1) {
    for (let y = Math.max(1, originY - radius); y <= Math.min(HEIGHT - 2, originY + radius); y++) {
      for (let x = Math.max(1, originX - radius); x <= Math.min(WIDTH - 2, originX + radius); x++) {
        if (Math.abs(x - originX) + Math.abs(y - originY) > radius + 1) continue;
        if (terrain[y][x] !== 3 && terrain[y][x] !== 4 && !units.some((unit) => unit.x === x && unit.y === y)) return { x, y };
      }
    }
  }
  return null;
}
function movementDistance(state, unit, targetX, targetY) {
  const queue = [{ x: unit.x, y: unit.y, distance: 0 }];
  const visited = new Set([unit.x + "," + unit.y]);
  for (let index = 0; index < queue.length; index += 1) {
    const current = queue[index];
    if (current.x === targetX && current.y === targetY) return current.distance;
    if (current.distance >= unit.moveRange) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = current.x + dx, y = current.y + dy, key = x + "," + y;
      if (visited.has(key) || !walkable(state, x, y) || cellOccupied(state, x, y, unit.id)) continue;
      visited.add(key); queue.push({ x, y, distance: current.distance + 1 });
    }
  }
  return Infinity;
}
function findStep(state, unit, target) {
  const options = [];
  for (let y = Math.max(1, unit.y - unit.moveRange); y <= Math.min(HEIGHT - 2, unit.y + unit.moveRange); y++) for (let x = Math.max(1, unit.x - unit.moveRange); x <= Math.min(WIDTH - 2, unit.x + unit.moveRange); x++) { const distance = Math.abs(x - unit.x) + Math.abs(y - unit.y); if (distance < 1 || distance > unit.moveRange || !walkable(state, x, y) || cellOccupied(state, x, y, unit.id) || movementDistance(state, unit, x, y) > unit.moveRange) continue; options.push({ x, y, distance, targetDistance: Math.abs(x - target.x) + Math.abs(y - target.y) }); }
  options.sort((a, b) => a.targetDistance - b.targetDistance || a.distance - b.distance || a.y - b.y || a.x - b.x); return options[0] ?? null;
}
function runAiPhase(state) {
  const random = rng(state.seed + state.round * 7919);
  for (const factionId of state.factionOrder.filter((id) => id !== state.playerFactionId)) {
    const units = state.units.filter((unit) => unit.factionId === factionId && unit.hp > 0).sort((a, b) => b.attack - a.attack || a.id.localeCompare(b.id));
    for (const unit of units) { if (state.finished) break; const target = nearestEnemy(state, unit); if (!target) break; if (manhattan(unit, target) <= unit.attackRange) performAttack(state, unit, target, random); else { const step = findStep(state, unit, target); if (step) { unit.x = step.x; unit.y = step.y; unit.terrain = state.terrain[step.y][step.x]; unit.acted = true; unit.morale = Math.max(0, unit.morale - 1); state.log.unshift(unit.name + "向敵軍推進。"); } else unit.acted = true; } }
    const heroes = (state.heroes ?? []).filter((hero) => hero.factionId === factionId && hero.hp > 0 && !hero.acted);
    for (const hero of heroes) {
      const target = (state.heroes ?? []).filter((other) => other.hp > 0 && other.factionId !== factionId)
        .sort((a,b) => manhattan(hero,a)-manhattan(hero,b))[0];
      if (!target) continue;
      if (manhattan(hero,target) <= 1) {
        const damage = heroCombatDamage(state, hero, target);
        target.hp = Math.max(0,target.hp-damage); hero.acted = true;
        state.log.unshift(hero.name + "與" + target.name + "交鋒，造成 " + damage + " 點武將傷害。");
        if (target.hp === 0) { const army = unitById(state,target.armyId); if (army?.activeCommanderGeneralId === target.generalId) updateActiveCommander(state,army); }
      } else {
        const advance = findHeroAdvance(state, hero, target);
        if (advance) {
          hero.x = advance.x;
          hero.y = advance.y;
          state.log.unshift(hero.name + "沿地形向敵將推進。");
        }
        hero.acted = true;
      }
    }
  }
  finishIfDecided(state); return state;
}
/** One tactical token represents one strategic army and its commander/deputies. */
export function createTacticalBattle(pendingBattle, armies, generals, factions, playerFactionId) {
  if (!pendingBattle || !Array.isArray(armies) || !Array.isArray(generals) || !Array.isArray(factions)) return { ok: false, error: "INVALID_TACTICAL_BATTLE_INPUT" };
  const attackerIds = pendingBattle.attackerArmyIds ?? [pendingBattle.attackerArmyId];
  const defenderIds = pendingBattle.defenderArmyIds ?? [pendingBattle.defenderArmyId];
  const sides = Array.isArray(pendingBattle.factionArmyIds) ? pendingBattle.factionArmyIds : [
    { factionId: pendingBattle.attackerFactionId ?? armies.find((army) => army.id === attackerIds[0])?.factionId, armyIds: attackerIds },
    { factionId: pendingBattle.defenderFactionId ?? armies.find((army) => army.id === defenderIds[0])?.factionId, armyIds: defenderIds }
  ];
  if (sides.length < 2 || sides.some((side) => !side.factionId || !Array.isArray(side.armyIds) || !side.armyIds.length)) return { ok: false, error: "INVALID_TACTICAL_BATTLE_SIDES" };
  const allIds = sides.flatMap((side) => side.armyIds);
  if (new Set(allIds).size !== allIds.length) return { ok: false, error: "DUPLICATE_TACTICAL_ARMY" };
  const source = allIds.map((id) => armies.find((army) => army.id === id));
  if (source.some((army) => !army || totalTroops(army.troops) <= 0)) return { ok: false, error: "TACTICAL_ARMY_NOT_FOUND" };
  const seed = Number.isSafeInteger(pendingBattle.seed) ? pendingBattle.seed : 190;
  const terrain = buildTerrain(seed, pendingBattle.battleType);
  const player = sides.some((side) => side.factionId === playerFactionId) ? playerFactionId : sides[0].factionId;
  const factionOrder = sides.map((side) => side.factionId);
  const units = [];
  const heroes = [];
  let spawnFailure = false;
  sides.forEach((side, sideIndex) => side.armyIds.forEach((armyId, armyIndex) => {
    const army = armies.find((item) => item.id === armyId);
    const commander = generals.find((item) => item.id === army.commanderGeneralId);
    const deputyIds = (army.deputyGeneralIds ?? []).slice(0, 2);
    const deputies = deputyIds.map((id) => generals.find((item) => item.id === id)).filter(Boolean);
    const total = totalTroops(army.troops);
    let x, y;
    if (sideIndex === 0) { x = 2 + (armyIndex % 3) * 2; y = 3 + Math.floor(armyIndex / 3) * 3; }
    else if (sideIndex === 1) { x = WIDTH - 3 - (armyIndex % 3) * 2; y = 3 + Math.floor(armyIndex / 3) * 3; }
    else { const angle = Math.PI * 2 * sideIndex / sides.length + (armyIndex % 2) * 0.12; x = Math.round(WIDTH / 2 + Math.cos(angle) * 10); y = Math.round(HEIGHT / 2 + Math.sin(angle) * 6); }
    x = Math.max(1, Math.min(WIDTH - 2, x)); y = Math.max(1, Math.min(HEIGHT - 2, y));
    const spawn = findSpawnCell(terrain, units, x, y);
    if (!spawn) { spawnFailure = true; return; }
    x = spawn.x; y = spawn.y;
    const war = commander?.stats?.war ?? 50; const leadership = commander?.stats?.leadership ?? 50;
    const deputyWar = deputies.length ? deputies.reduce((sum, general) => sum + (general.stats?.war ?? 50), 0) / deputies.length : 50;
    const attack = Math.round(220 + total * (0.012 + war / 10000) + deputyWar * 1.2);
    units.push({ id: army.id, armyId: army.id, factionId: army.factionId,
      name: (commander?.name ?? commander?.displayName ?? army.commanderGeneralId) + "之軍",
      commanderGeneralId: army.commanderGeneralId, activeCommanderGeneralId: army.commanderGeneralId, deputyGeneralIds: deputyIds,
      deputyNames: deputyIds.map((id, index) => deputies[index]?.name ?? deputies[index]?.displayName ?? id),
      troops: { ...army.troops }, initialTroops: total, hp: total, maxHp: total,
      morale: Math.max(0, Math.min(100, army.morale ?? 70)), attack, leadership, war,
      attackRange: (army.troops.archers ?? 0) > total * 0.18 ? 2 : 1,
      moveRange: 3, x, y, terrain: terrain[y][x], acted: false,
      playerControlled: side.factionId === player });
    [commander, ...deputies].filter(Boolean).forEach((general, index) => {
      const offsets = [[0,-1],[0,1],[1,0]];
      const offset = offsets[index];
      let hx = Math.max(1, Math.min(WIDTH - 2, x + offset[0]));
      let hy = Math.max(1, Math.min(HEIGHT - 2, y + offset[1]));
      if (!walkable({ terrain }, hx, hy) || heroes.some((hero) => hero.x === hx && hero.y === hy)) {
        const fallback = [[-1,0],[0,-2],[0,2],[2,0],[-2,0],[1,1],[-1,-1]]
          .find(([dx,dy]) => walkable({ terrain }, x+dx, y+dy) && !heroes.some((hero) => hero.x === x+dx && hero.y === y+dy));
        if (fallback) { hx = x + fallback[0]; hy = y + fallback[1]; }
      }
      heroes.push({ id: general.id, generalId: general.id, armyId: army.id, factionId: army.factionId,
        name: general.name ?? general.displayName ?? general.id, role: index === 0 ? "commander" : "deputy",
        hp: 100, maxHp: 100, war: general.stats?.war ?? 50, leadership: general.stats?.leadership ?? 50,
        x: hx, y: hy, acted: false, playerControlled: side.factionId === player });
    });
  }));
  if (spawnFailure || units.length !== allIds.length) return { ok: false, error: "TACTICAL_DEPLOYMENT_SPACE_EXHAUSTED" };
  return { ok: true, state: { schemaVersion: 1, battleId: pendingBattle.id,
    locationNodeId: pendingBattle.locationNodeId, battleType: pendingBattle.battleType,
    seed, width: WIDTH, height: HEIGHT, terrain, units, heroes, factionOrder,
    playerFactionId: player, round: 1, phase: "player", selectedUnitId: null, selectedHeroId: null,
    commandMode: "select", finished: false, winnerFactionId: null,
    log: ["戰場部署完成。選擇己方軍隊，再選擇移動或攻擊。"],
    initialTroopsByArmy: Object.fromEntries(units.map((unit) => [unit.id, unit.initialTroops])) } };
}

function heroById(state, id) { return (state.heroes ?? []).find((hero) => hero.id === id) ?? null; }
function heroCellOccupied(state, x, y, exceptId = null) {
  return (state.heroes ?? []).some((hero) => hero.hp > 0 && hero.id !== exceptId && hero.x === x && hero.y === y);
}
function heroReachablePaths(state, hero, maxDistance = 3) {
  const queue = [{ x: hero.x, y: hero.y, path: [] }];
  const paths = new Map([[hero.x + "," + hero.y, []]]);
  for (let index = 0; index < queue.length; index += 1) {
    const current = queue[index];
    if (current.path.length >= maxDistance) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = current.x + dx, y = current.y + dy, key = x + "," + y;
      if (paths.has(key) || !walkable(state, x, y) ||
          heroCellOccupied(state, x, y, hero.id) || cellOccupied(state, x, y)) continue;
      const path = [...current.path, { x, y }];
      paths.set(key, path);
      queue.push({ x, y, path });
    }
  }
  return paths;
}
function findHeroAdvance(state, hero, target) {
  const paths = heroReachablePaths(state, hero, 3);
  return [...paths.entries()]
    .filter(([, path]) => path.length > 0)
    .map(([key, path]) => {
      const [x, y] = key.split(",").map(Number);
      return { x, y, path, targetDistance: Math.abs(x - target.x) + Math.abs(y - target.y) };
    })
    .filter((candidate) => candidate.targetDistance < manhattan(hero, target))
    .sort((a, b) => a.targetDistance - b.targetDistance ||
      b.path.length - a.path.length || a.y - b.y || a.x - b.x)[0] ?? null;
}
function updateActiveCommander(state, unit) {
  const next = [unit.commanderGeneralId, ...(unit.deputyGeneralIds ?? [])]
    .map((id) => heroById(state, id)).find((hero) => hero && hero.hp > 0);
  unit.activeCommanderGeneralId = next?.generalId ?? null;
  if (next) {
    unit.name = next.name + "之軍";
    unit.war = next.war;
    unit.leadership = next.leadership;
    unit.attack = Math.round(220 + unit.initialTroops * (0.012 + next.war / 10000));
  } else {
    unit.name = "失去主將之軍";
    unit.attack = Math.max(80, Math.round(unit.attack * 0.65));
  }
}
export function selectTacticalHero(state, heroId) {
  const hero = heroById(state, heroId);
  if (!hero || hero.hp <= 0 || hero.factionId !== state.playerFactionId || hero.acted || state.finished) return { ok: false, error: "TACTICAL_HERO_NOT_AVAILABLE" };
  state.selectedHeroId = heroId; state.selectedUnitId = null; state.commandMode = "select";
  return { ok: true, state };
}
export function moveTacticalHero(state, heroId, x, y) {
  const hero = heroById(state, heroId);
  if (!hero || hero.hp <= 0 || hero.factionId !== state.playerFactionId || hero.acted || state.finished) return { ok: false, error: "TACTICAL_HERO_NOT_AVAILABLE" };
  if (!Number.isInteger(x) || !Number.isInteger(y) || !walkable(state, x, y) ||
      heroCellOccupied(state, x, y, heroId) || cellOccupied(state, x, y)) return { ok: false, error: "TACTICAL_CELL_BLOCKED" };
  const path = heroReachablePaths(state, hero, 3).get(x + "," + y);
  if (!path) return { ok: false, error: "TACTICAL_MOVE_OUT_OF_RANGE" };
  hero.x = x; hero.y = y; hero.acted = true; state.selectedHeroId = null;
  state.log.unshift(hero.name + "率親兵突進。");
  return { ok: true, state };
}
export function attackTacticalHero(state, heroId, targetHeroId) {
  const hero = heroById(state, heroId), target = heroById(state, targetHeroId);
  if (!hero || !target || hero.hp <= 0 || target.hp <= 0 || hero.factionId !== state.playerFactionId ||
      target.factionId === hero.factionId || hero.acted || state.finished) return { ok: false, error: "TACTICAL_HERO_TARGET_INVALID" };
  if (manhattan(hero, target) > 1) return { ok: false, error: "TACTICAL_HERO_TARGET_OUT_OF_RANGE" };
  const damage = heroCombatDamage(state, hero, target);
  target.hp = Math.max(0, target.hp - damage); hero.acted = true;
  state.log.unshift(hero.name + "與" + target.name + "交鋒，造成 " + damage + " 點武將傷害。");
  if (target.hp === 0) {
    state.log.unshift(target.name + "失去戰鬥能力。");
    const army = unitById(state, target.armyId);
    if (army?.activeCommanderGeneralId === target.generalId) {
      updateActiveCommander(state, army);
      const successor = heroById(state, army.activeCommanderGeneralId);
      state.log.unshift(successor ? successor.name + "接掌" + army.name + "指揮。" : army.name + "已無可接替主將。");
    }
  }
  state.selectedHeroId = null;
  return { ok: true, state };
}
export function waitTacticalHero(state, heroId) {
  const hero = heroById(state, heroId);
  if (!hero || hero.hp <= 0 || hero.factionId !== state.playerFactionId || hero.acted || state.finished) return { ok: false, error: "TACTICAL_HERO_NOT_AVAILABLE" };
  hero.acted = true; state.selectedHeroId = null; state.log.unshift(hero.name + "暫守本陣。");
  return { ok: true, state };
}

export function selectTacticalUnit(state, unitId) { const unit = unitById(state, unitId); if (!unit || unit.hp <= 0 || unit.factionId !== state.playerFactionId || unit.acted || state.finished) return { ok: false, error: "TACTICAL_UNIT_NOT_AVAILABLE" }; state.selectedUnitId = unitId; state.selectedHeroId = null; state.commandMode = "select"; return { ok: true, state }; }
export function waitTacticalUnit(state, unitId) {
  const unit = unitById(state, unitId);
  if (!unit || unit.factionId !== state.playerFactionId || unit.acted || state.finished) return { ok: false, error: "TACTICAL_UNIT_NOT_AVAILABLE" };
  unit.acted = true;
  state.log.unshift(unit.name + "原地待命。");
  state.selectedUnitId = null;
  return { ok: true, state };
}
export function moveTacticalUnit(state, unitId, x, y) { const unit = unitById(state, unitId); if (!unit || unit.factionId !== state.playerFactionId || unit.acted || state.finished) return { ok: false, error: "TACTICAL_UNIT_NOT_AVAILABLE" }; if (!Number.isInteger(x) || !Number.isInteger(y) || !walkable(state, x, y) || cellOccupied(state, x, y, unitId)) return { ok: false, error: "TACTICAL_CELL_BLOCKED" }; if (movementDistance(state, unit, x, y) > unit.moveRange) return { ok: false, error: "TACTICAL_MOVE_OUT_OF_RANGE" }; unit.x = x; unit.y = y; unit.terrain = state.terrain[y][x]; unit.acted = true; state.log.unshift(unit.name + "完成移動。"); state.selectedUnitId = null; return { ok: true, state }; }
export function attackTacticalUnit(state, unitId, targetId) { const unit = unitById(state, unitId); const target = unitById(state, targetId); if (!unit || !target || unit.factionId !== state.playerFactionId || unit.acted || target.hp <= 0 || target.factionId === unit.factionId || state.finished) return { ok: false, error: "TACTICAL_TARGET_INVALID" }; if (manhattan(unit, target) > unit.attackRange) return { ok: false, error: "TACTICAL_TARGET_OUT_OF_RANGE" }; performAttack(state, unit, target, rng(state.seed + state.round * 7919 + unit.x * 31 + target.y)); state.selectedUnitId = null; return { ok: true, state }; }
export function endTacticalPlayerTurn(state) { if (!state || state.finished || state.phase !== "player") return { ok: false, error: "TACTICAL_TURN_NOT_ACTIVE" }; const pending = state.units.filter((unit) => unit.factionId === state.playerFactionId && unit.hp > 0 && !unit.acted); const pendingHeroes = (state.heroes ?? []).filter((hero) => hero.factionId === state.playerFactionId && hero.hp > 0 && !hero.acted); if (pending.length || pendingHeroes.length) return { ok: false, error: "TACTICAL_UNITS_UNACTED", remaining: pending.length + pendingHeroes.length }; state.phase = "ai"; runAiPhase(state); if (!state.finished) { state.round += 1; state.units.forEach((unit) => { if (unit.hp > 0) unit.acted = false; }); (state.heroes ?? []).forEach((hero) => { if (hero.hp > 0) hero.acted = false; }); state.phase = "player"; state.selectedUnitId = null; state.selectedHeroId = null; state.log.unshift("第 " + state.round + " 回合開始。"); finishIfDecided(state); } return { ok: true, state }; }
export function tacticalBattleReport(state) { if (!state || !state.finished) return { ok: false, error: "TACTICAL_BATTLE_NOT_FINISHED" }; const armyResults = {}; const generalResults = {}; for (const hero of state.heroes ?? []) generalResults[hero.generalId] = { armyId: hero.armyId, initialHp: hero.maxHp, remainingHp: hero.hp, incapacitated: hero.hp <= 0 }; for (const unit of state.units) { const remainingTroops = Math.max(0, Math.min(unit.initialTroops, Math.round(unit.hp))); armyResults[unit.armyId] = { initialTroops: unit.initialTroops, remainingTroops, lossRatio: unit.initialTroops > 0 ? 1 - remainingTroops / unit.initialTroops : 1, morale: unit.morale, defeated: remainingTroops === 0, activeCommanderGeneralId: unit.activeCommanderGeneralId }; } return { ok: true, report: { schemaVersion: 2, battleId: state.battleId, winnerFactionId: state.winnerFactionId, rounds: state.round, armyResults, generalResults, log: state.log.slice(0, 40) } }; }
export function renderTacticalBattle(container, state, labels = {}) {
  const names = ["平地", "林地", "高地", "河水", "山崖"];
  const colors = ["#777b5e", "#405a42", "#aaa18a", "#42616c", "#454944"];
  const size = 26;
  const width = state.width * size;
  const height = state.height * size;
  const art = [];
  const cells = [];
  const contour = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const type = state.terrain[y][x];
      const cx = x * size + size / 2;
      const cy = y * size + size / 2;
      const salt = (x * 37 + y * 91 + state.seed * 13) >>> 0;
      const jx = (salt % 7) - 3;
      const jy = ((salt >>> 3) % 7) - 3;
      if (type === 1) {
        art.push('<g class="terrain-art forest" transform="translate(' + (cx + jx) + ' ' + (cy + jy) + ')">' +
          '<path d="M-12 7 Q-17 -3 -8 -9 Q-4 -17 3 -10 Q13 -14 14 -3 Q19 5 8 10 Q-2 14 -12 7Z"/>' +
          '<path d="M-8 5 Q-10 -3 -3 -8 Q4 -12 8 -4 Q12 4 4 8Z" class="forest-light"/></g>');
      } else if (type === 2) {
        art.push('<g class="terrain-art highland" transform="translate(' + (cx + jx) + ' ' + (cy + jy) + ')">' +
          '<path d="M-16 8 Q-13 -1 -8 -5 Q-3 -15 3 -9 Q10 -16 15 -4 Q19 3 12 9 Q2 13 -7 10Z"/>' +
          '<path d="M-9 5 Q-4 -3 1 -6 Q7 -11 11 -3" class="ridge-line"/></g>');
      } else if (type === 3) {
        art.push('<g class="terrain-art water" transform="translate(' + (cx + jx) + ' ' + (cy + jy) + ')">' +
          '<path d="M-17 -3 Q-9 -10 0 -4 T17 -4 L16 7 Q7 13 -1 7 T-17 8Z"/>' +
          '<path d="M-10 0 Q-4 -3 2 0 T12 0" class="water-line"/></g>');
      } else if (type === 4) {
        art.push('<g class="terrain-art cliff" transform="translate(' + (cx + jx) + ' ' + (cy + jy) + ')">' +
          '<path d="M-17 8 L-13 -5 L-5 -13 L2 -8 L9 -15 L17 -3 L14 10 L3 14 L-8 11Z"/>' +
          '<path d="M-9 5 L-3 -5 L2 -1 L8 -9" class="cliff-line"/></g>');
      }
      cells.push('<rect x="' + x * size + '" y="' + y * size + '" width="' + size + '" height="' + size +
        '" class="tactical-cell" data-cell-x="' + x + '" data-cell-y="' + y + '"/>');
    }
  }
  for (let i = 0; i < 7; i++) {
    const y = 28 + i * 62;
    contour.push('<path d="M0 ' + y + ' Q150 ' + (y - 22 + i * 3) + ' 310 ' + (y + 7) +
      ' T728 ' + (y - 4) + '" class="tactical-contour"/>');
  }
  const heroMarks = (state.heroes ?? []).map((hero) => hero.hp <= 0 ? "" : '<g class="tactical-hero ' + (hero.factionId === state.playerFactionId ? "friendly" : "hostile") + (hero.id === state.selectedHeroId ? " selected" : "") + (hero.acted ? " acted" : "") + '" data-general-id="' + escapeHtml(hero.generalId) + '" transform="translate(' + (hero.x * size + size / 2) + " " + (hero.y * size + size / 2) + ')"><circle r="7"/><text y="3">' + escapeHtml(hero.name.slice(0,1)) + '</text><title>' + escapeHtml(hero.name) + "｜體力 " + hero.hp + '</title><rect x="-7" y="9" width="14" height="2" class="hero-hp-bg"/><rect x="-7" y="9" width="' + (14 * hero.hp / hero.maxHp) + '" height="2" class="hero-hp"/></g>').join("");
  const units = state.units.map((unit) => {
    if (unit.hp <= 0) return "";
    const selected = unit.id === state.selectedUnitId;
    const short = escapeHtml(unit.name.replace("之軍", "").slice(0, 2));
    return '<g class="tactical-unit ' + (unit.factionId === state.playerFactionId ? "friendly" : "hostile") +
      (selected ? " selected" : "") + (unit.acted ? " acted" : "") + '" data-unit-id="' + escapeHtml(unit.id) +
      '" transform="translate(' + (unit.x * size + size / 2) + ' ' + (unit.y * size + size / 2) + ')">' +
      '<path class="unit-banner" d="M-2 -15 L12 -12 L10 1 L-2 -2Z"/><circle r="12"/>' +
      '<text y="4">' + short + '</text><title>' + escapeHtml(unit.name) + '｜兵力 ' + Math.round(unit.hp) + '</title>' +
      '<rect x="-13" y="14" width="26" height="3" rx="1" class="unit-hp-bg"/>' +
      '<rect x="-13" y="14" width="' + (26 * unit.hp / unit.maxHp) + '" height="3" rx="1" class="unit-hp"/></g>';
  }).join("");
  const selected = unitById(state, state.selectedUnitId);
  const selectedHero = heroById(state, state.selectedHeroId);
  const unacted = state.units.filter((unit) => unit.factionId === state.playerFactionId && unit.hp > 0 && !unit.acted).length + (state.heroes ?? []).filter((hero) => hero.factionId === state.playerFactionId && hero.hp > 0 && !hero.acted).length;
  const roster = state.units.map((unit) => {
    const generals = (state.heroes ?? []).filter((hero) => hero.armyId === unit.armyId);
    const generalRows = generals.map((hero) => {
      const portrait = labels.generalPortraitUrl?.(hero.generalId) ?? "";
      const avatar = portrait
        ? '<span class="tactical-general-avatar"><img class="tactical-general-portrait" loading="lazy" src="' + escapeHtml(portrait) + '" alt="' + escapeHtml(hero.name) + '肖像"><span class="tactical-general-avatar-fallback" hidden>' + escapeHtml(hero.name.slice(0, 1)) + '</span></span>'
        : '<span class="tactical-general-avatar tactical-general-avatar-fallback">' + escapeHtml(hero.name.slice(0, 1)) + '</span>';
      return '<div class="tactical-general-row ' +
        (hero.hp <= 0 ? "incapacitated" : hero.acted ? "acted" : "ready") +
        (hero.generalId === unit.activeCommanderGeneralId ? " active-commander" : "") +
        '">' + avatar + '<span class="tactical-general-role">' + (hero.role === "commander" ? "主" : "副") +
        '</span><strong>' + escapeHtml(hero.name) + '</strong><span class="tactical-general-hp">' +
        (hero.hp <= 0 ? "失去戰力" : "體力 " + hero.hp + "/100") + '</span>' +
        (hero.generalId === unit.activeCommanderGeneralId ? '<em>現任指揮</em>' : "") +
        (hero.acted && hero.hp > 0 ? '<small>已行動</small>' : "") + '</div>';
    }).join("");
    const commander = generals.find((hero) => hero.generalId === unit.activeCommanderGeneralId);
    return '<div class="tactical-roster-row ' +
      (unit.hp <= 0 ? "defeated" : unit.factionId === state.playerFactionId ? "friendly" : "hostile") +
      '"><strong>' + escapeHtml(unit.name) + '</strong><span>' +
      escapeHtml(labels.factionName?.(unit.factionId) ?? unit.factionId) + '</span><small>兵力 ' +
      Math.round(unit.hp) + ' / ' + unit.maxHp + '｜士氣 ' + unit.morale +
      '</small><small>指揮：' + escapeHtml(commander?.name ?? "無可用主將") +
      '</small><div class="tactical-general-roster">' + (generalRows || '<small>未配置武將</small>') +
      '</div></div>';
  }).join("");
  const modeHint = state.commandMode === "move" ? "移動模式：點選可抵達的地面格。" :
    state.commandMode === "attack" ? "攻擊模式：點選攻擊距離內的敵軍或武將。" : "選擇己方軍隊或武將，再下達軍令。";
  container.innerHTML =
    '<div class="tactical-topline"><div><small>' + escapeHtml(labels.locationName ?? state.locationNodeId) +
    '｜' + escapeHtml(labels.battleType ?? "野戰") + '</small><h2>' +
    (state.finished ? "戰鬥結束" : "第 " + state.round + " 回合・我方行動") +
    '</h2></div><div class="tactical-topstats"><b>' + unacted + '</b><span>尚未行動</span></div></div>' +
    '<div class="tactical-layout"><div class="tactical-map-wrap"><svg class="tactical-map" viewBox="0 0 ' + width + ' ' + height +
    '" role="img" aria-label="戰術戰場地形與軍隊位置"><defs><linearGradient id="tactical-ground" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0%" stop-color="#929071"/><stop offset="55%" stop-color="#737b5c"/><stop offset="100%" stop-color="#4d604b"/>' +
    '</linearGradient></defs><rect width="' + width + '" height="' + height + '" fill="url(#tactical-ground)"/>' +
    contour.join("") + art.join("") + cells.join("") + units + heroMarks + '</svg><div class="tactical-legend">' +
    names.map((name, i) => '<span><i style="background:' + colors[i] + '"></i>' + name + '</span>').join("") +
    '</div></div><aside class="tactical-command"><h3>軍令</h3><div class="tactical-mode-hint">' + modeHint + '</div>' +
    (selectedHero ? '<div class="tactical-selected"><strong>' + escapeHtml(selectedHero.name) + '</strong><small>武將體力 ' + selectedHero.hp + '/100｜武力 ' + selectedHero.war + '｜' + (selectedHero.role === "commander" ? "主將" : "副將") + '</small><div class="tactical-command-buttons"><button data-tactical-mode="move">武將移動</button><button data-tactical-mode="attack">武將攻擊</button><button data-tactical-wait>待命</button></div></div>' : selected ? '<div class="tactical-selected"><strong>' + escapeHtml(selected.name) +
      '</strong><small>兵力 ' + Math.round(selected.hp) + '｜士氣 ' + selected.morale +
      '｜移動 ' + selected.moveRange + ' 格｜攻擊 ' + selected.attackRange + ' 格' +
      '｜副將：' + escapeHtml((selected.deputyNames ?? []).join("、") || "未配置") + '</small>' +
      '<div class="tactical-command-buttons"><button data-tactical-mode="move">移動</button>' +
      '<button data-tactical-mode="attack">攻擊</button><button data-tactical-wait>待命</button></div></div>' :
      '<div class="notice">選擇己方軍隊，再下達移動、攻擊或待命命令。</div>') +
    '<div class="tactical-actions"><button data-tactical-end-turn ' + (state.finished ? "disabled" : "") +
      '>結束我方回合</button>' + (state.finished ? '<button class="primary" data-tactical-finish>完成戰鬥結算</button>' : "") +
      '<button data-tactical-close>暫離戰場</button></div><h3>參戰序列</h3><div class="tactical-roster">' +
      roster + '</div><h3>戰場紀錄</h3><ol class="tactical-log">' +
      state.log.slice(0, 6).map((line) => "<li>" + escapeHtml(line) + "</li>").join("") +
      '</ol></aside></div>';
  container.querySelectorAll?.(".tactical-general-portrait")?.forEach((img) => img.addEventListener("error", () => {
    img.hidden = true;
    const fallback = img.parentElement?.querySelector(".tactical-general-avatar-fallback");
    if (fallback) fallback.hidden = false;
  }, { once: true }));
}
