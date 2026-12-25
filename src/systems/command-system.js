import { calculateRecruitment } from "./economy-system.js";
import { planArmyMovement } from "./movement-system.js";
import { createArmy } from "./military-system.js";
import { applyCityDevelopment } from "./city-development-system.js";
import { appointGovernor, moveGeneralBetweenCities } from "./personnel-system.js";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cloneCity(city) {
  return { ...city, ...(isRecord(city?.garrison) ? { garrison: { ...city.garrison } } : {}), ...(Array.isArray(city?.generalIds) ? { generalIds: [...city.generalIds] } : {}) };
}

function cloneArmy(army) {
  return { ...army, ...(isRecord(army?.troops) ? { troops: { ...army.troops } } : {}) };
}

function cloneGeneral(general) {
  return {
    ...general,
    ...(isRecord(general?.stats) ? { stats: { ...general.stats } } : {}),
    ...(isRecord(general?.location) ? { location: { ...general.location } } : {}),
    ...(Array.isArray(general?.traits) ? { traits: [...general.traits] } : {})
  };
}

function validateState(state) {
  const errors = [];
  if (!isRecord(state)) return ["state must be an object."];
  if (!Array.isArray(state.cities)) errors.push("state.cities must be an array.");
  if (state.armies !== undefined && !Array.isArray(state.armies)) {
    errors.push("state.armies must be an array when provided.");
  }
  if (state.generals !== undefined && !Array.isArray(state.generals)) {
    errors.push("state.generals must be an array when provided.");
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

  if (Array.isArray(state.generals)) {
    const ids = new Set();
    for (const [index, general] of state.generals.entries()) {
      if (!isRecord(general) || typeof general.id !== "string" || general.id.trim().length === 0) {
        errors.push(`generals[${index}].id is required.`);
      } else if (ids.has(general.id)) {
        errors.push(`Duplicate general id: ${general.id}.`);
      } else {
        ids.add(general.id);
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
  let generals = (state.generals ?? []).map(cloneGeneral);
  let hasCreatedArmy = false;
  let hasPersonnelChange = false;
  const usedDevelopmentOfficerIds = new Set();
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
      const recruitmentActorFactionId = context.actorFactionId ?? state.playerFactionId;
      if (recruitmentActorFactionId && cities[cityIndex].ownerFactionId !== recruitmentActorFactionId) {
        return { ok: false, error: "CITY_NOT_CONTROLLED_BY_ACTOR", failedCommandIndex: index, failedCommand: command };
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

    if (["DEVELOP_AGRICULTURE", "DEVELOP_COMMERCE", "RESTORE_PUBLIC_ORDER", "UPGRADE_FORTIFICATION"].includes(command.type)) {
      const cityIndex = cities.findIndex((city) => city.id === command.cityId);
      if (cityIndex < 0) {
        return { ok: false, error: "CITY_NOT_FOUND", failedCommandIndex: index, failedCommand: command };
      }
      const developmentActorFactionId = context.actorFactionId ?? state.playerFactionId;
      if (developmentActorFactionId && cities[cityIndex].ownerFactionId !== developmentActorFactionId) {
        return { ok: false, error: "CITY_NOT_CONTROLLED_BY_ACTOR", failedCommandIndex: index, failedCommand: command };
      }
      if (!context.cityDevelopmentRules) {
        return { ok: false, error: "MISSING_CITY_DEVELOPMENT_RULES", failedCommandIndex: index, failedCommand: command };
      }
      const developmentCity = cities[cityIndex];
      let developmentOfficer = null;
      if (command.generalId) {
        developmentOfficer = generals.find((general) => general.id === command.generalId) ?? null;
        if (!developmentOfficer) {
          return { ok: false, error: "DEVELOPMENT_OFFICER_NOT_FOUND", failedCommandIndex: index, failedCommand: command };
        }
        if (!Array.isArray(developmentCity.generalIds) || !developmentCity.generalIds.includes(developmentOfficer.id) ||
            developmentOfficer.factionId !== developmentCity.ownerFactionId ||
            developmentOfficer.location?.type !== "city" || developmentOfficer.location.id !== developmentCity.id ||
            !["available", "assigned"].includes(developmentOfficer.status)) {
          return { ok: false, error: "DEVELOPMENT_OFFICER_NOT_STATIONED", failedCommandIndex: index, failedCommand: command };
        }
        if (usedDevelopmentOfficerIds.has(developmentOfficer.id)) {
          return { ok: false, error: "DEVELOPMENT_OFFICER_ALREADY_USED", failedCommandIndex: index, failedCommand: command };
        }
      }
      const governor = generals.find((general) =>
        general.id === developmentCity.governorGeneralId &&
        general.factionId === developmentCity.ownerFactionId &&
        general.location?.type === "city" && general.location.id === developmentCity.id
      );
      const governorPolitics = governor ? Math.max(0, Math.min(100, Number(governor.stats?.politics) || 0)) : null;
      const governanceCostModifier = !developmentCity.ownerFactionId || !Array.isArray(state.generals)
        ? 1
        : governor
          ? Math.max(0.85, Math.min(1.15, 1 - (governorPolitics - 50) * 0.002))
          : 1.1;
      const development = applyCityDevelopment(
        developmentCity, command, context.cityDevelopmentRules, governanceCostModifier, developmentOfficer
      );
      if (!development.ok) {
        return {
          ok: false,
          error: development.error,
          failedCommandIndex: index,
          failedCommand: command,
          details: development.details ?? [],
          requiredGold: development.requiredGold,
          availableGold: development.availableGold
        };
      }
      cities[cityIndex] = development.city;
      if (developmentOfficer) usedDevelopmentOfficerIds.add(developmentOfficer.id);
      results.push({ commandIndex: index, ...development.result });
      continue;
    }

    if (command.type === "APPOINT_GOVERNOR") {
      if (!Array.isArray(state.generals)) {
        return { ok: false, error: "MISSING_GENERAL_DATA", failedCommandIndex: index, failedCommand: command };
      }
      const cityIndex = cities.findIndex((city) => city.id === command.cityId);
      if (cityIndex < 0) {
        return { ok: false, error: "CITY_NOT_FOUND", failedCommandIndex: index, failedCommand: command };
      }
      const actorFactionId = context.actorFactionId ?? state.playerFactionId;
      if (actorFactionId && cities[cityIndex].ownerFactionId !== actorFactionId) {
        return { ok: false, error: "CITY_NOT_CONTROLLED_BY_ACTOR", failedCommandIndex: index, failedCommand: command };
      }
      const appointment = appointGovernor(cities[cityIndex], generals, command.generalId);
      if (!appointment.ok) {
        return { ok: false, error: appointment.error, failedCommandIndex: index, failedCommand: command, details: appointment.details ?? [] };
      }
      cities[cityIndex] = appointment.city;
      generals = appointment.generals;
      hasPersonnelChange = true;
      results.push({ commandIndex: index, ...appointment.result });
      continue;
    }

    if (command.type === "MOVE_GENERAL") {
      if (!Array.isArray(state.generals)) {
        return { ok: false, error: "MISSING_GENERAL_DATA", failedCommandIndex: index, failedCommand: command };
      }
      const actorFactionId = context.actorFactionId ?? state.playerFactionId;
      if (actorFactionId) {
        const origin = cities.find((city) => city.id === command.fromCityId);
        const destination = cities.find((city) => city.id === command.toCityId);
        if (!origin || !destination) {
          return { ok: false, error: "CITY_NOT_FOUND", failedCommandIndex: index, failedCommand: command };
        }
        if (origin.ownerFactionId !== actorFactionId || destination.ownerFactionId !== actorFactionId) {
          return { ok: false, error: "CITY_NOT_CONTROLLED_BY_ACTOR", failedCommandIndex: index, failedCommand: command };
        }
      }
      const transfer = moveGeneralBetweenCities(cities, generals, command.generalId, command.fromCityId, command.toCityId);
      if (!transfer.ok) {
        return { ok: false, error: transfer.error, failedCommandIndex: index, failedCommand: command, details: transfer.details ?? [] };
      }
      for (let cityIndex = 0; cityIndex < cities.length; cityIndex += 1) {
        cities[cityIndex] = transfer.cities[cityIndex];
      }
      generals = transfer.generals;
      hasPersonnelChange = true;
      results.push({ commandIndex: index, ...transfer.result });
      continue;
    }

    if (command.type === "CREATE_ARMY") {
      const cityIndex = cities.findIndex((city) => city.id === command.cityId);
      if (cityIndex < 0) {
        return {
          ok: false,
          error: "CITY_NOT_FOUND",
          failedCommandIndex: index,
          failedCommand: command
        };
      }
      const formationActorFactionId = context.actorFactionId ?? state.playerFactionId;
      if (formationActorFactionId && cities[cityIndex].ownerFactionId !== formationActorFactionId) {
        return { ok: false, error: "CITY_NOT_CONTROLLED_BY_ACTOR", failedCommandIndex: index, failedCommand: command };
      }
      if (!Array.isArray(state.generals)) {
        return {
          ok: false,
          error: "MISSING_GENERAL_DATA",
          failedCommandIndex: index,
          failedCommand: command
        };
      }
      if (!context.worldMap || !context.militaryRules) {
        return {
          ok: false,
          error: "MISSING_MILITARY_CONTEXT",
          failedCommandIndex: index,
          failedCommand: command
        };
      }

      const formation = createArmy({
        armyId: command.armyId,
        city: cities[cityIndex],
        generals,
        commanderGeneralId: command.commanderGeneralId,
        deputyGeneralIds: command.deputyGeneralIds ?? [],
        troopAllocation: command.troopAllocation,
        foodToLoad: command.foodToLoad,
        worldMap: context.worldMap,
        existingArmies: armies
      }, context.militaryRules);

      if (!formation.ok) {
        return {
          ok: false,
          error: formation.error,
          failedCommandIndex: index,
          failedCommand: command,
          details: formation.details ?? []
        };
      }

      cities[cityIndex] = formation.city;
      generals = formation.generals;
      armies.push(formation.army);
      hasCreatedArmy = true;
      results.push({
        commandIndex: index,
        type: command.type,
        armyId: formation.army.id,
        cityId: command.cityId,
        commanderGeneralId: formation.army.commanderGeneralId,
        deputyGeneralIds: formation.army.deputyGeneralIds,
        troopCount: formation.troopCount,
        commandLimit: formation.commandLimit,
        foodLoaded: formation.foodLoaded
      });
      continue;
    }

    if (command.type === "SUPPLY_ARMY") {
      const armyIndex = armies.findIndex((army) => army.id === command.armyId);
      if (armyIndex < 0) {
        return { ok: false, error: "ARMY_NOT_FOUND", failedCommandIndex: index, failedCommand: command };
      }
      const army = armies[armyIndex];
      const actorFactionId = context.actorFactionId ?? state.playerFactionId;
      if (actorFactionId && army.factionId !== actorFactionId) {
        return { ok: false, error: "ARMY_NOT_CONTROLLED_BY_ACTOR", failedCommandIndex: index, failedCommand: command };
      }
      const cityIndex = cities.findIndex((city) => city.id === command.cityId);
      if (cityIndex < 0) {
        return { ok: false, error: "CITY_NOT_FOUND", failedCommandIndex: index, failedCommand: command };
      }
      const city = cities[cityIndex];
      if (actorFactionId && city.ownerFactionId !== actorFactionId) {
        return { ok: false, error: "CITY_NOT_CONTROLLED_BY_ACTOR", failedCommandIndex: index, failedCommand: command };
      }
      if (city.ownerFactionId !== army.factionId) {
        return { ok: false, error: "CITY_NOT_CONTROLLED_BY_ARMY", failedCommandIndex: index, failedCommand: command };
      }
      if (!context.worldMap || !context.movementRules) {
        return { ok: false, error: "MISSING_MOVEMENT_CONTEXT", failedCommandIndex: index, failedCommand: command };
      }
      const cityNodeId = city.nodeId ??
        context.worldMap.nodes.find((node) => node.type === "city" && node.cityId === city.id)?.id;
      if (!cityNodeId || army.currentNodeId !== cityNodeId ||
          !["stationed", "arrived", "out_of_supply"].includes(army.status)) {
        return { ok: false, error: "ARMY_NOT_AT_SUPPLY_CITY", failedCommandIndex: index, failedCommand: command };
      }
      if (!Number.isSafeInteger(command.foodAmount) || command.foodAmount <= 0) {
        return { ok: false, error: "INVALID_SUPPLY_AMOUNT", failedCommandIndex: index, failedCommand: command };
      }
      if (!Number.isSafeInteger(army.food) || army.food < 0 ||
          !Number.isSafeInteger(city.food) || city.food < 0 ||
          !Number.isSafeInteger(context.movementRules.daysPerTurn) || context.movementRules.daysPerTurn <= 0 ||
          !Number.isFinite(context.movementRules.foodPer1000TroopsPerDay) ||
          context.movementRules.foodPer1000TroopsPerDay <= 0) {
        return { ok: false, error: "INVALID_SUPPLY_STATE", failedCommandIndex: index, failedCommand: command };
      }
      const troopCount = Object.values(army.troops ?? {}).reduce((sum, count) => sum + count, 0);
      if (!Number.isSafeInteger(troopCount) || troopCount <= 0) {
        return { ok: false, error: "INVALID_SUPPLY_STATE", failedCommandIndex: index, failedCommand: command };
      }
      const dailyFood = Math.ceil(troopCount / 1000 * context.movementRules.foodPer1000TroopsPerDay);
      const capacity = dailyFood * context.movementRules.daysPerTurn;
      if (!Number.isSafeInteger(capacity) || capacity <= 0) {
        return { ok: false, error: "INVALID_SUPPLY_STATE", failedCommandIndex: index, failedCommand: command };
      }
      const availableCapacity = Math.max(0, capacity - army.food);
      if (command.foodAmount > availableCapacity) {
        return { ok: false, error: "ARMY_SUPPLY_CAPACITY_EXCEEDED", failedCommandIndex: index,
          failedCommand: command, details: ["Army can carry at most " + availableCapacity + " more food."] };
      }
      if (command.foodAmount > city.food) {
        return { ok: false, error: "INSUFFICIENT_CITY_FOOD", failedCommandIndex: index, failedCommand: command };
      }
      cities[cityIndex] = { ...city, food: city.food - command.foodAmount };
      armies[armyIndex] = { ...army, troops: { ...(army.troops ?? {}) }, food: army.food + command.foodAmount };
      results.push({ commandIndex: index, type: command.type, armyId: army.id, cityId: city.id,
        foodTransferred: command.foodAmount, armyFood: armies[armyIndex].food, cityFood: cities[cityIndex].food });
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
      const movementActorFactionId = context.actorFactionId ?? state.playerFactionId;
      if (movementActorFactionId && armies[armyIndex].factionId !== movementActorFactionId) {
        return { ok: false, error: "ARMY_NOT_CONTROLLED_BY_ACTOR", failedCommandIndex: index, failedCommand: command };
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
  if (Array.isArray(state.armies) || hasCreatedArmy) nextState.armies = armies;
  if (Array.isArray(state.generals) || hasCreatedArmy || hasPersonnelChange) nextState.generals = generals;

  return {
    ok: true,
    state: nextState,
    results,
    executedCount: results.length
  };
}
