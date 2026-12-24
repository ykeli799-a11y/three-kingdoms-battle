import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  normalizeGeneralRecords,
  normalizeLegacyBattleGenerals
} from "../src/data/generals.js";
import {
  GeneralDataValidationError,
  validateGeneralRecord,
  validateGeneralRecords
} from "../src/data/general-schema.js";

const LEGACY_BATTLE_GENERAL_SAMPLE = [
  {
    "id": "liu_bei",
    "name": "劉備",
    "lead": 88,
    "war": 75,
    "int": 80
  },
  {
    "id": "guan_yu",
    "name": "關羽",
    "lead": 95,
    "war": 97,
    "int": 76
  },
  {
    "id": "zhang_fei",
    "name": "張飛",
    "lead": 86,
    "war": 98,
    "int": 45
  },
  {
    "id": "zhuge_liang",
    "name": "諸葛亮",
    "lead": 92,
    "war": 38,
    "int": 100
  },
  {
    "id": "lu_bu",
    "name": "呂布",
    "lead": 87,
    "war": 100,
    "int": 32
  },
  {
    "id": "zhang_liao",
    "name": "張遼",
    "lead": 93,
    "war": 92,
    "int": 78
  },
  {
    "id": "xu_huang",
    "name": "徐晃",
    "lead": 89,
    "war": 90,
    "int": 72
  },
  {
    "id": "jia_xu",
    "name": "賈詡",
    "lead": 84,
    "war": 42,
    "int": 97
  }
];

test("normalizes at least eight existing battle-prototype generals without inventing missing abilities", () => {
  const result = normalizeLegacyBattleGenerals(LEGACY_BATTLE_GENERAL_SAMPLE);
  assert.equal(result.length, 8);
  assert.equal(result[0].id, "general_legacy_liu_bei");
  assert.equal(result[0].name, "劉備");
  assert.deepEqual(result[0].stats, { leadership: 88, war: 75, intelligence: 80 });
  assert.equal(Object.hasOwn(result[0].stats, "politics"), false);
  assert.equal(Object.hasOwn(result[0].stats, "charisma"), false);
  assert.equal(result[0].source.datasetId, "legacy_battle_prototype");
  assert.equal(result[0].source.recordId, "liu_bei");
  assert.deepEqual(result[0].sourceData, LEGACY_BATTLE_GENERAL_SAMPLE[0]);
});

test("normalizes San11 source ids, five abilities, portrait index and biography", () => {
  const [general] = normalizeGeneralRecords([{
    id: 7,
    name: "于禁",
    command: 84,
    mforce: 78,
    intelligence: 70,
    politics: 57,
    charm: 53,
    pic: "ic_g_yujin",
    biography: "既有來源列傳"
  }]);
  assert.equal(general.id, "general_san11_0007");
  assert.deepEqual(general.stats, { leadership: 84, war: 78, intelligence: 70, politics: 57, charisma: 53 });
  assert.equal(general.portraitId, "ic_g_yujin");
  assert.equal(general.biography, "既有來源列傳");
  assert.equal(general.source.recordId, "7");
});

test("does not mutate source records", () => {
  const source = structuredClone(LEGACY_BATTLE_GENERAL_SAMPLE);
  const before = structuredClone(source);
  normalizeLegacyBattleGenerals(source);
  assert.deepEqual(source, before);
});

test("rejects duplicate normalized ids", () => {
  const valid = normalizeLegacyBattleGenerals([LEGACY_BATTLE_GENERAL_SAMPLE[0]])[0];
  assert.match(validateGeneralRecords([valid, { ...valid }]).join(" "), /Duplicate general id/);
});

test("rejects ability values outside the 0-100 range", () => {
  const errors = validateGeneralRecord({
    id: "general_test_0001",
    name: "測試武將",
    stats: { war: 101 },
    source: { datasetId: "test", recordId: "1" }
  });
  assert.match(errors.join(" "), /war must be a finite number from 0 to 100/);
});

test("rejects a missing name instead of fabricating one", () => {
  assert.throws(
    () => normalizeLegacyBattleGenerals([{ id: "nameless", lead: 10, war: 20, int: 30 }]),
    GeneralDataValidationError
  );
});

test("rejects malformed ability keys and source metadata", () => {
  const errors = validateGeneralRecord({
    id: "general_test_0002",
    name: "測試武將",
    stats: { strength: 50 },
    source: { datasetId: "", recordId: "" }
  });
  assert.ok(errors.some((error) => error.includes("not a supported ability key")));
  assert.ok(errors.some((error) => error.includes("source.datasetId is required")));
});

const SAN11_SOURCE_RECORDS = JSON.parse(
  readFileSync(new URL("../data/san11/general.json", import.meta.url), "utf8")
);

test("normalizes all 670 existing San11 source records with stable unique ids", () => {
  const result = normalizeGeneralRecords(SAN11_SOURCE_RECORDS);
  assert.equal(result.length, 670);
  assert.equal(new Set(result.map((general) => general.id)).size, 670);
  assert.equal(result[0].source.datasetId, "koei_san_data_san11");
  assert.equal(result[0].source.recordId, "1");
  assert.equal(result[0].portraitId, "ic_g_ahuilan");
  assert.ok(result.every((general) => general.stats.leadership >= 0 && general.stats.leadership <= 100));
});
