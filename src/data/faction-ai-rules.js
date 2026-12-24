/**
 * Deterministic AI governance tuning. Values are gameplay balance, not history.
 */
export const FACTION_AI_RULES_V1 = Object.freeze({
  schemaVersion: 1,
  maxOrdersPerFaction: 2,
  targetGarrisonPopulationRate: 0.08,
  maxRecruitmentPerCity: 1200,
  minimumRecruitment: 100,
  goldReserve: 1000,
  foodReserve: 1500,
  lowGoldThreshold: 2500,
  lowFoodThreshold: 2500,
  lowPublicOrderThreshold: 50
});
