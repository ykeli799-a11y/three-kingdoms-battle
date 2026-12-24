/**
 * Initial movement and supply tuning values.
 * These are gameplay parameters, not claims about historical marching rates.
 */
export const MOVEMENT_RULES_V1 = Object.freeze({
  schemaVersion: 1,
  daysPerTurn: 90,
  baseSpeedKmPerDay: 20,
  foodPer1000TroopsPerDay: 0.25,
  defaultRouteKindMultiplier: 0.75,
  routeKindSpeedMultipliers: {
    major_road: 1,
    regional_road: 0.85,
    mountain_pass: 0.55,
    river_crossing: 0.65,
    ferry: 0.7
  }
});
