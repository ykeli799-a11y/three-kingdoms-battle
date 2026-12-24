import {
  calculateCityEconomy,
  settleCityEconomy
} from "./economy-system.js";
import { advanceArmiesForTurn } from "./movement-system.js";

const SEASONS = ["spring", "summer", "autumn", "winter"];

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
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
  if (Array.isArray(state.turn.pendingOrders) && state.turn.pendingOrders.length > 0) {
    errors.push("Pending orders require a command resolver before this settlement can run.");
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
 * Preview city economy and army movement for the coming three-month turn.
 * This function never changes the supplied game state.
 */
export function previewSettlement(state, economyRules, worldMap = null, movementRules = null) {
  const stateErrors = validateTurnState(state);
  if (stateErrors.length > 0) {
    return { ok: false, error: "INVALID_TURN_STATE", details: stateErrors };
  }

  const nextDate = getNextTurnDate(state.turn);
  if (!nextDate.ok) return { ok: false, error: nextDate.error };

  const cityIds = new Set();
  const cityPreviews = [];
  const errors = [];

  state.cities.forEach((city, index) => {
    if (!isRecord(city) || typeof city.id !== "string" || city.id.trim().length === 0) {
      errors.push(`cities[${index}].id is required.`);
      return;
    }
    if (cityIds.has(city.id)) {
      errors.push(`Duplicate city id: ${city.id}.`);
      return;
    }
    cityIds.add(city.id);

    const calculation = calculateCityEconomy(city, economyRules);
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
        ...(calculation.shortage.food > 0 ? ["FOOD_SHORTAGE"] : [])
      ]
    });
  });

  if (errors.length > 0) {
    return { ok: false, error: "INVALID_CITY_DATA", details: errors };
  }

  const armies = state.armies ?? [];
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
    cities: cityPreviews,
    armies: projectedArmies,
    armyReports,
    warnings
  };
}

/**
 * Atomically apply city economy, army movement and calendar advancement.
 * No input state is mutated; invalid data in any city or army aborts all changes.
 */
export function settleTurn(state, economyRules, worldMap = null, movementRules = null) {
  const preview = previewSettlement(state, economyRules, worldMap, movementRules);
  if (!preview.ok) return preview;

  const settledCities = [];
  const reportCities = [];

  for (const city of state.cities) {
    const result = settleCityEconomy(city, economyRules);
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
    ...state,
    cities: settledCities,
    turn: nextTurn
  };
  if (Array.isArray(state.armies)) nextState.armies = preview.armies;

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
      warnings: preview.warnings
    }
  };
}
