import {
  createBattleEncounter, resolveBattleEncounter, applyBattleResultToArmies,
  createMultiArmyBattleEncounter, resolveMultiArmyBattleEncounter,
  applyMultiArmyBattleResultToArmies, createMultiFactionBattleEncounter,
  resolveMultiFactionBattleEncounter, applyMultiFactionBattleResultToArmies
} from "./battle-integration-system.js";
import { BATTLE_INTEGRATION_RULES_V1 } from "../data/battle-integration-rules.js";

function nodeById(worldMap, id) {
  return worldMap.nodes.find((node) => node.id === id) ?? null;
}

function nodeVisits(army) {
  const visits = Array.isArray(army.lastMovement?.traversedNodes)
    ? army.lastMovement.traversedNodes.filter((visit) =>
      visit && typeof visit.nodeId === "string" && Number.isSafeInteger(visit.day)
    )
    : [];
  if (army.currentNodeId) {
    const currentVisit = visits.find((visit) => visit.nodeId === army.currentNodeId);
    if (currentVisit) currentVisit.day = null;
    else visits.push({ nodeId: army.currentNodeId, day: null });
  }
  return visits;
}

function findSharedVisit(first, second) {
  const firstVisits = nodeVisits(first);
  const secondVisits = nodeVisits(second);
  for (const firstVisit of firstVisits) {
    for (const secondVisit of secondVisits) {
      if (firstVisit.nodeId !== secondVisit.nodeId) continue;
      if (firstVisit.day === null || secondVisit.day === null ||
          firstVisit.day === secondVisit.day) return firstVisit;
    }
  }
  return null;
}

/**
 * Group all hostile armies meeting at the same node and same movement day.
 * Pending encounters reserve every participating army, preventing double battles.
 */
export function detectStrategicEncounters(armies, worldMap, existingBattles = [], turnNumber = 1) {
  if (!Array.isArray(armies)) return { ok: false, error: "INVALID_ENCOUNTER_SCAN_INPUT" };
  const pending = [...(Array.isArray(existingBattles) ? existingBattles : [])];
  if (armies.length === 0) return { ok: true, pendingBattles: pending, created: [] };
  if (!worldMap || !Array.isArray(worldMap.nodes)) {
    return { ok: false, error: "INVALID_ENCOUNTER_SCAN_INPUT" };
  }
  const reserved = new Set(pending.flatMap((battle) => [
    ...(battle.factionArmyIds ?? []).flatMap((side) => side.armyIds ?? []),
    ...(battle.attackerArmyIds ?? (battle.attackerArmyId ? [battle.attackerArmyId] : [])),
    ...(battle.defenderArmyIds ?? (battle.defenderArmyId ? [battle.defenderArmyId] : []))
  ]));
  const groups = new Map();
  for (const army of armies) {
    if (!army || reserved.has(army.id) ||
        ["retreating", "leaderless", "destroyed", "disbanded"].includes(army.status)) continue;
    for (const visit of nodeVisits(army)) {
      const key = visit.nodeId + "|" + (visit.day === null ? "end" : visit.day);
      const group = groups.get(key) ?? { nodeId: visit.nodeId, day: visit.day, factions: new Map() };
      const factionArmies = group.factions.get(army.factionId) ?? new Map();
      factionArmies.set(army.id, army);
      group.factions.set(army.factionId, factionArmies);
      groups.set(key, group);
    }
  }
  const created = [];
  const claimed = new Set(reserved);
  let groupIndex = 0;
  for (const group of groups.values()) {
    const factions = [...group.factions.entries()]
      .filter(([, members]) => members.size > 0)
      .sort(([left], [right]) => String(left).localeCompare(String(right)));
    if (factions.length < 2) continue;
    const participating = factions.map(([factionId, members]) => ({
      factionId, armies: [...members.values()].filter((army) => !claimed.has(army.id))
    })).filter((side) => side.armies.length > 0);
    if (participating.length < 2 || (factions.length > 2 && participating.length !== factions.length)) continue;
    const node = nodeById(worldMap, group.nodeId);
    if (!node) continue;
    const all = participating.flatMap((side) => side.armies);
    const routeCrossing = all.some((army) => army.currentNodeId !== node.id);
    const snapshot = (army) => army.currentNodeId === node.id
      ? army : { ...army, currentNodeId: node.id };
    const snapshotSides = participating.map((side) => ({
      factionId: side.factionId, armies: side.armies.map(snapshot)
    }));
    const ids = all.map((army) => army.id).sort();
    const battleId = "battle_" + turnNumber + "_" + ids.join("_");
    const battleType = node.type === "pass" ? "pass" :
      node.type === "river_crossing" ? "river_crossing" : "field";
    let encounter;
    if (snapshotSides.length > 2) {
      encounter = createMultiFactionBattleEncounter({
        battleId, battleType, locationNodeId: node.id,
        factionArmies: snapshotSides, seed: turnNumber * 1009 + groupIndex * 97
      }, BATTLE_INTEGRATION_RULES_V1);
    } else {
      encounter = createMultiArmyBattleEncounter({
        battleId, battleType, locationNodeId: node.id,
        attackerArmies: snapshotSides[0].armies,
        defenderArmies: snapshotSides[1].armies,
        seed: turnNumber * 1009 + groupIndex * 97
      }, BATTLE_INTEGRATION_RULES_V1);
    }
    if (!encounter.ok) continue;
    const positions = Object.fromEntries(all.map((army) => [army.id, army.currentNodeId]));
    const battle = {
      id: battleId, locationNodeId: node.id, battleType,
      seed: encounter.encounter.seed, detectedTurn: turnNumber,
      routeCrossing, encounterDay: group.day, armyPositionNodeIds: positions,
      status: "awaiting_resolution",
      ...(snapshotSides.length > 2 ? {
        factionArmyIds: snapshotSides.map((side) => ({
          factionId: side.factionId, armyIds: side.armies.map((army) => army.id)
        }))
      } : {
        attackerFactionId: snapshotSides[0].factionId,
        defenderFactionId: snapshotSides[1].factionId,
        attackerArmyIds: snapshotSides[0].armies.map((army) => army.id),
        defenderArmyIds: snapshotSides[1].armies.map((army) => army.id),
        attackerArmyId: snapshotSides[0].armies[0].id,
        defenderArmyId: snapshotSides[1].armies[0].id
      })
    };
    pending.push(battle);
    created.push(battle);
    all.forEach((army) => claimed.add(army.id));
    groupIndex += 1;
  }
  return { ok: true, pendingBattles: pending, created };
}

function defeatedGeneralFate(general, battleId) {
  const war = Math.max(0, Math.min(100, Number(general.stats?.war ?? 50)));
  const intelligence = Math.max(0, Math.min(100, Number(general.stats?.intelligence ?? 50)));
  const captureChance = Math.max(0.15, Math.min(0.85, (war + intelligence) / 200));
  let hash = 2166136261;
  for (const char of String(battleId) + ":" + general.id) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  const roll = (hash >>> 0) / 4294967296;
  return roll < captureChance ? "captured" : "dead";
}

function applyTacticalReport(result, report, armies, generals) {
  if (!report || ![1, 2].includes(report.schemaVersion) || report.battleId !== result.battleId ||
      !report.armyResults || typeof report.armyResults !== "object") return;
  const applyMember = (member) => {
    const tactical = report.armyResults[member.armyId];
    const army = armies.find((item) => item.id === member.armyId);
    if (!tactical || !army) return;
    const ratio = Math.max(0, Math.min(1, tactical.lossRatio));
    const entries = Object.entries(army.troops ?? {});
    const targetLoss = Math.max(0, Math.min(entries.reduce((sum, [, count]) => sum + count, 0),
      Math.round(entries.reduce((sum, [, count]) => sum + count, 0) * ratio)));
    const allocations = entries.map(([type, count]) => ({
      type, count, lost: Math.floor(count * ratio), fraction: count * ratio - Math.floor(count * ratio)
    }));
    let remaining = targetLoss - allocations.reduce((sum, item) => sum + item.lost, 0);
    allocations.sort((a, b) => b.fraction - a.fraction || a.type.localeCompare(b.type));
    for (const item of allocations) if (remaining > 0 && item.lost < item.count) { item.lost += 1; remaining -= 1; }
    member.survivors = {};
    member.casualties = {};
    for (const item of allocations) {
      member.casualties[item.type] = item.lost;
      member.survivors[item.type] = item.count - item.lost;
    }
    member.casualtyCount = Object.values(member.casualties).reduce((sum, count) => sum + count, 0);
    member.morale = Math.max(0, Math.min(100, Math.round(tactical.morale)));
    const annihilated = Object.values(member.survivors).reduce((sum, count) => sum + count, 0) === 0;
    if (annihilated) {
      const sourceArmy = armies.find((item) => item.id === member.armyId);
      const generalIds = [sourceArmy?.commanderGeneralId, ...(sourceArmy?.deputyGeneralIds ?? [])].filter(Boolean);
      const updates = (member.generalUpdates ?? []).filter((update) => !generalIds.includes(update.generalId));
      const fates = (member.officerFates ?? []).filter((fate) => !generalIds.includes(fate.generalId));
      const incapacitated = new Set(member.incapacitatedGeneralIds ?? []);
      for (const generalId of generalIds) {
        const general = generals.find((item) => item.id === generalId);
        if (!general || ["dead", "captured"].includes(general.status)) continue;
        const status = defeatedGeneralFate(general, result.battleId);
        const captorFactionId = result.winnerFactionId ?? (result.sides?.[result.winner]?.factionId ?? null);
        const location = status === "captured"
          ? { type: "prisoner", id: captorFactionId }
          : { type: "dead", id: null };
        updates.push({ generalId, status, location });
        fates.push({ generalId, status });
        incapacitated.add(generalId);
      }
      member.generalUpdates = updates;
      member.officerFates = fates;
      member.incapacitatedGeneralIds = [...incapacitated];
      member.tacticalDefeated = true;
      member.retreat = true;
    }
    member.retreat = annihilated || tactical.defeated || (report.winnerFactionId && army.factionId !== report.winnerFactionId);
    member.tacticalDefeated = annihilated || tactical.defeated;
    const tacticalGenerals = annihilated ? [] : Object.entries(report.generalResults ?? {})
      .filter(([, hero]) => hero && hero.armyId === member.armyId);
    if (tacticalGenerals.length) {
      const incapacitated = new Set(member.incapacitatedGeneralIds ?? []);
      let updates = [...(member.generalUpdates ?? [])];
      let fates = [...(member.officerFates ?? [])];
      for (const [generalId, hero] of tacticalGenerals) {
        const isIncapacitated = hero.incapacitated === true || Number(hero.remainingHp) <= 0;
        if (!tactical.defeated && !isIncapacitated) {
          incapacitated.delete(generalId);
          updates = updates.filter((update) => update.generalId !== generalId);
          fates = fates.filter((fate) => fate.generalId !== generalId);
          continue;
        }
        if (!isIncapacitated) continue;
        incapacitated.add(generalId);
        if (!updates.some((update) => update.generalId === generalId)) {
          const general = generals.find((item) => item.id === generalId);
          if (general) {
            updates.push({ generalId, status: "wounded", location: { ...(general.location ?? { type: "army", id: member.armyId }) } });
            if (!fates.some((fate) => fate.generalId === generalId)) fates.push({ generalId, status: "wounded" });
          }
        }
      }
      member.incapacitatedGeneralIds = [...incapacitated];
      member.generalUpdates = updates;
      member.officerFates = fates;
    }  };
  if (Array.isArray(result.factions)) {
    for (const side of result.factions) {
      for (const member of side.armies ?? []) applyMember(member);
      side.casualtyCount = (side.armies ?? []).reduce((sum, member) => sum + member.casualtyCount, 0);
      side.winner = side.factionId === report.winnerFactionId;
      side.retreat = !side.winner;
    }
    if (report.winnerFactionId) result.winnerFactionId = report.winnerFactionId;
  } else if (result.sides) {
    for (const side of Object.values(result.sides)) {
      for (const member of side.armies ?? []) applyMember(member);
      if (side.armyId) applyMember(side);
      if (Array.isArray(side.armies)) side.casualtyCount = side.armies.reduce((sum, member) => sum + member.casualtyCount, 0);
      if (side.factionId) side.retreat = report.winnerFactionId ? side.factionId !== report.winnerFactionId : side.retreat;
    }
    const winningSide = Object.entries(result.sides).find(([, side]) =>
      side.factionId === report.winnerFactionId || side.armies?.some((member) =>
        armies.find((army) => army.id === member.armyId)?.factionId === report.winnerFactionId));
    if (winningSide) result.winner = winningSide[0];
  }
  result.rounds = report.rounds;
  result.tacticalReport = report;
}

/** Resolve one legacy two-army or current multi-army battle atomically. */
export function resolvePendingStrategicBattle(state, battleId, rules) {
  if (!state || !Array.isArray(state.armies) || !Array.isArray(state.generals) ||
      !Array.isArray(state.pendingBattles)) return { ok: false, error: "INVALID_GAME_BATTLE_STATE" };
  const battleIndex = state.pendingBattles.findIndex((battle) => battle.id === battleId);
  if (battleIndex < 0) return { ok: false, error: "PENDING_BATTLE_NOT_FOUND" };
  const pending = state.pendingBattles[battleIndex];
  const isMultiFaction = Array.isArray(pending.factionArmyIds);
  const isMultiArmy = Array.isArray(pending.attackerArmyIds) || Array.isArray(pending.defenderArmyIds);
  const factionArmyIds = isMultiFaction ? pending.factionArmyIds : null;
  const attackerIds = pending.attackerArmyIds ?? (pending.attackerArmyId ? [pending.attackerArmyId] : []);
  const defenderIds = pending.defenderArmyIds ?? (pending.defenderArmyId ? [pending.defenderArmyId] : []);
  const ids = isMultiFaction ? factionArmyIds.flatMap((side) => side.armyIds ?? []) : [...attackerIds, ...defenderIds];
  if (ids.length < (isMultiFaction ? 3 : 2) || new Set(ids).size !== ids.length) {
    return { ok: false, error: "INVALID_BATTLE_PARTICIPANTS" };
  }
  const participants = ids.map((id) => state.armies.find((army) => army.id === id));
  if (participants.some((army) => !army)) return { ok: false, error: "BATTLE_ARMIES_NO_LONGER_PRESENT" };
  const routeCrossing = pending.routeCrossing === true;
  if (routeCrossing && participants.some((army) =>
    army.currentNodeId !== pending.armyPositionNodeIds?.[army.id])) {
    return { ok: false, error: "BATTLE_ARMIES_NO_LONGER_PRESENT" };
  }
  if (!routeCrossing && participants.some((army) => army.currentNodeId !== pending.locationNodeId)) {
    return { ok: false, error: "BATTLE_ARMIES_NO_LONGER_PRESENT" };
  }
  const snapshot = participants.map((army) => routeCrossing
    ? { ...army, currentNodeId: pending.locationNodeId } : army);
  const byId = new Map(snapshot.map((army) => [army.id, army]));
  let resolved;
  let applied;
  if (isMultiFaction) {
    const factionArmies = factionArmyIds.map((side) => ({
      factionId: side.factionId, armies: side.armyIds.map((id) => byId.get(id))
    }));
    const encounter = createMultiFactionBattleEncounter({
      battleId: pending.id, battleType: pending.battleType,
      locationNodeId: pending.locationNodeId, factionArmies, seed: pending.seed
    }, rules);
    if (!encounter.ok) return encounter;
    resolved = resolveMultiFactionBattleEncounter(encounter.encounter, state.generals, rules);
    if (!resolved.ok) return resolved;
    applyTacticalReport(resolved.result, pending.tacticalReport, state.armies, state.generals);
    applied = applyMultiFactionBattleResultToArmies(state.armies, resolved.result, state.generals);
  } else if (isMultiArmy) {
    const encounter = createMultiArmyBattleEncounter({
      battleId: pending.id, battleType: pending.battleType,
      locationNodeId: pending.locationNodeId,
      attackerArmies: attackerIds.map((id) => byId.get(id)),
      defenderArmies: defenderIds.map((id) => byId.get(id)), seed: pending.seed
    }, rules);
    if (!encounter.ok) return encounter;
    resolved = resolveMultiArmyBattleEncounter(encounter.encounter, state.generals, rules);
    if (!resolved.ok) return resolved;
    applyTacticalReport(resolved.result, pending.tacticalReport, state.armies, state.generals);
    applied = applyMultiArmyBattleResultToArmies(state.armies, resolved.result, state.generals);
  } else {
    const encounter = createBattleEncounter({
      battleId: pending.id, battleType: pending.battleType,
      locationNodeId: pending.locationNodeId,
      attackerArmy: byId.get(attackerIds[0]), defenderArmy: byId.get(defenderIds[0]), seed: pending.seed
    }, rules);
    if (!encounter.ok) return encounter;
    resolved = resolveBattleEncounter(encounter.encounter, state.generals, rules);
    if (!resolved.ok) return resolved;
    applyTacticalReport(resolved.result, pending.tacticalReport, state.armies, state.generals);
    applied = applyBattleResultToArmies(state.armies, resolved.result, state.generals);
  }
  if (!applied.ok) return applied;
  const nextState = {
    ...state, armies: applied.armies, generals: applied.generals,
    pendingBattles: state.pendingBattles.filter((battle) => battle.id !== battleId),
    battleHistory: [...(state.battleHistory ?? []), resolved.result]
  };
  return { ok: true, state: nextState, result: resolved.result, reports: applied.reports };
}
