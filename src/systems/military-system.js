import { validateWorldMap } from "../map/geography.js";

const INCAPACITATED_STATUSES = new Set(["wounded", "captured", "dead"]);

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

export function validateMilitaryRules(rules) {
  const errors = [];
  if (!isRecord(rules)) return { valid: false, errors: ["rules must be an object."] };
  if (rules.schemaVersion !== 1) errors.push("rules.schemaVersion must equal 1.");
  if (!Number.isSafeInteger(rules.troopsPerLeadershipPoint) || rules.troopsPerLeadershipPoint <= 0) {
    errors.push("rules.troopsPerLeadershipPoint must be a positive integer.");
  }
  if (!Number.isSafeInteger(rules.initialMorale) || rules.initialMorale < 0 || rules.initialMorale > 100) {
    errors.push("rules.initialMorale must be an integer from 0 to 100.");
  }
  if (!isRecord(rules.officeTroopLimitBonus)) {
    errors.push("rules.officeTroopLimitBonus must be an object.");
  } else {
    for (const [officeId, bonus] of Object.entries(rules.officeTroopLimitBonus)) {
      if (!isNonEmptyString(officeId) || !isNonNegativeInteger(bonus)) {
        errors.push(`rules.officeTroopLimitBonus.${officeId} must be a non-negative integer.`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

function validateGeneralForArmy(general, city) {
  const errors = [];
  if (!isRecord(general)) return ["general must be an object."];
  if (!isNonEmptyString(general.id)) errors.push("general.id is required.");
  if (!isNonEmptyString(general.factionId) || general.factionId !== city.ownerFactionId) {
    errors.push(`General ${general.id ?? "unknown"} does not belong to the city's faction.`);
  }
  if (!isRecord(general.location) || general.location.type !== "city" || general.location.id !== city.id) {
    errors.push(`General ${general.id ?? "unknown"} must be located in city ${city.id}.`);
  }
  if (general.status !== "available") {
    errors.push(`General ${general.id ?? "unknown"} is not available for army assignment.`);
  }
  if (!isRecord(general.stats) || !Number.isSafeInteger(general.stats.leadership) || general.stats.leadership < 0 || general.stats.leadership > 100) {
    errors.push(`General ${general.id ?? "unknown"} has invalid leadership.`);
  }
  return errors;
}

function validateCityForArmy(city) {
  const errors = [];
  if (!isRecord(city)) return ["city must be an object."];
  if (!isNonEmptyString(city.id)) errors.push("city.id is required.");
  if (!isNonEmptyString(city.ownerFactionId)) errors.push("city.ownerFactionId is required.");
  if (!Array.isArray(city.generalIds)) errors.push("city.generalIds must be an array.");
  if (!isRecord(city.garrison)) errors.push("city.garrison must be an object.");
  else {
    for (const [troopType, count] of Object.entries(city.garrison)) {
      if (!isNonEmptyString(troopType) || !isNonNegativeInteger(count)) {
        errors.push(`city.garrison.${troopType} must be a non-negative integer.`);
      }
    }
  }
  if (!isNonNegativeInteger(city.food)) errors.push("city.food must be a non-negative integer.");
  return errors;
}

/**
 * Form one army from an existing city garrison and its available officers.
 * City troops and food are deducted; assigned generals change their unique location.
 */
export function createArmy({
  armyId,
  city,
  generals,
  commanderGeneralId,
  deputyGeneralIds = [],
  troopAllocation,
  foodToLoad,
  worldMap,
  existingArmies = []
}, rules) {
  const errors = [
    ...validateCityForArmy(city),
    ...validateMilitaryRules(rules).errors
  ];
  if (!isNonEmptyString(armyId)) errors.push("armyId is required.");
  if (!Array.isArray(generals)) errors.push("generals must be an array.");
  if (!Array.isArray(existingArmies)) errors.push("existingArmies must be an array.");
  if (!Array.isArray(deputyGeneralIds)) errors.push("deputyGeneralIds must be an array.");
  if (!isRecord(troopAllocation)) errors.push("troopAllocation must be an object.");
  if (!isNonNegativeInteger(foodToLoad)) errors.push("foodToLoad must be a non-negative integer.");
  if (isRecord(city) && Array.isArray(city.generalIds) && (!city.generalIds.includes(commanderGeneralId))) {
    errors.push("The commander must be listed in city.generalIds.");
  }
  if (Array.isArray(deputyGeneralIds) && deputyGeneralIds.length > 2) {
    errors.push("An army can have no more than two deputies.");
  }
  if (Array.isArray(existingArmies) && existingArmies.some((army) => army?.id === armyId)) {
    errors.push(`Duplicate army id: ${armyId}.`);
  }
  if (Array.isArray(deputyGeneralIds) && new Set([commanderGeneralId, ...deputyGeneralIds]).size !== deputyGeneralIds.length + 1) {
    errors.push("Commander and deputy general IDs must be unique.");
  }

  if (!isRecord(city) || !Array.isArray(city.generalIds) || !isRecord(city.garrison) ||\n      !Array.isArray(generals) || !Array.isArray(deputyGeneralIds) || !isRecord(troopAllocation)) {
    return { ok: false, error: "INVALID_ARMY_FORMATION", details: errors };
  }

  const selectedGeneralIds = [commanderGeneralId, ...deputyGeneralIds];
  const generalIds = generals.map((general) => general?.id).filter(isNonEmptyString);\n  if (new Set(generalIds).size !== generalIds.length) errors.push("General IDs must be unique.");\n  const generalById = new Map(generals.map((general) => [general?.id, general]));
  const selectedGenerals = [];
  for (const generalId of selectedGeneralIds) {
    const general = generalById.get(generalId);
    if (!general) {
      errors.push(`General not found: ${generalId}.`);
      continue;
    }
    errors.push(...validateGeneralForArmy(general, city));
    if (!city.generalIds.includes(generalId)) {
      errors.push(`General ${generalId} is not in the city's general roster.`);
    }
    if (city.governorGeneralId === generalId) {
      errors.push(`City governor ${generalId} cannot leave the city in this formation operation.`);
    }
    selectedGenerals.push(general);
  }

  if (!isRecord(troopAllocation)) {
    errors.push("troopAllocation must be an object.");
  } else {
    for (const [troopType, count] of Object.entries(troopAllocation)) {
      if (!isNonEmptyString(troopType) || !Number.isSafeInteger(count) || count <= 0) {
        errors.push(`troopAllocation.${troopType} must be a positive integer.`);
      } else if (city.garrison[troopType] === undefined || count > city.garrison[troopType]) {
        errors.push(`Insufficient ${troopType} garrison.`);
      }
    }
    if (Object.keys(troopAllocation).length === 0) errors.push("At least one troop type must be allocated.");
  }

  const mapValidation = validateWorldMap(worldMap);
  if (!mapValidation.valid) errors.push(...mapValidation.errors);
  const cityNode = Array.isArray(worldMap?.nodes)
    ? worldMap.nodes.find((node) => node.type === "city" && node.cityId === city.id)
    : null;
  if (!cityNode) errors.push(`No world-map city node is linked to ${city.id}.`);

  if (isRecord(city) && isNonNegativeInteger(city.food) && isNonNegativeInteger(foodToLoad) && foodToLoad > city.food) {
    errors.push("Insufficient city food to load the army.");
  }

  const commander = generalById.get(commanderGeneralId);
  const officeBonus = commander?.officeId
    ? (rules?.officeTroopLimitBonus?.[commander.officeId] ?? 0)
    : 0;
  const commandLimit = commander && Number.isSafeInteger(commander.stats?.leadership)
    ? commander.stats.leadership * (rules?.troopsPerLeadershipPoint ?? 0) + officeBonus
    : 0;
  const troopCount = isRecord(troopAllocation) ? totalTroops(troopAllocation) : 0;
  if (troopCount > commandLimit) {
    errors.push(`Troop allocation ${troopCount} exceeds command limit ${commandLimit}.`);
  }

  if (errors.length) {
    return { ok: false, error: "INVALID_ARMY_FORMATION", details: errors };
  }

  const assignedIds = new Set(selectedGeneralIds);
  const nextCity = {
    ...city,
    generalIds: city.generalIds.filter((generalId) => !assignedIds.has(generalId)),
    garrison: { ...city.garrison },
    food: city.food - foodToLoad
  };
  for (const [troopType, count] of Object.entries(troopAllocation)) {
    nextCity.garrison[troopType] -= count;
  }

  const nextGenerals = generals.map((general) => {
    if (!assignedIds.has(general.id)) return general;
    return {
      ...general,
      location: { type: "army", id: armyId },
      status: "assigned"
    };
  });

  const army = {
    id: armyId,
    factionId: city.ownerFactionId,
    originCityId: city.id,
    currentNodeId: cityNode.id,
    destinationNodeId: null,
    routeNodeIds: [],
    routeEdgeIds: [],
    routeDistanceKm: 0,
    routeSegmentIndex: 0,
    routeSegmentProgressKm: 0,
    distanceTravelledKm: 0,
    commanderGeneralId,
    deputyGeneralIds: [...deputyGeneralIds],
    troops: { ...troopAllocation },
    food: foodToLoad,
    morale: rules.initialMorale,
    status: "stationed",
    commandStatus: "active"
  };

  return {
    ok: true,
    city: nextCity,
    generals: nextGenerals,
    army,
    commandLimit,
    troopCount,
    foodLoaded: foodToLoad
  };
}

/**
 * Promote the first battle-ready deputy when the current commander is incapacitated.
 * The supplied incapacitated IDs represent battle-specific loss of fighting ability.
 */
export function resolveArmyCommander(army, generals, incapacitatedGeneralIds = []) {
  if (!isRecord(army) || !isNonEmptyString(army.id) || !Array.isArray(army.deputyGeneralIds)) {
    return { ok: false, error: "INVALID_ARMY_COMMAND_STRUCTURE" };
  }
  if (!Array.isArray(generals) || !Array.isArray(incapacitatedGeneralIds)) {
    return { ok: false, error: "INVALID_COMMANDER_RESOLUTION_INPUT" };
  }

  const generalById = new Map(generals.map((general) => [general?.id, general]));
  const incapacitated = new Set(incapacitatedGeneralIds);
  const isUnable = (generalId) => {
    const general = generalById.get(generalId);
    return incapacitated.has(generalId) || !general || INCAPACITATED_STATUSES.has(general.status);
  };

  if (army.commanderGeneralId && !isUnable(army.commanderGeneralId)) {
    return {
      ok: true,
      army: { ...army, deputyGeneralIds: [...army.deputyGeneralIds] },
      changed: false,
      successorGeneralId: null
    };
  }

  const successorGeneralId = army.deputyGeneralIds.find((generalId) => {
    const general = generalById.get(generalId);
    return !isUnable(generalId) &&
      general?.location?.type === "army" &&
      general.location.id === army.id;
  });

  if (!successorGeneralId) {
    return {
      ok: true,
      army: {
        ...army,
        deputyGeneralIds: [...army.deputyGeneralIds],
        commanderGeneralId: null,
        commandStatus: "leaderless"
      },
      changed: true,
      successorGeneralId: null
    };
  }

  return {
    ok: true,
    army: {
      ...army,
      commanderGeneralId: successorGeneralId,
      deputyGeneralIds: army.deputyGeneralIds.filter((generalId) => generalId !== successorGeneralId),
      commandStatus: "active"
    },
    changed: true,
    formerCommanderGeneralId: army.commanderGeneralId,
    successorGeneralId
  };
}
