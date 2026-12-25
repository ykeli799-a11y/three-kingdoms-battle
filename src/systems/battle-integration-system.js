import { resolveArmyCommander } from "./military-system.js";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function isCountMap(value) {
  return isRecord(value) && Object.entries(value).every(([key, count]) =>
    typeof key === "string" && key.length > 0 && Number.isSafeInteger(count) && count >= 0
  );
}
function troopTotal(troops) {
  return Object.values(troops).reduce((sum, count) => sum + count, 0);
}
function generalById(generals, id) {
  return generals.find((general) => general.id === id) ?? null;
}
function seededRandom(seed) {
  let value = (Number.isSafeInteger(seed) ? seed : 1) >>> 0;
  return () => {
    value = (value + 0x6D2B79F5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function validateSide(side, label) {
  const errors = [];
  if (!isRecord(side)) return [label + " must be an object."];
  if (typeof side.id !== "string" || !side.id) errors.push(label + ".id is required.");
  if (typeof side.factionId !== "string" || !side.factionId) errors.push(label + ".factionId is required.");
  if (!isCountMap(side.troops) || troopTotal(side.troops) <= 0) errors.push(label + ".troops must contain positive troop counts.");
  if (!Number.isFinite(side.morale) || side.morale < 0 || side.morale > 100) errors.push(label + ".morale must be 0..100.");
  if (!Number.isFinite(side.fortification ?? 0) || (side.fortification ?? 0) < 0 || (side.fortification ?? 0) > 100) errors.push(label + ".fortification must be 0..100.");
  return errors;
}
function sidePower(side, generals, rules) {
  const troopPower = Object.entries(side.troops).reduce((sum, [type, count]) =>
    sum + count * (rules.troopWeights[type] ?? 1), 0);
  const commander = generalById(generals, side.commanderGeneralId);
  const leadership = commander?.stats?.leadership ?? 50;
  const war = commander?.stats?.war ?? 50;
  const commandFactor = 0.72 + leadership / 250 + war / 500;
  const moraleFactor = 0.5 + side.morale / 200;
  const fortFactor = 1 + (side.fortification ?? 0) / 200;
  return troopPower * commandFactor * moraleFactor * fortFactor;
}
function applyLosses(troops, lossRatio) {
  const survivors = {};
  const casualties = {};
  for (const [type, count] of Object.entries(troops)) {
    const lost = Math.min(count, Math.floor(count * lossRatio));
    survivors[type] = count - lost;
    casualties[type] = lost;
  }
  return { survivors, casualties, total: troopTotal(casualties) };
}
function resolveOfficerFates(side, generals, lossRatio, winner, rng, rules) {
  const ids = [side.commanderGeneralId, ...(side.deputyGeneralIds ?? [])].filter(Boolean);
  const incapacitated = [];
  const fates = [];
  const generalUpdates = [];
  for (const id of ids) {
    if (rng() >= Math.min(0.72, lossRatio * 1.35)) continue;
    const roll = rng();
    let status = "wounded";
    if (!winner && roll < rules.captureChance) status = "captured";
    else if (roll < rules.captureChance + rules.deathChance) status = "dead";
    const general = generalById(generals, id);
    if (general) {
      const location = status === "captured"
        ? { type: "prisoner", id: side.factionId }
        : status === "dead" ? { type: "dead", id: null } : { ...general.location };
      generalUpdates.push({ generalId: id, status, location });
    }
    incapacitated.push(id);
    fates.push({ generalId: id, status });
  }
  return { incapacitated, fates, generalUpdates };
}

/**
 * Build a serializable encounter from two strategic armies at the same node.
 * The source armies are never mutated.
 */
export function createBattleEncounter({ battleId, battleType = "field", locationNodeId, attackerArmy, defenderArmy, seed = 1 }, rules) {
  const errors = [];
  if (rules?.schemaVersion !== 1) errors.push("Unsupported battle rules schema.");
  if (typeof battleId !== "string" || !battleId) errors.push("battleId is required.");
  if (!["field", "city_siege", "pass", "river_crossing"].includes(battleType)) errors.push("Unsupported battleType.");
  if (typeof locationNodeId !== "string" || !locationNodeId) errors.push("locationNodeId is required.");
  errors.push(...validateSide(attackerArmy, "attackerArmy"), ...validateSide(defenderArmy, "defenderArmy"));
  if (attackerArmy?.factionId === defenderArmy?.factionId) errors.push("Battle sides must belong to different factions.");
  if (attackerArmy?.currentNodeId !== locationNodeId || defenderArmy?.currentNodeId !== locationNodeId) {
    errors.push("Both armies must be present at the encounter node.");
  }
  if (errors.length) return { ok: false, error: "INVALID_BATTLE_ENCOUNTER", details: errors };
  return {
    ok: true,
    encounter: {
      schemaVersion: 1, battleId, battleType, locationNodeId, seed,
      attacker: structuredClone(attackerArmy),
      defender: structuredClone(defenderArmy)
    }
  };
}

/**
 * Resolve a deterministic battle. Reusing the same encounter, generals and rules
 * produces the same result, allowing previews and save/replay verification.
 */
export function resolveBattleEncounter(encounter, generals, rules) {
  const errors = [];
  if (!isRecord(encounter) || encounter.schemaVersion !== 1) errors.push("encounter schema is invalid.");
  if (!Array.isArray(generals)) errors.push("generals must be an array.");
  if (rules?.schemaVersion !== 1) errors.push("battle rules schema is invalid.");
  if (errors.length) return { ok: false, error: "INVALID_BATTLE_INPUT", details: errors };
  errors.push(...validateSide(encounter.attacker, "attacker"), ...validateSide(encounter.defender, "defender"));
  if (errors.length) return { ok: false, error: "INVALID_BATTLE_INPUT", details: errors };

  const rng = seededRandom(encounter.seed);
  const attackerPower = sidePower(encounter.attacker, generals, rules);
  const defenderPower = sidePower(encounter.defender, generals, rules) *
    (rules.terrainDefense[encounter.battleType] ?? 1);
  const ratio = attackerPower / Math.max(1, defenderPower);
  const attackerWins = ratio > 1.04 || (ratio >= 0.96 && rng() >= 0.5);
  const winner = attackerWins ? "attacker" : "defender";
  const rounds = Math.max(2, Math.min(rules.maxRounds, Math.round(2 + Math.abs(Math.log(Math.max(0.05, ratio))) * 1.8)));
  const attackerLossRatio = Math.min(0.62, rules.baseCasualtyRatePerRound * rounds * (0.82 + defenderPower / Math.max(1, attackerPower) * 0.32) * (0.85 + rng() * 0.3));
  const defenderLossRatio = Math.min(0.62, rules.baseCasualtyRatePerRound * rounds * (0.82 + attackerPower / Math.max(1, defenderPower) * 0.32) * (0.85 + rng() * 0.3));
  const attackerLosses = applyLosses(encounter.attacker.troops, attackerLossRatio);
  const defenderLosses = applyLosses(encounter.defender.troops, defenderLossRatio);
  const attackerFates = resolveOfficerFates(encounter.attacker, generals, attackerLossRatio, attackerWins, rng, rules);
  const defenderFates = resolveOfficerFates(encounter.defender, generals, defenderLossRatio, !attackerWins, rng, rules);
  const attackerMorale = Math.max(0, Math.min(100, encounter.attacker.morale + (attackerWins ? 8 : -22)));
  const defenderMorale = Math.max(0, Math.min(100, encounter.defender.morale + (attackerWins ? -22 : 8)));

  return {
    ok: true,
    result: {
      schemaVersion: 1, battleId: encounter.battleId, battleType: encounter.battleType,
      locationNodeId: encounter.locationNodeId, winner,
      rounds, seed: encounter.seed,
      sides: {
        attacker: {
          armyId: encounter.attacker.id, factionId: encounter.attacker.factionId,
          survivors: attackerLosses.survivors, casualties: attackerLosses.casualties,
          casualtyCount: attackerLosses.total, morale: attackerMorale,
          retreat: !attackerWins, officerFates: attackerFates.fates,
          incapacitatedGeneralIds: attackerFates.incapacitated,
          generalUpdates: attackerFates.generalUpdates
        },
        defender: {
          armyId: encounter.defender.id, factionId: encounter.defender.factionId,
          survivors: defenderLosses.survivors, casualties: defenderLosses.casualties,
          casualtyCount: defenderLosses.total, morale: defenderMorale,
          retreat: attackerWins, officerFates: defenderFates.fates,
          incapacitatedGeneralIds: defenderFates.incapacitated,
          generalUpdates: defenderFates.generalUpdates
        }
      },
      power: { attacker: Math.round(attackerPower), defender: Math.round(defenderPower) }
    }
  };
}

/**
 * Apply a resolved result to strategic armies. This function only updates the
 * two participating armies and does not touch city garrisons or duplicate losses.
 */
export function applyBattleResultToArmies(armies, result, generals) {
  if (!Array.isArray(armies) || !isRecord(result) || result.schemaVersion !== 1 || !isRecord(result.sides)) {
    return { ok: false, error: "INVALID_BATTLE_RESULT" };
  }
  const sideResults = [result.sides.attacker, result.sides.defender];
  const ids = sideResults.map((side) => side?.armyId);
  if (ids.some((id) => typeof id !== "string" || !id) || ids[0] === ids[1]) {
    return { ok: false, error: "INVALID_BATTLE_RESULT_SIDES" };
  }
  const indexes = ids.map((id) => armies.findIndex((army) => army.id === id));
  if (indexes.some((index) => index < 0)) return { ok: false, error: "BATTLE_ARMY_NOT_FOUND" };
  if (indexes[0] === indexes[1]) return { ok: false, error: "BATTLE_ARMY_COLLISION" };
  const nextArmies = armies.map((army) => ({ ...army, troops: { ...army.troops } }));
  const nextGenerals = generals.map((general) => ({
    ...general,
    ...(isRecord(general.location) ? { location: { ...general.location } } : {}),
    ...(isRecord(general.stats) ? { stats: { ...general.stats } } : {})
  }));
  const reports = [];
  for (let i = 0; i < 2; i += 1) {
    const side = sideResults[i];
    const army = nextArmies[indexes[i]];
    if (!isCountMap(side.survivors) || !isCountMap(side.casualties) ||
        Object.keys(side.survivors).some((key) => !Object.hasOwn(army.troops, key)) ||
        Object.keys(side.casualties).some((key) => !Object.hasOwn(army.troops, key))) {
      return { ok: false, error: "BATTLE_RESULT_TROOP_TYPES_MISMATCH" };
    }
    for (const type of new Set([...Object.keys(army.troops), ...Object.keys(side.survivors)])) {
      if ((side.survivors[type] ?? 0) + (side.casualties[type] ?? 0) !== (army.troops[type] ?? 0)) {
        return { ok: false, error: "BATTLE_RESULT_TROOP_TOTAL_MISMATCH" };
      }
    }
    army.troops = { ...side.survivors };
    army.morale = side.morale;
    army.status = side.retreat ? "retreating" : "stationed";
    army.lastBattleId = result.battleId;
    for (const update of side.generalUpdates ?? []) {
      const general = nextGenerals.find((item) => item.id === update.generalId);
      if (!general) return { ok: false, error: "BATTLE_GENERAL_NOT_FOUND" };
      general.status = update.status;
      general.location = { ...update.location };
    }
    const command = resolveArmyCommander(army, nextGenerals, side.incapacitatedGeneralIds ?? []);
    if (command.ok) Object.assign(army, command.army);
    reports.push({ armyId: army.id, casualtyCount: side.casualtyCount, retreat: side.retreat, commanderGeneralId: army.commanderGeneralId ?? null });
  }
  return { ok: true, armies: nextArmies, generals: nextGenerals, reports };
}
