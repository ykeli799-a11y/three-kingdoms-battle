import test from "node:test";
import assert from "node:assert/strict";
import { WORLD_GEOGRAPHY_190 } from "../src/data/world-geography.js";
import { WORLD_WATERWAYS_190 } from "../src/data/waterways-190.js";
import { GEOGRAPHY_SOURCES_V1 } from "../src/data/geography-sources.js";
import { findRoute, validateWorldMap } from "../src/map/geography.js";

test("190 CE Central Plains geography validates against the shared graph contract", () => {
  const result = validateWorldMap(WORLD_GEOGRAPHY_190);
  assert.equal(result.valid, true, result.errors.join("\n"));
});

test("playable geography has eleven city nodes, one pass, three crossings and a connected route", () => {
  const cities = WORLD_GEOGRAPHY_190.nodes.filter((node) => node.type === "city");
  const passes = WORLD_GEOGRAPHY_190.nodes.filter((node) => node.type === "pass");
  const crossings = WORLD_GEOGRAPHY_190.nodes.filter((node) => node.type === "river_crossing");
  assert.equal(cities.length, 11);
  assert.equal(passes.length, 1);
  assert.equal(crossings.length, 3);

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

test("road distances exceed straight-line distance and are marked as estimates", () => {
  const nodeById = new Map(WORLD_GEOGRAPHY_190.nodes.map((node) => [node.id, node]));
  const haversineKm = (a, b) => {
    const radians = (degrees) => degrees * Math.PI / 180;
    const lat1 = radians(a.coordinates.lat);
    const lat2 = radians(b.coordinates.lat);
    const dLat = lat2 - lat1;
    const dLon = radians(b.coordinates.lon - a.coordinates.lon);
    const h = Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(h));
  };
  for (const edge of WORLD_GEOGRAPHY_190.edges) {
    assert.equal(edge.evidenceType, "geographic_reconstruction");
    assert.match(edge.distanceBasis, /非史書里程/);
    const straightLineKm = haversineKm(nodeById.get(edge.from), nodeById.get(edge.to));
    assert.ok(edge.distanceKm > straightLineKm);
  }
});

test("no CHGIS dataset or raw CHGIS source is redistributed", () => {
  assert.equal(GEOGRAPHY_SOURCES_V1.some((source) => source.publisher === "CHGIS"), false);
  assert.equal(GEOGRAPHY_SOURCES_V1.some((source) => source.url.toLowerCase().includes("chgis")), false);
});

test("every historical node has an explicit period and coordinate basis", () => {
  for (const node of WORLD_GEOGRAPHY_190.nodes) {
    assert.ok(Number.isInteger(node.validFromYear));
    assert.ok(Number.isInteger(node.validToYear));
    assert.ok(node.validFromYear <= node.validToYear);
    assert.ok(typeof node.coordinateBasis === "string" && node.coordinateBasis.length > 0);
  }
});

test("Ye extends the playable strategic geography using a sourced historical place reference", () => {
  const ye = WORLD_GEOGRAPHY_190.nodes.find((node) => node.id === "node_ye");
  assert.equal(ye.cityId, "city_ye");
  assert.equal(ye.name, "鄴");
  assert.equal(ye.confidence, "medium");
  assert.ok(ye.sourceRefs.some((source) => source.sourceId === "ye_county_dila"));
  const route = findRoute(WORLD_GEOGRAPHY_190, "node_chenliu", "node_ye");
  assert.equal(route.ok, true);
  assert.deepEqual(route.nodeIds, ["node_chenliu", "node_ye"]);
  assert.equal(route.distanceKm, 220);
});

test("Zhongmu and Guandu extend the route network without inventing a city at the battlefield", () => {
  const route = findRoute(WORLD_GEOGRAPHY_190, "node_luoyang", "crossing_guandu");
  assert.equal(route.ok, true);
  assert.deepEqual(route.nodeIds, [
    "node_luoyang", "pass_hulao", "node_chenliu", "node_zhongmu", "crossing_guandu"
  ]);
  assert.equal(route.distanceKm, 295);

  const zhongmu = WORLD_GEOGRAPHY_190.nodes.find((node) => node.id === "node_zhongmu");
  const guandu = WORLD_GEOGRAPHY_190.nodes.find((node) => node.id === "crossing_guandu");
  assert.equal(zhongmu.type, "city");
  assert.equal(guandu.type, "river_crossing");
  assert.equal(guandu.battleYear, 200);
  assert.equal(guandu.confidence, "low");
});


test("Yangzhai and Wan expand the playable map into Yingchuan and Nanyang", () => {
  const yangzhai = WORLD_GEOGRAPHY_190.nodes.find((node) => node.id === "node_yangzhai");
  const wan = WORLD_GEOGRAPHY_190.nodes.find((node) => node.id === "node_wan");
  assert.equal(yangzhai.cityId, "city_yangzhai");
  assert.equal(yangzhai.name, "陽翟");
  assert.equal(yangzhai.confidence, "low");
  assert.ok(yangzhai.sourceRefs.some((source) => source.sourceId === "yingchuan_commandery_dila"));
  assert.equal(wan.cityId, "city_wan");
  assert.equal(wan.name, "宛");
  assert.ok(wan.sourceRefs.some((source) => source.sourceId === "wan_city_archaeology_2024"));
  const route = findRoute(WORLD_GEOGRAPHY_190, "node_chenliu", "node_wan");
  assert.equal(route.ok, true);
  assert.deepEqual(route.nodeIds, ["node_chenliu", "node_xu", "node_yangzhai", "node_wan"]);
  assert.equal(route.distanceKm, 385);
});

test("Henei, Mengjin ferry corridor and Runan expand the playable 190 CE map", () => {
  const huai = WORLD_GEOGRAPHY_190.nodes.find((node) => node.id === "node_huai");
  const pingyu = WORLD_GEOGRAPHY_190.nodes.find((node) => node.id === "node_pingyu");
  const mengjin = WORLD_GEOGRAPHY_190.nodes.find((node) => node.id === "crossing_mengjin");
  assert.equal(huai.cityId, "city_huai");
  assert.equal(huai.name, "懷縣");
  assert.equal(huai.confidence, "low");
  assert.ok(huai.sourceRefs.some((source) => source.sourceId === "henei_commandery_dila"));
  assert.equal(pingyu.cityId, "city_pingyu");
  assert.equal(pingyu.name, "平輿");
  assert.equal(pingyu.confidence, "low");
  assert.ok(pingyu.sourceRefs.some((source) => source.sourceId === "pingyu_historical_seat"));
  assert.equal(mengjin.type, "river_crossing");
  assert.match(mengjin.historicalNotes, /小平津為不同渡口/);
  const northernRoute = findRoute(WORLD_GEOGRAPHY_190, "node_luoyang", "node_huai");
  assert.equal(northernRoute.ok, true);
  assert.deepEqual(northernRoute.nodeIds, ["node_luoyang", "crossing_mengjin", "node_huai"]);
  assert.equal(northernRoute.distanceKm, 120);
  const southernRoute = findRoute(WORLD_GEOGRAPHY_190, "node_xu", "node_pingyu");
  assert.equal(southernRoute.ok, true);
  assert.deepEqual(southernRoute.nodeIds, ["node_xu", "node_pingyu"]);
  assert.equal(southernRoute.distanceKm, 165);
});

test("Dongjun and Liyang expand the northern and eastern strategic theatre", () => {
  const liyang = WORLD_GEOGRAPHY_190.nodes.find((node) => node.id === "node_liyang");
  const puyang = WORLD_GEOGRAPHY_190.nodes.find((node) => node.id === "node_puyang");
  const yanjin = WORLD_GEOGRAPHY_190.nodes.find((node) => node.id === "crossing_yanjin");
  assert.equal(liyang.cityId, "city_liyang");
  assert.equal(liyang.name, "黎陽");
  assert.equal(liyang.confidence, "low");
  assert.ok(liyang.sourceRefs.some((source) => source.sourceId === "liyang_city_archaeology"));
  assert.equal(puyang.cityId, "city_puyang");
  assert.equal(puyang.name, "濮陽");
  assert.equal(puyang.confidence, "low");
  assert.ok(puyang.sourceRefs.some((source) => source.sourceId === "puyang_dongjun_historical_seat"));
  assert.equal(yanjin.type, "river_crossing");
  assert.match(yanjin.historicalNotes, /不代表一座可治理城池/);
  const route = findRoute(WORLD_GEOGRAPHY_190, "node_ye", "node_puyang");
  assert.equal(route.ok, true);
  assert.deepEqual(route.nodeIds, ["node_ye", "node_liyang", "node_puyang"]);
  assert.equal(route.distanceKm, 165);
});


test("Eastern Han waterways are separate, sourced map overlays and never become movement edges", () => {
  const sourceIds = new Set(GEOGRAPHY_SOURCES_V1.map((source) => source.sourceId));
  assert.deepEqual(WORLD_WATERWAYS_190.map((river) => river.name), ["黃河", "洛水", "伊水"]);
  for (const river of WORLD_WATERWAYS_190) {
    assert.equal(river.confidence, "low");
    assert.ok(river.points.length >= 4);
    assert.ok(river.coordinateBasis.includes("不") || river.coordinateBasis.includes("非"));
    assert.ok(river.sourceIds.length > 0);
    for (const sourceId of river.sourceIds) assert.ok(sourceIds.has(sourceId), "missing river source " + sourceId);
    for (const point of river.points) {
      assert.ok(Number.isFinite(point.lat) && point.lat >= 32 && point.lat <= 39);
      assert.ok(Number.isFinite(point.lon) && point.lon >= 111 && point.lon <= 118);
    }
    assert.equal(WORLD_GEOGRAPHY_190.edges.some((edge) => edge.id === river.id), false);
  }
});
