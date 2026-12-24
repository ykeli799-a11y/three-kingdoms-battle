import {
  GeneralDataValidationError,
  validateGeneralRecords
} from "./general-schema.js";

export const GENERAL_DATA_SOURCES = Object.freeze({
  san11: Object.freeze({
    datasetId: "koei_san_data_san11",
    title: "三國志11武將資料",
    repository: "https://github.com/renmu123/koei_san_data",
    filePath: "data/san11/general.json"
  }),
  legacyBattle: Object.freeze({
    datasetId: "legacy_battle_prototype",
    title: "既有戰場原型武將資料",
    repository: "https://github.com/ykeli799-a11y/three-kingdoms-battle",
    filePath: "data.js"
  })
});

const GENERAL_DISPLAY_NAME_OVERRIDES = Object.freeze({
  "张邈": "張邈",
  "袁绍": "袁紹",
  "袁术": "袁術",
  "韩馥": "韓馥",
  "刘岱": "劉岱",
  "张超": "張超",
  "桥瑁": "橋瑁",
  "袁遗": "袁遺",
  "鲍信": "鮑信",
  "卫兹": "衛茲",
  "徐荣": "徐榮",
  "许攸": "許攸",
  "徐荣": "徐榮",
  "华雄": "華雄",
  "牛辅": "牛輔",
  "胡轸": "胡軫",
  "李肃": "李肅",
  "潘凤": "潘鳳",
  "吕布": "呂布",
  "李傕": "李傕",
  "郭汜": "郭汜"
});

function cloneSourceRecord(record) {
  return structuredClone(record);
}

function assertSourceRecord(record, index) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new GeneralDataValidationError([`sourceRecords[${index}] must be an object.`]);
  }
  if (typeof record.id !== "string" && !Number.isSafeInteger(record.id)) {
    throw new GeneralDataValidationError([`sourceRecords[${index}].id must be a string or safe integer.`]);
  }
  if (typeof record.name !== "string" || !record.name.trim()) {
    throw new GeneralDataValidationError([`sourceRecords[${index}].name is required.`]);
  }
}

function normalizeStats(record, fieldMap) {
  const stats = {};
  for (const [targetKey, sourceKey] of Object.entries(fieldMap)) {
    if (record[sourceKey] === undefined || record[sourceKey] === null) continue;
    stats[targetKey] = record[sourceKey];
  }
  return stats;
}

export function normalizeGeneralRecord(record, options = {}) {
  const index = Number.isSafeInteger(options.index) ? options.index : 0;
  assertSourceRecord(record, index);

  const source = options.source || GENERAL_DATA_SOURCES.san11;
  const fieldMap = options.fieldMap || {
    leadership: "command",
    war: "mforce",
    intelligence: "intelligence",
    politics: "politics",
    charisma: "charm"
  };
  const sourceRecordId = String(record.id);
  const idPrefix = options.idPrefix || "san11";
  const displayName = typeof record.displayName === "string"
    ? record.displayName
    : GENERAL_DISPLAY_NAME_OVERRIDES[record.name];
  const normalized = {
    id: `general_${idPrefix}_${sourceRecordId.padStart(4, "0")}`,
    name: record.name,
    ...(displayName ? { displayName } : {}),
    stats: normalizeStats(record, fieldMap),
    source: {
      datasetId: source.datasetId,
      recordId: sourceRecordId,
      repository: source.repository,
      filePath: source.filePath
    },
    sourceData: cloneSourceRecord(record)
  };
  if (typeof record.biography === "string") normalized.biography = record.biography;
  if (typeof record.pic === "string" && record.pic.length > 0) normalized.portraitId = record.pic;

  const errors = validateGeneralRecords([normalized]);
  if (errors.length) throw new GeneralDataValidationError(errors);
  return normalized;
}

export function normalizeGeneralRecords(records, options = {}) {
  if (!Array.isArray(records)) {
    throw new GeneralDataValidationError(["sourceRecords must be an array."]);
  }
  const normalized = records.map((record, index) => normalizeGeneralRecord(record, { ...options, index }));
  const errors = validateGeneralRecords(normalized);
  if (errors.length) throw new GeneralDataValidationError(errors);
  return normalized;
}

export function normalizeLegacyBattleGenerals(records) {
  return normalizeGeneralRecords(records, {
    source: GENERAL_DATA_SOURCES.legacyBattle,
    idPrefix: "legacy",
    fieldMap: {
      leadership: "lead",
      war: "war",
      intelligence: "int"
    }
  });
}

export async function loadSan11GeneralDatabase(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    throw new Error("A Fetch-compatible function is required to load San11 general data.");
  }
  const sourceUrl = new URL("../../data/san11/general.json", import.meta.url);
  const response = await fetchImpl(sourceUrl);
  if (!response.ok) throw new Error("Unable to load San11 general data: HTTP " + response.status);
  const records = await response.json();
  return normalizeGeneralRecords(records);
}
