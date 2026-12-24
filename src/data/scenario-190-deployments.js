/**
 * Structured deployment and administrative-base data for the 190 CE coalition.
 *
 * This dataset deliberately separates a ruler's administrative territory from
 * the place where an army was reported to be encamped. It is not a city-owner
 * table and must not be used to assign playable faction ownership.
 */
export const SCENARIO_190_DEPLOYMENT_SOURCES = Object.freeze([
  Object.freeze({
    id: "sanguozhi_wudi_ji",
    title: "《三國志·魏書·武帝紀》",
    url: "https://www.sanguozhi.wiki/zh-Hant/chapters/001",
    type: "primary_text"
  }),
  Object.freeze({
    id: "zizhi_tongjian_han_51",
    title: "《資治通鑑》卷五十九・漢紀五十一",
    url: "https://www.gxdq.com/a/55f/145056d.html",
    type: "historical_chronicle"
  }),
  Object.freeze({
    id: "henei_commandery_dila",
    title: "中央研究院地名規範資料庫：河內郡（東漢行政中心）",
    url: "https://authority.dila.edu.tw/place/search.php?code=PL000000024557",
    type: "historical_place_authority"
  }),
  Object.freeze({
    id: "ye_county_dila",
    title: "中央研究院地名規範資料庫：鄴縣",
    url: "https://authority.dila.edu.tw/place/search.php?code=PL000000001468",
    type: "historical_place_authority"
  }),
  Object.freeze({
    id: "suanzao_county_dila",
    title: "中央研究院地名規範資料庫：酸棗",
    url: "https://authority.dila.edu.tw/place/search.php?code=PL000000024321",
    type: "historical_place_authority"
  }),
  Object.freeze({
    id: "nanpi_chgis",
    title: "CHGIS：南皮縣（東漢勃海郡治）",
    url: "https://tgaz.fudan.edu.cn/tgaz/placename/hvd_87076",
    type: "historical_place_authority"
  })
]);

/**
 * Locations with no coordinate are intentionally not plotted yet.
 * Coordinates are representative historical-place points, not army positions.
 */
export const SCENARIO_190_DEPLOYMENT_LOCATIONS = Object.freeze([
  Object.freeze({
    id: "loc_henei_huai",
    name: "河內・懷縣",
    kind: "commandery_area",
    coordinates: Object.freeze({ lat: 35.0553, lon: 113.3349 }),
    coordinateConfidence: "medium",
    coordinateNote: "依中研院地名規範資料庫所列東漢河內郡行政中心座標作區域代表點；其治所在懷縣，並非袁紹、王匡營帳的實測座標。",
    sourceIds: Object.freeze(["henei_commandery_dila"])
  }),
  Object.freeze({
    id: "loc_ye",
    name: "鄴",
    kind: "county_seat",
    coordinates: Object.freeze({ lat: 36.2752, lon: 114.3892 }),
    coordinateConfidence: "medium",
    coordinateNote: "以鄴城歷史地名代表點定位；用於標示韓馥留鄴，不代表營帳或城牆精確測量點。",
    sourceIds: Object.freeze(["ye_county_dila"])
  }),
  Object.freeze({
    id: "loc_nanpi",
    name: "南皮・勃海郡治",
    kind: "administrative_base",
    coordinates: Object.freeze({ lat: 38.12251, lon: 116.76734 }),
    coordinateConfidence: "medium",
    coordinateNote: "CHGIS記載東漢勃海郡治南皮；袁紹190年軍事屯駐河內，南皮僅表示其勃海太守行政根據地，不可當作其當季軍營。",
    sourceIds: Object.freeze(["nanpi_chgis"])
  }),
  Object.freeze({
    id: "loc_suanzao",
    name: "酸棗",
    kind: "military_gathering_area",
    coordinates: Object.freeze({ lat: 35.1501, lon: 114.1072 }),
    coordinateConfidence: "low",
    coordinateNote: "依中研院地名規範資料庫酸棗條目所列代表點定位；條目註記酸棗縣秦置、漢屬陳留郡，並指向今延津西南。該座標為歷史地名代表點（原資料採GRS67），僅作低可信度區域定位，不代表東漢城牆或190年聯軍營帳的精確位置。",
    sourceIds: Object.freeze(["suanzao_county_dila", "sanguozhi_wudi_ji", "zizhi_tongjian_han_51"])
  }),
  Object.freeze({
    id: "loc_luyang",
    name: "魯陽",
    kind: "military_gathering_area",
    coordinates: null,
    coordinateConfidence: "unresolved",
    coordinateNote: "史料明載袁術屯魯陽；本資料尚未取得足以支持地圖定位的東漢縣治座標，暫不繪製地圖點。",
    sourceIds: Object.freeze(["sanguozhi_wudi_ji", "zizhi_tongjian_han_51"])
  }),
  Object.freeze({
    id: "loc_yingchuan",
    name: "潁川",
    kind: "commandery_area",
    coordinates: null,
    coordinateConfidence: "unresolved",
    coordinateNote: "史料記載孔伷屯潁川，這是郡域級描述，不能擅自把軍營定位到陽翟或其他單一縣城。",
    sourceIds: Object.freeze(["sanguozhi_wudi_ji", "zizhi_tongjian_han_51"])
  })
]);

/**
 * role distinguishes territorial/administrative status from field deployment.
 * A camp is never an assertion of city ownership.
 */
export const SCENARIO_190_COALITION_DEPLOYMENTS = Object.freeze([
  Object.freeze({
    generalName: "袁紹",
    office: "勃海太守",
    administrativeBaseLocationId: "loc_nanpi",
    deploymentLocationId: "loc_henei_huai",
    deploymentLabel: "與王匡屯河內",
    role: "field_deployment",
    sourceIds: Object.freeze(["sanguozhi_wudi_ji", "zizhi_tongjian_han_51"])
  }),
  Object.freeze({
    generalName: "王匡",
    office: "河內太守",
    administrativeBaseLocationId: "loc_henei_huai",
    deploymentLocationId: "loc_henei_huai",
    deploymentLabel: "與袁紹屯河內",
    role: "field_deployment",
    sourceIds: Object.freeze(["sanguozhi_wudi_ji", "zizhi_tongjian_han_51"])
  }),
  Object.freeze({
    generalName: "韓馥",
    office: "冀州牧",
    administrativeBaseLocationId: "loc_ye",
    deploymentLocationId: "loc_ye",
    deploymentLabel: "留鄴",
    role: "administrative_base",
    sourceIds: Object.freeze(["sanguozhi_wudi_ji", "zizhi_tongjian_han_51"])
  }),
  Object.freeze({
    generalName: "袁術",
    office: "後將軍",
    administrativeBaseLocationId: null,
    deploymentLocationId: "loc_luyang",
    deploymentLabel: "屯魯陽",
    role: "field_deployment",
    sourceIds: Object.freeze(["sanguozhi_wudi_ji", "zizhi_tongjian_han_51"])
  }),
  Object.freeze({
    generalName: "孔伷",
    office: "豫州刺史",
    administrativeBaseLocationId: null,
    deploymentLocationId: "loc_yingchuan",
    deploymentLabel: "屯潁川",
    role: "field_deployment",
    sourceIds: Object.freeze(["sanguozhi_wudi_ji", "zizhi_tongjian_han_51"])
  }),
  ...["劉岱", "張邈", "張超", "橋瑁", "袁遺", "曹操"].map((generalName) => Object.freeze({
    generalName,
    office: null,
    administrativeBaseLocationId: null,
    deploymentLocationId: "loc_suanzao",
    deploymentLabel: "與諸軍屯酸棗",
    role: "field_deployment",
    sourceIds: Object.freeze(["sanguozhi_wudi_ji", "zizhi_tongjian_han_51"])
  })),
  Object.freeze({
    generalName: "鮑信",
    office: "濟北相",
    administrativeBaseLocationId: null,
    deploymentLocationId: null,
    deploymentLabel: "此段史料未明載其駐地",
    role: "deployment_unconfirmed",
    sourceIds: Object.freeze(["sanguozhi_wudi_ji"])
  })
]);

export function validateScenario190Deployments() {
  const errors = [];
  const locationIds = new Set(SCENARIO_190_DEPLOYMENT_LOCATIONS.map((location) => location.id));
  const sourceIds = new Set(SCENARIO_190_DEPLOYMENT_SOURCES.map((source) => source.id));

  for (const location of SCENARIO_190_DEPLOYMENT_LOCATIONS) {
    if (!location.id || !location.name) errors.push("Location id and name are required.");
    if (!Array.isArray(location.sourceIds) || location.sourceIds.length === 0) {
      errors.push("Location " + location.id + " must cite at least one source.");
    }
    for (const sourceId of location.sourceIds || []) {
      if (!sourceIds.has(sourceId)) errors.push("Unknown source " + sourceId + " on " + location.id + ".");
    }
    if (location.coordinates !== null) {
      const { lat, lon } = location.coordinates || {};
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) errors.push("Invalid latitude on " + location.id + ".");
      if (!Number.isFinite(lon) || lon < -180 || lon > 180) errors.push("Invalid longitude on " + location.id + ".");
      if (!["high", "medium", "low"].includes(location.coordinateConfidence)) {
        errors.push("Mapped location " + location.id + " needs a coordinate confidence level.");
      }
    } else if (location.coordinateConfidence !== "unresolved") {
      errors.push("Unmapped location " + location.id + " must be marked unresolved.");
    }
  }

  for (const deployment of SCENARIO_190_COALITION_DEPLOYMENTS) {
    for (const key of ["administrativeBaseLocationId", "deploymentLocationId"]) {
      const locationId = deployment[key];
      if (locationId !== null && !locationIds.has(locationId)) {
        errors.push("Unknown " + key + " " + locationId + " for " + deployment.generalName + ".");
      }
    }
    if (!Array.isArray(deployment.sourceIds) || deployment.sourceIds.length === 0) {
      errors.push("Deployment for " + deployment.generalName + " must cite at least one source.");
    }
    for (const sourceId of deployment.sourceIds || []) {
      if (!sourceIds.has(sourceId)) errors.push("Unknown source " + sourceId + " on " + deployment.generalName + ".");
    }
    if (deployment.role === "deployment_unconfirmed" && deployment.deploymentLocationId !== null) {
      errors.push("Unconfirmed deployment for " + deployment.generalName + " must not have a location.");
    }
  }

  return { valid: errors.length === 0, errors };
}
