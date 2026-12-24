import { calculateRecruitment } from "./economy-system.js";
import { planArmyMovement } from "./movement-system.js";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cloneCity(city) {
  return { ...city, ...(isRecord(city?.garrison) ? { garrison: { ...city.garrison } } : {}) };
}

function cloneArmy(army) {
  return { ...army, ...(isRecord(army?.troops) ? { troops: { ...army.troops } } : {}) };
}

function validateState(state) {
  const errors = [];
  if (!isRecord(state)) return ["state must be an object."];
  if (!Array.isArray(state.cities)) errors.push("state.cities must be an array.");
  if (state.armies !== undefined && !Array.isArray(state.armies)) {
    errors.push("state.armies must be an array when provided.");
  }

  if (Array.isArray(state.cities)) {
    const ids = new Set();
    for (const [index, city] of state.cities.entries()) {
      if (!isRecord(city) || typeof city.id !== "string" || city.id.trim().length === 0) {
        errors.push(`cities[${index}].id is required.`);
      } else if (ids.has(city.id)) {
        errors.push(`Duplicate city id: ${city.id}.`);
      } else {
        ids.add(city.id);
      }
    }
  }

  if (Array.isArray(state.armies)) {
    const ids = new Set();
    for (const [index, army] of state.armies.entries()) {
      if (!isRecord(army) || typeof army.id !== "string" || army.id.trim().length === 0) {
        errors.push(`armies[${index}].id is required.`);
      } else if (ids.has(army.id)) {
        errors.push(`Duplicate army id: ${army.id}.`);
      } else {
        ids.add(army.id);
      }
    }
  }
  return errors;
}

/**
 * Execute a list of player orders against a temporary state.
 * The function is atomic: any failed command returns no partially updated state.
 */
export function executeTurnOrders(state, commands, context = {}) {
  const stateErrors = validateState(state);
  if (stateErrors.length) {
    return { ok: false, error: "INVALID_COMMAND_STATE", details: stateErrors };
  }
  if (!Array.isArray(commands)) {
    return { ok: false, error: "INVALID_COMMAND_LIST" };
  }

  const cities = state.cities.map(cloneCity);
  const armies = (state.armies ?? []).map(cloneArmy);
  const results = [];

  for (let index = 0; index < commands.length; index += 1) {
    const command = commands[index];
    if (!isRecord(command) || typeof command.type !== "string") {
      return {
        ok: false,
        error: "INVALID_COMMAND",
        failedCommandIndex: index,
        details: ["Each command must be an object with a type."]
      };
    }

    if (command.type === "RECRUIT_TROOPS") {
      const cityIndex = cities.findIndex((city) => city.id === command.cityId);
      if (cityIndex < 0) {
        return {
          ok: false,
          error: "CITY_NOT_FOUND",
          failedCommandIndex: index,
          failedCommand: command
        };
      }
      if (!context.economyRules) {
        return {
          ok: false,
          error: "MISSING_ECONOMY_RULES",
          failedCommandIndex: index,
          failedCommand: command
        };
      }

      const recruitment = calculateRecruitment(
        cities[cityIndex],
        command.troopType,
        command.count,
        context.economyRules
      );
      if (!recruitment.ok) {
        return {
          ok: false,
          error: recruitment.error,
          failedCommandIndex: index,
          failedCommand: command,
          details: recruitment.details ?? [],
          recruitmentLimit: recruitment.recruitmentLimit
        };
      }

      cities[cityIndex] = recruitment.city;
      results.push({
        commandIndex: index,
        type: command.type,
        cityId: command.cityId,
        troopType: recruitment.troopType,
        troopsAdded: recruitment.troopsAdded,
        costs: recruitment.costs,
        publicOrderLoss: recruitment.publicOrderLoss
      });
      continue;
    }

    if (command.type === "MOVE_ARMY") {
      const armyIndex = armies.findIndex((army) => army.id === command.armyId);
      if (armyIndex < 0) {
        return {
          ok: false,
          error: "ARMY_NOT_FOUND",
          failedCommandIndex: index,
          failedCommand: command
        };
      }
      if (!context.worldMap || !context.movementRules) {
        return {
          ok: false,
          error: "MISSING_MOVEMENT_CONTEXT",
          failedCommandIndex: index,
          failedCommand: command
        };
      }

      const movement = planArmyMovement(
        armies[armyIndex],
        context.worldMap,
        command.destinationNodeId,
        context.movementRules
      );
      if (!movement.ok) {
        return {
          ok: false,
          error: movement.error,
          failedCommandIndex: index,
          failedCommand: command,
          details: movement.details ?? []
        };
      }

      armies[armyIndex] = movement.army;
      results.push({
        commandIndex: index,
        type: command.type,
        armyId: command.armyId,
        destinationNodeId: command.destinationNodeId,
        route: movement.route
      });
      continue;
    }

    return {
      ok: false,
      error: "UNSUPPORTED_COMMAND",
      failedCommandIndex: index,
      failedCommand: command,
      details: [`Command type ${command.type} is not supported.`]
    };
  }

  const nextState = { ...state, cities };
  if (Array.isArray(state.armies)) nextState.armies = armies;

  return {
    ok: true,
    state: nextState,
    results,
    executedCount: results.length
  };
}
