import test from "node:test";
import assert from "node:assert/strict";
import {
  SCENARIO_190_COALITION_DEPLOYMENTS,
  SCENARIO_190_DEPLOYMENT_LOCATIONS,
  validateScenario190Deployments
} from "../src/data/scenario-190-deployments.js";

test("190 coalition deployment data has valid source and location references", () => {
  assert.deepEqual(validateScenario190Deployments(), { valid: true, errors: [] });
});

test("Yuan Shao's Bohai administrative base is distinct from his Henei field deployment", () => {
  const yuanShao = SCENARIO_190_COALITION_DEPLOYMENTS.find((entry) => entry.generalName === "袁紹");
  assert.equal(yuanShao.administrativeBaseLocationId, "loc_nanpi");
  assert.equal(yuanShao.deploymentLocationId, "loc_henei_huai");
  assert.notEqual(yuanShao.administrativeBaseLocationId, yuanShao.deploymentLocationId);
});

test("uncertain camp locations are not assigned invented map coordinates", () => {
  for (const id of ["loc_luyang", "loc_yingchuan"]) {
    const location = SCENARIO_190_DEPLOYMENT_LOCATIONS.find((entry) => entry.id === id);
    assert.equal(location.coordinates, null);
    assert.equal(location.coordinateConfidence, "unresolved");
  }
});

test("Bao Xin's deployment is not guessed", () => {
  const baoXin = SCENARIO_190_COALITION_DEPLOYMENTS.find((entry) => entry.generalName === "鮑信");
  assert.equal(baoXin.role, "deployment_unconfirmed");
  assert.equal(baoXin.deploymentLocationId, null);
});

test("all named coalition deployment records are retained", () => {
  const names = SCENARIO_190_COALITION_DEPLOYMENTS.map((entry) => entry.generalName);
  for (const name of ["袁紹", "袁術", "韓馥", "孔伷", "劉岱", "張邈", "張超", "王匡", "橋瑁", "袁遺", "鮑信", "曹操"]) {
    assert.ok(names.includes(name), "missing " + name);
  }
});


test("Suanzao coalition gathering area is plotted only as a low-confidence historical reference", () => {
  const suanzao = SCENARIO_190_DEPLOYMENT_LOCATIONS.find((entry) => entry.id === "loc_suanzao");
  assert.deepEqual(suanzao.coordinates, { lat: 35.1501, lon: 114.1072 });
  assert.equal(suanzao.coordinateConfidence, "low");
  assert.match(suanzao.coordinateNote, /不代表東漢城牆或190年聯軍營帳的精確位置/);
  assert.ok(suanzao.sourceIds.includes("suanzao_county_dila"));
  const deployments = SCENARIO_190_COALITION_DEPLOYMENTS.filter((entry) => entry.deploymentLocationId === "loc_suanzao");
  assert.deepEqual(deployments.map((entry) => entry.generalName), ["劉岱", "張邈", "張超", "橋瑁", "袁遺", "曹操"]);
});
