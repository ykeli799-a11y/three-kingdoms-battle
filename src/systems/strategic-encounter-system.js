import { createBattleEncounter, resolveBattleEncounter, applyBattleResultToArmies } from "./battle-integration-system.js";
import { BATTLE_INTEGRATION_RULES_V1 } from "../data/battle-integration-rules.js";

function nodeById(worldMap, id) {
  return worldMap.nodes.find((node) => node.id === id) ?? null;
}

/**
 * Detect hostile army pairs occupying the same strategic node after movement.
 * Existing pending battle IDs are retained to avoid creating duplicate encounters.
 */
export function detectStrategicEncounters(armies, worldMap, existingBattles = [], turnNumber = 1) {
  if (!Array.isArray(armies)) return { ok: false, error: "INVALID_ENCOUNTER_SCAN_INPUT" };
  const pending = [...(Array.isArray(existingBattles) ? existingBattles : [])];
  if (armies.length === 0) return { ok: true, pendingBattles: pending, created: [] };
  if (!worldMap || !Array.isArray(worldMap.nodes)) {
    return { ok: false, error: "INVALID_ENCOUNTER_SCAN_INPUT" };
  }
  const existingPairs = new Set(pending.map((battle) =>
    [battle.attackerArmyId, battle.defenderArmyId].sort().join("|")
  ));
  const created = [];
  for (let i = 0; i < armies.length; i += 1) {
    for (let j = i + 1; j < armies.length; j += 1) {
      const first = armies[i], second = armies[j];
      if (!first || !second || first.factionId === second.factionId ||
          first.status === "retreating" || second.status === "retreating" ||
          first.status === "leaderless" || second.status === "leaderless" ||
          first.currentNodeId !== second.currentNodeId) continue;
      const pairKey = [first.id, second.id].sort().join("|");
      if (existingPairs.has(pairKey)) continue;
      const node = nodeById(worldMap, first.currentNodeId);
      if (!node) continue;
      const firstIsAttacker = String(first.id) < String(second.id);
      const attackerArmy = firstIsAttacker ? first : second;
      const defenderArmy = firstIsAttacker ? second : first;
      const encounter = createBattleEncounter({
        battleId: "battle_" + turnNumber + "_" + pairKey.replaceAll("|", "_"),
        battleType: node.type === "pass" ? "pass" : "field",
        locationNodeId: node.id,
        attackerArmy,
        defenderArmy,
        seed: turnNumber * 1009 + i * 97 + j * 31
      }, BATTLE_INTEGRATION_RULES_V1);
      if (!encounter.ok) continue;
      const battle = {
        id: encounter.encounter.battleId,
        attackerArmyId: attackerArmy.id,
        defenderArmyId: defenderArmy.id,
        locationNodeId: node.id,
        battleType: encounter.encounter.battleType,
        seed: encounter.encounter.seed,
        detectedTurn: turnNumber,
        status: "awaiting_resolution"
      };
      pending.push(battle);
      created.push(battle);
      existingPairs.add(pairKey);
    }
  }
  return { ok: true, pendingBattles: pending, created };
}

/** Resolve and apply one pending battle atomically to a strategic game state. */
export function resolvePendingStrategicBattle(state, battleId, rules) {
  if (!state || !Array.isArray(state.armies) || !Array.isArray(state.generals) ||
      !Array.isArray(state.pendingBattles)) return { ok: false, error: "INVALID_GAME_BATTLE_STATE" };
  const battleIndex = state.pendingBattles.findIndex((battle) => battle.id === battleId);
  if (battleIndex < 0) return { ok: false, error: "PENDING_BATTLE_NOT_FOUND" };
  const pending = state.pendingBattles[battleIndex];
  const attacker = state.armies.find((army) => army.id === pending.attackerArmyId);
  const defender = state.armies.find((army) => army.id === pending.defenderArmyId);
  if (!attacker || !defender || attacker.currentNodeId !== pending.locationNodeId ||
      defender.currentNodeId !== pending.locationNodeId) {
    return { ok: false, error: "BATTLE_ARMIES_NO_LONGER_PRESENT" };
  }
  const encounterResult = createBattleEncounter({
    battleId: pending.id, battleType: pending.battleType,
    locationNodeId: pending.locationNodeId, attackerArmy: attacker,
    defenderArmy: defender, seed: pending.seed
  }, rules);
  if (!encounterResult.ok) return encounterResult;
  const resolved = resolveBattleEncounter(encounterResult.encounter, state.generals, rules);
  if (!resolved.ok) return resolved;
  const applied = applyBattleResultToArmies(state.armies, resolved.result, state.generals);
  if (!applied.ok) return applied;
  const nextState = {
    ...state,
    armies: applied.armies,
    generals: applied.generals,
    pendingBattles: state.pendingBattles.filter((battle) => battle.id !== battleId),
    battleHistory: [...(state.battleHistory ?? []), resolved.result]
  };
  return { ok: true, state: nextState, result: resolved.result, reports: applied.reports };
}
