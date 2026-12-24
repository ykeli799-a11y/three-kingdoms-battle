const SAVE_FORMAT_ID = "three-kingdoms-save";
const SAVE_SCHEMA_VERSION = 1;
const STORAGE_PREFIX = "three_kingdoms_save:";

const VALID_SEASONS = new Set(["spring", "summer", "autumn", "winter"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidSlotId(slotId) {
  return typeof slotId === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(slotId);
}

function cloneJson(value) {
  try {
    return { ok: true, value: JSON.parse(JSON.stringify(value)) };
  } catch (error) {
    return {
      ok: false,
      error: "INVALID_SERIALIZABLE_STATE",
      details: [error instanceof Error ? error.message : "State is not JSON serializable."]
    };
  }
}

export function validateGameStateForSave(state) {
  const errors = [];
  if (!isRecord(state)) return { valid: false, errors: ["state must be an object."] };
  if (!isRecord(state.turn)) {
    errors.push("state.turn must be an object.");
  } else {
    if (!Number.isSafeInteger(state.turn.turnNumber) || state.turn.turnNumber < 1) {
      errors.push("state.turn.turnNumber must be a positive safe integer.");
    }
    if (!Number.isSafeInteger(state.turn.year) || state.turn.year < 1) {
      errors.push("state.turn.year must be a positive safe integer.");
    }
    if (!VALID_SEASONS.has(state.turn.season)) {
      errors.push("state.turn.season must be spring, summer, autumn, or winter.");
    }
  }
  if (!Array.isArray(state.cities)) {
    errors.push("state.cities must be an array.");
  } else {
    const cityIds = new Set();
    state.cities.forEach((city, index) => {
      if (!isRecord(city) || !isNonEmptyString(city.id)) {
        errors.push(`state.cities[${index}].id is required.`);
      } else if (cityIds.has(city.id)) {
        errors.push(`Duplicate city id: ${city.id}.`);
      } else {
        cityIds.add(city.id);
      }
    });
  }
  for (const key of ["armies", "generals", "factions"]) {
    if (state[key] !== undefined && !Array.isArray(state[key])) {
      errors.push(`state.${key} must be an array when provided.`);
    }
  }
  return { valid: errors.length === 0, errors };
}

function getStorageKey(slotId) {
  return `${STORAGE_PREFIX}${slotId}`;
}

function validateStorage(storage, requiredMethods) {
  if (!isRecord(storage) && (typeof storage !== "object" || storage === null)) {
    return false;
  }
  return requiredMethods.every((method) => typeof storage[method] === "function");
}

export function createSaveEnvelope(state, metadata = {}) {
  const stateValidation = validateGameStateForSave(state);
  if (!stateValidation.valid) {
    return { ok: false, error: "INVALID_GAME_STATE", details: stateValidation.errors };
  }

  const slotId = metadata.slotId ?? "manual";
  if (!isValidSlotId(slotId)) {
    return { ok: false, error: "INVALID_SLOT_ID" };
  }
  const gameVersion = metadata.gameVersion ?? "0.1.0";
  if (!isNonEmptyString(gameVersion)) {
    return { ok: false, error: "INVALID_GAME_VERSION" };
  }
  const savedAt = metadata.savedAt ?? new Date().toISOString();
  if (typeof savedAt !== "string" || Number.isNaN(Date.parse(savedAt))) {
    return { ok: false, error: "INVALID_SAVED_AT" };
  }

  const cloned = cloneJson(state);
  if (!cloned.ok) return cloned;

  return {
    ok: true,
    envelope: {
      formatId: SAVE_FORMAT_ID,
      saveSchemaVersion: SAVE_SCHEMA_VERSION,
      slotId,
      gameVersion,
      savedAt,
      state: cloned.value
    }
  };
}

export function serializeGameSave(state, metadata = {}) {
  const created = createSaveEnvelope(state, metadata);
  if (!created.ok) return created;
  try {
    return {
      ok: true,
      raw: JSON.stringify(created.envelope),
      envelope: created.envelope
    };
  } catch (error) {
    return {
      ok: false,
      error: "SAVE_SERIALIZATION_FAILED",
      details: [error instanceof Error ? error.message : "Unable to serialize save."]
    };
  }
}

export function parseGameSave(raw, expectedSlotId = null) {
  if (typeof raw !== "string" || raw.length === 0) {
    return { ok: false, error: "EMPTY_SAVE_DATA" };
  }

  let envelope;
  try {
    envelope = JSON.parse(raw);
  } catch {
    return { ok: false, error: "CORRUPT_SAVE_JSON" };
  }

  if (!isRecord(envelope) || envelope.formatId !== SAVE_FORMAT_ID) {
    return { ok: false, error: "INVALID_SAVE_FORMAT" };
  }
  if (envelope.saveSchemaVersion !== SAVE_SCHEMA_VERSION) {
    return {
      ok: false,
      error: "UNSUPPORTED_SAVE_VERSION",
      saveSchemaVersion: envelope.saveSchemaVersion
    };
  }
  if (!isValidSlotId(envelope.slotId)) {
    return { ok: false, error: "INVALID_SLOT_ID" };
  }
  if (expectedSlotId !== null && envelope.slotId !== expectedSlotId) {
    return { ok: false, error: "SAVE_SLOT_MISMATCH" };
  }
  if (!isNonEmptyString(envelope.gameVersion) || typeof envelope.savedAt !== "string" || Number.isNaN(Date.parse(envelope.savedAt))) {
    return { ok: false, error: "INVALID_SAVE_METADATA" };
  }

  const stateValidation = validateGameStateForSave(envelope.state);
  if (!stateValidation.valid) {
    return { ok: false, error: "INVALID_SAVED_GAME_STATE", details: stateValidation.errors };
  }

  const cloned = cloneJson(envelope.state);
  if (!cloned.ok) return cloned;

  return {
    ok: true,
    slotId: envelope.slotId,
    gameVersion: envelope.gameVersion,
    saveSchemaVersion: envelope.saveSchemaVersion,
    savedAt: envelope.savedAt,
    state: cloned.value
  };
}

export function saveGame(storage, slotId, state, metadata = {}) {
  if (!isValidSlotId(slotId)) return { ok: false, error: "INVALID_SLOT_ID" };
  if (!validateStorage(storage, ["setItem"])) {
    return { ok: false, error: "INVALID_STORAGE_ADAPTER" };
  }
  const serialized = serializeGameSave(state, { ...metadata, slotId });
  if (!serialized.ok) return serialized;

  try {
    storage.setItem(getStorageKey(slotId), serialized.raw);
    return {
      ok: true,
      slotId,
      savedAt: serialized.envelope.savedAt,
      gameVersion: serialized.envelope.gameVersion
    };
  } catch (error) {
    return {
      ok: false,
      error: "STORAGE_WRITE_FAILED",
      details: [error instanceof Error ? error.message : "Unable to write save data."]
    };
  }
}

export function loadGame(storage, slotId) {
  if (!isValidSlotId(slotId)) return { ok: false, error: "INVALID_SLOT_ID" };
  if (!validateStorage(storage, ["getItem"])) {
    return { ok: false, error: "INVALID_STORAGE_ADAPTER" };
  }

  try {
    const raw = storage.getItem(getStorageKey(slotId));
    if (raw === null || raw === undefined) return { ok: false, error: "SAVE_NOT_FOUND" };
    return parseGameSave(raw, slotId);
  } catch (error) {
    return {
      ok: false,
      error: "STORAGE_READ_FAILED",
      details: [error instanceof Error ? error.message : "Unable to read save data."]
    };
  }
}

export function deleteGameSave(storage, slotId) {
  if (!isValidSlotId(slotId)) return { ok: false, error: "INVALID_SLOT_ID" };
  if (!validateStorage(storage, ["removeItem"])) {
    return { ok: false, error: "INVALID_STORAGE_ADAPTER" };
  }
  try {
    storage.removeItem(getStorageKey(slotId));
    return { ok: true, slotId };
  } catch (error) {
    return {
      ok: false,
      error: "STORAGE_DELETE_FAILED",
      details: [error instanceof Error ? error.message : "Unable to delete save data."]
    };
  }
}

export function exportGameSave(state, metadata = {}) {
  return serializeGameSave(state, metadata);
}

export function importGameSave(raw) {
  return parseGameSave(raw);
}

export function listGameSaves(storage) {
  if (!validateStorage(storage, ["getItem", "key"]) || !Number.isSafeInteger(storage.length) || storage.length < 0) {
    return { ok: false, error: "INVALID_STORAGE_ADAPTER" };
  }

  const saves = [];
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (typeof key !== "string" || !key.startsWith(STORAGE_PREFIX)) continue;
      const slotId = key.slice(STORAGE_PREFIX.length);
      if (!isValidSlotId(slotId)) continue;
      const raw = storage.getItem(key);
      const parsed = parseGameSave(raw, slotId);
      if (parsed.ok) {
        saves.push({
          slotId: parsed.slotId,
          gameVersion: parsed.gameVersion,
          saveSchemaVersion: parsed.saveSchemaVersion,
          savedAt: parsed.savedAt
        });
      }
    }
    return { ok: true, saves };
  } catch (error) {
    return {
      ok: false,
      error: "STORAGE_READ_FAILED",
      details: [error instanceof Error ? error.message : "Unable to list saves."]
    };
  }
}
