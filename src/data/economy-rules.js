/**
 * Initial gameplay tuning values for the first economy prototype.
 * These are balance parameters, not historical facts.
 * Every formula reads these values; adjust them here after playtesting.
 */
export const ECONOMY_RULES_V1 = Object.freeze({
  schemaVersion: 1,
  tax: {
    populationUnit: 1000,
    goldPerUnit: 1
  },
  commerce: {
    goldPerPoint: 10
  },
  agriculture: {
    foodPerPoint: 20
  },
  consumption: {
    foodPer1000Population: 2,
    foodPer1000Garrison: 20
  },
  upkeep: {
    goldPer1000Garrison: 5,
    baseCityGold: 0
  },
  recruitment: {
    populationPerTroop: 1,
    goldPerTroop: 1,
    foodPerTroop: 1,
    maxTroopsPerTurn: 5000,
    maxPopulationRate: 0.02,
    publicOrderLossPer1000: 1.5
  },
  population: {
    growthRatePerQuarter: 0.002,
    minimumPublicOrderForGrowth: 50,
    maxLossRatePerQuarter: 0.02,
    maxPublicOrderLossPerQuarter: 15
  }
});
