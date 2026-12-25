/**
 * Deterministic, replayable strategic battle balance rules.
 * Values are gameplay parameters, not historical claims.
 */
export const BATTLE_INTEGRATION_RULES_V1 = Object.freeze({
  schemaVersion: 1,
  maxRounds: 6,
  baseCasualtyRatePerRound: 0.035,
  maxCasualtyRatePerRound: 0.12,
  woundedShare: 0.68,
  captureChance: 0.18,
  deathChance: 0.08,
  troopWeights: Object.freeze({
    infantry: 1,
    spearmen: 1.08,
    archers: 1.12,
    cavalry: 1.32
  }),
  terrainDefense: Object.freeze({
    field: 1,
    city_siege: 1.25,
    pass: 1.2,
    river_crossing: 1.15
  })
});
