import test from "node:test";
import assert from "node:assert/strict";
import { buildTerritoryCells, factionColor } from "../game/territory-layer.js";

const nodes = [
  { id: "a", cityId: "city_a", coordinates: { lon: 0, lat: 0 } },
  { id: "b", cityId: "city_b", coordinates: { lon: 10, lat: 0 } },
  { id: "c", cityId: "city_c", coordinates: { lon: 5, lat: 8 } }
];
const project = (node) => ({ x: node.coordinates.lon * 10 + 100, y: node.coordinates.lat * 10 + 100 });

test("territory cells are generated only from cities with an actual owner", () => {
  const cells = buildTerritoryCells(nodes, [
    { id: "city_a", ownerFactionId: "faction_red" },
    { id: "city_b", ownerFactionId: null },
    { id: "city_c", ownerFactionId: "faction_blue" }
  ], project);
  assert.deepEqual(cells.map((cell) => cell.cityId), ["city_a", "city_c"]);
  assert.ok(cells.every((cell) => cell.points.length >= 3));
});

test("territory cells follow city ownership changes without a separate territory save field", () => {
  const cities = [
    { id: "city_a", ownerFactionId: "faction_red" },
    { id: "city_b", ownerFactionId: "faction_blue" }
  ];
  const before = buildTerritoryCells(nodes, cities, project);
  cities[0].ownerFactionId = "faction_blue";
  const after = buildTerritoryCells(nodes, cities, project);
  assert.equal(before.find((cell) => cell.cityId === "city_a").factionId, "faction_red");
  assert.equal(after.find((cell) => cell.cityId === "city_a").factionId, "faction_blue");
  assert.equal(after.find((cell) => cell.cityId === "city_a").color, factionColor("faction_blue"));
});

test("neighboring owned-city regions are clipped to the nearest city and do not overlap", () => {
  const cells = buildTerritoryCells(nodes, [
    { id: "city_a", ownerFactionId: "faction_red" },
    { id: "city_b", ownerFactionId: "faction_blue" }
  ], project);
  const left = cells.find((cell) => cell.cityId === "city_a");
  const right = cells.find((cell) => cell.cityId === "city_b");
  assert.ok(left.points.every((point) => point.x <= 150.0001));
  assert.ok(right.points.every((point) => point.x >= 149.9999));
});

test("unowned cities never receive a faction color", () => {
  assert.equal(factionColor(null), "#8c8a7a");
  assert.equal(buildTerritoryCells(nodes, [{ id: "city_a", ownerFactionId: null }], project).length, 0);
});
