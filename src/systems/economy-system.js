/**
 * Deterministic city economy and recruitment calculations.
 * All functions are pure: they return new values and never mutate input data.
 */

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonNegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function isNonNegativeNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function validateCity(city) {
  const errors = [];
  if (!isRecord(city)) return ["city must be an object."];

  for (const field of ["population", "gold", "food"]) {
    if (!isNonNegativeInteger(city[field])) {
      errors.push(`city.${field} must be a non-negative safe integer.`);
    }
  }

  for (const field of ["agriculture", "commerce"]) {
    if (!isNonNegativeNumber(city[field])) {
      errors.push(`city.${field} must be a non-negative number.`);
    }
  }

  if (
    typeof city.publicOrder !== "number" ||
    !Number.isFinite(city.publicOrder) ||
    city.publicOrder < 0 ||
    city.publicOrder > 100
  ) {
    errors.push("city.publicOrder must be between 0 and 100.");
  }

  if (!isRecord(city.garrison)) {
    errors.push("city.garrison must be an object of stationed troop counts.");
  } else {
    for (const [troopType, count] of Object.entries(city.garrison)) {
      if (!troopType.trim()) errors.push("city.garrison troop type cannot be empty.");
      if (!isNonNegativeInteger(count)) {
        errors.push(`city.garrison.${troopType} must be a non-negative safe integer.`);
      }
    }
  }

  return errors;
}

export function validateEconomyRules(rules) {
  const errors = [];
  if (!isRecord(rules)) return { valid: false, errors: ["rules must be an object."] };
  if (rules.schemaVersion !== 1) errors.push("rules.schemaVersion must equal 1.");

  const required = [
    ["tax.populationUnit", rules.tax?.populationUnit, "positiveInteger"],
    ["tax.goldPerUnit", rules.tax?.goldPerUnit, "nonNegative"],
    ["commerce.goldPerPoint", rules.commerce?.goldPerPoint, "nonNegative"],
    ["agriculture.foodPerPoint", rules.agriculture?.foodPerPoint, "nonNegative"],
    ["consumption.foodPer1000Population", rules.consumption?.foodPer1000Population, "nonNegative"],
    ["consumption.foodPer1000Garrison", rules.consumption?.foodPer1000Garrison, "nonNegative"],
    ["upkeep.goldPer1000Garrison", rules.upkeep?.goldPer1000Garrison, "nonNegative"],
    ["upkeep.baseCityGold", rules.upkeep?.baseCityGold, "nonNegative"],
    ["recruitment.populationPerTroop", rules.recruitment?.populationPerTroop, "positiveInteger"],
    ["recruitment.goldPerTroop", rules.recruitment?.goldPerTroop, "nonNegative"],
    ["recruitment.foodPerTroop", rules.recruitment?.foodPerTroop, "nonNegative"],
    ["recruitment.maxTroopsPerTurn", rules.recruitment?.maxTroopsPerTurn, "positiveInteger"],
    ["recruitment.maxPopulationRate", rules.recruitment?.maxPopulationRate, "rate"],
    ["recruitment.publicOrderLossPer1000", rules.recruitment?.publicOrderLossPer1000, "nonNegative"]
  ];

  for (const [path, value, kind] of required) {
    let valid = false;
    if (kind === "positiveInteger") valid = Number.isSafeInteger(value) && value > 0;
    if (kind === "nonNegative") valid = isNonNegativeNumber(value);
    if (kind === "rate") valid = typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
    if (!valid) errors.push(`rules.${path} is invalid.`);
  }

  return { valid: errors.length === 0, errors };
}

function validateInputs(city, rules) {
  const cityErrors = validateCity(city);
  const ruleResult = validateEconomyRules(rules);
  return {
    valid: cityErrors.length === 0 && ruleResult.valid,
    errors: [...cityErrors, ...ruleResult.errors]
  };
}

function totalGarrison(city) {
  return Object.values(city.garrison).reduce((sum, count) => sum + count, 0);
}

/**
 * Calculate one three-month settlement's city economy.
 * The result is a projection; it does not change the city.
 */
export function calculateCityEconomy(city, rules) {
  const validation = validateInputs(city, rules);
  if (!validation.valid) {
    return { ok: false, error: "INVALID_ECONOMY_INPUT", details: validation.errors };
  }

  const garrisonCount = totalGarrison(city);
  const taxIncome = Math.floor(
    city.population / rules.tax.populationUnit * rules.tax.goldPerUnit
  );
  const commerceIncome = Math.floor(
    city.commerce * rules.commerce.goldPerPoint
  );
  const agricultureFood = Math.floor(
    city.agriculture * rules.agriculture.foodPerPoint
  );
  const populationFood = Math.ceil(
    city.population / 1000 * rules.consumption.foodPer1000Population
  );
  const garrisonFood = Math.ceil(
    garrisonCount / 1000 * rules.consumption.foodPer1000Garrison
  );
  const garrisonGold = Math.ceil(
    garrisonCount / 1000 * rules.upkeep.goldPer1000Garrison
  );
  const cityGold = rules.upkeep.baseCityGold;

  const goldIncome = taxIncome + commerceIncome;
  const goldExpense = garrisonGold + cityGold;
  const foodConsumption = populationFood + garrisonFood;
  const goldDelta = goldIncome - goldExpense;
  const foodDelta = agricultureFood - foodConsumption;
  const projectedGold = city.gold + goldDelta;
  const projectedFood = city.food + foodDelta;

  return {
    ok: true,
    cityId: city.id ?? null,
    breakdown: {
      taxIncome,
      commerceIncome,
      goldIncome,
      garrisonGoldUpkeep: garrisonGold,
      cityGoldMaintenance: cityGold,
      goldExpense,
      agricultureFoodProduction: agricultureFood,
      populationFoodConsumption: populationFood,
      garrisonFoodConsumption: garrisonFood,
      foodConsumption
    },
    delta: { gold: goldDelta, food: foodDelta },
    projected: {
      gold: Math.max(0, projectedGold),
      food: Math.max(0, projectedFood)
    },
    shortage: {
      gold: Math.max(0, -projectedGold),
      food: Math.max(0, -projectedFood)
    },
    garrisonCount
  };
}

/**
 * Apply a previously calculated city economy projection without mutating input.
 * Shortages are reported; resources never become negative.
 */
export function settleCityEconomy(city, rules) {
  const calculation = calculateCityEconomy(city, rules);
  if (!calculation.ok) return calculation;

  return {
    ok: true,
    city: {
      ...city,
      garrison: { ...city.garrison },
      gold: calculation.projected.gold,
      food: calculation.projected.food
    },
    calculation,
    warnings: [
      ...(calculation.shortage.gold > 0 ? ["GOLD_SHORTAGE"] : []),
      ...(calculation.shortage.food > 0 ? ["FOOD_SHORTAGE"] : [])
    ]
  };
}

/**
 * Validate and project a complete recruitment order.
 * Recruitment is all-or-nothing; no partial levy is silently performed.
 */
export function calculateRecruitment(city, troopType, requestedTroops, rules) {
  const validation = validateInputs(city, rules);
  if (!validation.valid) {
    return { ok: false, error: "INVALID_ECONOMY_INPUT", details: validation.errors };
  }
  if (typeof troopType !== "string" || troopType.trim().length === 0) {
    return { ok: false, error: "INVALID_TROOP_TYPE" };
  }
  if (!Number.isSafeInteger(requestedTroops) || requestedTroops <= 0) {
    return { ok: false, error: "INVALID_RECRUITMENT_AMOUNT" };
  }

  const recruitmentRules = rules.recruitment;
  const populationLimit = Math.floor(city.population * recruitmentRules.maxPopulationRate);
  const recruitmentLimit = Math.min(
    populationLimit,
    recruitmentRules.maxTroopsPerTurn
  );

  if (requestedTroops > recruitmentLimit) {
    return {
      ok: false,
      error: "RECRUITMENT_LIMIT_EXCEEDED",
      recruitmentLimit
    };
  }

  const populationCost = requestedTroops * recruitmentRules.populationPerTroop;
  const goldCost = requestedTroops * recruitmentRules.goldPerTroop;
  const foodCost = requestedTroops * recruitmentRules.foodPerTroop;

  if (populationCost > city.population) {
    return { ok: false, error: "INSUFFICIENT_POPULATION", populationCost };
  }
  if (goldCost > city.gold) {
    return { ok: false, error: "INSUFFICIENT_GOLD", goldCost };
  }
  if (foodCost > city.food) {
    return { ok: false, error: "INSUFFICIENT_FOOD", foodCost };
  }

  const rawOrderLoss =
    requestedTroops / 1000 * recruitmentRules.publicOrderLossPer1000;
  const publicOrderAfter = Math.max(
    0,
    Math.round((city.publicOrder - rawOrderLoss) * 10) / 10
  );
  const cityAfter = {
    ...city,
    population: city.population - populationCost,
    gold: city.gold - goldCost,
    food: city.food - foodCost,
    publicOrder: publicOrderAfter,
    garrison: {
      ...city.garrison,
      [troopType]: (city.garrison[troopType] ?? 0) + requestedTroops
    }
  };

  return {
    ok: true,
    city: cityAfter,
    troopType,
    troopsAdded: requestedTroops,
    recruitmentLimit,
    costs: { population: populationCost, gold: goldCost, food: foodCost },
    publicOrderLoss: Math.round((city.publicOrder - publicOrderAfter) * 10) / 10
  };
}
