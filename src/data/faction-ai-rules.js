/**
 * Deterministic AI governance tuning. Values are gameplay balance, not history.
 */
export const FACTION_AI_RULES_V1 = Object.freeze({
  schemaVersion: 1,
  maxOrdersPerFaction: 2,
  targetGarrisonPopulationRate: 0.08,
  // Keep more troops at cities near hostile territory; rear cities retain a smaller reserve.
  frontlineThreatDistanceKm: 120,
  frontlineGarrisonReserveRate: 0.35,
  rearGarrisonReserveRate: 0.1,
  minimumCityGarrisonReserve: 500,
  maxRecruitmentPerCity: 1200,
  minimumRecruitment: 100,
  goldReserve: 1000,
  foodReserve: 1500,
  lowGoldThreshold: 2500,
  lowFoodThreshold: 2500,
  lowPublicOrderThreshold: 50,
  armyMinimumTroops: 1000,
  armyMaxTroops: 5000,
  armyFoodReserve: 1500,
  armyFoodDays: 90
});
