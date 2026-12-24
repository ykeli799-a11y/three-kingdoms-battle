import test from "node:test";
import assert from "node:assert/strict";
import { WORLD_GEOGRAPHY_190 } from "../src/data/world-geography.js";
import { GEOGRAPHY_SOURCES_V1 } from "../src/data/geography-sources.js";
import { findRoute, validateWorldMap } from "../src/map/geography.js";

test("190 CE Central Plains geography validates against the shared graph contract", () => {
  const result = validateWorldMap(WORLD_GEOGRAPHY_190);
  assert.equal(result.valid, true, result.errors.join("\n"));
});

test("first playable slice has three city nodes, one pass and a connected route", () => {
  const cities = WORLD_GEOGRAPHY_190.nodes.filter((node) => node.type === "city");
  const passes = WORLD_GEOGRAPHY_190.nodes.filter((node) => node.type === "pass");
  assert.equal(cities.length, 3);
  assert.equal(passes.length, 1);

  const route = findRoute(WORLD_GEOGRAPHY_190, "node_luoyang", "node_xu");
  assert.equal(route.ok, true);
  assert.deepEqual(route.nodeIds, ["node_luoyang", "pass_hulao", "node_chenliu", "node_xu"]);
  assert.deepEqual(route.edgeIds, ["road_luoyang_hulao", "road_hulao_chenliu", "road_chenliu_xu"]);
  assert.equal(route.distanceKm, 350);
});

test("every node and edge has traceable source references in the source index", () => {
  const sourceIds = new Set(GEOGRAPHY_SOURCES_V1.map((source) => source.sourceId));
  for (const record of [...WORLD_GEOGRAPHY_190.nodes, ...WORLD_GEOGRAPHY_190.edges]) {
    assert.ok(Array.isArray(record.sourceRefs) && record.sourceRefs.length > 0);
    for (const ref of record.sourceRefs) {
      assert.ok(sourceIds.has(ref.sourceId), `Unknown source id: ${ref.sourceId}`);
    }
  }
});

test("Chenliu's uncertain ancient seat is explicitly low-confidence reconstruction", () => {
  const chenliu = WORLD_GEOGRAPHY_190.nodes.find((node) => node.id === "node_chenliu");
  assert.equal(chenliu.evidenceType, "geographic_reconstruction");
  assert.equal(chenliu.confidence, "low");
  assert.match(chenliu.coordinateBasis, /推估/);
  assert.match(chenliu.historicalNotes, /需進一步考古確認/);
});

test("road distances are estimates, not straight-line distances", () => {
  const edges = WORLD_GEOGRAPHY_190.edges;
  for (const edge of edges) {
    assert.equal(edge.evidenceType, "geographic_reconstruction");
    assert.match(edge.distanceBasis, /非史書里程/);
    assert.ok(edge.distanceKm > 0);
  }
});

test("no CHGIS dataset or raw CHGIS source is redistributed", () => {
  const serialized = JSON.stringify({
    sources: GEOGRAPHY_SOURCES_V1,
    geography: WORLD_GEOGRAPHY_190
  }).toLowerCase();
  assert.equal(serialized.includes("chgis"), false);
});

test("every historical node has an explicit period and coordinate basis", () => {
  for (const node of WORLD_GEOGRAPHY_190.nodes) {
    assert.ok(Number.isInteger(node.validFromYear));
    assert.ok(Number.isInteger(node.validToYear));
    assert.ok(node.validFromYear <= node.validToYear);
    assert.ok(typeof node.coordinateBasis === "string" && node.coordinateBasis.length > 0);
  }
});
