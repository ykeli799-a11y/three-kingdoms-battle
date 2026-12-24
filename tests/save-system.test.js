import test from "node:test";
import assert from "node:assert/strict";
import {
  createSaveEnvelope,
  serializeGameSave,
  parseGameSave,
  saveGame,
  loadGame,
  deleteGameSave,
  exportGameSave,
  importGameSave,
  listGameSaves
} from "../src/systems/save-system.js";

class FakeStorage {
  constructor() {
    this.data = new Map();
  }
  get length() {
    return this.data.size;
  }
  setItem(key, value) {
    this.data.set(key, String(value));
  }
  getItem(key) {
    return this.data.has(key) ? this.data.get(key) : null;
  }
  removeItem(key) {
    this.data.delete(key);
  }
  key(index) {
    return [...this.data.keys()][index] ?? null;
  }
}

function makeState() {
  return {
    turn: {
      turnNumber: 4, year: 190, season: "winter", phase: "planning",
      pendingOrders: [], lastSettlementId: "settlement_3"
    },
    cities: [{
      id: "city_luoyang", ownerFactionId: "faction_han",
      population: 100000, gold: 5000, food: 8000,
      garrison: { infantry: 5000 }
    }],
    generals: [{ id: "general_1", location: { type: "city", id: "city_luoyang" } }],
    armies: [{ id: "army_1", troops: { infantry: 2000 }, food: 500 }]
  };
}

test("creates a versioned save envelope with an independent state snapshot", () => {
  const state = makeState();
  const before = structuredClone(state);
  const result = createSaveEnvelope(state, {
    slotId: "slot_1", gameVersion: "0.2.0", savedAt: "2026-12-24T10:00:00.000Z"
  });
  assert.equal(result.ok, true);
  assert.equal(result.envelope.formatId, "three-kingdoms-save");
  assert.equal(result.envelope.saveSchemaVersion, 1);
  assert.equal(result.envelope.slotId, "slot_1");
  assert.deepEqual(result.envelope.state, state);
  assert.notEqual(result.envelope.state, state);
  assert.deepEqual(state, before);
});

test("serializes and parses a save without losing game state", () => {
  const state = makeState();
  const serialized = serializeGameSave(state, {
    slotId: "slot_1", savedAt: "2026-12-24T10:00:00.000Z"
  });
  assert.equal(serialized.ok, true);
  const parsed = parseGameSave(serialized.raw, "slot_1");
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.state, state);
  assert.equal(parsed.savedAt, "2026-12-24T10:00:00.000Z");
});

test("saves, loads, lists and deletes a local save slot", () => {
  const storage = new FakeStorage();
  const state = makeState();
  const saved = saveGame(storage, "manual_1", state, {
    gameVersion: "0.2.0", savedAt: "2026-12-24T10:00:00.000Z"
  });
  assert.equal(saved.ok, true);

  const loaded = loadGame(storage, "manual_1");
  assert.equal(loaded.ok, true);
  assert.deepEqual(loaded.state, state);

  const listed = listGameSaves(storage);
  assert.equal(listed.ok, true);
  assert.equal(listed.saves.length, 1);
  assert.equal(listed.saves[0].slotId, "manual_1");

  const deleted = deleteGameSave(storage, "manual_1");
  assert.equal(deleted.ok, true);
  assert.equal(loadGame(storage, "manual_1").error, "SAVE_NOT_FOUND");
});

test("exports and imports a save as portable JSON text", () => {
  const state = makeState();
  const exported = exportGameSave(state, { slotId: "export_1" });
  assert.equal(exported.ok, true);
  const imported = importGameSave(exported.raw);
  assert.equal(imported.ok, true);
  assert.deepEqual(imported.state, state);
});

test("rejects invalid game state and invalid slot identifiers", () => {
  assert.equal(createSaveEnvelope({ turn: {}, cities: [] }).error, "INVALID_GAME_STATE");
  assert.equal(createSaveEnvelope(makeState(), { slotId: "../unsafe" }).error, "INVALID_SLOT_ID");
  assert.equal(saveGame(new FakeStorage(), "bad slot", makeState()).error, "INVALID_SLOT_ID");
});

test("rejects corrupted JSON, wrong format, unsupported version and slot mismatch", () => {
  assert.equal(parseGameSave("{bad json").error, "CORRUPT_SAVE_JSON");
  assert.equal(parseGameSave(JSON.stringify({ formatId: "other" })).error, "INVALID_SAVE_FORMAT");

  const serialized = serializeGameSave(makeState(), { slotId: "slot_a" });
  const wrongVersion = JSON.parse(serialized.raw);
  wrongVersion.saveSchemaVersion = 99;
  assert.equal(parseGameSave(JSON.stringify(wrongVersion)).error, "UNSUPPORTED_SAVE_VERSION");
  assert.equal(parseGameSave(serialized.raw, "slot_b").error, "SAVE_SLOT_MISMATCH");
});

test("rejects state that cannot be represented as JSON", () => {
  const state = makeState();
  state.invalid = 1n;
  const result = serializeGameSave(state);
  assert.equal(result.ok, false);
  assert.equal(result.error, "INVALID_SERIALIZABLE_STATE");
});

test("reports storage failures and invalid adapters without throwing", () => {
  const throwingStorage = {
    setItem() { throw new Error("quota exceeded"); },
    getItem() { throw new Error("read denied"); },
    removeItem() { throw new Error("delete denied"); },
    key() { return null; },
    length: 0
  };
  assert.equal(saveGame(throwingStorage, "slot_a", makeState()).error, "STORAGE_WRITE_FAILED");
  assert.equal(loadGame(throwingStorage, "slot_a").error, "STORAGE_READ_FAILED");
  assert.equal(deleteGameSave(throwingStorage, "slot_a").error, "STORAGE_DELETE_FAILED");
  assert.equal(saveGame({}, "slot_a", makeState()).error, "INVALID_STORAGE_ADAPTER");
});

test("load returns a separate object and does not mutate current state", () => {
  const storage = new FakeStorage();
  const state = makeState();
  saveGame(storage, "slot_a", state);
  const loaded = loadGame(storage, "slot_a");
  loaded.state.cities[0].gold = 0;
  assert.equal(state.cities[0].gold, 5000);
  assert.notEqual(loaded.state, state);
});
