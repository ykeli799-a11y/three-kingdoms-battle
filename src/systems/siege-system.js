import { createBattleEncounter, resolveBattleEncounter, applyBattleResultToArmies } from "./battle-integration-system.js";
import { BATTLE_INTEGRATION_RULES_V1 } from "../data/battle-integration-rules.js";
import { CITY_SIEGE_RULES_V1 } from "../data/city-siege-rules.js";

const total = (troops) => Object.values(troops ?? {}).reduce((sum, count) => sum + count, 0);
const cloneTroops = (troops) => Object.fromEntries(Object.entries(troops ?? {}).map(([kind, count]) => [kind, count]));

function cityNodeForArmy(worldMap, army) {
  return worldMap.nodes.find((node) => node.id === army.currentNodeId && node.type === "city" && node.cityId) ?? null;
}

/** Create one saved siege record for each hostile army that arrives at an owned city. */
export function detectCitySieges(armies, cities, worldMap, existingSieges = [], turnNumber = 1) {
  if (!Array.isArray(armies) || !Array.isArray(cities)) {
    return { ok: false, error: "INVALID_SIEGE_SCAN_INPUT" };
  }
  if (armies.length === 0) return { ok: true, armies: [], pendingSieges: [...(Array.isArray(existingSieges) ? existingSieges : [])], created: [] };
  if (!worldMap || !Array.isArray(worldMap.nodes)) return { ok: false, error: "INVALID_SIEGE_SCAN_INPUT" };
  const pendingSieges = [...(Array.isArray(existingSieges) ? existingSieges : [])];
  const known = new Set(pendingSieges.map((siege) => siege.id));
  const created = [];
  const nextArmies = armies.map((army) => ({ ...army, troops: cloneTroops(army.troops) }));
  for (let index = 0; index < nextArmies.length; index += 1) {
    const army = nextArmies[index];
    if (!army || total(army.troops) <= 0 || ["retreating", "leaderless", "destroyed", "disbanded"].includes(army.status)) continue;
    const node = cityNodeForArmy(worldMap, army);
    if (!node) continue;
    const city = cities.find((item) => item.id === node.cityId);
    if (!city || !city.ownerFactionId || city.ownerFactionId === army.factionId) continue;
    const id = "siege_" + turnNumber + "_" + city.id + "_" + army.id;
    if (known.has(id) || pendingSieges.some((siege) => siege.cityId === city.id && siege.attackerArmyId === army.id && siege.status === "active")) continue;
    const siege = {
      id, cityId: city.id, cityNodeId: node.id,
      attackerArmyId: army.id, attackerFactionId: army.factionId,
      defenderFactionId: city.ownerFactionId, startedTurn: turnNumber,
      progress: 0, status: "active", assaultCount: 0,
      initialGarrison: total(city.garrison), lastAction: null
    };
    pendingSieges.push(siege);
    created.push(siege);
    army.status = "besieging";
  }
  return { ok: true, armies: nextArmies, pendingSieges, created };
}

function changeCityOwner(cities, factions, city, newFactionId) {
  const nextCities = cities.map((item) => item.id === city.id
    ? { ...item, ownerFactionId: newFactionId, fortification: Math.max(0, Math.floor((item.fortification ?? 0) * 0.35)) }
    : item);
  const nextFactions = (factions ?? []).map((faction) => {
    const cityIds = new Set(Array.isArray(faction.cityIds)
      ? faction.cityIds
      : cities.filter((item) => item.ownerFactionId === faction.id).map((item) => item.id));
    if (faction.id === city.ownerFactionId) cityIds.delete(city.id);
    if (faction.id === newFactionId) cityIds.add(city.id);
    return { ...faction, cityIds: [...cityIds] };
  });
  return { cities: nextCities, factions: nextFactions };
}

function captureCity(state, siege, city, attacker, generals) {
  const defenders = (city.generalIds ?? []).filter((id) => {
    const general = generals.find((item) => item.id === id);
    return general && general.factionId === city.ownerFactionId && general.status !== "dead";
  });
  const nextGenerals = generals.map((general) => defenders.includes(general.id)
    ? { ...general, status: "captured", location: { type: "prisoner", id: siege.attackerFactionId } }
    : general);
  const nextCity = {
    ...city, ownerFactionId: siege.attackerFactionId,
    garrison: cloneTroops(city.garrison),
    generalIds: (city.generalIds ?? []).filter((id) => !defenders.includes(id)),
    governorGeneralId: null,
    fortification: Math.max(0, Math.floor((city.fortification ?? 0) * 0.35))
  };
  const citySieges = state.pendingSieges.filter((item) => item.cityId === city.id);
  const citySiegeIds = new Set(citySieges.map((item) => item.id));
  const nextArmies = state.armies.map((army) => {
    if (army.id === attacker.id) {
      return { ...army, currentNodeId: siege.cityNodeId, destinationNodeId: null, routeNodeIds: [], routeEdgeIds: [], routeSegmentIndex: 0, routeSegmentProgressKm: 0, status: "stationed", occupationCityId: city.id };
    }
    const competingSiege = citySieges.find((item) => item.attackerArmyId === army.id);
    if (!competingSiege) return army;
    return army.factionId === siege.attackerFactionId
      ? { ...army, status: "stationed", occupationCityId: city.id }
      : { ...army, status: "retreating", occupationCityId: null };
  });
  const ownership = changeCityOwner(state.cities.map((item) => item.id === city.id ? nextCity : item), state.factions, city, siege.attackerFactionId);
  return {
    ...state, ...ownership, cities: ownership.cities.map((item) => item.id === city.id ? nextCity : item),
    armies: nextArmies, generals: nextGenerals,
    pendingSieges: state.pendingSieges.filter((item) => !citySiegeIds.has(item.id))
  };
}

/**
 * Resolve an assault or a quarter of continued siege. City garrison remains city data;
 * the temporary defender army is never inserted into state.armies.
 */
export function resolvePendingSiege(state, siegeId, action, rules = BATTLE_INTEGRATION_RULES_V1) {
  if (!state || !Array.isArray(state.cities) || !Array.isArray(state.armies) ||
      !Array.isArray(state.generals) || !Array.isArray(state.pendingSieges)) {
    return { ok: false, error: "INVALID_SIEGE_STATE" };
  }
  const siege = state.pendingSieges.find((item) => item.id === siegeId && item.status === "active");
  if (!siege) return { ok: false, error: "SIEGE_NOT_FOUND" };
  const city = state.cities.find((item) => item.id === siege.cityId);
  const attacker = state.armies.find((item) => item.id === siege.attackerArmyId);
  if (!city || !attacker || city.ownerFactionId !== siege.defenderFactionId ||
      attacker.factionId !== siege.attackerFactionId || attacker.currentNodeId !== siege.cityNodeId) {
    return { ok: false, error: "SIEGE_PARTICIPANTS_INVALID" };
  }
  if (action === "withdraw") {
    const armies = state.armies.map((army) => army.id === attacker.id ? { ...army, status: "retreating", occupationCityId: null } : army);
    return { ok: true, state: { ...state, armies, pendingSieges: state.pendingSieges.filter((item) => item.id !== siege.id) }, outcome: "withdrawn" };
  }
  if (action === "continue") {
    if (siege.lastContinuedTurn === (state.turn?.turnNumber ?? siege.startedTurn)) {
      return { ok: false, error: "SIEGE_ALREADY_ADVANCED_THIS_TURN" };
    }
    const foodCost = Math.max(1, Math.ceil(total(city.garrison) / 1000) * CITY_SIEGE_RULES_V1.quarterlyFoodPerThousandGarrison);
    const availableFood = Math.max(0, city.food ?? 0);
    const hasFood = availableFood >= foodCost;
    const nextGarrison = cloneTroops(city.garrison);
    let attrition = 0;
    if (!hasFood) {
      for (const [kind, count] of Object.entries(nextGarrison)) {
        const lost = Math.min(count, Math.ceil(count * CITY_SIEGE_RULES_V1.starvationLossRate));
        nextGarrison[kind] -= lost;
        attrition += lost;
      }
    }
    const nextCity = { ...city, food: Math.max(0, availableFood - Math.min(availableFood, foodCost)), garrison: nextGarrison };
    const nextSiege = { ...siege, progress: siege.progress + (hasFood ? CITY_SIEGE_RULES_V1.suppliedProgressGain : CITY_SIEGE_RULES_V1.starvationProgressGain), lastAction: "continue", lastAttrition: attrition, lastContinuedTurn: state.turn?.turnNumber ?? siege.startedTurn };
    let nextState = {
      ...state,
      cities: state.cities.map((item) => item.id === city.id ? nextCity : item),
      pendingSieges: state.pendingSieges.map((item) => item.id === siege.id ? nextSiege : item)
    };
    if (total(nextGarrison) === 0) {
      nextState = captureCity(nextState, nextSiege, nextCity, attacker, state.generals);
      return { ok: true, state: nextState, outcome: "captured_by_starvation", attrition, foodCost: hasFood ? foodCost : 0 };
    }
    return { ok: true, state: nextState, outcome: "continued", attrition, foodCost: hasFood ? foodCost : 0 };
  }
  if (action !== "assault") return { ok: false, error: "UNSUPPORTED_SIEGE_ACTION" };

  const defenderTroops = cloneTroops(city.garrison);
  if (total(defenderTroops) <= 0) {
    const nextState = captureCity(state, siege, city, attacker, state.generals);
    return { ok: true, state: nextState, outcome: "captured", result: null };
  }
  const defenderGeneral = state.generals
    .filter((general) => (city.generalIds ?? []).includes(general.id) && general.factionId === city.ownerFactionId && general.status !== "dead" && general.status !== "captured")
    .sort((a, b) => (b.id === city.governorGeneralId ? 1 : 0) - (a.id === city.governorGeneralId ? 1 : 0) ||
      (b.stats?.leadership ?? 0) - (a.stats?.leadership ?? 0))[0];
  const defender = {
    id: "garrison_" + city.id, factionId: city.ownerFactionId,
    originCityId: city.id, currentNodeId: siege.cityNodeId,
    commanderGeneralId: defenderGeneral?.id ?? null, deputyGeneralIds: [],
    troops: defenderTroops, morale: city.publicOrder ?? 65,
    fortification: city.fortification ?? 0, status: "stationed"
  };
  const assaultRules = {
    ...rules,
    terrainDefense: { ...rules.terrainDefense, city_siege: 1 + Math.min(100, city.fortification ?? 0) / 100 }
  };
  const encounter = createBattleEncounter({
    battleId: siege.id + "_assault_" + (siege.assaultCount + 1),
    battleType: "city_siege", locationNodeId: siege.cityNodeId,
    attackerArmy: attacker, defenderArmy: defender,
    seed: (state.turn?.turnNumber ?? siege.startedTurn) * 7919 + siege.assaultCount * 101 + city.id.length
  }, assaultRules);
  if (!encounter.ok) return encounter;
  const resolved = resolveBattleEncounter(encounter.encounter, state.generals, assaultRules);
  if (!resolved.ok) return resolved;
  const applied = applyBattleResultToArmies([attacker, defender], resolved.result, state.generals);
  if (!applied.ok) return applied;
  const attackerAfter = applied.armies.find((army) => army.id === attacker.id);
  const defenderAfter = applied.armies.find((army) => army.id === defender.id);
  const nextCity = {
    ...city, garrison: cloneTroops(defenderAfter.troops),
    fortification: Math.max(0, (city.fortification ?? 0) - CITY_SIEGE_RULES_V1.assaultFortificationDamage),
    food: Math.max(0, (city.food ?? 0) - Math.max(100, Math.ceil(total(defenderTroops) / 1000) * CITY_SIEGE_RULES_V1.assaultFoodCostPerThousandGarrison))
  };
  const nextSiege = { ...siege, assaultCount: siege.assaultCount + 1, progress: Math.min(100, siege.progress + CITY_SIEGE_RULES_V1.assaultProgressGain), lastAction: "assault" };
  const attackerRepulsed = resolved.result.sides.attacker.retreat;
  let nextState = {
    ...state,
    cities: state.cities.map((item) => item.id === city.id ? nextCity : item),
    armies: state.armies.map((army) => army.id === attacker.id
      ? { ...attackerAfter, status: attackerRepulsed ? "retreating" : "besieging" }
      : army),
    generals: applied.generals,
    pendingSieges: attackerRepulsed
      ? state.pendingSieges.filter((item) => item.id !== siege.id)
      : state.pendingSieges.map((item) => item.id === siege.id ? nextSiege : item),
    battleHistory: [...(state.battleHistory ?? []), resolved.result]
  };
  if (total(defenderAfter.troops) === 0) {
    nextState = captureCity(nextState, nextSiege, nextCity, attackerAfter, applied.generals);
    return { ok: true, state: nextState, outcome: "captured", result: resolved.result };
  }
  return { ok: true, state: nextState, outcome: resolved.result.winner === "attacker" ? "assault_success_defenders_hold" : "assault_repulsed", result: resolved.result };
}
