import { findRoute, validateWorldMap } from "../map/geography.js";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isNonNegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function totalTroops(troops) {
  return Object.values(troops).reduce((sum, count) => sum + count, 0);
}

export function validateMovementRules(rules) {
  const errors = [];
  if (!isRecord(rules)) return { valid: false, errors: ["rules must be an object."] };
  if (rules.schemaVersion !== 1) errors.push("rules.schemaVersion must equal 1.");
  if (!Number.isSafeInteger(rules.daysPerTurn) || rules.daysPerTurn < 1 || rules.daysPerTurn > 90) {
    errors.push("rules.daysPerTurn must be an integer from 1 to 90.");
  }
  if (typeof rules.baseSpeedKmPerDay !== "number" || !Number.isFinite(rules.baseSpeedKmPerDay) || rules.baseSpeedKmPerDay <= 0) {
    errors.push("rules.baseSpeedKmPerDay must be positive.");
  }
  if (typeof rules.foodPer1000TroopsPerDay !== "number" || !Number.isFinite(rules.foodPer1000TroopsPerDay) || rules.foodPer1000TroopsPerDay <= 0) {
    errors.push("rules.foodPer1000TroopsPerDay must be positive.");
  }
  if (typeof rules.defaultRouteKindMultiplier !== "number" || !Number.isFinite(rules.defaultRouteKindMultiplier) || rules.defaultRouteKindMultiplier <= 0 || rules.defaultRouteKindMultiplier > 1) {
    errors.push("rules.defaultRouteKindMultiplier must be greater than 0 and at most 1.");
  }
  if (!isRecord(rules.routeKindSpeedMultipliers)) {
    errors.push("rules.routeKindSpeedMultipliers must be an object.");
  } else {
    for (const [kind, multiplier] of Object.entries(rules.routeKindSpeedMultipliers)) {
      if (!isNonEmptyString(kind) || typeof multiplier !== "number" || !Number.isFinite(multiplier) || multiplier <= 0 || multiplier > 1) {
        errors.push(`rules.routeKindSpeedMultipliers.${kind} must be greater than 0 and at most 1.`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

function validateArmyForOrder(army) {
  const errors = [];
  if (!isRecord(army)) return ["army must be an object."];
  if (!isNonEmptyString(army.id)) errors.push("army.id is required.");
  if (!isRecord(army.troops)) {
    errors.push("army.troops must be an object of troop counts.");
  } else {
    for (const [kind, count] of Object.entries(army.troops)) {
      if (!isNonEmptyString(kind) || !isNonNegativeInteger(count)) {
        errors.push(`army.troops.${kind} must be a non-negative integer.`);
      }
    }
    if (totalTroops(army.troops) <= 0) errors.push("army must contain at least one troop.");
  }
  if (!isNonNegativeInteger(army.food)) errors.push("army.food must be a non-negative integer.");
  if (!isNonEmptyString(army.currentNodeId)) errors.push("army.currentNodeId is required.");
  if (army.status === "disbanded" || army.status === "destroyed") {
    errors.push("army is not available for movement.");
  }
  return errors;
}

function validateActiveRoute(army, worldMap) {
  const errors = [];
  if (!Array.isArray(army.routeNodeIds) || !Array.isArray(army.routeEdgeIds)) {
    return ["army routeNodeIds and routeEdgeIds must be arrays."];
  }
  if (army.routeNodeIds.length !== army.routeEdgeIds.length + 1 || army.routeEdgeIds.length === 0) {
    errors.push("army route must contain one more node than edge and at least one edge.");
    return errors;
  }
  if (!Number.isSafeInteger(army.routeSegmentIndex) || army.routeSegmentIndex < 0 || army.routeSegmentIndex > army.routeEdgeIds.length) {
    errors.push("army.routeSegmentIndex is invalid.");
    return errors;
  }
  if (typeof army.routeSegmentProgressKm !== "number" || !Number.isFinite(army.routeSegmentProgressKm) || army.routeSegmentProgressKm < 0) {
    errors.push("army.routeSegmentProgressKm must be non-negative.");
  }
  if (!isNonEmptyString(army.destinationNodeId) || army.destinationNodeId !== army.routeNodeIds[army.routeNodeIds.length - 1]) {
    errors.push("army.destinationNodeId must match the final route node.");
  }

  if (typeof army.routeDistanceKm !== "number" || !Number.isFinite(army.routeDistanceKm) || army.routeDistanceKm <= 0) {
    errors.push("army.routeDistanceKm must be positive.");
  }
  if (typeof army.distanceTravelledKm !== "number" || !Number.isFinite(army.distanceTravelledKm) || army.distanceTravelledKm < 0) {
    errors.push("army.distanceTravelledKm must be non-negative.");
  }

  const edgeById = new Map(worldMap.edges.map((edge) => [edge.id, edge]));
  let validatedRouteDistanceKm = 0;
  for (let index = 0; index < army.routeEdgeIds.length; index += 1) {
    const edge = edgeById.get(army.routeEdgeIds[index]);
    if (!edge) {
      errors.push(`army route edge ${army.routeEdgeIds[index]} does not exist.`);
      continue;
    }
    validatedRouteDistanceKm += edge.distanceKm;
    const from = army.routeNodeIds[index];
    const to = army.routeNodeIds[index + 1];
    const followsForward = edge.from === from && edge.to === to;
    const followsReverse = edge.bidirectional !== false && edge.from === to && edge.to === from;
    if (!followsForward && !followsReverse) {
      errors.push(`army route edge ${edge.id} does not connect its adjacent route nodes.`);
    }
    if (index === army.routeSegmentIndex && army.routeSegmentProgressKm > edge.distanceKm) {
      errors.push("army.routeSegmentProgressKm exceeds the current edge distance.");
    }
  }

  if (Math.abs(validatedRouteDistanceKm - army.routeDistanceKm) > 1e-6) {
    errors.push("army.routeDistanceKm does not match the total route edge distance.");
  }
  if (army.distanceTravelledKm > army.routeDistanceKm + 1e-6) {
    errors.push("army.distanceTravelledKm exceeds routeDistanceKm.");
  }

  if (army.routeSegmentIndex < army.routeEdgeIds.length) {
    const expectedNode = army.routeNodeIds[army.routeSegmentIndex];
    if (army.currentNodeId !== expectedNode) {
      errors.push("army.currentNodeId does not match its current route segment.");
    }
  } else if (army.currentNodeId !== army.destinationNodeId) {
    errors.push("an army at the end of its route must be at its destination node.");
  }
  return errors;
}

/**
 * Create a movement order using only the supplied strategic road graph.
 * No straight-line fallback is permitted.
 */
export function planArmyMovement(army, worldMap, destinationNodeId, rules) {
  const armyErrors = validateArmyForOrder(army);
  const ruleResult = validateMovementRules(rules);
  const mapResult = validateWorldMap(worldMap);
  if (armyErrors.length || !ruleResult.valid || !mapResult.valid) {
    return {
      ok: false,
      error: "INVALID_MOVEMENT_ORDER",
      details: [...armyErrors, ...ruleResult.errors, ...mapResult.errors]
    };
  }
  if (!isNonEmptyString(destinationNodeId) || !worldMap.nodes.some((node) => node.id === destinationNodeId)) {
    return { ok: false, error: "DESTINATION_NOT_FOUND" };
  }
  if (army.status === "marching" || army.status === "out_of_supply") return { ok: false, error: "ARMY_ALREADY_MARCHING" };
  if (destinationNodeId === army.currentNodeId) return { ok: false, error: "ALREADY_AT_DESTINATION" };

  const route = findRoute(worldMap, army.currentNodeId, destinationNodeId);
  if (!route.ok) return { ok: false, error: route.error, details: route.details ?? [] };

  return {
    ok: true,
    army: {
      ...army,
      troops: { ...army.troops },
      status: "marching",
      destinationNodeId,
      routeNodeIds: route.nodeIds,
      routeEdgeIds: route.edgeIds,
      routeDistanceKm: route.distanceKm,
      routeSegmentIndex: 0,
      routeSegmentProgressKm: 0,
      distanceTravelledKm: 0,
      lastMovement: null
    },
    route
  };
}

/**
 * Advance one army for up to the configured number of days.
 * A day is only counted and charged when the army can pay its full daily supply.
 */
export function advanceArmyMovement(army, worldMap, rules, daysAvailable = rules?.daysPerTurn) {
  // An annihilated force remains in history, but never marches or consumes
  // supplies again. New movement orders still reject destroyed armies.
  if (army?.status === "destroyed") {
    const nextArmy = { ...army, troops: { ...(army.troops ?? {}) } };
    const report = {
      daysMoved: 0, foodConsumed: 0, distanceTravelledKm: 0,
      remainingDistanceKm: 0, status: "destroyed", arrived: false, traversedNodes: []
    };
    nextArmy.lastMovement = report;
    return { ok: true, army: nextArmy, report };
  }
  const armyErrors = validateArmyForOrder(army);
  const ruleResult = validateMovementRules(rules);
  const mapResult = validateWorldMap(worldMap);
  if (armyErrors.length || !ruleResult.valid || !mapResult.valid) {
    return {
      ok: false,
      error: "INVALID_MOVEMENT_INPUT",
      details: [...armyErrors, ...ruleResult.errors, ...mapResult.errors]
    };
  }
  if (!Number.isSafeInteger(daysAvailable) || daysAvailable < 0 || daysAvailable > rules.daysPerTurn) {
    return { ok: false, error: "INVALID_DAYS_AVAILABLE" };
  }
  if (army.status !== "marching" && army.status !== "out_of_supply") {
    const report = {
      daysMoved: 0, foodConsumed: 0, distanceTravelledKm: 0,
      remainingDistanceKm: 0, status: army.status, traversedNodes: []
    };
    return {
      ok: true,
      army: { ...army, troops: { ...army.troops }, lastMovement: report },
      report
    };
  }

  const routeErrors = validateActiveRoute(army, worldMap);
  if (routeErrors.length) {
    return { ok: false, error: "INVALID_ARMY_ROUTE", details: routeErrors };
  }

  const edgeById = new Map(worldMap.edges.map((edge) => [edge.id, edge]));
  const nextArmy = { ...army, troops: { ...army.troops } };
  const troopCount = totalTroops(nextArmy.troops);
  const dailyFood = Math.ceil(troopCount / 1000 * rules.foodPer1000TroopsPerDay);
  const startDistance = Number.isFinite(nextArmy.distanceTravelledKm) ? nextArmy.distanceTravelledKm : 0;
  let daysMoved = 0;
  let foodConsumed = 0;
  let distanceMoved = 0;
  let stoppedForSupply = false;
  const traversedNodes = [];

  for (let day = 0; day < daysAvailable; day += 1) {
    if (nextArmy.routeSegmentIndex >= nextArmy.routeEdgeIds.length) break;
    if (nextArmy.food < dailyFood) {
      stoppedForSupply = true;
      nextArmy.status = "out_of_supply";
      break;
    }

    nextArmy.food -= dailyFood;
    foodConsumed += dailyFood;
    daysMoved += 1;
    let distanceBudget = rules.baseSpeedKmPerDay;

    while (distanceBudget > 0 && nextArmy.routeSegmentIndex < nextArmy.routeEdgeIds.length) {
      const edgeId = nextArmy.routeEdgeIds[nextArmy.routeSegmentIndex];
      const edge = edgeById.get(edgeId);
      const multiplier = rules.routeKindSpeedMultipliers[edge.routeKind] ?? rules.defaultRouteKindMultiplier;
      const segmentSpeed = rules.baseSpeedKmPerDay * multiplier;
      const segmentRemaining = edge.distanceKm - nextArmy.routeSegmentProgressKm;
      const segmentBudget = Math.min(distanceBudget * multiplier, segmentRemaining);
      nextArmy.routeSegmentProgressKm += segmentBudget;
      const baseDistanceUsed = segmentBudget / multiplier;
      distanceBudget -= baseDistanceUsed;
      distanceMoved += segmentBudget;
      nextArmy.distanceTravelledKm = (Number.isFinite(nextArmy.distanceTravelledKm) ? nextArmy.distanceTravelledKm : 0) + segmentBudget;

      if (nextArmy.routeSegmentProgressKm >= edge.distanceKm - 1e-9) {
        nextArmy.routeSegmentProgressKm = 0;
        nextArmy.routeSegmentIndex += 1;
        nextArmy.currentNodeId = nextArmy.routeNodeIds[nextArmy.routeSegmentIndex];
        traversedNodes.push({ nodeId: nextArmy.currentNodeId, day: daysMoved });
      }
      if (segmentSpeed <= 0) break;
    }
  }

  const arrived = nextArmy.routeSegmentIndex >= nextArmy.routeEdgeIds.length;
  if (arrived) {
    nextArmy.status = "arrived";
    nextArmy.currentNodeId = nextArmy.destinationNodeId;
    nextArmy.routeSegmentProgressKm = 0;
  } else if (!stoppedForSupply) {
    nextArmy.status = "marching";
  }

  const remainingDistanceKm = Math.max(0, nextArmy.routeDistanceKm - nextArmy.distanceTravelledKm);
  const report = {
    daysMoved,
    foodConsumed,
    distanceTravelledKm: Math.round(distanceMoved * 1000) / 1000,
    totalDistanceTravelledKm: Math.round(nextArmy.distanceTravelledKm * 1000) / 1000,
    remainingDistanceKm: Math.round(remainingDistanceKm * 1000) / 1000,
    dailyFood,
    status: nextArmy.status,
    arrived,
    traversedNodes
  };
  nextArmy.lastMovement = report;

  return { ok: true, army: nextArmy, report };
}

/**
 * Advance all armies atomically. If any army is invalid, none are updated.
 */
export function advanceArmiesForTurn(armies, worldMap, rules, daysAvailable = rules?.daysPerTurn) {
  if (!Array.isArray(armies)) return { ok: false, error: "INVALID_ARMY_LIST" };
  const ids = new Set();
  const results = [];
  const errors = [];

  for (let index = 0; index < armies.length; index += 1) {
    const army = armies[index];
    if (!isRecord(army) || !isNonEmptyString(army.id)) {
      errors.push(`armies[${index}].id is required.`);
      continue;
    }
    if (ids.has(army.id)) {
      errors.push(`Duplicate army id: ${army.id}.`);
      continue;
    }
    ids.add(army.id);
    const result = advanceArmyMovement(army, worldMap, rules, daysAvailable);
    if (!result.ok) {
      errors.push(`Army ${army.id} could not advance: ${result.error}.`);
      errors.push(...(result.details ?? []));
    } else {
      results.push({ army: result.army, report: { armyId: army.id, ...result.report } });
    }
  }

  if (errors.length) return { ok: false, error: "ARMY_BATCH_ABORTED", details: errors };
  return {
    ok: true,
    armies: results.map((result) => result.army),
    reports: results.map((result) => result.report)
  };
}
