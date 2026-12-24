import test from "node:test";
import assert from "node:assert/strict";
import {
  getNextTurnDate,
  previewSettlement,
  settleTurn
} from "../src/systems/turn-system.js";
import { ECONOMY_RULES_V1 } from "../src/data/economy-rules.js";

function makeCity(id, overrides = {}) {
  return {
    id,
    population: 100000,
    publicOrder: 80,
    gold: 1000,
    food: 500,
    agriculture: 50,
    commerce: 40,
    garrison: { infantry: 3000 },
    ...overrides
  };
}

function makeState(overrides = {}) {
  return {
    turn: {
      turnNumber: 1,
      year: 190,
      season: "spring",
      phase: "planning",
      pendingOrders: [],
      lastSettlementId: null
    },
    cities: [makeCity("city_a"), makeCity("city_b", { population: 50000 })],
    ...overrides
  };
}

test("advances through four seasons and rolls winter into the next year", () => {
  assert.deepEqual(getNextTurnDate({ turnNumber: 1, year: 190, season: "spring" }), {
    ok: true, turnNumber: 2, year: 190, season: "summer"
  });
  assert.deepEqual(getNextTurnDate({ turnNumber: 2, year: 190, season: "summer" }), {
    ok: true, turnNumber: 3, year: 190, season: "autumn"
  });
  assert.deepEqual(getNextTurnDate({ turnNumber: 3, year: 190, season: "autumn" }), {
    ok: true, turnNumber: 4, year: 190, season: "winter"
  });
  assert.deepEqual(getNextTurnDate({ turnNumber: 4, year: 190, season: "winter" }), {
    ok: true, turnNumber: 5, year: 191, season: "spring"
  });
});

test("preview includes every city and does not mutate game state", () => {
  const state = makeState();
  const before = structuredClone(state);
  const result = previewSettlement(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.cities.length, 2);
  assert.equal(result.to.season, "summer");
  assert.deepEqual(state, before);
});

test("settlement applies every city economy and advances one quarter", () => {
  const state = makeState();
  const result = settleTurn(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.state.turn.turnNumber, 2);
  assert.equal(result.state.turn.year, 190);
  assert.equal(result.state.turn.season, "summer");
  assert.equal(result.state.turn.lastSettlementId, "settlement_1");
  assert.equal(result.state.cities[0].gold, 1485);
  assert.equal(result.state.cities[0].food, 1240);
  assert.equal(result.report.cityCount, 2);
  assert.equal(state.turn.turnNumber, 1);
  assert.equal(state.cities[0].gold, 1000);
});

test("winter settlement advances to spring of the following year", () => {
  const state = makeState({
    turn: {
      turnNumber: 4,
      year: 190,
      season: "winter",
      phase: "planning",
      pendingOrders: []
    }
  });
  const result = settleTurn(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, true);
  assert.equal(result.state.turn.year, 191);
  assert.equal(result.state.turn.season, "spring");
});

test("one invalid city aborts the entire settlement without partial changes", () => {
  const state = makeState();
  state.cities[1].population = -5;
  const before = structuredClone(state);
  const result = settleTurn(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, false);
  assert.equal(result.error, "INVALID_CITY_DATA");
  assert.deepEqual(state, before);
});

test("rejects pending orders until a command resolver is available", () => {
  const state = makeState();
  state.turn.pendingOrders = [{ type: "MOVE_ARMY", armyId: "army_1" }];
  const result = settleTurn(state, ECONOMY_RULES_V1);
  assert.equal(result.ok, false);
  assert.equal(result.error, "INVALID_TURN_STATE");
  assert.ok(result.details.some((message) => message.includes("Pending orders")));
});

test("rejects invalid phases and seasons", () => {
  const badPhase = makeState();
  badPhase.turn.phase = "settling";
  assert.equal(previewSettlement(badPhase, ECONOMY_RULES_V1).ok, false);

  const badSeason = makeState();
  badSeason.turn.season = "monsoon";
  assert.equal(previewSettlement(badSeason, ECONOMY_RULES_V1).ok, false);
});
