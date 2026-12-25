import {
  calculateCityEconomy,
  settleCityEconomy
} from "./economy-system.js";
import { advanceArmiesForTurn } from "./movement-system.js";
import { executeTurnOrders } from "./command-system.js";
import { planFactionOrders } from "./faction-ai-system.js";
import { FACTION_AI_RULES_V1 } from "../data/faction-ai-rules.js";
import { detectStrategicEncounters } from "./strategic-encounter-system.js";
import { detectCitySieges, resolvePendingSiege } from "./siege-system.js";
import { BATTLE_INTEGRATION_RULES_V1 } from "../data/battle-integration-rules.js";

const SEASONS = ["spring", "summer", "autumn", "winter"];

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}


function totalTroops(troops) {
  return Object.values(troops ?? {}).reduce((sum, count) => sum + count, 0);
}

function estimateSiegeArmyPower(army, generals) {
  const commander = generals.find((general) => general.id === army.commanderGeneralId);
  const leadership = commander?.stats?.leadership ?? 50;
  const war = commander?.stats?.war ?? 50;
  const morale = army.morale ?? 50;
  return totalTroops(army.troops) * (1 + leadership / 200 + war / 400) * (0.5 + morale / 200);
}

function chooseAISiegeAction(state, siege) {
  const city = state.cities.find((item) => item.id === siege.cityId);
  const army = state.armies.find((item) => item.id === siege.attackerArmyId);
  if (!city || !army) return { ok: false, error: "AI_SIEGE_PARTICIPANT_MISSING" };
  const attackerPower = estimateSiegeArmyPower(army, state.generals ?? []);
  const defenderCount = totalTroops(city.garrison);
  const defensePower = defenderCount * (1 + (city.fortification ?? 0) / 150) *
    (0.8 + (city.publicOrder ?? 60) / 500);
  if (defenderCount === 0 || attackerPower >= defensePower * 1.05 ||
      (siege.progress >= 80 && attackerPower >= defensePower * 0.75)) {
    return { ok: true, action: "assault", reason: "兵力與守城能力評估允許攻城" };
  }
  return { ok: true, action: "continue", reason: "守軍仍強，持續圍困以消耗城內糧食" };
}

function validateTurnState(state) {
  const errors = [];
  if (!isRecord(state)) return ["state must be an object."];
  if (!isRecord(state.turn)) {
    errors.push("state.turn must be an object.");
    return errors;
  }
  if (!Number.isSafeInteger(state.turn.turnNumber) || state.turn.turnNumber < 1) {
    errors.push("turn.turnNumber must be a positive safe integer.");
  }
  if (!Number.isSafeInteger(state.turn.year) || state.turn.year < 1) {
    errors.push("turn.year must be a positive safe integer.");
  }
  if (!SEASONS.includes(state.turn.season)) {
    errors.push("turn.season must be spring, summer, autumn, or winter.");
  }
  if (state.turn.phase !== "planning") {
    errors.push('turn.phase must be "planning" before settlement.');
  }
  if (state.turn.pendingOrders !== undefined && !Array.isArray(state.turn.pendingOrders)) {
    errors.push("turn.pendingOrders must be an array when provided.");
  }
  if (!Array.isArray(state.cities) || state.cities.length === 0) {
    errors.push("state.cities must be a non-empty array.");
  }
  if (state.armies !== undefined && !Array.isArray(state.armies)) {
    errors.push("state.armies must be an array when provided.");
  }
  return errors;
}

/**
 * Return the next quarter. One turn always represents three months.
 */
export function getNextTurnDate(turn) {
  if (!isRecord(turn)) return { ok: false, error: "INVALID_TURN" };
  if (!Number.isSafeInteger(turn.turnNumber) || turn.turnNumber < 1) {
    return { ok: false, error: "INVALID_TURN_NUMBER" };
  }
  if (!Number.isSafeInteger(turn.year) || turn.year < 1) {
    return { ok: false, error: "INVALID_YEAR" };
  }
  const seasonIndex = SEASONS.indexOf(turn.season);
  if (seasonIndex < 0) return { ok: false, error: "INVALID_SEASON" };

  const isYearEnd = seasonIndex === SEASONS.length - 1;
  return {
    ok: true,
    turnNumber: turn.turnNumber + 1,
    year: isYearEnd ? turn.year + 1 : turn.year,
    season: isYearEnd ? SEASONS[0] : SEASONS[seasonIndex + 1]
  };
}

/**
 * Preview commands, city economy and army movement for the coming quarter.
 * All projections are calculated on temporary data; the source state is untouched.
 */
export function previewSettlement(state, economyRules, worldMap = null, movementRules = null, militaryRules = null, cityDevelopmentRules = null) {
  const stateErrors = validateTurnState(state);
  if (stateErrors.length > 0) {
    return { ok: false, error: "INVALID_TURN_STATE", details: stateErrors };
  }

  const nextDate = getNextTurnDate(state.turn);
  if (!nextDate.ok) return { ok: false, error: nextDate.error };

  const commandResult = executeTurnOrders(
    state,
    state.turn.pendingOrders ?? [],
    { economyRules, worldMap, movementRules, militaryRules, cityDevelopmentRules }
  );
  if (!commandResult.ok) {
    return {
      ok: false,
      error: "INVALID_COMMANDS",
      commandError: commandResult.error,
      failedCommandIndex: commandResult.failedCommandIndex,
      failedCommand: commandResult.failedCommand,
      details: commandResult.details ?? []
    };
  }
  let preparedState = commandResult.state;
  const aiFactionReports = [];
  const aiCommandResults = [];
  const factions = cityDevelopmentRules && Array.isArray(preparedState.factions) ? preparedState.factions : [];
  for (const faction of factions) {
    if (!faction?.id || faction.id === preparedState.playerFactionId) continue;
    const plan = planFactionOrders(
      preparedState,
      faction.id,
      economyRules,
      cityDevelopmentRules,
      FACTION_AI_RULES_V1,
      militaryRules,
      movementRules,
      worldMap
    );
    if (!plan.ok) {
      return {
        ok: false,
        error: "FACTION_AI_PLANNING_FAILED",
        factionId: faction.id,
        details: plan.decisions ?? [plan.error]
      };
    }
    if (plan.orders.length === 0) continue;
    const aiResult = executeTurnOrders(preparedState, plan.orders, {
      economyRules,
      worldMap,
      movementRules,
      militaryRules,
      cityDevelopmentRules,
      actorFactionId: faction.id
    });
    if (!aiResult.ok) {
      return {
        ok: false,
        error: "FACTION_AI_EXECUTION_FAILED",
        factionId: faction.id,
        commandError: aiResult.error,
        details: aiResult.details ?? []
      };
    }
    preparedState = aiResult.state;
    aiCommandResults.push(...aiResult.results.map((result) => ({ ...result, factionId: faction.id })));
    aiFactionReports.push({
      factionId: faction.id,
      factionName: faction.name || faction.id,
      decisions: plan.decisions,
      results: aiResult.results
    });
  }

  const cityIds = new Set();
  const cityPreviews = [];
  const errors = [];

  preparedState.cities.forEach((city, index) => {
    if (!isRecord(city) || typeof city.id !== "string" || city.id.trim().length === 0) {
      errors.push(`cities[${index}].id is required.`);
      return;
    }
    if (cityIds.has(city.id)) {
      errors.push(`Duplicate city id: ${city.id}.`);
      return;
    }
    cityIds.add(city.id);

    const calculation = calculateCityEconomy(city, economyRules, preparedState.generals ?? []);
    if (!calculation.ok) {
      errors.push(`City ${city.id} has invalid economy data.`);
      errors.push(...calculation.details);
      return;
    }

    cityPreviews.push({
      cityId: city.id,
      calculation,
      warnings: [
        ...(calculation.shortage.gold > 0 ? ["GOLD_SHORTAGE"] : []),
        ...(calculation.shortage.food > 0 ? ["FOOD_SHORTAGE"] : []),
        ...(calculation.effects.populationLoss > 0 ? ["POPULATION_DECLINE"] : []),
        ...(calculation.effects.foodShortagePublicOrderLoss > 0 ? ["PUBLIC_ORDER_DECLINE"] : [])
      ]
    });
  });

  if (errors.length > 0) {
    return { ok: false, error: "INVALID_CITY_DATA", details: errors };
  }

  const armies = preparedState.armies ?? [];
  let projectedArmies = [];
  let armyReports = [];
  if (armies.length > 0) {
    if (!worldMap || !movementRules) {
      return {
        ok: false,
        error: "MISSING_MOVEMENT_CONTEXT",
        details: ["A worldMap and movementRules are required when the state contains armies."]
      };
    }
    const movementResult = advanceArmiesForTurn(armies, worldMap, movementRules);
    if (!movementResult.ok) {
      return {
        ok: false,
        error: "INVALID_ARMY_MOVEMENT",
        details: movementResult.details ?? [movementResult.error]
      };
    }
    projectedArmies = movementResult.armies;
    armyReports = movementResult.reports;
  }

  const siegeScan = detectCitySieges(
    projectedArmies,
    preparedState.cities,
    worldMap,
    preparedState.pendingSieges ?? state.pendingSieges ?? [],
    state.turn.turnNumber
  );
  if (!siegeScan.ok) return { ok: false, error: "CITY_SIEGE_SCAN_FAILED" };

  // AI-controlled attackers resolve their own sieges. A siege created in this
  // same settlement is deliberately deferred until the following quarter.
  let siegeState = {
    ...preparedState,
    armies: siegeScan.armies,
    pendingSieges: siegeScan.pendingSieges,
    generals: preparedState.generals ?? [],
    factions: preparedState.factions ?? [],
    pendingBattles: preparedState.pendingBattles ?? state.pendingBattles ?? [],
    battleHistory: preparedState.battleHistory ?? state.battleHistory ?? [],
    turn: state.turn
  };
  const aiSiegeReports = [];
  for (const siege of [...siegeState.pendingSieges]) {
    if (siege.attackerFactionId === state.playerFactionId ||
        siege.startedTurn >= state.turn.turnNumber ||
        siege.status !== "active") continue;
    const decision = chooseAISiegeAction(siegeState, siege);
    if (!decision.ok) return { ok: false, error: decision.error, siegeId: siege.id };
    const result = resolvePendingSiege(
      siegeState,
      siege.id,
      decision.action,
      BATTLE_INTEGRATION_RULES_V1
    );
    if (!result.ok) {
      return { ok: false, error: "FACTION_AI_SIEGE_RESOLUTION_FAILED", siegeId: siege.id, details: [result.error] };
    }
    siegeState = result.state;
    aiSiegeReports.push({
      siegeId: siege.id,
      cityId: siege.cityId,
      factionId: siege.attackerFactionId,
      action: decision.action,
      reason: decision.reason,
      outcome: result.outcome,
      attrition: result.attrition ?? 0,
      result: result.result ?? null
    });
  }
  preparedState = {
    ...preparedState,
    cities: siegeState.cities,
    factions: siegeState.factions,
    generals: siegeState.generals,
    armies: siegeState.armies,
    battleHistory: siegeState.battleHistory
  };

  const encounterScan = detectStrategicEncounters(
    siegeState.armies,
    worldMap,
    siegeState.pendingBattles,
    state.turn.turnNumber
  );
  if (!encounterScan.ok) {
    return { ok: false, error: "STRATEGIC_ENCOUNTER_SCAN_FAILED" };
  }

  const warnings = [
    ...cityPreviews.flatMap((preview) =>
      preview.warnings.map((warning) => ({
        type: "CITY",
        cityId: preview.cityId,
        code: warning
      }))
    ),
    ...armyReports
      .filter((report) => report.status === "out_of_supply")
      .map((report) => ({
        type: "ARMY",
        armyId: report.armyId,
        code: "ARMY_OUT_OF_SUPPLY"
      }))
  ];

  return {
    ok: true,
    from: {
      turnNumber: state.turn.turnNumber,
      year: state.turn.year,
      season: state.turn.season
    },
    to: nextDate,
    preparedState,
    cities: cityPreviews,
    armies: siegeState.armies,
    armyReports,
    commandResults: commandResult.results,
    aiCommandResults,
    aiFactionReports,
    pendingBattles: encounterScan.pendingBattles,
    newBattles: encounterScan.created,
    pendingSieges: siegeState.pendingSieges,
    newSieges: siegeScan.created,
    aiSiegeReports,
    warnings
  };
}

/**
 * Atomically apply queued commands, city economy, army movement and calendar advancement.
 */
export function settleTurn(state, economyRules, worldMap = null, movementRules = null, militaryRules = null, cityDevelopmentRules = null) {
  const preview = previewSettlement(state, economyRules, worldMap, movementRules, militaryRules, cityDevelopmentRules);
  if (!preview.ok) return preview;

  const settledCities = [];
  const reportCities = [];

  for (const city of preview.preparedState.cities) {
    const result = settleCityEconomy(city, economyRules, preview.preparedState.generals ?? []);
    if (!result.ok) {
      return {
        ok: false,
        error: "SETTLEMENT_ABORTED",
        details: result.details ?? []
      };
    }
    settledCities.push(result.city);
    reportCities.push({
      cityId: city.id,
      delta: result.calculation.delta,
      shortage: result.calculation.shortage,
      governance: result.calculation.governance,
      effects: result.calculation.effects,
      warnings: result.warnings
    });
  }

  const settlementId = `settlement_${state.turn.turnNumber}`;
  const nextTurn = {
    ...state.turn,
    turnNumber: preview.to.turnNumber,
    year: preview.to.year,
    season: preview.to.season,
    phase: "planning",
    pendingOrders: [],
    lastSettlementId: settlementId
  };

  const nextState = {
    ...preview.preparedState,
    cities: settledCities,
    turn: nextTurn
  };
  if (Array.isArray(preview.preparedState.armies)) nextState.armies = preview.armies;
  nextState.pendingBattles = preview.pendingBattles;
  nextState.pendingSieges = preview.pendingSieges;
  nextState.battleHistory = [...(preview.preparedState.battleHistory ?? state.battleHistory ?? [])];

  return {
    ok: true,
    state: nextState,
    report: {
      settlementId,
      from: preview.from,
      to: preview.to,
      cityCount: settledCities.length,
      cities: reportCities,
      armyCount: preview.armies.length,
      armies: preview.armyReports,
      newBattles: preview.newBattles,
      newSieges: preview.newSieges,
      pendingSiegeCount: preview.pendingSieges.length,
      pendingBattleCount: preview.pendingBattles.length,
      commandCount: preview.commandResults.length,
      commands: preview.commandResults,
      aiCommandCount: preview.aiCommandResults.length,
      aiFactions: preview.aiFactionReports,
      aiSieges: preview.aiSiegeReports,
      warnings: preview.warnings
    }
  };
}
