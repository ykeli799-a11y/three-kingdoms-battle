import { calculateCityEconomy, calculateCityGovernance } from "./economy-system.js";
import { findRoute } from "../map/geography.js";

const DEVELOPMENT_OFFICER_SPECIALTIES = Object.freeze({
  DEVELOP_AGRICULTURE: "politics",
  DEVELOP_COMMERCE: "charisma",
  RESTORE_PUBLIC_ORDER: "charisma",
  UPGRADE_FORTIFICATION: "intelligence"
});

function bestDevelopmentOfficer(city, generals, commandType, usedIds) {
  const specialty = DEVELOPMENT_OFFICER_SPECIALTIES[commandType];
  if (!specialty || !Array.isArray(generals) || !Array.isArray(city.generalIds)) return null;
  return city.generalIds
    .map((id) => generals.find((general) => general.id === id))
    .filter((general) => general && general.factionId === city.ownerFactionId &&
      general.location?.type === "city" && general.location.id === city.id &&
      ["available", "assigned"].includes(general.status) && !usedIds.has(general.id))
    .sort((left, right) =>
      (Number(right.stats?.[specialty]) || 0) - (Number(left.stats?.[specialty]) || 0) ||
      left.id.localeCompare(right.id)
    )[0] ?? null;
}
function estimateRouteTravelDays(route, worldMap, movementRules) {
  if (!route?.ok || !Array.isArray(route.edgeIds) ||
      movementRules?.schemaVersion !== 1 ||
      !Number.isFinite(movementRules.baseSpeedKmPerDay) ||
      movementRules.baseSpeedKmPerDay <= 0) return Number.POSITIVE_INFINITY;
  const edgeById = new Map(worldMap.edges.map((edge) => [edge.id, edge]));
  let days = 0;
  for (const edgeId of route.edgeIds) {
    const edge = edgeById.get(edgeId);
    if (!edge) return Number.POSITIVE_INFINITY;
    const multiplier = movementRules.routeKindSpeedMultipliers?.[edge.routeKind] ??
      movementRules.defaultRouteKindMultiplier;
    if (!Number.isFinite(multiplier) || multiplier <= 0) return Number.POSITIVE_INFINITY;
    days += edge.distanceKm / (movementRules.baseSpeedKmPerDay * multiplier);
  }
  return days;
}

function estimateArmyArrivalDaysAtRouteNode(army, routeNodeIndex, worldMap, movementRules) {
  if (!Array.isArray(army.routeNodeIds) || !Array.isArray(army.routeEdgeIds) ||
      !Number.isSafeInteger(army.routeSegmentIndex) ||
      routeNodeIndex <= army.routeSegmentIndex ||
      routeNodeIndex >= army.routeNodeIds.length) return Number.POSITIVE_INFINITY;
  const edgeById = new Map(worldMap.edges.map((edge) => [edge.id, edge]));
  let days = 0;
  for (let index = army.routeSegmentIndex; index < routeNodeIndex; index += 1) {
    const edge = edgeById.get(army.routeEdgeIds[index]);
    if (!edge) return Number.POSITIVE_INFINITY;
    const multiplier = movementRules.routeKindSpeedMultipliers?.[edge.routeKind] ??
      movementRules.defaultRouteKindMultiplier;
    if (!Number.isFinite(multiplier) || multiplier <= 0) return Number.POSITIVE_INFINITY;
    const progress = index === army.routeSegmentIndex
      ? Math.max(0, army.routeSegmentProgressKm ?? 0) : 0;
    const remaining = Math.max(0, edge.distanceKm - progress);
    days += remaining / (movementRules.baseSpeedKmPerDay * multiplier);
  }
  return days;
}

function hasFoodForRoute(army, route, worldMap, movementRules) {
  if (!army || !route?.ok || !Array.isArray(route.edgeIds) ||
      movementRules?.schemaVersion !== 1 || !Number.isFinite(movementRules.baseSpeedKmPerDay) ||
      movementRules.baseSpeedKmPerDay <= 0) return false;
  const edgeById = new Map(worldMap.edges.map((edge) => [edge.id, edge]));
  let travelDaysExact = 0;
  for (const edgeId of route.edgeIds) {
    const edge = edgeById.get(edgeId);
    if (!edge || !Number.isFinite(edge.distanceKm) || edge.distanceKm < 0) return false;
    const multiplier = movementRules.routeKindSpeedMultipliers?.[edge.routeKind] ??
      movementRules.defaultRouteKindMultiplier;
    if (!Number.isFinite(multiplier) || multiplier <= 0) return false;
    travelDaysExact += edge.distanceKm / (movementRules.baseSpeedKmPerDay * multiplier);
  }
  const troopCount = Object.values(army.troops ?? {}).reduce((sum, count) => sum + count, 0);
  const dailyFood = Math.ceil(troopCount / 1000 * movementRules.foodPer1000TroopsPerDay);
  const travelDays = Math.ceil(travelDaysExact);
  // Keep two extra days of provisions so a route is not planned at the exact
  // point where a minor delay would strand the army.
  const requiredFood = dailyFood * (travelDays + 2);
  return Number.isFinite(army.food) && army.food >= requiredFood;
}


/**
 * Plan one faction's deterministic quarterly governance orders.
 * The planner is pure: it never changes the supplied game state.
 */
export function planFactionOrders(state, factionId, economyRules, developmentRules, aiRules, militaryRules = null, movementRules = null, worldMap = null) {
  if (!state || !Array.isArray(state.cities) || !Array.isArray(state.factions)) {
    return { ok: false, error: "INVALID_AI_STATE", orders: [], decisions: [] };
  }
  if (!factionId || !state.factions.some((faction) => faction.id === factionId)) {
    return { ok: false, error: "AI_FACTION_NOT_FOUND", orders: [], decisions: [] };
  }
  if (factionId === state.playerFactionId) {
    return { ok: true, factionId, orders: [], decisions: [], skipped: "PLAYER_CONTROLLED_FACTION" };
  }
  if (aiRules?.schemaVersion !== 1 || developmentRules?.schemaVersion !== 1) {
    return { ok: false, error: "INVALID_AI_RULES", orders: [], decisions: [] };
  }

  const candidates = [];
  const hostileCities = state.cities.filter((city) => city.ownerFactionId && city.ownerFactionId !== factionId);
  if (movementRules?.schemaVersion === 1 && worldMap && Array.isArray(state.armies)) {
    const busyArmyIds = new Set([
      ...(state.pendingBattles ?? []).flatMap((battle) => [battle.attackerArmyId, battle.defenderArmyId]),
      ...(state.pendingSieges ?? []).filter((siege) => siege.status === "active").map((siege) => siege.attackerArmyId)
    ]);
    // Reserve objectives already under siege or assigned to an army in the field.
    // This prevents several AI armies from independently choosing the same city.
    const reservedTargetCityIds = new Set(
      (state.pendingSieges ?? [])
        .filter((siege) => siege.status === "active")
        .map((siege) => siege.cityId)
    );
    for (const army of state.armies) {
      if (army.factionId !== factionId || !army.destinationNodeId ||
          ["destroyed", "disbanded", "leaderless"].includes(army.status)) continue;
      const destination = worldMap.nodes.find((node) => node.id === army.destinationNodeId);
      if (destination?.cityId) reservedTargetCityIds.add(destination.cityId);
    }
    // Defensive response: an enemy army already marching toward an owned city
    // or actively besieging it takes precedence over opportunistic expansion.
    const cityByNodeId = new Map();
    for (const city of state.cities) {
      if (city.ownerFactionId !== factionId) continue;
      const nodeId = city.nodeId ?? worldMap.nodes.find((node) => node.type === "city" && node.cityId === city.id)?.id;
      if (nodeId) cityByNodeId.set(nodeId, city);
    }
    // Restore stranded field armies before assigning new missions.
    for (const army of state.armies
      .filter((item) => item.factionId === factionId && item.status === "out_of_supply" &&
        !busyArmyIds.has(item.id))
      .slice().sort((left, right) => left.id.localeCompare(right.id))) {
      const city = cityByNodeId.get(army.currentNodeId);
      if (!city || !Number.isSafeInteger(city.food) || !Number.isSafeInteger(army.food)) continue;
      const troopCount = Object.values(army.troops ?? {}).reduce((sum, count) => sum + count, 0);
      if (!Number.isSafeInteger(troopCount) || troopCount <= 0) continue;
      const dailyFood = Math.ceil(troopCount / 1000 * movementRules.foodPer1000TroopsPerDay);
      const capacity = dailyFood * movementRules.daysPerTurn;
      const reserve = Math.max(0, aiRules.armyFoodReserve ?? aiRules.foodReserve ?? 0);
      const surplus = Math.max(0, city.food - reserve);
      const foodAmount = Math.min(Math.max(0, capacity - army.food), surplus);
      if (!Number.isSafeInteger(foodAmount) || foodAmount <= 0) continue;
      candidates.push({
        priority: 120,
        cityId: city.id,
        order: { type: "SUPPLY_ARMY", armyId: army.id, cityId: city.id, foodAmount },
        reason: "軍隊在 " + city.name + " 斷糧停滯，優先從城糧庫安全餘糧補給 " + foodAmount + "，恢復行軍能力",
        estimatedCost: { gold: 0, food: foodAmount },
        targetCityId: null
      });
    }
    const threatenedCities = new Map();
    const addThreat = (city, enemyArmy) => {
      if (!city || !enemyArmy || enemyArmy.factionId === factionId ||
          ["destroyed", "disbanded", "leaderless", "retreating"].includes(enemyArmy.status)) return;
      const commander = state.generals?.find((general) => general.id === enemyArmy.commanderGeneralId);
      const troopCount = Object.values(enemyArmy.troops ?? {}).reduce((sum, count) => sum + count, 0);
      if (troopCount <= 0) return;
      const enemyPower = troopCount * (1 + (commander?.stats?.leadership ?? 50) / 200 +
        (commander?.stats?.war ?? 50) / 400) * (0.5 + (enemyArmy.morale ?? 50) / 200);
      const current = threatenedCities.get(city.id) ?? {
        city, enemyPower: 0, enemyArmyIds: new Set()
      };
      if (current.enemyArmyIds.has(enemyArmy.id)) return;
      current.enemyPower += enemyPower;
      current.enemyArmyIds.add(enemyArmy.id);
      threatenedCities.set(city.id, current);
    };
    const enemyArmies = state.armies.filter((army) =>
      army.factionId !== factionId &&
      !["destroyed", "disbanded", "leaderless", "retreating"].includes(army.status)
    );
    for (const enemyArmy of enemyArmies) {
      const threatenedCity = cityByNodeId.get(enemyArmy.destinationNodeId);
      if (!threatenedCity || !["marching", "out_of_supply"].includes(enemyArmy.status)) continue;
      addThreat(threatenedCity, enemyArmy);
    }
    for (const siege of (state.pendingSieges ?? []).filter((item) => item.status === "active")) {
      const city = state.cities.find((item) => item.id === siege.cityId && item.ownerFactionId === factionId);
      const enemyArmy = state.armies.find((item) => item.id === siege.attackerArmyId);
      addThreat(city, enemyArmy);
    }
    // A defeated army must regroup at friendly territory before receiving
    // another offensive or defensive assignment. Retreating armies are not
    // treated as ready reserves while they are still exposed in the field.
    const recoveringArmyIds = new Set();
    const retreatingArmies = state.armies
      .filter((army) => army.factionId === factionId && army.status === "retreating" &&
        !busyArmyIds.has(army.id) &&
        Object.values(army.troops ?? {}).reduce((sum, count) => sum + count, 0) > 0)
      .slice()
      .sort((left, right) => left.id.localeCompare(right.id));
    for (const army of retreatingArmies) {
      const recoveryTargets = [];
      for (const city of state.cities) {
        if (city.ownerFactionId !== factionId) continue;
        const nodeId = city.nodeId ?? worldMap.nodes.find((node) => node.type === "city" && node.cityId === city.id)?.id;
        if (!nodeId || nodeId === army.currentNodeId) continue;
        const route = findRoute(worldMap, army.currentNodeId, nodeId);
        if (!route.ok) continue;
        recoveryTargets.push({ city, nodeId, distanceKm: route.distanceKm });
      }
      recoveryTargets.sort((left, right) =>
        left.distanceKm - right.distanceKm || left.city.id.localeCompare(right.city.id)
      );
      const target = recoveryTargets[0];
      if (!target) continue;
      recoveringArmyIds.add(army.id);
      candidates.push({
        priority: 108,
        cityId: target.city.id,
        order: { type: "MOVE_ARMY", armyId: army.id, destinationNodeId: target.nodeId },
        reason: "部隊戰敗撤退，先沿道路返回 " + target.city.name + " 整補",
        estimatedCost: { gold: 0, food: 0 },
        targetCityId: null
      });
    }
    const defendingArmyIds = new Set();
    const defenseAssignedCityIds = new Set();
    const availableDefenders = state.armies
      .filter((army) => army.factionId === factionId &&
        ["stationed", "arrived"].includes(army.status) &&
        !busyArmyIds.has(army.id) &&
        Object.values(army.troops ?? {}).reduce((sum, count) => sum + count, 0) > 0)
      .map((army) => {
        const troopCount = Object.values(army.troops ?? {}).reduce((sum, count) => sum + count, 0);
        const commander = state.generals?.find((general) => general.id === army.commanderGeneralId);
        const power = troopCount * (1 + (commander?.stats?.leadership ?? 50) / 200 +
          (commander?.stats?.war ?? 50) / 400) * (0.5 + (army.morale ?? 50) / 200);
        return { army, power };
      });
    // Resolve the most dangerous threatened city first. Aggregate all hostile
    // columns targeting it, then dispatch the smallest reachable friendly group
    // that can restore the 15% safety margin. If no available group can fully
    // restore the margin, send the reachable force rather than leave the city
    // entirely unsupported.
    const orderedThreats = [...threatenedCities.values()]
      .sort((left, right) => right.enemyPower - left.enemyPower ||
        left.city.id.localeCompare(right.city.id));
    for (const threat of orderedThreats) {
      const { city, enemyPower } = threat;
      const nodeId = city.nodeId ??
        worldMap.nodes.find((node) => node.type === "city" && node.cityId === city.id)?.id;
      if (!nodeId) continue;
      const cityGarrison = Object.values(city.garrison ?? {}).reduce((sum, count) => sum + count, 0);
      const totalDefense = cityGarrison * (1 + (city.fortification ?? 0) / 150) *
        (0.8 + (city.publicOrder ?? 60) / 500);
      const requiredDefense = enemyPower * 1.15;
      if (totalDefense >= requiredDefense) continue;
      const reachableDefenders = availableDefenders
        .filter((item) => !defendingArmyIds.has(item.army.id) &&
          item.army.currentNodeId !== nodeId)
        .map((item) => {
          const route = findRoute(worldMap, item.army.currentNodeId, nodeId);
          return route.ok && hasFoodForRoute(item.army, route, worldMap, movementRules)
            ? { ...item, distanceKm: route.distanceKm } : null;
        })
        .filter(Boolean)
        .sort((left, right) => left.distanceKm - right.distanceKm ||
          right.power - left.power || left.army.id.localeCompare(right.army.id));
      const selectedDefenders = [];
      let projectedDefense = totalDefense;
      for (const item of reachableDefenders) {
        selectedDefenders.push(item);
        projectedDefense += item.power;
        if (projectedDefense >= requiredDefense) break;
      }
      if (selectedDefenders.length === 0) continue;
      const canSecureCity = projectedDefense >= requiredDefense;
      for (const item of selectedDefenders) {
        defendingArmyIds.add(item.army.id);
        candidates.push({
          priority: 110,
          cityId: city.id,
          order: { type: "MOVE_ARMY", armyId: item.army.id, destinationNodeId: nodeId },
          reason: selectedDefenders.length > 1
            ? (canSecureCity
              ? "敵軍多路合攻，集中野戰軍合力回防 " + city.name
              : "敵軍多路合攻，調集可用野戰軍支援 " + city.name)
            : "敵軍正向我方城池推進，調派野戰軍回防 " + city.name,
          estimatedCost: { gold: 0, food: 0 },
          targetCityId: city.id
        });
      }
      defenseAssignedCityIds.add(city.id);
    }

    // Plan the offensive front as a whole. A city may receive a coordinated
    // force when no single army is strong enough, but only one group is formed
    // for each objective and each army receives at most one order.
    const availableFieldArmies = state.armies
      .filter((army) => army.factionId === factionId &&
        !defendingArmyIds.has(army.id) && !recoveringArmyIds.has(army.id) &&
        !busyArmyIds.has(army.id) && ["stationed", "arrived"].includes(army.status))
      .map((army) => {
        const troopCount = Object.values(army.troops ?? {}).reduce((sum, count) => sum + count, 0);
        const commander = state.generals?.find((general) => general.id === army.commanderGeneralId);
        const leadership = commander?.stats?.leadership ?? 50;
        const war = commander?.stats?.war ?? 50;
        const power = troopCount * (1 + leadership / 200 + war / 400) *
          (0.5 + (army.morale ?? 50) / 200);
        return { army, troopCount, power };
      })
      .filter((item) => item.troopCount > 0);

    // Keep one capable army in the strategic rear when the faction has enough
    // field forces to sustain both an active front and a reserve. This reserve
    // remains eligible for the defensive response above, but is not consumed
    // by routine offensives or campaign reinforcement.
    const frontlineThreatDistance = aiRules.frontlineThreatDistanceKm ?? 120;
    const rearReserveCandidates = availableFieldArmies
      .filter((item) => {
        const currentNode = worldMap.nodes.find((node) => node.id === item.army.currentNodeId);
        const currentCity = state.cities.find((city) =>
          city.id === currentNode?.cityId && city.ownerFactionId === factionId
        );
        if (!currentCity || !["stationed", "arrived"].includes(item.army.status)) return false;
        const nearestHostileDistance = hostileCities.reduce((nearest, hostileCity) => {
          const hostileNodeId = hostileCity.nodeId ??
            worldMap.nodes.find((node) => node.type === "city" && node.cityId === hostileCity.id)?.id;
          if (!hostileNodeId) return nearest;
          const route = findRoute(worldMap, item.army.currentNodeId, hostileNodeId);
          return route.ok ? Math.min(nearest, route.distanceKm) : nearest;
        }, Number.POSITIVE_INFINITY);
        return Number.isFinite(nearestHostileDistance) &&
          nearestHostileDistance > frontlineThreatDistance;
      })
      .sort((left, right) => right.power - left.power ||
        left.army.id.localeCompare(right.army.id));
    const strategicReserveArmyIds = new Set();
    if (availableFieldArmies.length >= 3 && rearReserveCandidates.length > 0) {
      strategicReserveArmyIds.add(rearReserveCandidates[0].army.id);
    }
    const fieldArmies = availableFieldArmies
      .filter((item) => !strategicReserveArmyIds.has(item.army.id))
      .sort((left, right) => right.power - left.power ||
        left.army.id.localeCompare(right.army.id));
    const assignedOffensiveArmyIds = new Set();

    // The assigned set is declared above so campaign support is reserved first.
    // Reinforce campaigns already in motion before opening a new front.
    // Their target is inferred from the stored destination/siege record, so no
    // additional save field or persistent campaign-role schema is required.
    const ongoingCampaigns = new Map();
    const armyPowerOf = (army) => {
      const troops = Object.values(army.troops ?? {}).reduce((sum, count) => sum + count, 0);
      const commander = state.generals?.find((general) => general.id === army.commanderGeneralId);
      return troops * (1 + (commander?.stats?.leadership ?? 50) / 200 +
        (commander?.stats?.war ?? 50) / 400) * (0.5 + (army.morale ?? 50) / 200);
    };
    // Intercept hostile columns before they pass a nearby strategic choke point.
    // Movement records the exact day each army reaches a node, allowing the
    // encounter resolver to catch opposing forces that cross the same pass
    // during one quarter even if they finish the season at different nodes.
    const ownedCityNodeIds = state.cities
      .filter((city) => city.ownerFactionId === factionId)
      .map((city) => city.nodeId ??
        worldMap.nodes.find((node) => node.type === "city" && node.cityId === city.id)?.id)
      .filter(Boolean);
    const interceptionThreats = new Map();
    for (const enemyArmy of state.armies) {
      if (enemyArmy.factionId === factionId || enemyArmy.status !== "marching" ||
          !Array.isArray(enemyArmy.routeNodeIds) || !Array.isArray(enemyArmy.routeEdgeIds) ||
          enemyArmy.routeSegmentIndex >= enemyArmy.routeEdgeIds.length) continue;
      for (let routeIndex = enemyArmy.routeSegmentIndex + 1;
        routeIndex < enemyArmy.routeNodeIds.length; routeIndex += 1) {
        const nodeId = enemyArmy.routeNodeIds[routeIndex];
        const node = worldMap.nodes.find((item) => item.id === nodeId);
        if (!node || !["pass", "river_crossing"].includes(node.type)) continue;
        const enemyArrivalDays = estimateArmyArrivalDaysAtRouteNode(
          enemyArmy, routeIndex, worldMap, movementRules
        );
        if (!Number.isFinite(enemyArrivalDays)) continue;
        const nearFriendlyTerritory = ownedCityNodeIds.some((cityNodeId) => {
          const route = findRoute(worldMap, nodeId, cityNodeId);
          return route.ok && route.distanceKm <= frontlineThreatDistance;
        });
        if (!nearFriendlyTerritory) continue;
        const threat = interceptionThreats.get(nodeId) ?? {
          node, enemyArmies: [], earliestArrivalDays: Number.POSITIVE_INFINITY
        };
        threat.enemyArmies.push({ army: enemyArmy, arrivalDays: enemyArrivalDays });
        threat.earliestArrivalDays = Math.min(threat.earliestArrivalDays, enemyArrivalDays);
        interceptionThreats.set(nodeId, threat);
      }
    }
    const orderedInterceptions = [...interceptionThreats.values()]
      .sort((left, right) =>
        left.earliestArrivalDays - right.earliestArrivalDays ||
        right.enemyArmies.length - left.enemyArmies.length ||
        left.node.id.localeCompare(right.node.id)
      );
    for (const threat of orderedInterceptions) {
      // The current battle resolver is a two-army encounter. Do not send a
      // lone interceptor into a pass occupied by multiple hostile columns.
      if (threat.enemyArmies.length !== 1) continue;
      const enemyArmy = threat.enemyArmies[0].army;
      const enemyCommander = state.generals?.find((general) =>
        general.id === enemyArmy.commanderGeneralId
      );
      const enemyTroops = Object.values(enemyArmy.troops ?? {}).reduce((sum, count) => sum + count, 0);
      const enemyPower = enemyTroops *
        (1 + (enemyCommander?.stats?.leadership ?? 50) / 200 +
          (enemyCommander?.stats?.war ?? 50) / 400) *
        (0.5 + (enemyArmy.morale ?? 50) / 200);
      const interceptors = fieldArmies
        .filter((item) => !assignedOffensiveArmyIds.has(item.army.id))
        .map((item) => {
          const route = findRoute(worldMap, item.army.currentNodeId, threat.node.id);
          const arrivalDays = estimateRouteTravelDays(route, worldMap, movementRules);
          const supplied = route.ok &&
            (route.edgeIds.length === 0 || hasFoodForRoute(item.army, route, worldMap, movementRules));
          return supplied && arrivalDays <= threat.earliestArrivalDays
            ? { ...item, route, arrivalDays } : null;
        })
        .filter((item) => item && item.power >= enemyPower * 1.1)
        .sort((left, right) =>
          left.arrivalDays - right.arrivalDays ||
          right.power - left.power ||
          left.army.id.localeCompare(right.army.id)
        );
      const interceptor = interceptors[0];
      if (!interceptor) continue;
      assignedOffensiveArmyIds.add(interceptor.army.id);
      candidates.push({
        priority: 106,
        cityId: interceptor.army.originCityId ?? interceptor.army.id,
        order: {
          type: "MOVE_ARMY",
          armyId: interceptor.army.id,
          destinationNodeId: threat.node.id
        },
        reason: "預判敵軍將經過 " + threat.node.name +
          "，依抵達時間與兵力優勢提前設伏截擊",
        estimatedCost: { gold: 0, food: 0 },
        targetCityId: null
      });
    }

    const addCampaignCommitment = (city, army, allowSiegeLocked = false) => {
      if (!city || city.ownerFactionId === factionId || !army ||
          army.factionId !== factionId || (!allowSiegeLocked && busyArmyIds.has(army.id)) ||
          ["destroyed", "disbanded", "leaderless", "retreating"].includes(army.status)) return;
      const current = ongoingCampaigns.get(city.id) ?? { city, committedPower: 0, armyIds: new Set() };
      if (current.armyIds.has(army.id)) return;
      current.committedPower += armyPowerOf(army);
      current.armyIds.add(army.id);
      ongoingCampaigns.set(city.id, current);
    };
    for (const army of state.armies) {
      if (army.factionId !== factionId ||
          !["marching", "out_of_supply"].includes(army.status) ||
          !army.destinationNodeId) continue;
      const destination = worldMap.nodes.find((node) => node.id === army.destinationNodeId);
      const city = hostileCities.find((item) => item.id === destination?.cityId);
      addCampaignCommitment(city, army);
    }
    for (const siege of (state.pendingSieges ?? []).filter((item) => item.status === "active")) {
      const city = hostileCities.find((item) => item.id === siege.cityId);
      const siegeArmy = state.armies.find((item) => item.id === siege.attackerArmyId);
      addCampaignCommitment(city, siegeArmy, true);
    }
    for (const campaign of [...ongoingCampaigns.values()].sort((left, right) =>
      left.city.id.localeCompare(right.city.id)
    )) {
      const target = campaign.city;
      const defenderCount = Object.values(target.garrison ?? {}).reduce((sum, count) => sum + count, 0);
      const defensePower = defenderCount * (1 + (target.fortification ?? 0) / 150) *
        (0.8 + (target.publicOrder ?? 60) / 500);
      const requiredPower = defensePower * 1.15;
      if (campaign.committedPower >= requiredPower) continue;
      const nodeId = target.nodeId ??
        worldMap.nodes.find((node) => node.type === "city" && node.cityId === target.id)?.id;
      if (!nodeId) continue;
      const supportCandidates = fieldArmies
        .filter((item) => !campaign.armyIds.has(item.army.id) &&
          !assignedOffensiveArmyIds.has(item.army.id))
        .map((item) => {
          const route = findRoute(worldMap, item.army.currentNodeId, nodeId);
          return route.ok && hasFoodForRoute(item.army, route, worldMap, movementRules)
            ? { ...item, distanceKm: route.distanceKm } : null;
        })
        .filter(Boolean)
        .sort((left, right) => left.distanceKm - right.distanceKm ||
          right.power - left.power || left.army.id.localeCompare(right.army.id));
      const supportGroup = [];
      let projectedPower = campaign.committedPower;
      for (const item of supportCandidates) {
        supportGroup.push(item);
        projectedPower += item.power;
        if (projectedPower >= requiredPower) break;
      }
      // Do not send a token reinforcement that still leaves the campaign
      // below its safety margin; preserve that army for defense or another front.
      if (projectedPower < requiredPower) continue;
      for (const item of supportGroup) {
        assignedOffensiveArmyIds.add(item.army.id);
        candidates.push({
          priority: 100,
          cityId: item.army.originCityId ?? item.army.id,
          order: { type: "MOVE_ARMY", armyId: item.army.id, destinationNodeId: nodeId },
          reason: "主攻部隊已在途中／圍城，依敵城守軍評估兵力不足，派遣側翼援軍支援 " + target.name,
          estimatedCost: { gold: 0, food: 0 },
          targetCityId: target.id
        });
      }
    }

    const offensiveTargets = hostileCities
      .filter((city) => !reservedTargetCityIds.has(city.id))
      .map((city) => {
        const nodeId = city.nodeId ?? worldMap.nodes.find((node) => node.type === "city" && node.cityId === city.id)?.id;
        const defenderCount = Object.values(city.garrison ?? {}).reduce((sum, count) => sum + count, 0);
        const defensePower = defenderCount * (1 + (city.fortification ?? 0) / 150) *
          (0.8 + (city.publicOrder ?? 60) / 500);
        const isCapital = state.factions.find((faction) => faction.id === city.ownerFactionId)?.capitalCityId === city.id;
        // Strategic value is a gameplay priority proxy, not a historical city ranking.
        // It rewards population, stored resources and developed local economy.
        const strategicValueBonus = Math.min(45,
          Math.max(0, city.population ?? 0) / 10000 * 2 +
          Math.max(0, city.gold ?? 0) / 1000 +
          Math.max(0, city.food ?? 0) / 2000 +
          (Math.max(0, city.agriculture ?? 0) + Math.max(0, city.commerce ?? 0)) / 25
        );
        return {
          city, nodeId, defenderCount, defensePower,
          capitalBonus: isCapital ? 80 : 0,
          strategicValueBonus
        };
      })
      .filter((target) => target.nodeId);

    const getReachable = (target, pool) => pool
      .map((item) => {
        const route = findRoute(worldMap, item.army.currentNodeId, target.nodeId);
        return route.ok && hasFoodForRoute(item.army, route, worldMap, movementRules)
          ? { ...item, distanceKm: route.distanceKm } : null;
      })
      .filter(Boolean)
      .sort((left, right) => left.distanceKm - right.distanceKm ||
        right.power - left.power || left.army.id.localeCompare(right.army.id));
    const addOffensiveOrder = (item, target, coordinated) => {
      assignedOffensiveArmyIds.add(item.army.id);
      candidates.push({
        priority: coordinated ? 97 : 96,
        cityId: item.army.originCityId ?? item.army.id,
        order: { type: "MOVE_ARMY", armyId: item.army.id, destinationNodeId: target.nodeId },
        reason: coordinated
          ? "主攻方向集結多支部隊，協同進軍 " + target.city.name
          : "依道路距離、敵城守軍與城防評估可攻目標，向 " + target.city.name + " 推進",
        estimatedCost: { gold: 0, food: 0 },
        targetCityId: target.city.id
      });
    };

    // Select the faction's main offensive theater before assigning secondary
    // objectives. A capital or strategically valuable city can justify a
    // coordinated force even when a nearer weak city is individually viable.
    const rankedTheaters = offensiveTargets
      .map((target) => {
        const reachable = getReachable(target, fieldArmies);
        const nearest = reachable[0];
        return nearest ? {
          ...target,
          reachable,
          campaignScore: nearest.distanceKm + target.defensePower * 0.02 -
            target.capitalBonus - target.strategicValueBonus
        } : null;
      })
      .filter(Boolean)
      .sort((left, right) =>
        left.campaignScore - right.campaignScore ||
        left.city.id.localeCompare(right.city.id)
      );

    // Commit at most one coordinated main front per quarter. Pick the
    // smallest reachable force that clears the safety margin; the remaining
    // armies can then take independently viable secondary objectives.
    for (const target of rankedTheaters) {
      if (target.defenderCount <= 0 || reservedTargetCityIds.has(target.city.id) ||
          target.reachable.length < 2 ||
          target.reachable[0].power >= target.defensePower * 0.85) continue;
      const group = [];
      let combinedPower = 0;
      for (const item of target.reachable) {
        group.push(item);
        combinedPower += item.power;
        if (combinedPower >= target.defensePower * 1.15) break;
      }
      if (combinedPower < target.defensePower * 1.15 || group.length < 2) continue;
      for (const item of group) addOffensiveOrder(item, target, true);
      reservedTargetCityIds.add(target.city.id);
      break;
    }

    // After the main theater has its required force, distribute remaining
    // independent armies to other reachable objectives they can defeat alone.
    for (const item of fieldArmies) {
      if (assignedOffensiveArmyIds.has(item.army.id)) continue;
      const targets = [];
      for (const target of offensiveTargets) {
        if (reservedTargetCityIds.has(target.city.id) || !target.nodeId ||
            target.nodeId === item.army.currentNodeId) continue;
        if (target.defenderCount > 0 && item.power < target.defensePower * 0.85) continue;
        const route = findRoute(worldMap, item.army.currentNodeId, target.nodeId);
        if (!route.ok || !hasFoodForRoute(item.army, route, worldMap, movementRules)) continue;
        targets.push({
          ...target,
          score: route.distanceKm + target.defensePower * 0.02 -
            target.capitalBonus - target.strategicValueBonus
        });
      }
      targets.sort((left, right) => left.score - right.score || left.city.id.localeCompare(right.city.id));
      const target = targets[0];
      if (!target) continue;
      addOffensiveOrder(item, target, false);
      reservedTargetCityIds.add(target.city.id);
    }

  }
  const reservedGovernorIds = new Set();
  for (const city of state.cities) {
    if (city.ownerFactionId !== factionId) continue;
    // AI decisions must use the same governor and stationed-officer modifiers
    // as the actual quarterly settlement, otherwise its budget can diverge.
    const economy = calculateCityEconomy(city, economyRules, state.generals ?? []);
    if (!economy.ok) return { ok: false, error: "INVALID_AI_CITY_ECONOMY", cityId: city.id, orders: [], decisions: economy.details };

    if (!city.governorGeneralId && Array.isArray(city.generalIds) && Array.isArray(state.generals)) {
      const governorCandidates = state.generals
        .filter((general) =>
          city.generalIds.includes(general.id) &&
          general.factionId === factionId &&
          general.location?.type === "city" &&
          general.location.id === city.id &&
          general.status === "available" &&
          !general.isRuler && !reservedGovernorIds.has(general.id)
        )
        .sort((left, right) =>
          (right.stats?.politics ?? 0) - (left.stats?.politics ?? 0) ||
          (right.stats?.leadership ?? 0) - (left.stats?.leadership ?? 0) ||
          left.id.localeCompare(right.id)
        );
      if (governorCandidates.length > 0) {
        const governor = governorCandidates[0];
        reservedGovernorIds.add(governor.id);
        candidates.push({
          priority: 90,
          cityId: city.id,
          order: { type: "APPOINT_GOVERNOR", cityId: city.id, generalId: governor.id },
          reason: "城池尚無太守，任命政治能力較高的在城武將",
          estimatedCost: { gold: 0, food: 0 }
        });
      } else if (worldMap && city.nodeId) {
        // A newly captured city may have lost its local officers. Reassign an
        // available officer over the official road graph, then appoint them
        // in the same atomic quarterly order batch.
        const destinations = state.cities
          .filter((sourceCity) => sourceCity.id !== city.id && sourceCity.ownerFactionId === factionId &&
            sourceCity.governorGeneralId && Array.isArray(sourceCity.generalIds) && sourceCity.generalIds.length > 0)
          .flatMap((sourceCity) => {
            const sourceNodeId = sourceCity.nodeId ?? worldMap.nodes.find((node) => node.type === "city" && node.cityId === sourceCity.id)?.id;
            if (!sourceNodeId) return [];
            const route = findRoute(worldMap, sourceNodeId, city.nodeId);
            if (!route.ok) return [];
            return (state.generals ?? [])
              .filter((general) => sourceCity.generalIds.includes(general.id) &&
                general.factionId === factionId && general.location?.type === "city" &&
                general.location.id === sourceCity.id && general.status === "available" &&
                !general.isRuler && sourceCity.governorGeneralId !== general.id &&
                !reservedGovernorIds.has(general.id))
              .map((general) => ({ general, sourceCity, distanceKm: route.distanceKm }));
          })
          .sort((left, right) => left.distanceKm - right.distanceKm ||
            (right.general.stats?.politics ?? 0) - (left.general.stats?.politics ?? 0) ||
            left.general.id.localeCompare(right.general.id));
        const reassignment = destinations[0];
        if (reassignment) {
          reservedGovernorIds.add(reassignment.general.id);
          candidates.push({
            priority: 99,
            cityId: city.id,
            order: { type: "MOVE_GENERAL", generalId: reassignment.general.id,
              fromCityId: reassignment.sourceCity.id, toCityId: city.id },
            reason: "新佔領城池缺少太守，沿正式道路調派在籍武將赴任",
            estimatedCost: { gold: 0, food: 0 }
          });
          candidates.push({
            priority: 98,
            cityId: city.id,
            order: { type: "APPOINT_GOVERNOR", cityId: city.id, generalId: reassignment.general.id },
            reason: "調任武將抵達後接任新佔領城池太守",
            estimatedCost: { gold: 0, food: 0 }
          });
        }
      }
    } else if (city.governorGeneralId && Array.isArray(city.generalIds) && Array.isArray(state.generals)) {
      const currentGovernor = state.generals.find((general) =>
        general.id === city.governorGeneralId &&
        general.factionId === factionId &&
        general.location?.type === "city" && general.location.id === city.id
      );
      if (currentGovernor) {
        const currentGovernance = calculateCityGovernance(city, state.generals);
        const replacementCandidates = state.generals
          .filter((general) =>
            general.id !== currentGovernor.id &&
            city.generalIds.includes(general.id) &&
            general.factionId === factionId &&
            general.location?.type === "city" && general.location.id === city.id &&
            general.status === "available" &&
            !general.isRuler &&
            !reservedGovernorIds.has(general.id)
          )
          .map((general) => {
            const projected = calculateCityGovernance(
              { ...city, governorGeneralId: general.id }, state.generals
            );
            return { general, projected };
          })
          .sort((left, right) =>
            right.projected.incomeModifier - left.projected.incomeModifier ||
            right.projected.publicOrderDelta - left.projected.publicOrderDelta ||
            (right.general.stats?.politics ?? 0) - (left.general.stats?.politics ?? 0) ||
            left.general.id.localeCompare(right.general.id)
          );
        const replacement = replacementCandidates[0];
        const materiallyBetter = replacement && (
          replacement.projected.incomeModifier >= currentGovernance.incomeModifier + 0.02 ||
          (replacement.projected.publicOrderDelta > currentGovernance.publicOrderDelta &&
            replacement.projected.incomeModifier >= currentGovernance.incomeModifier - 0.01)
        );
        if (materiallyBetter) {
          reservedGovernorIds.add(replacement.general.id);
          candidates.push({
            priority: 91,
            cityId: city.id,
            order: { type: "APPOINT_GOVERNOR", cityId: city.id, generalId: replacement.general.id },
            reason: "在城武將的治理預估明顯優於現任太守，調整任命以改善城市收入或民心",
            estimatedCost: { gold: 0, food: 0 }
          });
        }
      }
    }

    if (militaryRules?.schemaVersion === 1 && movementRules?.schemaVersion === 1 && worldMap &&
        Array.isArray(city.generalIds) && Array.isArray(state.generals) && city.nodeId) {
      const armyAlreadyAtCity = (state.armies || []).some((army) =>
        army.factionId === factionId &&
        army.currentNodeId === city.nodeId &&
        !["destroyed", "disbanded"].includes(army.status)
      );
      if (!armyAlreadyAtCity) {
        const appointedThisQuarter = candidates.find((candidate) =>
          candidate.cityId === city.id && candidate.order.type === "APPOINT_GOVERNOR"
        )?.order.generalId ?? null;
        const availableOfficers = state.generals
          .filter((general) =>
            city.generalIds.includes(general.id) &&
            general.id !== appointedThisQuarter &&
            general.factionId === factionId &&
            general.location?.type === "city" &&
            general.location.id === city.id &&
            general.status === "available" && !reservedGovernorIds.has(general.id) &&
            Number.isSafeInteger(general.stats?.leadership)
          )
          .sort((left, right) =>
            (right.stats.leadership - left.stats.leadership) ||
            ((right.stats.war ?? 0) - (left.stats.war ?? 0)) ||
            left.id.localeCompare(right.id)
          );
        const commander = availableOfficers[0];
        if (commander) {
          const infantry = city.garrison?.infantry ?? 0;
          const cavalry = city.garrison?.cavalry ?? 0;
          const totalGarrison = infantry + cavalry;
          const targetGarrison = Math.floor(city.population * aiRules.targetGarrisonPopulationRate);
          const cityNodeId = city.nodeId;
          const frontlineDistance = aiRules.frontlineThreatDistanceKm ?? 120;
          const nearestHostileDistance = hostileCities.reduce((nearest, hostileCity) => {
            const hostileNodeId = hostileCity.nodeId ??
              worldMap.nodes.find((node) => node.type === "city" && node.cityId === hostileCity.id)?.id;
            if (!cityNodeId || !hostileNodeId) return nearest;
            const route = findRoute(worldMap, cityNodeId, hostileNodeId);
            return route.ok ? Math.min(nearest, route.distanceKm) : nearest;
          }, Number.POSITIVE_INFINITY);
          const isFrontlineCity = nearestHostileDistance <= frontlineDistance;
          const reserveRate = isFrontlineCity
            ? (aiRules.frontlineGarrisonReserveRate ?? 0.35)
            : (aiRules.rearGarrisonReserveRate ?? 0.1);
          const minimumReserve = aiRules.minimumCityGarrisonReserve ?? 500;
          const garrisonReserve = Math.min(
            totalGarrison,
            Math.max(minimumReserve, Math.ceil(targetGarrison * reserveRate))
          );
          const deployableGarrison = Math.max(0, totalGarrison - garrisonReserve);
          const officeBonus = commander.officeId
            ? (militaryRules.officeTroopLimitBonus?.[commander.officeId] ?? 0)
            : 0;
          const commandLimit = commander.stats.leadership * militaryRules.troopsPerLeadershipPoint + officeBonus;
          let troopCount = Math.min(
            aiRules.armyMaxTroops,
            commandLimit,
            deployableGarrison
          );
          const availableFood = Math.max(0, city.food - aiRules.armyFoodReserve);
          const foodDays = Math.min(aiRules.armyFoodDays, movementRules.daysPerTurn);
          const foodRate = movementRules.foodPer1000TroopsPerDay;
          while (troopCount >= aiRules.armyMinimumTroops &&
            Math.ceil(troopCount / 1000 * foodRate) * foodDays > availableFood) {
            troopCount -= 100;
          }
          if (troopCount >= aiRules.armyMinimumTroops) {
            const infantryCount = Math.min(infantry, troopCount);
            const cavalryCount = Math.min(cavalry, troopCount - infantryCount);
            const troopAllocation = {};
            if (infantryCount > 0) troopAllocation.infantry = infantryCount;
            if (cavalryCount > 0) troopAllocation.cavalry = cavalryCount;
            const actualTroops = infantryCount + cavalryCount;
            const foodToLoad = Math.ceil(actualTroops / 1000 * foodRate) * foodDays;
            const deputies = availableOfficers.slice(1, 3).map((general) => general.id);
            candidates.push({
              // A city with a hostile city inside the official-road threat
              // radius is the preferred mobilization source. Rear cities remain
              // available as secondary reserves, but never outrank the front.
              priority: isFrontlineCity ? 89 : 82,
              cityId: city.id,
              order: {
                type: "CREATE_ARMY",
                armyId: "army_ai_" + factionId + "_" + city.id + "_" + (state.turn?.turnNumber ?? 1),
                cityId: city.id,
                commanderGeneralId: commander.id,
                deputyGeneralIds: deputies,
                troopAllocation,
                foodToLoad
              },
              reason: isFrontlineCity
                ? "依敵對勢力道路威脅，優先由前線城池動員並保留較高守軍"
                : "前線動員不足時，由後方城池提供次級兵力並保留最低守軍",
              estimatedCost: { gold: 0, food: foodToLoad },
              troopCount: actualTroops
            });
          }
        }
      }
    }

    const garrison = Object.values(city.garrison || {}).reduce((sum, count) => sum + count, 0);
    const targetGarrison = Math.floor(city.population * aiRules.targetGarrisonPopulationRate);
    const recruitment = aiRules.maxRecruitmentPerCity;
    // Judge recruitment against the coming settlement, not only today's stock.
    // This prevents the AI from levying troops that consume the reserve needed
    // to survive the next quarter.
    const projectedGoldReserve = Math.min(city.gold, economy.projected.gold);
    const projectedFoodReserve = Math.min(city.food, economy.projected.food);
    const affordableGold = Math.floor(Math.max(0, projectedGoldReserve - aiRules.goldReserve) / economyRules.recruitment.goldPerTroop);
    const affordableFood = Math.floor(Math.max(0, projectedFoodReserve - aiRules.foodReserve) / economyRules.recruitment.foodPerTroop);
    const populationLimit = Math.floor(city.population * economyRules.recruitment.maxPopulationRate);
    const recruitCount = Math.min(
      Math.max(0, targetGarrison - garrison),
      recruitment,
      economyRules.recruitment.maxTroopsPerTurn,
      populationLimit,
      affordableGold,
      affordableFood
    );
    const foodReserveIsUnsafe = economy.projected.food < Math.max(
      aiRules.foodReserve, aiRules.lowFoodThreshold
    );
    const treasuryReserveIsUnsafe = economy.projected.gold < aiRules.goldReserve;

    if (city.publicOrder < aiRules.lowPublicOrderThreshold) {
      const rule = developmentRules.developments.publicOrder;
      if (city.gold >= rule.goldCostPerLevel) {
        candidates.push({
          priority: 80, cityId: city.id,
          order: { type: "RESTORE_PUBLIC_ORDER", cityId: city.id, levels: 1 },
          reason: "民心低落，暫停徵兵，先恢復治安與民心",
          estimatedCost: { gold: rule.goldCostPerLevel, food: 0 }
        });
        continue;
      }
    }

    const agricultureRule = developmentRules.developments.agriculture;
    const foodProductionDeficit = economy.delta.food < 0;
    const foodPressure = foodReserveIsUnsafe ||
      (foodProductionDeficit && economy.projected.food < economy.breakdown.foodConsumption * 3);
    if (foodPressure && city.agriculture < agricultureRule.maximum) {
      if (city.gold >= agricultureRule.goldCostPerLevel + aiRules.goldReserve) {
        candidates.push({
          priority: 70, cityId: city.id,
          order: { type: "DEVELOP_AGRICULTURE", cityId: city.id, levels: 1 },
          reason: foodReserveIsUnsafe
            ? "預計本季結算後糧食儲備不足，優先擴充農業"
            : "糧食產量低於消耗且儲備不足以支撐後續季度，擴充農業",
          estimatedCost: { gold: agricultureRule.goldCostPerLevel, food: 0 }
        });
        continue;
      }
    }

    const commerceRule = developmentRules.developments.commerce;
    const treasuryPressure = economy.projected.gold < aiRules.lowGoldThreshold ||
      economy.delta.gold < 0;
    if (treasuryPressure && city.commerce < commerceRule.maximum) {
      if (city.gold >= commerceRule.goldCostPerLevel + aiRules.goldReserve) {
        candidates.push({
          priority: 60, cityId: city.id,
          order: { type: "DEVELOP_COMMERCE", cityId: city.id, levels: 1 },
          reason: economy.delta.gold < 0
            ? "預估季度財政支出超過收入，發展商業改善長期收入"
            : "國庫儲備偏低，發展商業增加後續收入",
          estimatedCost: { gold: commerceRule.goldCostPerLevel, food: 0 }
        });
      }
    }

    // Fortify exposed cities before expanding the standing army. The threat
    // check uses only the official road graph and never invents a direct route.
    const fortificationRule = developmentRules.developments.fortification;
    if (worldMap && city.nodeId && city.publicOrder >= aiRules.lowPublicOrderThreshold &&
        !foodReserveIsUnsafe && !treasuryReserveIsUnsafe &&
        city.fortification < Math.min(60, fortificationRule.maximum)) {
      const nearestThreatDistance = hostileCities.reduce((nearest, hostileCity) => {
        const hostileNodeId = hostileCity.nodeId ??
          worldMap.nodes.find((node) => node.type === "city" && node.cityId === hostileCity.id)?.id;
        if (!hostileNodeId) return nearest;
        const route = findRoute(worldMap, city.nodeId, hostileNodeId);
        return route.ok ? Math.min(nearest, route.distanceKm) : nearest;
      }, Number.POSITIVE_INFINITY);
      const isExposedFrontier = nearestThreatDistance <= (aiRules.frontlineThreatDistanceKm ?? 120);
      if (isExposedFrontier &&
          city.gold >= fortificationRule.goldCostPerLevel + aiRules.goldReserve) {
        candidates.push({
          priority: 65, cityId: city.id,
          order: { type: "UPGRADE_FORTIFICATION", cityId: city.id, levels: 1 },
          reason: "城池位於敵對勢力道路威脅範圍，先加固城防再擴充兵力",
          estimatedCost: { gold: fortificationRule.goldCostPerLevel, food: 0 }
        });
      }
    }

    const canRecruitSafely = !foodReserveIsUnsafe && !treasuryReserveIsUnsafe &&
      city.publicOrder >= aiRules.lowPublicOrderThreshold;
    if (canRecruitSafely && recruitCount >= aiRules.minimumRecruitment) {
      candidates.push({
        priority: 50,
        cityId: city.id,
        order: { type: "RECRUIT_TROOPS", cityId: city.id, troopType: "infantry", count: recruitCount },
        reason: "糧食、國庫與民心足以支應下一季度，補足城池常備兵力",
        estimatedCost: { gold: recruitCount * economyRules.recruitment.goldPerTroop, food: recruitCount * economyRules.recruitment.foodPerTroop }
      });
    }
  }

  candidates.sort((a, b) => b.priority - a.priority || a.cityId.localeCompare(b.cityId));
  const selected = [];
  const usedDevelopmentOfficerIds = new Set();
  for (const candidate of candidates) {
    // AI cities use the same local officer specialties as player-directed
    // projects. One stationed officer can lead only one development project
    // per quarter; military officers away from the city are never selected.
    const city = state.cities.find((item) => item.id === candidate.cityId);
    const specialty = DEVELOPMENT_OFFICER_SPECIALTIES[candidate.order.type];
    let selectedCandidate = candidate;
    if (specialty && city) {
      const officer = bestDevelopmentOfficer(city, state.generals ?? [], candidate.order.type, usedDevelopmentOfficerIds);
      if (officer) {
        usedDevelopmentOfficerIds.add(officer.id);
        selectedCandidate = {
          ...candidate,
          order: { ...candidate.order, generalId: officer.id },
          reason: candidate.reason + "；由" + officer.name + "主持（" + specialty + " " +
            (Number(officer.stats?.[specialty]) || 0) + "）"
        };
      }
    }
    // Coordinated campaign orders intentionally share one target city. Target
    // reservation happens during planning; do not discard the second/third
    // army here or the main force would arrive as a lone detachment.
    selected.push(selectedCandidate);
    if (selected.length >= aiRules.maxOrdersPerFaction) break;
  }
  return {
    ok: true,
    factionId,
    orders: selected.map((item) => item.order),
    decisions: selected.map(({ priority, cityId, order, reason, estimatedCost }) => ({
      priority, cityId, order, reason, estimatedCost
    }))
  };
}
