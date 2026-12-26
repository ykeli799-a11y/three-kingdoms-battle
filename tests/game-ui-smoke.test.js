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
import { SCENARIO_190_HISTORY } from "../src/data/scenario-190-history.js";
import { SCENARIO_190_DEPLOYMENT_LOCATIONS, SCENARIO_190_COALITION_DEPLOYMENTS } from "../src/data/scenario-190-deployments.js";
import { loadSan11Generals, renderPersonnelView } from "../game/personnel.js";
import { createScenario190State, SCENARIO_190_METADATA } from "../game/scenario-190.js";
import { SCENARIO_190_ROSTER_ASSIGNMENTS } from "../src/data/scenario-190-rosters.js";
import { normalizeGeneralRecords } from "../src/data/generals.js";

test("world overview highlights player cities needing a governor or public-order recovery", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.match(source, /治理待處理/);
  assert.match(source, /!city\.governorGeneralId \|\| city\.publicOrder < 50/);
  assert.match(source, /收入效率/);
  assert.match(source, /publicOrderDelta/);
  assert.match(source, /治理：太守/);
  assert.match(source, /人口：/);
  assert.match(source, /民心：/);
});

test("scenario uses only existing geography nodes and labels sample values as non-historical", () => {
  const state = createTestScenarioState();
  assert.equal(TEST_SCENARIO_METADATA.year, 190);
  assert.match(TEST_SCENARIO_METADATA.description, /非史實/);
  assert.equal(validateWorldMap(WORLD_GEOGRAPHY_190).valid, true);
  assert.deepEqual(
    state.cities.map((city) => city.nodeId).sort(),
    WORLD_GEOGRAPHY_190.nodes.filter((node) => node.type === "city").map((node) => node.id).sort()
  );
  assert.equal(state.cities.length, 11);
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
  assert.equal(preview.commandResults[0].goldCost, 550);
  assert.equal(state.cities[0].agriculture, 58);
  const settled = settleTurn(state, ECONOMY_RULES_V1, WORLD_GEOGRAPHY_190, MOVEMENT_RULES_V1, MILITARY_RULES_V1, CITY_DEVELOPMENT_RULES_V1);
  assert.equal(settled.ok, true);
  assert.equal(settled.state.cities[0].agriculture, 63);
  assert.equal(settled.state.cities[0].gold, 8000 - 550 + preview.cities[0].calculation.delta.gold);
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

test("city intelligence view derives live control, garrison, armies and siege pressure from game state", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.match(source, /即時軍情/);
  assert.match(source, /目前控制勢力/);
  assert.match(source, /在城可用武將/);
  assert.match(source, /涉及本城的軍隊/);
  assert.match(source, /進行中的圍城/);
  assert.match(source, /army\.routeNodeIds\.includes\(node\.id\)/);
  assert.match(source, /圍城進度/);
});

test("city intelligence lists stationed officers, governor status and five core abilities", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.match(source, /本城武將名冊/);
  assert.match(source, /cityRosterRows/);
  assert.match(source, /city-governor-tag/);
  assert.match(source, /general\.stats\?\.leadership/);
  assert.match(source, /general\.stats\?\.charisma/);
  assert.match(source, /沒有可用的在城武將/);
});

test("city management view shows a quarterly economy forecast with shortage warnings and resource breakdown", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.match(source, /本季收支預測/);
  assert.match(source, /forecastCard/);
  assert.match(source, /金錢預估/);
  assert.match(source, /糧食預估/);
  assert.match(source, /人口變化/);
  assert.match(source, /民心變化/);
  assert.match(source, /糧食不足，預計人口減少/);
  assert.match(source, /農業產糧/);
  assert.match(source, /駐軍維持/);
});

test("190 CE historical chronicle records coalition events without inventing city ownership", () => {
  assert.equal(SCENARIO_190_HISTORY.year, 190);
  assert.equal(SCENARIO_190_HISTORY.events.length, 3);
  assert.ok(SCENARIO_190_HISTORY.coalitionLeaders.some((leader) => leader.name === "張邈" && leader.office === "陳留太守"));
  assert.ok(SCENARIO_190_HISTORY.coalitionLeaders.some((leader) => leader.name === "袁紹" && leader.deployment === "屯河內"));
  assert.ok(SCENARIO_190_HISTORY.coalitionLeaders.some((leader) => leader.name === "袁術" && leader.deployment.includes("魯陽")));
  assert.ok(SCENARIO_190_HISTORY.coalitionLeaders.some((leader) => leader.name === "王匡" && leader.deployment.includes("河內")));
  assert.ok(SCENARIO_190_HISTORY.coalitionLeaders.some((leader) => leader.name === "張超" && leader.office === "廣陵太守"));
  assert.ok(SCENARIO_190_HISTORY.sources.some((source) => source.id === "zizhi_tongjian_han_51"));
  assert.match(SCENARIO_190_HISTORY.cityNotes.city_luoyang.text, /留屯洛陽/);
  assert.match(SCENARIO_190_HISTORY.cityNotes.city_chenliu.text, /不能因此直接推定/);
  for (const note of Object.values(SCENARIO_190_HISTORY.cityNotes)) {
    assert.equal(Object.hasOwn(note, "ownerFactionId"), false);
    assert.equal(Object.hasOwn(note, "factionId"), false);
  }
  for (const event of SCENARIO_190_HISTORY.events) {
    assert.ok(event.sourceIds.length > 0);
    for (const sourceId of event.sourceIds) {
      assert.ok(SCENARIO_190_HISTORY.sources.some((source) => source.id === sourceId));
    }
  }
});


test("personnel browser loads normalized San11 records with stable ids and preserved portrait indexes", async () => {
  const sourceRecords = [{
    id: 7,
    name: "于禁",
    command: 84,
    mforce: 78,
    intelligence: 70,
    politics: 57,
    charm: 53,
    pic: "ic_g_yujin",
    biography: "原始列傳"
  }];
  const generals = await loadSan11Generals({
    fetchImpl: async () => ({
      ok: true,
      json: async () => sourceRecords
    })
  });
  assert.equal(generals.length, 1);
  assert.equal(generals[0].id, "general_san11_0007");
  assert.equal(generals[0].stats.leadership, 84);
  assert.equal(generals[0].stats.charisma, 53);
  assert.equal(generals[0].portraitId, "ic_g_yujin");
  assert.equal(generals[0].source.recordId, "7");
});


test("personnel view shows city roster and wires governor and transfer commands", () => {
  const handlers = {};
  const elements = {
    "#general-search": { value: "", addEventListener(type, callback) { handlers["search:" + type] = callback; }, focus() {}, setSelectionRange() {} },
    "#appoint-governor": { addEventListener(type, callback) { handlers["appoint:" + type] = callback; } },
    "#move-general": { addEventListener(type, callback) { handlers["move:" + type] = callback; } },
    "#general-destination": { value: "city_b" },
    "#move-general-here": { addEventListener(type, callback) { handlers["move-here:" + type] = callback; } }
  };
  const root = {
    innerHTML: "",
    querySelector(selector) { return elements[selector] || null; },
    querySelectorAll() { return []; }
  };
  const general = {
    id: "general_san11_0007",
    name: "于禁",
    stats: { leadership: 84, war: 78, intelligence: 70, politics: 57, charisma: 53 },
    source: { recordId: "7" },
    portraitId: "ic_g_yujin",
    biography: "原始列傳"
  };
  const city = {
    id: "city_a", name: "雒陽", ownerFactionId: "faction_a",
    governorGeneralId: null, generalIds: [general.id]
  };
  const gameState = {
    playerFactionId: "faction_a",
    cities: [city, { id: "city_b", name: "陳留", ownerFactionId: "faction_a", generalIds: [] }],
    generals: [{
      ...general, factionId: "faction_a", status: "available",
      location: { type: "city", id: "city_a" }, officeId: null
    }]
  };
  const appointed = [];
  const moved = [];
  renderPersonnelView(
    root, [general], general.id, city, () => {},
    gameState,
    (...args) => appointed.push(args),
    (...args) => moved.push(args)
  );
  assert.match(root.innerHTML, /本城在籍武將（1）/);
  assert.match(root.innerHTML, /任命為本城太守/);
  handlers["appoint:click"]();
  assert.deepEqual(appointed, [["city_a", general.id]]);
  handlers["move:click"]();
  assert.deepEqual(moved, [[general.id, "city_a", "city_b"]]);
});


function makeScenarioGeneral(id, name) {
  return {
    id, name,
    stats: { leadership: 80, war: 70, intelligence: 60, politics: 50, charisma: 40 },
    source: { datasetId: "koei_san_data_san11", recordId: id.slice(-4) },
    sourceData: { id: Number(id.slice(-4)), name }
  };
}

test("190 CE playable scenario assigns only historically supported local rulers and cities", () => {
  const database = [
    makeScenarioGeneral("general_san11_0494", "董卓"),
    makeScenarioGeneral("general_san11_0431", "張邈"),
    makeScenarioGeneral("general_san11_0121", "韓馥"),
    ...SCENARIO_190_ROSTER_ASSIGNMENTS.map((entry) => makeScenarioGeneral(entry.id, entry.sourceName))
  ];
  const state = createScenario190State(database, "faction_zhang_miao");
  assert.equal(SCENARIO_190_METADATA.year, 190);
  assert.equal(state.playerFactionId, "faction_zhang_miao");
  assert.equal(state.scenarioId, "scenario_190_anti_dong_zhuo_local");
  assert.equal(state.factions.length, 3);
  assert.equal(state.cities.find((city) => city.id === "city_luoyang").ownerFactionId, "faction_dong_zhuo");
  assert.equal(state.cities.find((city) => city.id === "city_chenliu").ownerFactionId, "faction_zhang_miao");
  assert.equal(state.cities.find((city) => city.id === "city_chenliu").governorGeneralId, "general_san11_0431");
  assert.equal(state.cities.find((city) => city.id === "city_xu").ownerFactionId, null);
  assert.equal(state.cities.find((city) => city.id === "city_zhongmu").ownerFactionId, null);
  assert.equal(state.cities.find((city) => city.id === "city_yangzhai").ownerFactionId, null);
  assert.equal(state.cities.find((city) => city.id === "city_wan").ownerFactionId, null);
  assert.equal(state.cities.find((city) => city.id === "city_huai").ownerFactionId, null);
  assert.equal(state.cities.find((city) => city.id === "city_pingyu").ownerFactionId, null);
  assert.equal(state.cities.find((city) => city.id === "city_liyang").ownerFactionId, null);
  assert.equal(state.cities.find((city) => city.id === "city_puyang").ownerFactionId, null);
  assert.equal(state.cities.find((city) => city.id === "city_ye").ownerFactionId, "faction_han_fu");
  assert.equal(state.factions.find((faction) => faction.id === "faction_han_fu").rulerGeneralId, "general_san11_0121");
  assert.deepEqual(state.cities.find((city) => city.id === "city_chenliu").generalIds, ["general_san11_0431"]);
  assert.equal(state.generals.find((general) => general.id === "general_san11_0494").factionId, "faction_dong_zhuo");
  assert.equal(state.generals.find((general) => general.id === "general_san11_0431").factionId, "faction_zhang_miao");
});

test("190 CE playable scenario rejects unsupported rulers and missing source generals", () => {
  const database = [makeScenarioGeneral("general_san11_0494", "董卓")];
  assert.throws(() => createScenario190State(database, "faction_not_on_map"), /SCENARIO_FACTION_NOT_PLAYABLE/);
  assert.throws(() => createScenario190State(database, "faction_dong_zhuo"), /SCENARIO_GENERAL_NOT_FOUND/);
});


test("190 CE scenario rulers resolve to the actual San11 source records", () => {
  const sourceRecords = JSON.parse(readFileSync(new URL("../data/san11/general.json", import.meta.url), "utf8"));
  const database = normalizeGeneralRecords(sourceRecords);
  const dongZhuo = database.find((general) => general.source.recordId === "494");
  const zhangMiao = database.find((general) => general.source.recordId === "431");
  const hanFu = database.find((general) => general.source.recordId === "121");
  assert.equal(dongZhuo.name, "董卓");
  assert.equal(zhangMiao.name, "张邈");
  assert.equal(hanFu.name, "韩馥");
  assert.equal(hanFu.id, "general_san11_0121");
  const dongState = createScenario190State(database, "faction_dong_zhuo");
  const zhangState = createScenario190State(database, "faction_zhang_miao");
  const hanState = createScenario190State(database, "faction_han_fu");
  assert.equal(dongState.generals.find((general) => general.id === "general_san11_0494").name, "董卓");
  assert.equal(zhangState.generals.find((general) => general.id === "general_san11_0431").name, "张邈");
  assert.equal(dongState.playerFactionId, "faction_dong_zhuo");
  assert.equal(zhangState.playerFactionId, "faction_zhang_miao");
  assert.equal(hanState.playerFactionId, "faction_han_fu");
  assert.equal(hanState.cities.find((city) => city.id === "city_ye").ownerFactionId, "faction_han_fu");
});


test("personnel view never offers commands for an enemy city's officers", () => {
  const elements = {
    "#general-search": { value: "", addEventListener() {}, focus() {}, setSelectionRange() {} }
  };
  const root = {
    innerHTML: "",
    querySelector(selector) { return elements[selector] || null; },
    querySelectorAll() { return []; }
  };
  const enemyGeneral = {
    id: "general_san11_0494", name: "董卓",
    stats: { leadership: 74, war: 87, intelligence: 69, politics: 19, charisma: 37 },
    source: { recordId: "494" }, portraitId: "ic_g_dongzhuo", biography: ""
  };
  const enemyCity = {
    id: "city_luoyang", name: "雒陽", ownerFactionId: "faction_enemy",
    governorGeneralId: null, generalIds: [enemyGeneral.id]
  };
  renderPersonnelView(root, [enemyGeneral], enemyGeneral.id, enemyCity, () => {}, {
    playerFactionId: "faction_player",
    cities: [enemyCity],
    generals: [{
      ...enemyGeneral, factionId: "faction_enemy", status: "available",
      location: { type: "city", id: "city_luoyang" }
    }]
  }, () => {}, () => {});
  assert.doesNotMatch(root.innerHTML, /id="appoint-governor"/);
  assert.doesNotMatch(root.innerHTML, /id="move-general-here"/);
});


test("key 190 CE leaders have Traditional Chinese display names and are searchable", () => {
  const [zhangMiao] = normalizeGeneralRecords([{
    id: 431, name: "张邈", command: 70, mforce: 54,
    intelligence: 65, politics: 72, charm: 68, pic: "portrait_zhang_miao"
  }]);
  assert.equal(zhangMiao.name, "张邈");
  assert.equal(zhangMiao.displayName, "張邈");
  const elements = {
    "#general-search": { value: "張邈", addEventListener() {}, focus() {}, setSelectionRange() {} }
  };
  const root = {
    innerHTML: "",
    querySelector(selector) { return elements[selector] || null; },
    querySelectorAll() { return []; }
  };
  renderPersonnelView(root, [zhangMiao], zhangMiao.id, {
    id: "city_chenliu", name: "陳留", ownerFactionId: "faction_zhang_miao",
    generalIds: [zhangMiao.id], governorGeneralId: zhangMiao.id
  }, () => {}, {
    playerFactionId: "faction_zhang_miao",
    cities: [],
    generals: [{
      ...zhangMiao, factionId: "faction_zhang_miao", status: "assigned",
      officeId: "governor", location: { type: "city", id: "city_chenliu" }
    }]
  });
  assert.match(root.innerHTML, /張邈/);
  assert.match(root.innerHTML, /搜尋結果 1 名/);
});

test("strategic overview map exposes only sourced, coordinate-backed deployment references", () => {
  const mapped = SCENARIO_190_DEPLOYMENT_LOCATIONS.filter((location) => location.coordinates);
  assert.deepEqual(mapped.map((location) => location.id), ["loc_henei_huai", "loc_ye", "loc_nanpi", "loc_suanzao", "loc_yingchuan_yangzhai", "loc_nanyang_wan", "loc_luyang"]);
  for (const location of mapped) {
    assert.ok(Number.isFinite(location.coordinates.lat));
    assert.ok(Number.isFinite(location.coordinates.lon));
    assert.ok(location.sourceIds.length > 0);
  }
  for (const id of ["loc_yingchuan"]) {
    const location = SCENARIO_190_DEPLOYMENT_LOCATIONS.find((entry) => entry.id === id);
    assert.equal(location.coordinates, null);
    assert.equal(location.coordinateConfidence, "unresolved");
  }
  const yuanShao = SCENARIO_190_COALITION_DEPLOYMENTS.find((leader) => leader.generalName === "袁紹");
  assert.equal(yuanShao.administrativeBaseLocationId, "loc_nanpi");
  assert.equal(yuanShao.deploymentLocationId, "loc_henei_huai");
});

test("game page uses the immersive overview HUD and renders historical deployment markers", () => {
  const html = readFileSync(new URL("../game/index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.match(html, /class="hud-nav"/);
  assert.match(html, /data-view="勢"/);
  assert.match(html, /id="map-zoom-in"/);
  assert.match(js, /mapMode === "overview"/);
  assert.match(js, /class: "map-node deployment-node/);
  assert.match(js, /function renderDeploymentLocation/);
  assert.match(js, /東漢郡治參照・非軍營/);
  assert.match(js, /漢代郡治遺址參照/);
  assert.match(js, /魯陽縣域・低可信度/);
  assert.match(js, /minLat: 32\.6/);
  assert.match(js, /mapZoom >= 1\.25/);
});

test("military view exposes army formation, route orders, and battle resolution controls", () => {
  const game = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.match(game, /id="army-commander"/);
  assert.match(game, /id="army-deputy-1"/);
  assert.match(game, /id="army-deputy-2"/);
  assert.match(game, /queueArmyCreation/);
  assert.match(game, /queueArmyMovement/);
  assert.match(game, /data-queue-move/);
  assert.match(game, /進行戰鬥結算/);
  assert.match(game, /data-siege-action/);
  assert.match(game, /發動攻城/);
  assert.match(game, /持續圍困/);
  assert.match(game, /撤軍/);
  assert.match(game, /resolvePendingSiege/);
  assert.match(game, /result\.newSieges/);
  assert.match(game, /新形成圍城/);
});


test("game opens on the full-screen strategic map and reveals faction overview on demand", () => {
  const html = readFileSync(new URL("../game/index.html", import.meta.url), "utf8");
  const game = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../game/game.css", import.meta.url), "utf8");
  assert.match(html, /class="immersive-game"/);
  assert.match(html, /class="game-hud-top"/);
  assert.match(html, /data-view="勢"/);
  assert.match(html, /id="city-float-card"/);
  assert.match(css, /width:100vw;height:100vh;height:100dvh/);
  assert.match(game, /let currentView = "天下"/);
  assert.match(game, /let overviewOpen = false/);
  assert.match(game, /function renderWorldOverview/);
  assert.match(game, /各方諸侯/);
  assert.match(game, /待處理野戰/);
  assert.match(game, /overviewOpen = true/);
  assert.match(game, /if \(overviewOpen\)/);
  assert.match(game, /currentView = "天下";/);
});

test("strategic map uses illustrated city, pass, crossing and army banners", () => {
  const game = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../game/game.css", import.meta.url), "utf8");
  for (const marker of ["city-medallion", "city-wall", "city-banner", "pass-symbol", "crossing-symbol", "army-banner-pole"]) {
    assert.ok(game.includes(marker), "missing map symbol " + marker);
  }
  assert.match(css, /\.map-node \.city-medallion/);
  assert.match(css, /\.army-marker-player/);
  assert.match(css, /\.army-marker-enemy/);
});



test("strategic map exposes selectable army markers, visible march routes, and a dedicated army command panel", () => {
  const game = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../game/game.css", import.meta.url), "utf8");
  assert.match(game, /let selectedArmyId = null/);
  assert.match(game, /class: "army-route "/);
  assert.match(game, /group\.addEventListener\("click", openArmy\)/);
  assert.match(game, /function renderArmyPanel\(army\)/);
  assert.match(game, /findRoute\(WORLD_GEOGRAPHY_190, army\.currentNodeId, target\.id\)/);
  assert.match(game, /id="selected-army-destination"/);
  assert.match(game, /id="selected-army-move"/);
  assert.match(css, /\.army-route\.selected/);
  assert.match(css, /\.army-map-marker\{pointer-events:auto/);
});

test("strategic map draws the historical waterway layer independently from roads and armies", () => {
  const game = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../game/game.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../game/index.html", import.meta.url), "utf8");
  assert.match(game, /WORLD_WATERWAYS_190/);
  assert.match(game, /class: "map-river-under/);
  assert.match(game, /class: "map-river-label"/);
  assert.match(css, /\.map-river\.major/);
  assert.match(html, /河流（推定）/);
});


test("strategic map marks besieged cities with a visible badge and accessible siege label", () => {
  const game = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../game/game.css", import.meta.url), "utf8");
  assert.match(game, /const activeSieges = city \?/);
  assert.match(game, /class: "map-node " \+ typeClass[\s\S]*siege-underway/);
  assert.match(game, /遭受圍城/);
  assert.match(game, /city-siege-badge/);
  assert.match(game, /siegeLabel\.textContent = "圍"/);
  assert.match(css, /\.map-node\.siege-underway/);
  assert.match(css, /\.city-siege-badge/);
});


test("city administration panel exposes governor status and a direct personnel appointment action", () => {
  const game = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../game/game.css", import.meta.url), "utf8");
  assert.match(game, /const governanceCard = '<div class="governance-card">/);
  assert.match(game, /尚未任命太守/);
  assert.match(game, /id="open-personnel"/);
  assert.match(game, /currentView = "人事";[\s\S]*render\(\);/);
  assert.match(css, /\.governance-card/);
});


test("strategic battle map markers open a battle command panel with multi-army sides and battle history", () => {
  const game = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../game/game.css", import.meta.url), "utf8");
  assert.match(game, /let selectedBattleId = null/);
  assert.match(game, /class: "battle-map-marker"/);
  assert.match(game, /function openBattlePanel\(battleId\)/);
  assert.match(game, /function renderBattlePanel\(battleId\)/);
  assert.match(game, /battle\.attackerArmyIds \?\? \[battle\.attackerArmyId\]/);
  assert.match(game, /member\.casualtyCount/);
  assert.match(game, /id="resolve-selected-battle"/);
  assert.match(game, /近期戰果/);
  assert.match(css, /\.battle-map-marker/);
  assert.match(css, /\.battle-side-card/);
  assert.match(css, /\.battle-resolve-button/);
});


test("battle UI supports three-or-more faction pending battles and result history", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.match(source, /factionArmyIds/);
  assert.match(source, /winnerFactionId/);
  assert.match(source, /factionSides\.length >= 3/);
  assert.match(source, /三方以上混戰/);
  assert.match(source, /battle\.factions/);
});


test("strategic battle panel opens the playable tactical battlefield and persists its report", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../game/index.html", import.meta.url), "utf8");
  assert.match(source, /createTacticalBattle/);
  assert.match(source, /openTacticalBattle/);
  assert.match(source, /storeTacticalBattle/);
  assert.match(source, /tacticalReport/);
  assert.match(source, /進入戰術戰場/);
  assert.match(html, /id="tactical-battle-dialog"/);
  assert.match(html, /id="tactical-battle-body"/);
});


test("city development panel offers stationed officers to lead one project per quarter", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.match(source, /id="development-officer"/);
  assert.match(source, /主持內政專案/);
  assert.match(source, /order\.generalId === general\.id/);
  assert.match(source, /主持：/);
  assert.match(source, /成果倍率/);
});


test("personnel view previews a selected stationed governor's governance effects before appointment", () => {
  const source = readFileSync(new URL("../game/personnel.js", import.meta.url), "utf8");
  assert.match(source, /calculateCityGovernance/);
  assert.match(source, /太守任命效果預覽/);
  assert.match(source, /收入效率/);
  assert.match(source, /建設成本/);
  assert.match(source, /季度民心/);
  assert.match(source, /candidateGovernance/);
  assert.match(source, /不會提前任命或改變命令/);
});


test("military city panel allows stranded friendly armies to resupply and labels their status in Chinese", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.match(source, /\["stationed", "arrived", "out_of_supply"\]\.includes\(army\.status\)/);
  assert.match(source, /army\.status === "out_of_supply" \? "斷糧停滯"/);
  assert.match(source, /data-queue-supply/);
});

test("T070 immersive strategic map removes dashboard chrome and exposes contextual HUD", () => {
  const html = readFileSync(new URL("../game/index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../game/game.css", import.meta.url), "utf8");
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.match(html, /class="game-hud-top"/);
  assert.match(html, /id="city-float-card"/);
  assert.match(html, /class="hud-nav"/);
  assert.doesNotMatch(html, /class="topbar"/);
  assert.doesNotMatch(html, /class="side-nav"/);
  assert.match(css, /body\.immersive-game \.game-layout\{position:fixed;inset:0;width:100vw/);
  assert.match(css, /body\.immersive-game \.detail-panel\.open\{display:flex\}/);
  assert.match(source, /overviewOpen = true/);
  assert.match(source, /data-card-view="內政"/);
  assert.match(source, /mapZoom >= 1\.25/);
  assert.match(source, /troop-badge/);
  assert.match(source, /map-zoom-in/);
});

test("new game, load and import start with no selected city and full-map zoom", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.match(source, /let selectedNodeId = ""/);
  assert.match(source, /selectedNodeId = ""; mapMode = "overview"; mapZoom = 1; overviewOpen = false; currentView = "天下"; render\(\); setMessage\("已載入本機存檔。"/);
  assert.match(source, /state = result\.state; selectedArmyId = null; selectedGeneralId[\s\S]*?selectedNodeId = ""; mapMode = "overview"; mapZoom = 1; overviewOpen = false; currentView = "天下"; render\(\);/);
  assert.match(source, /Start on the complete strategic map; do not preselect the player's capital\./);
  assert.doesNotMatch(source, /selectedNodeId = "node_luoyang"/);
});


test("city floating card has an explicit close control and dismisses on outside taps", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../game/index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../game/game.css", import.meta.url), "utf8");
  assert.match(source, /data-city-card-close/);
  assert.match(source, /function dismissCityCard\(\)/);
  assert.match(source, /document\.addEventListener\("pointerdown"/);
  assert.match(source, /dismissCityCard\(\)/);
  assert.match(html, /id="city-float-card"/);
  assert.match(css, /\.city-float-close/);
  assert.match(css, /max-height:min\(42dvh,300px\)/);
});


test("mobile city card stays compact instead of covering the strategic map", () => {
  const css = readFileSync(new URL("../game/game.css", import.meta.url), "utf8");
  assert.match(css, /width:min\(280px,calc\(100vw - 24px\)\)/);
  assert.match(css, /max-height:32dvh/);
  assert.match(css, /\.city-float-actions button\{padding:7px 3px;font-size:11px\}/);
});


test("city close button is bound directly after each card render and dismisses the card", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.match(source, /card\.querySelector\("\[data-city-card-close\]"\)\?\.addEventListener\("click"/);
  assert.match(source, /event\.preventDefault\(\);\s*event\.stopPropagation\(\);\s*dismissCityCard\(\);/);
  assert.doesNotMatch(source, /\$\("city-float-card"\)\.addEventListener\("pointerup"/);
  assert.match(source, /function dismissCityCard\(\)/);
});


test("city card visibility is controlled by explicit open state and stays closed after render", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.match(source, /let cityCardOpen = false/);
  assert.match(source, /function dismissCityCard\(\) \{\s*cityCardOpen = false/);
  assert.match(source, /function selectNode\(nodeId\) \{\s*cityCardOpen = Boolean\(cityForNode\(nodeId\)\)/);
  assert.match(source, /card\.hidden = !cityCardOpen \|\| currentView !== "天下" \|\| overviewOpen \|\| !city/);
  assert.match(source, /cityCardOpen = false/);
  assert.match(source, /\$\("city-float-card"\)\.hidden = true/);
});


test("city card close is intercepted in document capture phase and Escape dismisses it", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.ok(source.includes('document.addEventListener("click"'));
  assert.ok(source.includes('event.target.closest?.("[data-city-card-close]")'));
  assert.ok(source.includes("event.stopImmediatePropagation()"));
  assert.ok(source.includes('document.addEventListener("keydown"'));
  assert.ok(source.includes('event.key !== "Escape" || !cityCardOpen'));
  assert.match(source, /event\.preventDefault\(\);\s*dismissCityCard\(\);/);
});


test("portrait mobile tactical battle stacks a full-width map above readable command controls", () => {
  const css = readFileSync(new URL("../game/game.css", import.meta.url), "utf8");
  assert.match(css, /@media\(max-width:560px\) and \(orientation:portrait\)/);
  assert.match(css, /\.tactical-layout\{\s*display:flex;\s*flex-direction:column/);
  assert.match(css, /\.tactical-map\{\s*width:100%;[\s\S]*?max-height:none/);
  assert.match(css, /\.tactical-command\{[\s\S]*?overflow:visible/);
  assert.match(css, /\.tactical-command-buttons button,\.tactical-actions button\{min-height:38px/);
});


test("tactical general roster click handler is registered exactly once per render", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  const start = source.indexOf("function renderTacticalBattleScreen()");
  const end = source.indexOf("\nfunction openTacticalBattle", start);
  assert.ok(start >= 0 && end > start);
  const renderFunction = source.slice(start, end);
  assert.equal((renderFunction.match(/querySelectorAll\("\[data-general-id\]"\)/g) || []).length, 1);
  assert.match(renderFunction, /attackTacticalHero\(tacticalBattleState, tacticalBattleState\.selectedHeroId, targetId\)/);
  assert.match(renderFunction, /selectTacticalHero\(tacticalBattleState, targetId\)/);
});


test("personnel view lists prisoners held by the player's faction separately", () => {
  const source = readFileSync(new URL("../game/personnel.js", import.meta.url), "utf8");
  assert.match(source, /general\.status === "captured"/);
  assert.match(source, /general\.location\?\.type === "prisoner"/);
  assert.match(source, /general\.location\.id === gameState\.playerFactionId/);
  assert.match(source, /俘虜名冊/);
  assert.match(source, /釋放、招降等人事命令尚未開放/);
  assert.match(source, /收押勢力/);
  assert.match(source, /原屬勢力/);
});


test("quarter settlement confirmation reports recovered generals by name", () => {
  const source = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");
  assert.match(source, /const recoveredGenerals = result\.report\.recoveredGenerals \?\? \[\]/);
  assert.match(source, /傷癒復出/);
  assert.match(source, /recoveredGenerals\.map\(\(item\) => generalName\(item\.generalId\)\)/);
});
