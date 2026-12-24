import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { WORLD_GEOGRAPHY_190 } from "../src/data/world-geography.js";
import { validateWorldMap } from "../src/map/geography.js";
import { ECONOMY_RULES_V1 } from "../src/data/economy-rules.js";
import { MOVEMENT_RULES_V1 } from "../src/data/movement-rules.js";
import { MILITARY_RULES_V1 } from "../src/data/military-rules.js";
import { CITY_DEVELOPMENT_RULES_V1 } from "../src/data/city-development-rules.js";
import { previewSettlement, settleTurn } from "../src/systems/turn-system.js";
import { createSaveEnvelope, importGameSave } from "../src/systems/save-system.js";
import { createTestScenarioState, TEST_SCENARIO_METADATA } from "../game/scenario-test.js";

test("scenario uses only existing geography nodes and labels sample values as non-historical", () => {
  const state = createTestScenarioState();
  assert.equal(TEST_SCENARIO_METADATA.year, 190);
  assert.match(TEST_SCENARIO_METADATA.description, /非史實/);
  assert.equal(validateWorldMap(WORLD_GEOGRAPHY_190).valid, true);
  assert.deepEqual(
    state.cities.map((city) => city.nodeId).sort(),
    WORLD_GEOGRAPHY_190.nodes.filter((node) => node.type === "city").map((node) => node.id).sort()
  );
  assert.equal(state.cities.length, 4);
});

test("player can queue recruitment, preview it, and settle one quarter", () => {
  const state = createTestScenarioState();
  state.turn.pendingOrders.push({ type: "RECRUIT_TROOPS", cityId: "city_luoyang", troopType: "infantry", count: 500 });
  const preview = previewSettlement(state, ECONOMY_RULES_V1, WORLD_GEOGRAPHY_190, MOVEMENT_RULES_V1, MILITARY_RULES_V1);
  assert.equal(preview.ok, true);
  assert.equal(preview.commandResults[0].troopsAdded, 500);
  assert.equal(state.turn.turnNumber, 1);
  assert.equal(state.cities[0].garrison.infantry, 6000);
  const settled = settleTurn(state, ECONOMY_RULES_V1, WORLD_GEOGRAPHY_190, MOVEMENT_RULES_V1, MILITARY_RULES_V1);
  assert.equal(settled.ok, true);
  assert.equal(settled.state.cities[0].garrison.infantry, 6500);
  assert.equal(settled.state.turn.season, "summer");
});

test("player can queue city development and preview/settle the investment", () => {
  const state = createTestScenarioState();
  state.turn.pendingOrders.push({ type: "DEVELOP_AGRICULTURE", cityId: "city_luoyang", levels: 1 });
  const preview = previewSettlement(state, ECONOMY_RULES_V1, WORLD_GEOGRAPHY_190, MOVEMENT_RULES_V1, MILITARY_RULES_V1, CITY_DEVELOPMENT_RULES_V1);
  assert.equal(preview.ok, true);
  assert.equal(preview.commandResults[0].gain, 5);
  assert.equal(preview.commandResults[0].goldCost, 500);
  assert.equal(state.cities[0].agriculture, 58);
  const settled = settleTurn(state, ECONOMY_RULES_V1, WORLD_GEOGRAPHY_190, MOVEMENT_RULES_V1, MILITARY_RULES_V1, CITY_DEVELOPMENT_RULES_V1);
  assert.equal(settled.ok, true);
  assert.equal(settled.state.cities[0].agriculture, 63);
  assert.equal(settled.state.cities[0].gold, 8000 - 500 + preview.cities[0].calculation.delta.gold);
});

test("scenario round-trips through the versioned save envelope", () => {
  const state = createTestScenarioState();
  const saved = createSaveEnvelope(state, { slotId: "manual" });
  assert.equal(saved.ok, true);
  const loaded = importGameSave(JSON.stringify(saved.envelope));
  assert.equal(loaded.ok, true);
  assert.deepEqual(loaded.state, state);
});

test("game stylesheet has balanced CSS blocks and functions", () => {
  const css = readFileSync(new URL("../game/game.css", import.meta.url), "utf8");
  assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length);
  assert.equal((css.match(/\(/g) || []).length, (css.match(/\)/g) || []).length);
});