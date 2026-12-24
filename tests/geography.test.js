import test from "node:test";
import assert from "node:assert/strict";
import { findRoute, validateWorldMap } from "../src/map/geography.js";

const source = {
  sourceId: "synthetic-test-source",
  title: "Synthetic test fixture (not historical data)",
  url: "https://example.org/synthetic-test-fixture"
};

function makeMap() {
  return {
    schemaVersion: 1,
    coordinateSystem: "WGS84",
    nodes: [
      {
        id: "city_a",
        cityId: "city_a",
        name: "測試城 A",
        type: "city",
        coordinates: { lat: 34.0, lon: 110.0 },
        evidenceType: "historical_attested",
        confidence: "high",
        sourceRefs: [source]
      },
      {
        id: "pass_b",
        name: "測試關口 B",
        type: "pass",
        coordinates: { lat: 34.2, lon: 110.4 },
        evidenceType: "geographic_reconstruction",
        confidence: "medium",
        sourceRefs: [source]
      },
      {
        id: "city_c",
        cityId: "city_c",
        name: "測試城 C",
        type: "city",
        coordinates: { lat: 34.5, lon: 111.0 },
        evidenceType: "historical_attested",
        confidence: "high",
        sourceRefs: [source]
      },
      {
        id: "city_isolated",
        cityId: "city_isolated",
        name: "孤立測試城",
        type: "city",
        coordinates: { lat: 35.0, lon: 112.0 },
        evidenceType: "historical_attested",
        confidence: "high",
        sourceRefs: [source]
      }
    ],
    edges: [
      {
        id: "road_a_b",
        from: "city_a",
        to: "pass_b",
        distanceKm: 42,
        routeKind: "mountain_pass",
        evidenceType: "geographic_reconstruction",
        confidence: "medium",
        bidirectional: true,
        sourceRefs: [source]
      },
      {
        id: "road_b_c",
        from: "pass_b",
        to: "city_c",
        distanceKm: 57,
        routeKind: "regional_road",
        evidenceType: "geographic_reconstruction",
        confidence: "medium",
        bidirectional: true,
        sourceRefs: [source]
      },
      {
        id: "long_a_c",
        from: "city_a",
        to: "city_c",
        distanceKm: 150,
        routeKind: "regional_road",
        evidenceType: "gameplay_connection",
        confidence: "low",
        bidirectional: true,
        sourceRefs: [source]
      }
    ]
  };
}

test("accepts a valid sourced world graph", () => {
  assert.deepEqual(validateWorldMap(makeMap()), { valid: true, errors: [] });
});

test("chooses the lowest route distance, including pass nodes", () => {
  const result = findRoute(makeMap(), "city_a", "city_c");
  assert.equal(result.ok, true);
  assert.deepEqual(result.nodeIds, ["city_a", "pass_b", "city_c"]);
  assert.deepEqual(result.edgeIds, ["road_a_b", "road_b_c"]);
  assert.equal(result.distanceKm, 99);
});

test("returns NO_ROUTE for disconnected nodes", () => {
  const result = findRoute(makeMap(), "city_a", "city_isolated");
  assert.equal(result.ok, false);
  assert.equal(result.error, "NO_ROUTE");
});

test("respects one-way connections", () => {
  const map = makeMap();
  map.edges = map.edges.filter((edge) => edge.id !== "long_a_c");
  map.edges[0].bidirectional = false;
  const forward = findRoute(map, "city_a", "pass_b");
  const reverse = findRoute(map, "pass_b", "city_a");
  assert.equal(forward.ok, true);
  assert.equal(reverse.error, "NO_ROUTE");
});

test("rejects duplicate node ids and invalid coordinates", () => {
  const map = makeMap();
  map.nodes.push({ ...map.nodes[0], name: "重複節點" });
  map.nodes[1].coordinates.lat = 95;
  const result = validateWorldMap(map);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("Duplicate node id")));
  assert.ok(result.errors.some((error) => error.includes("coordinates.lat")));
});

test("rejects edges with missing endpoints and unsourced data", () => {
  const map = makeMap();
  map.edges.push({
    id: "broken",
    from: "city_a",
    to: "missing_node",
    distanceKm: 10,
    routeKind: "regional_road",
    evidenceType: "historical_attested",
    confidence: "high",
    sourceRefs: []
  });
  const result = validateWorldMap(map);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("existing node")));
  assert.ok(result.errors.some((error) => error.includes("at least one source")));
});
