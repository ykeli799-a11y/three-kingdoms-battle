const COMMAND_TO_DEVELOPMENT = Object.freeze({
  DEVELOP_AGRICULTURE: "agriculture",
  DEVELOP_COMMERCE: "commerce",
  RESTORE_PUBLIC_ORDER: "publicOrder",
  UPGRADE_FORTIFICATION: "fortification"
});

const DEVELOPMENT_OFFICER_STATS = Object.freeze({
  DEVELOP_AGRICULTURE: "politics",
  DEVELOP_COMMERCE: "charisma",
  RESTORE_PUBLIC_ORDER: "charisma",
  UPGRADE_FORTIFICATION: "intelligence"
});

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function validateCityDevelopmentRules(rules) {
  const errors = [];
  if (!isRecord(rules)) return { valid: false, errors: ["rules must be an object."] };
  if (rules.schemaVersion !== 1) errors.push("rules.schemaVersion must equal 1.");
  if (!Number.isSafeInteger(rules.maxLevelsPerOrder) || rules.maxLevelsPerOrder < 1) {
    errors.push("rules.maxLevelsPerOrder must be a positive integer.");
  }
  if (!isRecord(rules.developments)) {
    errors.push("rules.developments must be an object.");
    return { valid: false, errors };
  }
  for (const key of Object.keys(COMMAND_TO_DEVELOPMENT).map((type) => COMMAND_TO_DEVELOPMENT[type])) {
    const item = rules.developments[key];
    if (!isRecord(item)) {
      errors.push("rules.developments." + key + " must be an object.");
      continue;
    }
    if (typeof item.field !== "string" || item.field.length === 0) errors.push(key + ".field is required.");
    if (!Number.isSafeInteger(item.gainPerLevel) || item.gainPerLevel <= 0) errors.push(key + ".gainPerLevel must be a positive integer.");
    if (!Number.isSafeInteger(item.goldCostPerLevel) || item.goldCostPerLevel < 0) errors.push(key + ".goldCostPerLevel must be a non-negative integer.");
    if (!Number.isFinite(item.minimum) || !Number.isFinite(item.maximum) || item.minimum >= item.maximum) errors.push(key + " has invalid bounds.");
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Apply one city development order to a copy of the city.
 * The caller owns command queuing and committing the returned city.
 */
export function applyCityDevelopment(city, command, rules, costModifier = 1, officer = null) {
  const ruleCheck = validateCityDevelopmentRules(rules);
  if (!ruleCheck.valid) return { ok: false, error: "INVALID_CITY_DEVELOPMENT_RULES", details: ruleCheck.errors };
  if (!isRecord(city) || typeof city.id !== "string" || city.id.trim().length === 0) {
    return { ok: false, error: "INVALID_CITY" };
  }
  if (!isRecord(command) || typeof command.type !== "string") {
    return { ok: false, error: "INVALID_DEVELOPMENT_COMMAND" };
  }
  const developmentKey = COMMAND_TO_DEVELOPMENT[command.type];
  if (!developmentKey) return { ok: false, error: "UNSUPPORTED_DEVELOPMENT" };
  const development = rules.developments[developmentKey];
  const levels = command.levels;
  if (!Number.isSafeInteger(levels) || levels < 1 || levels > rules.maxLevelsPerOrder) {
    return { ok: false, error: "INVALID_DEVELOPMENT_LEVELS", maxLevelsPerOrder: rules.maxLevelsPerOrder };
  }
  const currentValue = city[development.field];
  if (typeof currentValue !== "number" || !Number.isFinite(currentValue) ||
      currentValue < development.minimum || currentValue > development.maximum) {
    return { ok: false, error: "INVALID_CITY_DEVELOPMENT_VALUE", field: development.field };
  }
  if (!Number.isSafeInteger(city.gold) || city.gold < 0) {
    return { ok: false, error: "INVALID_CITY_GOLD" };
  }
  if (typeof costModifier !== "number" || !Number.isFinite(costModifier) || costModifier <= 0) {
    return { ok: false, error: "INVALID_GOVERNANCE_COST_MODIFIER" };
  }
  const officerStat = DEVELOPMENT_OFFICER_STATS[command.type];
  const officerSkill = officer
    ? Math.max(0, Math.min(100, Number(officer.stats?.[officerStat]) || 0))
    : null;
  const officerGainModifier = officer ? 0.75 + officerSkill / 200 : 1;
  const gain = Math.max(1, Math.floor(development.gainPerLevel * levels * officerGainModifier));
  const goldCost = Math.ceil(development.goldCostPerLevel * levels * costModifier);
  const nextValue = currentValue + gain;
  if (nextValue > development.maximum) {
    return { ok: false, error: "DEVELOPMENT_CAP_REACHED", field: development.field, currentValue, requestedGain: gain, maximum: development.maximum };
  }
  if (city.gold < goldCost) {
    return { ok: false, error: "INSUFFICIENT_GOLD", requiredGold: goldCost, availableGold: city.gold };
  }
  const nextCity = { ...city, gold: city.gold - goldCost, [development.field]: nextValue };
  return {
    ok: true,
    city: nextCity,
    result: {
      type: command.type,
      cityId: city.id,
      field: development.field,
      levels,
      valueBefore: currentValue,
      valueAfter: nextValue,
      gain,
      goldCost,
      governanceCostModifier: costModifier,
      officerId: officer?.id ?? null,
      officerStat: officer ? officerStat : null,
      officerSkill,
      officerGainModifier: Math.round(officerGainModifier * 1000) / 1000,
      goldRemaining: nextCity.gold
    }
  };
}