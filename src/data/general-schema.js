export const GENERAL_STAT_KEYS = Object.freeze([
  "leadership",
  "war",
  "intelligence",
  "politics",
  "charisma"
]);

export const GENERAL_DATA_SCHEMA_VERSION = 1;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function validateGeneralRecord(general, index = 0) {
  const errors = [];
  const prefix = `generals[${index}]`;

  if (!isRecord(general)) {
    return [`${prefix} must be an object.`];
  }
  if (typeof general.id !== "string" || general.id.trim().length === 0) {
    errors.push(`${prefix}.id is required and must be a non-empty string.`);
  }
  if (typeof general.name !== "string" || general.name.trim().length === 0) {
    errors.push(`${prefix}.name is required and must be a non-empty string.`);
  }
  if (!isRecord(general.stats)) {
    errors.push(`${prefix}.stats must be an object.`);
  } else {
    const providedKeys = Object.keys(general.stats);
    if (providedKeys.length === 0) {
      errors.push(`${prefix}.stats must contain at least one known ability.`);
    }
    for (const key of providedKeys) {
      if (!GENERAL_STAT_KEYS.includes(key)) {
        errors.push(`${prefix}.stats.${key} is not a supported ability key.`);
        continue;
      }
      const value = general.stats[key];
      if (!Number.isFinite(value) || value < 0 || value > 100) {
        errors.push(`${prefix}.stats.${key} must be a finite number from 0 to 100.`);
      }
    }
  }
  if (!isRecord(general.source)) {
    errors.push(`${prefix}.source must preserve source metadata.`);
  } else {
    if (typeof general.source.datasetId !== "string" || !general.source.datasetId.trim()) {
      errors.push(`${prefix}.source.datasetId is required.`);
    }
    if (typeof general.source.recordId !== "string" || !general.source.recordId.trim()) {
      errors.push(`${prefix}.source.recordId is required.`);
    }
  }
  if (general.displayName !== undefined &&
      (typeof general.displayName !== "string" || general.displayName.trim().length === 0)) {
    errors.push(`${prefix}.displayName must be a non-empty string when provided.`);
  }
  if (general.biography !== undefined && general.biography !== null && typeof general.biography !== "string") {
    errors.push(`${prefix}.biography must be a string or null when provided.`);
  }
  if (general.sourceData !== undefined && !isRecord(general.sourceData)) {
    errors.push(`${prefix}.sourceData must be an object when provided.`);
  }
  return errors;
}

export function validateGeneralRecords(generals) {
  if (!Array.isArray(generals)) return ["generals must be an array."];
  const errors = [];
  const ids = new Set();
  generals.forEach((general, index) => {
    errors.push(...validateGeneralRecord(general, index));
    if (isRecord(general) && typeof general.id === "string" && general.id.trim()) {
      if (ids.has(general.id)) errors.push(`Duplicate general id: ${general.id}.`);
      ids.add(general.id);
    }
  });
  return errors;
}

export class GeneralDataValidationError extends Error {
  constructor(errors) {
    super("General data validation failed: " + errors.join(" "));
    this.name = "GeneralDataValidationError";
    this.errors = errors;
  }
}
