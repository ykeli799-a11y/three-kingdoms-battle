/**
 * City development balance values. These are gameplay tuning values, not historical facts.
 */
export const CITY_DEVELOPMENT_RULES_V1 = Object.freeze({
  schemaVersion: 1,
  maxLevelsPerOrder: 3,
  developments: {
    agriculture: { field: "agriculture", gainPerLevel: 5, goldCostPerLevel: 500, minimum: 0, maximum: 100 },
    commerce: { field: "commerce", gainPerLevel: 5, goldCostPerLevel: 600, minimum: 0, maximum: 100 },
    publicOrder: { field: "publicOrder", gainPerLevel: 10, goldCostPerLevel: 300, minimum: 0, maximum: 100 },
    fortification: { field: "fortification", gainPerLevel: 5, goldCostPerLevel: 700, minimum: 0, maximum: 100 }
  }
});