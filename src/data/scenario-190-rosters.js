/**
 * Evidence-led opening officer roster for the 190 CE playable scenario.
 * Historical affiliation is drawn from the San11 dataset biographies.
 * Placement in a playable capital is a gameplay starting arrangement, not
 * a claim that every named officer was physically present inside that city.
 */
export const SCENARIO_190_ROSTER_ASSIGNMENTS = Object.freeze([
  ...[
    { id: "general_san11_0599", name: "李傕", evidence: "bio_explicit_dong_zhuo_subordinate" },
    { id: "general_san11_0066", name: "郭汜", evidence: "bio_explicit_dong_zhuo_subordinate" },
    { id: "general_san11_0280", name: "徐榮", evidence: "bio_explicit_dong_zhuo_subordinate" },
    { id: "general_san11_0096", name: "華雄", evidence: "bio_explicit_dong_zhuo_subordinate" },
    { id: "general_san11_0134", name: "牛輔", evidence: "bio_explicit_dong_zhuo_subordinate" },
    { id: "general_san11_0206", name: "胡軫", evidence: "bio_explicit_dong_zhuo_subordinate" },
    { id: "general_san11_0606", name: "李肅", evidence: "bio_explicit_dong_zhuo_subordinate" },
    { id: "general_san11_0499", name: "董旻", evidence: "bio_explicit_dong_zhuo_family_officer" },
    { id: "general_san11_0526", name: "樊稠", evidence: "bio_explicit_dong_zhuo_subordinate" }
  ].map((entry) => Object.freeze({
    ...entry,
    factionId: "faction_dong_zhuo",
    cityId: "city_luoyang",
    confidence: "high",
    placementType: "opening_capital_roster",
    sourceDataset: "koei_san_data_san11"
  })),
  Object.freeze({
    id: "general_san11_0528",
    name: "潘鳳",
    factionId: "faction_han_fu",
    cityId: "city_ye",
    evidence: "bio_explicit_han_fu_subordinate",
    confidence: "high",
    placementType: "opening_capital_roster",
    sourceDataset: "koei_san_data_san11"
  })
]);

export function validateScenario190RosterAssignments(generalDatabase) {
  const errors = [];
  if (!Array.isArray(generalDatabase)) return { valid: false, errors: ["generalDatabase must be an array."] };
  const sourceById = new Map(generalDatabase.map((general) => [general.id, general]));
  const seen = new Set();
  for (const assignment of SCENARIO_190_ROSTER_ASSIGNMENTS) {
    if (seen.has(assignment.id)) errors.push("Duplicate roster general: " + assignment.id);
    seen.add(assignment.id);
    const source = sourceById.get(assignment.id);
    if (!source) errors.push("Missing source general: " + assignment.id);
    else if (source.name !== assignment.sourceName && assignment.sourceName) {
      errors.push("Source name mismatch for " + assignment.id);
    }
    if (!assignment.factionId || !assignment.cityId || !assignment.evidence) {
      errors.push("Incomplete roster assignment: " + assignment.id);
    }
  }
  return { valid: errors.length === 0, errors };
}
