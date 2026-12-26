import { WORLD_GEOGRAPHY_190 } from "../src/data/world-geography.js";
import { WORLD_WATERWAYS_190 } from "../src/data/waterways-190.js";
import { drawMapArtwork } from "./map-art.js";
import { buildTerritoryCells, factionColor } from "./territory-layer.js";
import { ECONOMY_RULES_V1 } from "../src/data/economy-rules.js";
import { calculateCityEconomy } from "../src/systems/economy-system.js";
import { MOVEMENT_RULES_V1 } from "../src/data/movement-rules.js";
import { MILITARY_RULES_V1 } from "../src/data/military-rules.js";
import { CITY_DEVELOPMENT_RULES_V1 } from "../src/data/city-development-rules.js";
import { previewSettlement, settleTurn } from "../src/systems/turn-system.js";
import { saveGame, loadGame, exportGameSave, importGameSave } from "../src/systems/save-system.js";
import { findRoute, validateWorldMap } from "../src/map/geography.js";
import { createScenario190State, SCENARIO_190_METADATA } from "./scenario-190.js";
import { loadSan11Generals, renderPersonnelView, getGeneralPortraitUrl } from "./personnel.js";
import { SCENARIO_190_HISTORY } from "../src/data/scenario-190-history.js";
import { SCENARIO_190_COALITION_DEPLOYMENTS, SCENARIO_190_DEPLOYMENT_LOCATIONS } from "../src/data/scenario-190-deployments.js";
import { BATTLE_INTEGRATION_RULES_V1 } from "../src/data/battle-integration-rules.js";
import { resolvePendingStrategicBattle } from "../src/systems/strategic-encounter-system.js";
import { resolvePendingSiege } from "../src/systems/siege-system.js";
import {
  createTacticalBattle, selectTacticalUnit, moveTacticalUnit, attackTacticalUnit, selectTacticalHero, moveTacticalHero, attackTacticalHero, waitTacticalHero,
  endTacticalPlayerTurn, waitTacticalUnit, tacticalBattleReport, renderTacticalBattle
} from "./tactical-battle.js";

const $ = (id) => document.getElementById(id);
const SEASON_NAMES = { spring: "春", summer: "夏", autumn: "秋", winter: "冬" };
const NODE_BY_ID = new Map(WORLD_GEOGRAPHY_190.nodes.map((node) => [node.id, node]));
const CITY_BY_NODE = new Map(WORLD_GEOGRAPHY_190.nodes.filter((node) => node.cityId).map((node) => [node.id, node.cityId]));
const MAP_BOUNDS = { local: { minLon: 112.45, maxLon: 114.65, minLat: 33.88, maxLat: 34.92 }, overview: { minLon: 111.9, maxLon: 117.2, minLat: 32.6, maxLat: 38.7 } };
const DEPLOYMENT_LOCATION_BY_ID = new Map(SCENARIO_190_DEPLOYMENT_LOCATIONS.map((location) => [location.id, location]));
const STORAGE = window.localStorage;
let state = null;
let selectedNodeId = "";
let cityCardOpen = false;
let mapMode = "overview";
let mapZoom = 1;
let overviewOpen = false;
let currentView = "天下";
let pendingPreview = null;
let san11Generals = [];
let selectedGeneralId = null;
let selectedArmyId = null;
let selectedBattleId = null;
let tacticalBattleState = null;

function number(value) { return new Intl.NumberFormat("zh-TW").format(value == null ? 0 : value); }
function htmlEscape(value) { return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll(String.fromCharCode(34), "&quot;").replaceAll(String.fromCharCode(39), "&#39;"); }
function setMessage(message) { $("message-log").textContent = message; }
function cityForNode(nodeId) {
  const cityId = CITY_BY_NODE.get(nodeId);
  return state.cities.find((city) => city.id === cityId) || null;
}
function position(node) {
  const bounds = MAP_BOUNDS[mapMode];
  const x = 55 + ((node.coordinates.lon - bounds.minLon) / (bounds.maxLon - bounds.minLon)) * 890;
  const y = 55 + ((bounds.maxLat - node.coordinates.lat) / (bounds.maxLat - bounds.minLat)) * 390;
  return { x, y };
}
function svgElement(tag, attrs) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  Object.entries(attrs || {}).forEach(([key, value]) => el.setAttribute(key, String(value)));
  return el;
}
function renderMap() {
  const svg = $("world-map");
  svg.replaceChildren();
  drawMapArtwork(svg);
  const positions = new Map(WORLD_GEOGRAPHY_190.nodes.map((node) => [node.id, position(node)]));
  const territoryLayer = svgElement("g", { class: "territory-layer", "aria-hidden": "true" });
  const territoryCells = buildTerritoryCells(WORLD_GEOGRAPHY_190.nodes, state.cities, position, mapMode === "overview" ? 185 : 155);
  territoryCells.forEach((cell) => {
    const pathData = cell.points.map((point, index) => (index === 0 ? "M" : "L") + point.x.toFixed(1) + " " + point.y.toFixed(1)).join(" ") + " Z";
    territoryLayer.append(svgElement("path", { d: pathData, fill: cell.color, class: "territory-cell", "data-faction": cell.factionId }));
  });
  svg.append(territoryLayer);
  const waterLayer = svgElement("g", { class: "waterway-layer", "aria-hidden": "true" });
  WORLD_WATERWAYS_190.forEach((river) => {
    const points = river.points.map((point) => position({ coordinates: point }));
    if (points.length < 2) return;
    let pathData = "M" + points[0].x.toFixed(1) + " " + points[0].y.toFixed(1);
    for (let index = 1; index < points.length; index += 1) {
      const previous = points[index - 1];
      const current = points[index];
      const middleX = (previous.x + current.x) / 2;
      const middleY = (previous.y + current.y) / 2;
      pathData += " Q" + previous.x.toFixed(1) + " " + previous.y.toFixed(1) + " " + middleX.toFixed(1) + " " + middleY.toFixed(1);
    }
    const last = points[points.length - 1];
    pathData += " T" + last.x.toFixed(1) + " " + last.y.toFixed(1);
    waterLayer.append(svgElement("path", {
      d: pathData,
      class: "map-river-under " + (river.kind === "major" ? "major" : "tributary")
    }));
    waterLayer.append(svgElement("path", {
      d: pathData,
      class: "map-river " + (river.kind === "major" ? "major" : "tributary"),
      "data-river-id": river.id
    }));
    if (mapMode === "overview" || river.kind === "tributary") {
      const labelPoint = points[Math.floor(points.length * 0.58)];
      const label = svgElement("text", {
        x: labelPoint.x + 7,
        y: labelPoint.y - 7,
        class: "map-river-label"
      });
      label.textContent = river.name + "・推定河道";
      waterLayer.append(label);
    }
  });
  svg.append(waterLayer);
  WORLD_GEOGRAPHY_190.edges.forEach((edge) => {
    const a = positions.get(edge.from);
    const b = positions.get(edge.to);
    if (!a || !b) return;
    svg.append(svgElement("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "map-road-under" }));
    svg.append(svgElement("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "map-road" }));
  });
  const armyRouteLayer = svgElement("g", { class: "army-route-layer", "aria-hidden": "true" });
  (state.armies ?? []).forEach((army) => {
    if (!["marching", "out_of_supply"].includes(army.status) || !Array.isArray(army.routeNodeIds) || army.routeNodeIds.length < 2) return;
    const routePoints = army.routeNodeIds.map((nodeId) => positions.get(nodeId));
    if (routePoints.some((point) => !point)) return;
    const pathData = routePoints.map((point, index) =>
      (index === 0 ? "M" : "L") + point.x.toFixed(1) + " " + point.y.toFixed(1)
    ).join(" ");
    armyRouteLayer.append(svgElement("path", {
      d: pathData,
      class: "army-route " + (army.factionId === state.playerFactionId ? "player" : "enemy") +
        (army.id === selectedArmyId ? " selected" : "")
    }));
  });
  svg.append(armyRouteLayer);
  // Draw non-city landmarks first so nearby city hit targets remain on top and clickable.
  [...WORLD_GEOGRAPHY_190.nodes]
    .sort((a, b) => Number(a.type === "city") - Number(b.type === "city"))
    .forEach((node) => {
    const p = positions.get(node.id);
    const city = node.cityId ? state.cities.find((item) => item.id === node.cityId) : null;
    const isPlayerCity = Boolean(city && city.ownerFactionId === state.playerFactionId);
    const isEnemyCity = Boolean(city && city.ownerFactionId && city.ownerFactionId !== state.playerFactionId);
    const activeSieges = city ? (state.pendingSieges ?? []).filter((siege) => siege.cityId === city.id && siege.status === "active") : [];
    const typeClass = node.type === "city" ? (isPlayerCity ? "city-player" : isEnemyCity ? "city-enemy" : "city-neutral") : node.type === "pass" ? "pass" : "crossing";
    const group = svgElement("g", {
      transform: "translate(" + p.x + " " + p.y + ")",
      class: "map-node " + typeClass + (selectedNodeId === node.id ? " selected" : "") + (activeSieges.length ? " siege-underway" : ""),
      tabindex: "0", role: "button", "aria-label": node.name + (activeSieges.length ? "，遭受圍城" : ""),
      ...(activeSieges.length ? { "data-siege-count": activeSieges.length } : {})
    });
    group.append(svgElement("circle", { r: node.type === "city" ? 22 : 17, class: "node-ring" }));
    if (node.type === "city") {
      const bannerColor = factionColor(city?.ownerFactionId);
      group.append(svgElement("circle", { r: 15, class: "city-medallion" }));
      group.append(svgElement("path", { d: "M-12 7 V-5 H-8 V-9 H-3 V-5 H2 V-9 H7 V-5 H12 V7 Z", class: "city-wall" }));
      group.append(svgElement("path", { d: "M-3 7 V1 Q0 -4 3 1 V7 Z", class: "city-gate" }));
      group.append(svgElement("path", { d: "M11 -14 V-29", class: "city-banner-pole" }));
      group.append(svgElement("path", { d: "M12 -28 L27 -25 L22 -19 L12 -20 Z", fill: bannerColor, class: "city-banner" }));
      if (activeSieges.length) {
        group.append(svgElement("circle", { cx: "-17", cy: "17", r: "8", class: "city-siege-badge" }));
        const siegeLabel = svgElement("text", { x: "-17", y: "21", class: "city-siege-label" });
        siegeLabel.textContent = "圍";
        group.append(siegeLabel);
      }
    } else if (node.type === "pass") {
      group.append(svgElement("circle", { r: 11, class: "pass-medallion" }));
      group.append(svgElement("path", { d: "M-9 7 L-5 -5 L0 1 L5 -9 L10 7 Z M-3 7 V3 Q0 -1 3 3 V7", class: "pass-symbol" }));
    } else {
      group.append(svgElement("circle", { r: 10, class: "crossing-medallion" }));
      group.append(svgElement("path", { d: "M-9 -2 Q-5 -6 0 -2 T9 -2 M-9 4 Q-5 0 0 4 T9 4", class: "crossing-symbol" }));
    }
    const labelOffset = node.id === "node_zhongmu" ? { x: -62, y: -12 } : node.id === "crossing_guandu" ? { x: 18, y: 24 } : { x: 18, y: -9 };
    const label = svgElement("text", { ...labelOffset, class: "node-label" });
    label.textContent = node.name;
    group.append(label);
    const kind = svgElement("text", { x: labelOffset.x, y: labelOffset.y + 18, class: "node-kind" });
    kind.textContent = node.type === "city" ? "城池" : node.type === "pass" ? "關隘" : "渡口";
    group.append(kind);
    if (city) {
      const troops = Object.values(city.garrison || {}).reduce((sum, count) => sum + count, 0);
      if (troops > 0) {
        group.append(svgElement("rect", { x: -17, y: 16, width: 34, height: 13, rx: 6, class: "troop-badge" }));
        const troopText = svgElement("text", { x: 0, y: 25, class: "troop-badge-text" });
        troopText.textContent = troops >= 10000 ? (troops / 10000).toFixed(1) + "萬" : String(troops);
        group.append(troopText);
      }
    }
    group.addEventListener("click", (event) => { event.stopPropagation(); selectNode(node.id); });
    group.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectNode(node.id); }
    });
    svg.append(group);
  });
  (state.armies ?? []).forEach((army, index) => {
    const p = positions.get(army.currentNodeId);
    if (!p) return;
    const group = svgElement("g", {
      transform: "translate(" + (p.x + 17 + (index % 3) * 10) + " " + (p.y + 19 + Math.floor(index / 3) * 9) + ")",
      class: "army-map-marker" + (army.id === selectedArmyId ? " selected" : ""),
      "aria-label": generalName(army.commanderGeneralId) + "之軍，" + number(Object.values(army.troops ?? {}).reduce((sum, count) => sum + count, 0)) + "人",
      tabindex: "0",
      role: "button"
    });
    group.append(svgElement("path", { d: "M0 11 V-13", class: "army-banner-pole" }));
    group.append(svgElement("path", { d: "M1 -12 L18 -9 L13 -2 L1 -4 Z", class: army.factionId === state.playerFactionId ? "army-marker-player" : "army-marker-enemy" }));
    group.append(svgElement("circle", { cx: "0", cy: "12", r: "3", class: "army-marker-base" }));
    const label = svgElement("text", { x: 20, y: 0 });
    label.textContent = number(Object.values(army.troops ?? {}).reduce((sum, count) => sum + count, 0)) + "軍";
    group.append(label);
    const openArmy = (event) => {
      event.stopPropagation();
      cityCardOpen = false;
      selectedBattleId = null;
      selectedArmyId = army.id;
      currentView = "軍事";
      render();
      setMessage("已選擇軍隊：" + generalName(army.commanderGeneralId) + "。可查看軍情與行軍路線。");
    };
    group.addEventListener("click", openArmy);
    group.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openArmy(event);
      }
    });
    svg.append(group);
  });
  (state.pendingBattles ?? []).forEach((battle, index) => {
    const node = NODE_BY_ID.get(battle.locationNodeId);
    const p = node ? positions.get(node.id) : null;
    if (!p) return;
    const marker = svgElement("g", {
      transform: "translate(" + (p.x - 18 - (index % 2) * 12) + " " + (p.y - 27 - Math.floor(index / 2) * 11) + ")",
      class: "battle-map-marker" + (selectedBattleId === battle.id ? " selected" : ""),
      tabindex: "0", role: "button",
      "aria-label": "待處理會戰：" + node.name + "，" +
        (battle.factionArmyIds ? battle.factionArmyIds.reduce((sum, side) => sum + side.armyIds.length, 0) :
         (battle.attackerArmyIds ?? [battle.attackerArmyId]).length +
         (battle.defenderArmyIds ?? [battle.defenderArmyId]).length) + "支軍隊"
    });
    marker.append(svgElement("circle", { cx: 0, cy: 0, r: 15, class: "battle-marker-ring" }));
    const glyph = svgElement("text", { x: 0, y: 5, class: "battle-marker-glyph", "text-anchor": "middle" });
    glyph.textContent = "戰";
    marker.append(glyph);
    const label = svgElement("text", { x: 18, y: 4, class: "battle-marker-label" });
    label.textContent = (battle.battleType === "pass" ? "關隘會戰" :
      battle.battleType === "river_crossing" ? "渡口會戰" : "野戰") + "・待結算";
    marker.append(label);
    const openBattle = (event) => {
      event.stopPropagation();
      cityCardOpen = false;
      selectedArmyId = null;
      selectedBattleId = battle.id;
      currentView = "軍事";
      render();
      setMessage("已選擇" + node.name + "的待處理會戰，可檢視雙方軍隊後結算。");
    };
    marker.addEventListener("click", openBattle);
    marker.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openBattle(event); }
    });
    svg.append(marker);
  });
  if (mapMode === "overview") {
    SCENARIO_190_DEPLOYMENT_LOCATIONS.filter((location) => location.coordinates && !WORLD_GEOGRAPHY_190.nodes.some((node) => node.cityId && node.coordinates.lat === location.coordinates.lat && node.coordinates.lon === location.coordinates.lon)).forEach((location) => {
      const p = position({ coordinates: location.coordinates });
      const group = svgElement("g", {
        transform: "translate(" + p.x + " " + p.y + ")",
        class: "map-node deployment-node " + (selectedNodeId === location.id ? "selected" : ""),
        tabindex: "0", role: "button", "aria-label": location.name
      });
      group.append(svgElement("circle", { r: 14, class: "node-ring" }));
      group.append(svgElement("path", { d: "M0 -9 L9 0 L0 9 L-9 0 Z", class: "deployment-dot" }));
      const label = svgElement("text", { x: 14, y: -8 });
      label.textContent = location.name;
      group.append(label);
      const kind = svgElement("text", { x: 14, y: 10, class: "node-kind" });
      kind.textContent = location.id === "loc_nanpi" ? "行政根據地" : location.id === "loc_suanzao" ? "聯軍會師區・低可信度" : location.id === "loc_luyang" ? "魯陽縣域・低可信度" : location.id === "loc_yingchuan_yangzhai" ? "東漢郡治參照・非軍營" : location.id === "loc_nanyang_wan" ? "漢代郡治遺址參照" : "歷史駐地";
      group.append(kind);
      group.addEventListener("click", () => selectNode(location.id));
      group.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectNode(location.id); }
      });
      svg.append(group);
    });
  }
  const viewWidth = 1000 / mapZoom;
  const viewHeight = 500 / mapZoom;
  svg.setAttribute("viewBox", ((1000 - viewWidth) / 2) + " " + ((500 - viewHeight) / 2) + " " + viewWidth + " " + viewHeight);
  svg.querySelectorAll(".map-node").forEach((group) => {
    const label = group.querySelector(".node-label");
    if (label) label.style.opacity = mapZoom >= 1.25 || mapMode === "local" ? "1" : "0";
    const kind = group.querySelector(".node-kind");
    if (kind) kind.style.display = mapZoom >= 1.8 ? "block" : "none";
  });
  $("map-zoom-in").disabled = mapZoom >= 2.6;
  $("map-zoom-out").disabled = mapZoom <= 1;
}
function dismissCityCard() {
  cityCardOpen = false;
  selectedNodeId = "";
  selectedArmyId = null;
  selectedBattleId = null;
  currentView = "天下";
  overviewOpen = false;
  const card = $("city-float-card");
  if (card) card.hidden = true;
  render();
  // Reassert the dismissed state after all render branches complete.
  if (card) card.hidden = true;
}
function selectNode(nodeId) {
  cityCardOpen = Boolean(cityForNode(nodeId));
  selectedArmyId = null;
  selectedBattleId = null;
  selectedNodeId = nodeId;
  currentView = "天下";
  overviewOpen = false;
  render();
  const node = NODE_BY_ID.get(nodeId);
  const deployment = DEPLOYMENT_LOCATION_BY_ID.get(nodeId);
  const mapStatus = $("map-status");
  if (mapStatus) mapStatus.textContent = "目前選擇：" + (node?.name || deployment?.name || nodeId);
  setMessage("已選擇：" + (node?.name || deployment?.name || nodeId));
}
function renderHeader() {
  $("turn-label").textContent = state.turn.year + "年　" + (SEASON_NAMES[state.turn.season] || state.turn.season);
  $("scenario-name").textContent = state.scenarioName || SCENARIO_190_METADATA.name;
  const faction = state.factions.find((item) => item.id === state.playerFactionId);
  $("current-faction-name") && ($("current-faction-name").textContent = faction ? faction.name : "未選擇勢力");
  $("current-ruler-name") && ($("current-ruler-name").textContent = faction ? faction.rulerName : "未選擇君主");
}
function stat(label, value, suffix) {
  return '<div class="stat"><span>' + label + '</span><strong>' + number(value) + (suffix || "") + '</strong></div>';
}
function renderCityPanel(city, node) {
  const controlled = city.ownerFactionId === state.playerFactionId;
  const ownerFaction = state.factions.find((item) => item.id === city.ownerFactionId);
  const ownerLabel = ownerFaction
    ? (controlled ? "我方勢力・" : "敵對勢力・") + ownerFaction.name
    : "中立城池・190年實際控制歸屬待考";
  const garrison = Object.values(city.garrison || {}).reduce((sum, count) => sum + count, 0);
  const cityStats =
    '<div class="city-title">' + city.name + '</div>' +
    '<div class="city-subtitle">' + (node.historicalNotes || "中原地區城池") + '</div>' +
    '<div class="owner-line">' + htmlEscape(ownerLabel) + '</div>' +
    '<div class="section-title">城池概況</div><div class="stat-grid">' +
    stat("人口", city.population) + stat("民心", city.publicOrder, " / 100") +
    stat("金錢", city.gold) + stat("糧食", city.food) +
    stat("農業", city.agriculture) + stat("商業", city.commerce) +
    stat("駐軍", garrison, "人") + stat("步兵", city.garrison && city.garrison.infantry, "人") + stat("城防", city.fortification, " / 100") + '</div>';
  const governor = (state.generals ?? []).find((general) => general.id === city.governorGeneralId);
  const stationedOfficerCount = (city.generalIds ?? []).length;
  const governancePreview = calculateCityEconomy(city, ECONOMY_RULES_V1, state.generals ?? []);
  const governance = governancePreview.ok ? governancePreview.governance : null;
  const governanceRate = governance ? Math.round(governance.incomeModifier * 100) : 100;
  const governanceOrder = governance?.publicOrderDelta ?? 0;
  const signed = (value) => (value > 0 ? "+" : "") + number(value);
  const forecastWarnings = governancePreview.ok ? [
    ...(governancePreview.shortage.gold > 0 ? ["本季金錢將短缺 " + number(governancePreview.shortage.gold)] : []),
    ...(governancePreview.shortage.food > 0 ? ["本季糧食將短缺 " + number(governancePreview.shortage.food)] : []),
    ...(governancePreview.effects.populationLoss > 0 ? ["糧食不足，預計人口減少 " + number(governancePreview.effects.populationLoss)] : []),
    ...(governancePreview.effects.foodShortagePublicOrderLoss > 0 ? ["糧食不足，民心額外下降 " + number(governancePreview.effects.foodShortagePublicOrderLoss)] : []),
    ...(governancePreview.projected.publicOrder < 40 ? ["民心偏低，城市穩定性有風險"] : [])
  ] : ["目前資料不足，無法預測本季收支。"];
  const forecastCard = governancePreview.ok
    ? '<div class="section-title">本季收支預測</div><div class="city-forecast">' +
      '<div class="forecast-topline"><span>金錢預估</span><strong class="' + (governancePreview.delta.gold < 0 ? "negative" : "positive") + '">' + signed(governancePreview.delta.gold) + '</strong><small>結算後 ' + number(governancePreview.projected.gold) + '</small></div>' +
      '<div class="forecast-topline"><span>糧食預估</span><strong class="' + (governancePreview.delta.food < 0 ? "negative" : "positive") + '">' + signed(governancePreview.delta.food) + '</strong><small>結算後 ' + number(governancePreview.projected.food) + '</small></div>' +
      '<div class="forecast-topline"><span>人口變化</span><strong class="' + (governancePreview.effects.populationDelta < 0 ? "negative" : "positive") + '">' + signed(governancePreview.effects.populationDelta) + '</strong><small>結算後 ' + number(governancePreview.projected.population) + '</small></div>' +
      '<div class="forecast-topline"><span>民心變化</span><strong class="' + (governancePreview.effects.publicOrderDelta < 0 ? "negative" : "positive") + '">' + signed(governancePreview.effects.publicOrderDelta) + '</strong><small>結算後 ' + number(governancePreview.projected.publicOrder) + ' / 100</small></div>' +
      '<div class="forecast-breakdown"><span>稅收 ' + number(governancePreview.breakdown.taxIncome) + '</span><span>商業 ' + number(governancePreview.breakdown.commerceIncome) + '</span><span>駐軍維持 ' + number(governancePreview.breakdown.garrisonGoldUpkeep) + '</span><span>城池維持 ' + number(governancePreview.breakdown.cityGoldMaintenance) + '</span><span>農業產糧 ' + number(governancePreview.breakdown.agricultureFoodProduction) + '</span><span>人口與駐軍耗糧 ' + number(governancePreview.breakdown.foodConsumption) + '</span></div>' +
      (forecastWarnings.length ? '<div class="forecast-warnings">' + forecastWarnings.map((warning) => '<div>' + htmlEscape(warning) + '</div>').join("") + '</div>' : '') +
      '</div>'
    : '<div class="notice">目前資料不足，無法預測本季收支。</div>';
  const governanceCard = '<div class="governance-card"><div><small>城池治理</small><strong>' +
    htmlEscape(governor ? generalName(governor.id) : "尚未任命太守") + '</strong><span>' +
    (governor ? "政治 " + number(governance?.governorPolitics) + "｜收入效率 " + governanceRate + "%" :
      "無太守：收入效率 90%，建設成本 +10%，每季民心 -1") + '｜建設成本 ' +
    Math.round((governor ? Math.max(0.85, Math.min(1.15, 1 - ((governance?.governorPolitics ?? 50) - 50) * 0.002)) : 1.1) * 100) +
    '%｜在城武將 ' + number(stationedOfficerCount) + ' 名' +
    (governanceOrder > 0 ? '｜預計民心 +' + number(governanceOrder) :
      governanceOrder < 0 && governor ? '｜預計民心 ' + number(governanceOrder) : '') +
    (governance?.supportOfficerCount ? '｜治理支援 ' + number(governance.supportOfficerCount) + ' 人' : '') +
    '</span></div>' +
    '<button id="open-personnel" ' + (controlled ? "" : "disabled") + '>人事任命</button></div>';
  if (currentView === "內政") {
    $("detail-content").innerHTML = cityStats + governanceCard + forecastCard +
      '<div class="section-title">內政指令</div>' +
      '<div class="notice">農業影響糧食產出，商業與人口影響金錢收入。建設成本會先扣除，成長效果在本季結算後持續生效。可指定在城武將主持專案：農業看政治、商業與民心看魅力、城防看智力；能力50為基準，成果倍率介於75%至125%。同一名武將每季只能主持一項建設。</div>' +
      '<div class="field-row"><label for="development-officer">主持內政專案</label><select id="development-officer"><option value="">不指定武將</option>' +
      (state.generals ?? []).filter((general) => (city.generalIds ?? []).includes(general.id) &&
        general.factionId === city.ownerFactionId && general.location?.type === "city" &&
        general.location.id === city.id && ["available", "assigned"].includes(general.status) &&
        !(state.turn.pendingOrders ?? []).some((order) => order.generalId === general.id &&
          ["DEVELOP_AGRICULTURE", "DEVELOP_COMMERCE", "RESTORE_PUBLIC_ORDER", "UPGRADE_FORTIFICATION"].includes(order.type))
      ).map((general) => '<option value="' + htmlEscape(general.id) + '">' + htmlEscape(generalName(general.id)) +
        '｜政' + number(general.stats?.politics) + ' 魅' + number(general.stats?.charisma) +
        ' 智' + number(general.stats?.intelligence) + '</option>').join("") +
      '</select></div>' +
      '<div class="section-title">城市建設</div>' +
      '<div class="action-row"><button data-development="DEVELOP_AGRICULTURE" ' + (controlled ? "" : "disabled") + '>開發農業</button><button data-development="DEVELOP_COMMERCE" ' + (controlled ? "" : "disabled") + '>發展商業</button></div>' +
      '<div class="action-row"><button data-development="RESTORE_PUBLIC_ORDER" ' + (controlled ? "" : "disabled") + '>恢復民心</button><button data-development="UPGRADE_FORTIFICATION" ' + (controlled ? "" : "disabled") + '>修築城防</button></div>' +
      '<div class="section-title">軍事徵募</div>' +
      '<div class="field-row"><label for="recruit-count">徵募步兵數量</label><input id="recruit-count" type="number" min="100" max="2000" step="100" value="500"></div>' +
      '<div class="action-row"><button id="recruit-button" ' + (controlled ? "" : "disabled") + '>下達徵兵命令</button><button id="show-orders">查看待執行命令</button></div><div id="order-list"></div>';
    document.querySelectorAll("[data-development]").forEach((button) => {
      button.addEventListener("click", () => queueDevelopment(city.id, button.dataset.development));
    });
    $("recruit-button").addEventListener("click", () => queueRecruitment(city.id));
    $("show-orders").addEventListener("click", showOrders);
    $("open-personnel")?.addEventListener("click", () => {
      currentView = "人事";
      render();
      setMessage("已開啟 " + city.name + " 人事任命，可從在城武將中選任太守或調入友方城市武將。");
    });
    return;
  }
  if (currentView === "人事") {
    renderPersonnelView(
      $("detail-content"),
      san11Generals,
      selectedGeneralId,
      city,
      (id) => { selectedGeneralId = id; render(); },
      state,
      queueGovernorAppointment,
      queueGeneralTransfer
    );
    return;
  }
  if (currentView === "軍事") {
    const armies = (state.armies ?? []).filter((army) => army.currentNodeId === node.id || army.originCityId === city.id);
    const armyRows = armies.map((army) => {
      const troops = Object.entries(army.troops ?? {}).map(([type, count]) => type + " " + number(count)).join("／");
      const troopCount = Object.values(army.troops ?? {}).reduce((sum, count) => sum + count, 0);
      const dailyFood = Math.ceil(troopCount / 1000 * MOVEMENT_RULES_V1.foodPer1000TroopsPerDay);
      const capacity = dailyFood * MOVEMENT_RULES_V1.daysPerTurn;
      const canSupply = controlled && army.factionId === state.playerFactionId &&
        army.currentNodeId === node.id && ["stationed", "arrived", "out_of_supply"].includes(army.status);
      const supplyAmount = Math.min(city.food, Math.max(0, capacity - army.food));
      const supplyControl = canSupply && supplyAmount > 0
        ? '<div class="army-supply-row"><label>補給糧食（最多 ' + number(supplyAmount) + '）<input type="number" min="1" max="' + supplyAmount +
          '" step="10" value="' + Math.min(300, supplyAmount) + '" data-army-supply-amount="' + htmlEscape(army.id) + '"></label>' +
          '<button data-queue-supply="' + htmlEscape(army.id) + '">補給軍糧</button></div>'
        : "";
      return '<div class="army-card"><strong>' + htmlEscape(generalName(army.commanderGeneralId)) + '之軍</strong><small>' +
        htmlEscape(army.status === "out_of_supply" ? "斷糧停滯" : army.status === "arrived" ? "已抵達" : army.status === "marching" ? "行軍中" : "駐紮") + '｜士氣 ' + number(army.morale) + '</small><p>' + htmlEscape(troops) +
        '</p><small>軍糧 ' + number(army.food) + ' / ' + number(capacity) + '（約 ' + number(dailyFood ? Math.floor(army.food / dailyFood) : 0) +
        ' 日）｜位置 ' + htmlEscape(NODE_BY_ID.get(army.currentNodeId)?.name || army.currentNodeId) + '</small>' + supplyControl + '</div>';
    }).join("") || '<div class="notice">目前本城尚無出征軍隊。</div>';
    const sieges = (state.pendingSieges ?? []).filter((siege) => siege.cityId === city.id);
    const siegeRows = sieges.map((siege) => {
      const besieger = (state.armies ?? []).find((army) => army.id === siege.attackerArmyId);
      const canCommand = siege.attackerFactionId === state.playerFactionId;
      return '<div class="battle-card siege-card"><strong>圍城進行中｜' + (canCommand ? "我方攻城" : "敵軍圍城") + '</strong>' +
        '<p>' + htmlEscape(generalName(besieger?.commanderGeneralId)) + '之軍｜圍城進度 ' + number(siege.progress) + ' / 100</p>' +
        '<small>已攻城 ' + number(siege.assaultCount) + ' 次；城防 ' + number(city.fortification) + '；守軍 ' + number(Object.values(city.garrison ?? {}).reduce((sum, count) => sum + count, 0)) + ' 人</small>' +
        (canCommand ? '<div class="action-row"><button data-siege-action="assault" data-siege-id="' + htmlEscape(siege.id) + '">發動攻城</button><button data-siege-action="continue" data-siege-id="' + htmlEscape(siege.id) + '">持續圍困</button><button data-siege-action="withdraw" data-siege-id="' + htmlEscape(siege.id) + '">撤軍</button></div>' : '') + '</div>';
    }).join("");
    const battles = (state.pendingBattles ?? []).filter((battle) => battle.locationNodeId === node.id);
    const battleRows = battles.map((battle) => {
      const attackerIds = battle.attackerArmyIds ?? [battle.attackerArmyId];
      const defenderIds = battle.defenderArmyIds ?? [battle.defenderArmyId];
      const names = (ids) => ids.map((id) => {
        const army = (state.armies ?? []).find((item) => item.id === id);
        return generalName(army?.commanderGeneralId);
      }).join("、");
      return '<div class="battle-card"><strong>待處理' +
        (attackerIds.length + defenderIds.length > 2 ? '多軍會戰' : '遭遇戰') + '</strong><p>' +
        htmlEscape(names(attackerIds)) + ' 對 ' + htmlEscape(names(defenderIds)) +
        '</p><small>' + (battle.battleType === "pass" ? "關隘遭遇" :
          battle.battleType === "river_crossing" ? "渡口遭遇" : "野戰遭遇") +
        '｜' + (attackerIds.length + defenderIds.length) + ' 支軍隊</small>' +
        '<button data-open-battle="' + htmlEscape(battle.id) + '">檢視戰場與結算</button></div>';
    }).join("");
    const availableGenerals = (state.generals ?? []).filter((general) =>
      controlled && general.factionId === state.playerFactionId && general.location?.type === "city" &&
      general.location.id === city.id && general.status === "available"
    );
    const generalOptions = availableGenerals.map((general) =>
      '<option value="' + htmlEscape(general.id) + '">' + htmlEscape(generalName(general.id)) +
      '（統率 ' + number(general.stats?.leadership) + '）</option>'
    ).join("");
    const createForm = controlled && availableGenerals.length
      ? '<div class="section-title">編成出征軍</div><div class="notice">主將與最多兩名副將。兵力與軍糧會從本城扣除，確認季度命令後才正式編成。</div>' +
        '<label class="army-form-label">主將<select id="army-commander">' + generalOptions + '</select></label>' +
        '<label class="army-form-label">副將一<select id="army-deputy-1"><option value="">不配置</option>' + generalOptions + '</select></label>' +
        '<label class="army-form-label">副將二<select id="army-deputy-2"><option value="">不配置</option>' + generalOptions + '</select></label>' +
        '<div class="army-form-grid"><label class="army-form-label">步兵<input id="army-infantry" type="number" min="0" step="100" value="1000"></label>' +
        '<label class="army-form-label">騎兵<input id="army-cavalry" type="number" min="0" step="100" value="0"></label>' +
        '<label class="army-form-label">裝載糧食<input id="army-food" type="number" min="0" step="100" value="900"></label></div>' +
        '<button id="create-army-button" class="army-command-button">編成軍隊</button>'
      : controlled ? '<div class="notice">本城沒有可直接出征的武將。請先在人事頁解除職務或調入武將。</div>' : "";
    const playerArmies = (state.armies ?? []).filter((army) =>
      controlled && army.factionId === state.playerFactionId && army.currentNodeId === node.id &&
      army.status !== "leaderless"
    );
    const moveOptions = WORLD_GEOGRAPHY_190.nodes.filter((target) => target.id !== node.id).map((target) =>
      '<option value="' + htmlEscape(target.id) + '">' + htmlEscape(target.name) + '</option>'
    ).join("");
    const movementForm = playerArmies.map((army) =>
      '<div class="army-move-row"><strong>' + htmlEscape(generalName(army.commanderGeneralId)) + '之軍</strong>' +
      '<select data-army-destination="' + htmlEscape(army.id) + '">' + moveOptions + '</select>' +
      '<button data-queue-move="' + htmlEscape(army.id) + '">下達行軍</button></div>'
    ).join("");
    $("detail-content").innerHTML = cityStats +
      '<div class="section-title">城池駐軍</div>' +
      '<div class="order-item"><span>步兵</span><strong>' + number(city.garrison && city.garrison.infantry) + '</strong></div>' +
      '<div class="order-item"><span>騎兵</span><strong>' + number(city.garrison && city.garrison.cavalry) + '</strong></div>' +
      createForm + (movementForm ? '<div class="section-title">行軍命令</div>' + movementForm : '') +
      '<div class="section-title">戰略軍隊</div>' + armyRows +
      '<div class="section-title">攻城與圍困</div>' + (siegeRows || '<div class="notice">本城目前沒有圍城。</div>') +
      '<div class="section-title">戰場接觸</div>' + (battleRows || '<div class="notice">本節點目前沒有待處理的敵軍遭遇。</div>');
    $("create-army-button")?.addEventListener("click", () => queueArmyCreation(city.id));
    document.querySelectorAll("[data-queue-move]").forEach((button) => {
      button.addEventListener("click", () => {
        const select = document.querySelector('[data-army-destination="' + button.dataset.queueMove + '"]');
        if (select) queueArmyMovement(button.dataset.queueMove, select.value);
      });
    });
    document.querySelectorAll("[data-queue-supply]").forEach((button) => {
      button.addEventListener("click", () => queueArmySupply(button.dataset.queueSupply, city.id));
    });
    document.querySelectorAll("[data-open-battle]").forEach((button) => {
      button.addEventListener("click", () => openBattlePanel(button.dataset.openBattle));
    });
    document.querySelectorAll("[data-siege-action]").forEach((button) => {
      button.addEventListener("click", () => resolveSiege(button.dataset.siegeId, button.dataset.siegeAction));
    });
    return;
  }
  if (currentView === "情報") {
    const cityHistory = SCENARIO_190_HISTORY.cityNotes[city.id];
    const cityFaction = state.factions.find((faction) => faction.id === city.ownerFactionId);
    const cityGovernor = state.generals.find((general) => general.id === city.governorGeneralId);
    const cityRoster = (state.generals ?? []).filter((general) =>
      general.factionId === city.ownerFactionId &&
      general.location?.type === "city" && general.location.id === city.id &&
      (general.status === "available" || general.status === "assigned")
    );
    const cityArmies = (state.armies ?? []).filter((army) =>
      army.currentNodeId === node.id || (Array.isArray(army.routeNodeIds) && army.routeNodeIds.includes(node.id))
    );
    const citySieges = (state.pendingSieges ?? []).filter((siege) =>
      siege.cityId === city.id && siege.status === "active"
    );
    const cityBattles = (state.pendingBattles ?? []).filter((battle) =>
      battle.nodeId === node.id || battle.locationNodeId === node.id || battle.encounterNodeId === node.id
    );
    const cityRosterRows = cityRoster
      .slice()
      .sort((a, b) => Number(b.id === city.governorGeneralId) - Number(a.id === city.governorGeneralId) ||
        String(a.name || a.id).localeCompare(String(b.name || b.id), "zh-Hant"))
      .map((general) => {
        const isGovernor = general.id === city.governorGeneralId;
        const officeLabel = isGovernor ? "太守" : general.officeTitle || general.officeName || general.officeId || "在城武將";
        return '<div class="history-leader city-officer-row"><strong>' + htmlEscape(general.name || general.id) +
          (isGovernor ? ' <span class="city-governor-tag">太守</span>' : '') + '</strong><span>' +
          htmlEscape(officeLabel) + '｜' + htmlEscape(general.status === "assigned" ? "任職" : "待命") +
          '</span><small>統 ' + number(general.stats?.leadership) + '｜武 ' + number(general.stats?.war) +
          '｜智 ' + number(general.stats?.intelligence) + '｜政 ' + number(general.stats?.politics) +
          '｜魅 ' + number(general.stats?.charisma) + '</small></div>';
      }).join("");
    const garrisonTotal = Object.values(city.garrison ?? {}).reduce((sum, count) => sum + Number(count || 0), 0);
    const intelligenceRows = [
      '<div class="order-item"><span>目前控制勢力</span><strong>' + htmlEscape(cityFaction?.name || "中立／未確認") + '</strong></div>',
      '<div class="order-item"><span>太守</span><strong>' + htmlEscape(cityGovernor?.name || "尚未任命") + '</strong></div>',
      '<div class="order-item"><span>在城可用武將</span><strong>' + number(cityRoster.length) + '</strong></div>',
      '<div class="order-item"><span>城池駐軍</span><strong>' + number(garrisonTotal) + '</strong></div>',
      '<div class="order-item"><span>涉及本城的軍隊</span><strong>' + number(cityArmies.length) + '</strong></div>',
      '<div class="order-item"><span>進行中的圍城</span><strong>' + number(citySieges.length) + '</strong></div>',
      '<div class="order-item"><span>待處理戰鬥</span><strong>' + number(cityBattles.length) + '</strong></div>'
    ].join("");
    const armyIntelligence = cityArmies.map((army) => {
      const commander = state.generals.find((general) => general.id === army.commanderGeneralId);
      const faction = state.factions.find((item) => item.id === army.factionId);
      const locationLabel = army.currentNodeId === node.id ? "目前位於此地" : "行軍路線經過此地";
      return '<div class="history-leader"><strong>' + htmlEscape(commander?.name || "無主將") + '之軍</strong><span>' +
        htmlEscape(faction?.name || army.factionId || "未知勢力") + '｜' + htmlEscape(locationLabel) + '</span><small>兵力：' +
        number(Object.values(army.troops ?? {}).reduce((sum, count) => sum + Number(count || 0), 0)) +
        '｜士氣：' + number(army.morale ?? 0) + '｜狀態：' + htmlEscape(army.status || "未知") + '</small></div>';
    }).join("");
    const siegeIntelligence = citySieges.map((siege) => {
      const attacker = state.factions.find((faction) => faction.id === siege.attackerFactionId);
      return '<div class="notice"><strong>' + htmlEscape(attacker?.name || "未知攻方") +
        '正在圍困本城</strong><p>圍城進度：' + number(siege.progress ?? 0) + '%</p></div>';
    }).join("");
    const events = SCENARIO_190_HISTORY.events.map((event) =>
      '<article class="history-event"><small>' + htmlEscape(event.date) + '</small><strong>' +
      htmlEscape(event.title) + '</strong><p>' + htmlEscape(event.summary) + '</p></article>'
    ).join("");
    const deploymentLocationById = new Map(SCENARIO_190_DEPLOYMENT_LOCATIONS.map((location) => [location.id, location]));
    const leaders = SCENARIO_190_COALITION_DEPLOYMENTS.map((leader) => {
      const base = leader.administrativeBaseLocationId ? deploymentLocationById.get(leader.administrativeBaseLocationId) : null;
      const deployment = leader.deploymentLocationId ? deploymentLocationById.get(leader.deploymentLocationId) : null;
      const roleLabel = leader.role === "deployment_unconfirmed" ? "駐地未能確認" :
        leader.role === "administrative_base" ? "行政駐地" : "軍事駐地";
      const placeLabel = deployment ? deployment.name : "史料未明載";
      const baseLabel = base ? "行政根據地：" + base.name : "";
      const coordinateLabel = deployment && deployment.coordinates
        ? "地理參照座標：" + deployment.coordinates.lat.toFixed(4) + "，" + deployment.coordinates.lon.toFixed(4) + "（" + deployment.coordinateConfidence + "）"
        : deployment ? "地圖定位：" + deployment.coordinateConfidence + "，暫不繪製座標點" : "";
      return '<div class="history-leader"><strong>' + htmlEscape(leader.generalName) + '</strong><span>' +
        htmlEscape(leader.office || "聯軍將領") + '｜' + htmlEscape(roleLabel) + '</span><small>' +
        htmlEscape(leader.deploymentLabel) + '：' + htmlEscape(placeLabel) + '</small>' +
        (baseLabel ? '<small>' + htmlEscape(baseLabel) + '</small>' : '') +
        (coordinateLabel ? '<small>' + htmlEscape(coordinateLabel) + '</small>' : '') +
        (deployment ? '<small>' + htmlEscape(deployment.coordinateNote) + '</small>' : '') + '</div>';
    }).join("");
    const sources = SCENARIO_190_HISTORY.sources.map((source) =>
      '<div class="history-source"><a href="' + htmlEscape(source.url) +
      '" target="_blank" rel="noopener noreferrer">' + htmlEscape(source.title) + '</a></div>'
    ).join("");
    $("detail-content").innerHTML = cityStats +
      '<div class="section-title">即時軍情</div>' + intelligenceRows +
      '<div class="section-title">本城武將名冊</div>' +
      (cityRosterRows || '<div class="notice">目前沒有可用的在城武將。</div>') +
      (armyIntelligence || '<div class="notice">目前沒有軍隊經過或駐留此地。</div>') +
      (siegeIntelligence || '<div class="notice">目前沒有圍城威脅。</div>') +
      '<div class="section-title">本城史事</div><div class="notice"><strong>' +
      htmlEscape(cityHistory ? cityHistory.title : "史料待補") + '</strong><p>' +
      htmlEscape(cityHistory ? cityHistory.text : "目前沒有足夠資料確認此地在190年的政治與軍事歸屬。") +
      '</p></div><div class="section-title">初平元年大事紀</div>' + events +
      '<div class="section-title">關東討董聯軍・各部駐地</div><div class="notice">以下是史料記載的職銜與駐地，不等同於本地圖城池的勢力歸屬；地圖尚未涵蓋的地點只以文字標示。</div>' +
      leaders + '<div class="section-title">史料出處</div>' + sources + '<div class="section-title">地理考證</div><div class="notice">' +
      htmlEscape(node.coordinateBasis || "") + '</div><div class="order-item"><span>地理可信度</span><strong>' +
      htmlEscape(node.confidence) + '</strong></div><div class="order-item"><span>資料性質</span><strong>' +
      htmlEscape(node.evidenceType) + '</strong></div>';
    return;
  }
  const currentFaction = state.factions.find((faction) => faction.id === state.playerFactionId);
  $("detail-content").innerHTML = cityStats +
    '<div class="section-title">劇本設定</div><div class="notice">初平元年正月・反董卓聯軍。當前勢力：' +
    htmlEscape(currentFaction?.name || "未選擇") + '。本區目前開放董卓、張邈與韓馥三方；其他州郡勢力將隨天下地圖擴充。</div>' +
    '<div class="notice">人口、金錢、糧食、城防與駐軍是遊戲平衡值，不代表190年史實統計。</div>' +
    '<button id="reset-game">重新選擇君主／開始新局</button>';
  $("reset-game").addEventListener("click", () => {
    $("scenario-select-dialog").showModal();
    setMessage("選擇新君主將重新開始本局，尚未結算的命令不會保留。");
  });
}
function renderLandmark(node) {
  const related = WORLD_GEOGRAPHY_190.edges.filter((edge) => edge.from === node.id || edge.to === node.id);
  const armies = (state.armies ?? []).filter((army) => army.currentNodeId === node.id);
  const playerArmies = armies.filter((army) => army.factionId === state.playerFactionId && army.status !== "leaderless");
  const moveOptions = WORLD_GEOGRAPHY_190.nodes.filter((target) => target.id !== node.id).map((target) =>
    '<option value="' + htmlEscape(target.id) + '">' + htmlEscape(target.name) + '</option>'
  ).join("");
  const movementForm = playerArmies.map((army) =>
    '<div class="army-move-row"><strong>' + htmlEscape(generalName(army.commanderGeneralId)) + '之軍</strong>' +
    '<select data-army-destination="' + htmlEscape(army.id) + '">' + moveOptions + '</select>' +
    '<button data-queue-move="' + htmlEscape(army.id) + '">下達行軍</button></div>'
  ).join("");
  const battles = (state.pendingBattles ?? []).filter((battle) => battle.locationNodeId === node.id);
  const battleRows = battles.map((battle) => {
    const attacker = state.armies.find((army) => army.id === battle.attackerArmyId);
    const defender = state.armies.find((army) => army.id === battle.defenderArmyId);
    return '<div class="battle-card"><strong>遭遇戰待處理</strong><p>' +
      htmlEscape(generalName(attacker?.commanderGeneralId)) + ' 對 ' + htmlEscape(generalName(defender?.commanderGeneralId)) +
      '</p><small>雙方軍隊已在此處相遇</small><button data-resolve-battle="' + htmlEscape(battle.id) + '">進行戰鬥結算</button></div>';
  }).join("");
  const armyRows = armies.map((army) =>
    '<div class="army-card"><strong>' + htmlEscape(generalName(army.commanderGeneralId)) + '之軍</strong><small>' +
    htmlEscape(army.status) + '｜士氣 ' + number(army.morale) + '</small><p>' +
    htmlEscape(Object.entries(army.troops ?? {}).map(([type, count]) => type + " " + number(count)).join("／")) +
    '</p></div>'
  ).join("");
  $("detail-content").innerHTML =
    '<div class="city-title">' + node.name + '</div><div class="city-subtitle">' + (node.type === "pass" ? "戰略關隘" : "渡口／戰場走廊") + '</div>' +
    '<div class="notice">' + (node.historicalNotes || "") + '</div><div class="section-title">地理資料</div>' +
    '<div class="order-item"><span>可信度</span><strong>' + node.confidence + '</strong></div>' +
    '<div class="order-item"><span>緯度</span><strong>' + node.coordinates.lat.toFixed(4) + '</strong></div>' +
    '<div class="order-item"><span>經度</span><strong>' + node.coordinates.lon.toFixed(4) + '</strong></div>' +
    '<div class="section-title">相連道路</div>' +
    related.map((edge) => '<div class="order-item"><span>' + edge.routeKind + '</span><strong>' + edge.distanceKm + ' km</strong></div>').join("") +
    '<div class="section-title">駐留軍隊</div>' + (armyRows || '<div class="notice">目前沒有軍隊駐留。</div>') +
    (movementForm ? '<div class="section-title">軍隊行軍</div>' + movementForm : '') +
    '<div class="section-title">戰場接觸</div>' + (battleRows || '<div class="notice">目前沒有待處理的敵軍遭遇。</div>');
  document.querySelectorAll("[data-resolve-battle]").forEach((button) => {
    button.addEventListener("click", () => resolveBattle(button.dataset.resolveBattle));
  });
  document.querySelectorAll("[data-queue-move]").forEach((button) => {
    button.addEventListener("click", () => {
      const select = document.querySelector('[data-army-destination="' + button.dataset.queueMove + '"]');
      if (select) queueArmyMovement(button.dataset.queueMove, select.value);
    });
  });
}
function renderDeploymentLocation(location) {
  const leaders = SCENARIO_190_COALITION_DEPLOYMENTS.filter((leader) =>
    leader.deploymentLocationId === location.id || leader.administrativeBaseLocationId === location.id
  );
  const people = leaders.map((leader) =>
    '<div class="order-item"><span>' + htmlEscape(leader.generalName) + '</span><strong>' +
    htmlEscape(leader.office || "聯軍將領") + '</strong></div>'
  ).join("");
  const coordinates = location.coordinates
    ? '<div class="order-item"><span>緯度</span><strong>' + location.coordinates.lat.toFixed(4) +
      '</strong></div><div class="order-item"><span>經度</span><strong>' + location.coordinates.lon.toFixed(4) + '</strong></div>' +
      (location.coordinateDatum ? '<div class="order-item"><span>座標基準</span><strong>' + htmlEscape(location.coordinateDatum) + '</strong></div>' : '')
    : '<div class="notice warning">目前沒有足夠可靠的座標，暫不放置地圖標記。</div>';
  $("detail-content").innerHTML =
    '<div class="city-title">' + htmlEscape(location.name) + '</div>' +
    '<div class="city-subtitle">初平元年・歷史地理參照</div>' +
    '<div class="notice">' + htmlEscape(location.coordinateNote) + '</div>' +
    '<div class="section-title">地理資料</div>' +
    '<div class="order-item"><span>定位可信度</span><strong>' + htmlEscape(location.coordinateConfidence) + '</strong></div>' +
    coordinates +
    '<div class="section-title">相關諸侯</div>' + (people || '<div class="notice">目前沒有已確認的駐軍人物資料。</div>') +
    '<div class="notice">地圖上的菱形標記代表歷史地名的參照位置，不代表軍隊營帳的精確座標，也不代表該城已成為可操作的勢力領地。</div>';
}
function resolveBattle(battleId) {
  const result = resolvePendingStrategicBattle(state, battleId, BATTLE_INTEGRATION_RULES_V1);
  if (!result.ok) { setMessage("戰鬥無法結算：" + result.error); return; }
  state = result.state;
  const place = NODE_BY_ID.get(result.result.locationNodeId)?.name || result.result.locationNodeId;
  let winnerName = "無明確勝方";
  let totalCasualties = 0;
  if (Array.isArray(result.result.factions)) {
    const winner = state.factions.find((faction) => faction.id === result.result.winnerFactionId);
    winnerName = winner?.name || result.result.winnerFactionId || winnerName;
    totalCasualties = result.result.factions.reduce((sum, side) => sum + (side.casualtyCount ?? 0), 0);
  } else {
    const winnerSide = result.result.sides?.[result.result.winner];
    const winnerMembers = winnerSide?.armies ?? (winnerSide ? [winnerSide] : []);
    const winnerArmy = state.armies.find((army) => army.id === winnerMembers[0]?.armyId);
    const winnerFaction = state.factions.find((faction) => faction.id === winnerArmy?.factionId);
    winnerName = winnerFaction?.name || generalName(winnerArmy?.commanderGeneralId) || winnerName;
    totalCasualties = Object.values(result.result.sides ?? {}).reduce((sum, side) =>
      sum + (side.casualtyCount ?? (side.armies ?? []).reduce((subtotal, member) => subtotal + (member.casualtyCount ?? 0), 0)), 0);
  }
  selectedBattleId = battleId;
  setMessage(place + "會戰結束：" + winnerName + "獲勝。總傷亡 " + number(totalCasualties) + " 人。");
  render();
}

function storeTacticalBattle(battleId, tacticalState, tacticalReport = null) {
  state = { ...state, pendingBattles: state.pendingBattles.map((battle) => battle.id === battleId
    ? { ...battle, tacticalState, ...(tacticalReport ? { tacticalReport } : {}) } : battle) };
}
function tacticalLabels(battle) {
  const node = NODE_BY_ID.get(battle.locationNodeId);
  return {
    locationName: node?.name || battle.locationNodeId,
    battleType: battle.battleType === "pass" ? "關隘會戰" :
      battle.battleType === "river_crossing" ? "渡口會戰" :
      battle.battleType === "city_siege" ? "城池攻防" : "野戰",
    factionName: (id) => state.factions.find((faction) => faction.id === id)?.name || id,
    generalPortraitUrl: (id) => getGeneralPortraitUrl(san11Generals.find((general) => general.id === id))
  };
}
function renderTacticalBattleScreen() {
  if (!tacticalBattleState) return;
  const battle = state.pendingBattles.find((item) => item.id === tacticalBattleState.battleId);
  if (!battle) { $("tactical-battle-dialog").close(); return; }
  renderTacticalBattle($("tactical-battle-body"), tacticalBattleState, tacticalLabels(battle));
  const body = $("tactical-battle-body");
  body.querySelectorAll("[data-general-id]").forEach((element) => element.addEventListener("click", () => {
    const targetId = element.dataset.generalId;
    if (tacticalBattleState.selectedHeroId && tacticalBattleState.commandMode === "attack") {
      const action = attackTacticalHero(tacticalBattleState, tacticalBattleState.selectedHeroId, targetId);
      if (!action.ok) setMessage("武將攻擊未執行：" + action.error);
    } else {
      const action = selectTacticalHero(tacticalBattleState, targetId);
      if (!action.ok) setMessage("無法選取武將：" + action.error);
    }
    storeTacticalBattle(tacticalBattleState.battleId, tacticalBattleState);
    renderTacticalBattleScreen();
  }));
  body.querySelectorAll("[data-general-id]").forEach((element) => element.addEventListener("click", () => {
    const targetId = element.dataset.generalId;
    if (tacticalBattleState.selectedHeroId && tacticalBattleState.commandMode === "attack") {
      const action = attackTacticalHero(tacticalBattleState,tacticalBattleState.selectedHeroId,targetId);
      if (!action.ok) setMessage("武將攻擊未執行：" + action.error);
    } else {
      const action = selectTacticalHero(tacticalBattleState,targetId);
      if (!action.ok) setMessage("無法選取武將：" + action.error);
    }
    storeTacticalBattle(tacticalBattleState.battleId,tacticalBattleState);
    renderTacticalBattleScreen();
  }));
  body.querySelectorAll("[data-unit-id]").forEach((element) => element.addEventListener("click", () => {
    const targetId = element.dataset.unitId;
    const selected = tacticalBattleState.selectedUnitId;
    if (selected && tacticalBattleState.commandMode === "attack") {
      const action = attackTacticalUnit(tacticalBattleState, selected, targetId);
      if (!action.ok) setMessage("攻擊未執行：" + action.error);
    } else {
      const action = selectTacticalUnit(tacticalBattleState, targetId);
      if (!action.ok) setMessage("無法選取：" + action.error);
    }
    storeTacticalBattle(tacticalBattleState.battleId, tacticalBattleState);
    renderTacticalBattleScreen();
  }));
  body.querySelectorAll("[data-cell-x]").forEach((element) => element.addEventListener("click", () => {
    if (tacticalBattleState.commandMode !== "move") return;
    const x = Number(element.dataset.cellX), y = Number(element.dataset.cellY);
    const action = tacticalBattleState.selectedHeroId
      ? moveTacticalHero(tacticalBattleState, tacticalBattleState.selectedHeroId, x, y)
      : tacticalBattleState.selectedUnitId
        ? moveTacticalUnit(tacticalBattleState, tacticalBattleState.selectedUnitId, x, y) : null;
    if (!action) return;
    if (!action.ok) setMessage("移動未執行：" + action.error);
    storeTacticalBattle(tacticalBattleState.battleId, tacticalBattleState);
    renderTacticalBattleScreen();
  }));
  body.querySelector("[data-tactical-wait]")?.addEventListener("click", () => {
    if (tacticalBattleState.selectedHeroId) waitTacticalHero(tacticalBattleState, tacticalBattleState.selectedHeroId);
    else if (tacticalBattleState.selectedUnitId) waitTacticalUnit(tacticalBattleState, tacticalBattleState.selectedUnitId);
    else return;
    storeTacticalBattle(tacticalBattleState.battleId, tacticalBattleState);
    renderTacticalBattleScreen();
  });
  body.querySelectorAll("[data-tactical-mode]").forEach((button) => button.addEventListener("click", () => {
    tacticalBattleState.commandMode = button.dataset.tacticalMode;
    renderTacticalBattleScreen();
  }));
  body.querySelector("[data-tactical-end-turn]")?.addEventListener("click", () => {
    const action = endTacticalPlayerTurn(tacticalBattleState);
    if (!action.ok) setMessage(action.error === "TACTICAL_UNITS_UNACTED"
      ? "尚有 " + action.remaining + " 支己方軍隊未行動。" : "無法結束回合：" + action.error);
    storeTacticalBattle(tacticalBattleState.battleId, tacticalBattleState);
    renderTacticalBattleScreen();
  });
  body.querySelector("[data-tactical-finish]")?.addEventListener("click", () => {
    const report = tacticalBattleReport(tacticalBattleState);
    if (!report.ok) { setMessage("戰術戰果尚未完成。"); return; }
    const battleId = tacticalBattleState.battleId;
    storeTacticalBattle(battleId, tacticalBattleState, report.report);
    $("tactical-battle-dialog").close();
    tacticalBattleState = null;
    resolveBattle(battleId);
  });
  body.querySelector("[data-tactical-close]")?.addEventListener("click", () => $("tactical-battle-dialog").close());
}
function openTacticalBattle(battleId) {
  const battle = state.pendingBattles.find((item) => item.id === battleId);
  if (!battle) return;
  if (battle.tacticalState) tacticalBattleState = battle.tacticalState;
  else {
    const created = createTacticalBattle(battle, state.armies, state.generals, state.factions, state.playerFactionId);
    if (!created.ok) { setMessage("無法建立戰場：" + created.error); return; }
    tacticalBattleState = created.state;
    storeTacticalBattle(battleId, tacticalBattleState);
  }
  renderTacticalBattleScreen();
  $("tactical-battle-dialog").showModal();
}

function resolveSiege(siegeId, action) {
  const result = resolvePendingSiege(state, siegeId, action, BATTLE_INTEGRATION_RULES_V1);
  if (!result.ok) { setMessage("攻城處理失敗：" + result.error); return; }
  state = result.state;
  render();
  const captured = result.outcome === "captured" || result.outcome === "captured_by_starvation";
  const message = action === "assault" ? "攻城戰結束。" : action === "continue" ? "圍困已推進一季。" : "軍隊已撤出圍城。";
  setMessage(message + (captured ? "城池已陷落，勢力歸屬與守將狀態已更新。" :
    result.outcome === "assault_repulsed" ? "攻方受挫，守軍仍守住城池。" :
    result.outcome === "assault_success_defenders_hold" ? "攻方取得優勢，但守軍仍在，圍城繼續。" : ""));
}

function renderWorldOverview() {
  const factionRows = state.factions.map((faction) => {
    const cities = state.cities.filter((city) => city.ownerFactionId === faction.id);
    const population = cities.reduce((sum, city) => sum + (city.population || 0), 0);
    const gold = cities.reduce((sum, city) => sum + (city.gold || 0), 0);
    const food = cities.reduce((sum, city) => sum + (city.food || 0), 0);
    const garrison = cities.reduce((sum, city) =>
      sum + Object.values(city.garrison || {}).reduce((subtotal, count) => subtotal + count, 0), 0);
    const cityLinks = cities.map((city) => {
      const node = WORLD_GEOGRAPHY_190.nodes.find((item) => item.cityId === city.id);
      return node ? '<button class="overview-city-link" data-overview-node="' + htmlEscape(node.id) + '">' +
        htmlEscape(city.name) + '</button>' : '';
    }).join("");
    return '<section class="faction-overview-card">' +
      '<div class="faction-overview-heading"><strong>' + htmlEscape(faction.name) + '</strong>' +
      '<span>君主・' + htmlEscape(faction.rulerName) + '</span></div>' +
      '<div class="faction-overview-stats"><span>領有 ' + number(cities.length) + ' 城</span>' +
      '<span>人口 ' + number(population) + '</span><span>駐軍 ' + number(garrison) + '</span>' +
      '<span>金 ' + number(gold) + '</span><span>糧 ' + number(food) + '</span></div>' +
      '<div class="faction-city-links">' + (cityLinks || '<small>尚無可操作城池</small>') + '</div></section>';
  }).join("");
  const neutralCities = state.cities.filter((city) => !city.ownerFactionId);
  const neutralRows = neutralCities.map((city) => {
    const node = WORLD_GEOGRAPHY_190.nodes.find((item) => item.cityId === city.id);
    return node ? '<button class="overview-city-link neutral" data-overview-node="' + htmlEscape(node.id) + '">' +
      htmlEscape(city.name) + '・中立</button>' : '';
  }).join("");
  const pendingOrders = state.turn.pendingOrders || [];
  const player = state.factions.find((item) => item.id === state.playerFactionId);
  const playerCities = state.cities.filter((city) => city.ownerFactionId === state.playerFactionId);
  const armyCount = (state.armies || []).filter((army) => army.factionId === state.playerFactionId).length;
  const battleCount = (state.pendingBattles || []).length;
  const siegeCount = (state.pendingSieges || []).length;
  const governanceAlerts = playerCities.filter((city) =>
    !city.governorGeneralId || city.publicOrder < 50
  );
  const governanceAlertRows = governanceAlerts.map((city) => {
    const node = WORLD_GEOGRAPHY_190.nodes.find((item) => item.cityId === city.id);
    const issue = !city.governorGeneralId ? "未任命太守" : "民心偏低";
    return node ? '<button class="overview-city-link" data-overview-node="' + htmlEscape(node.id) +
      '">' + htmlEscape(city.name) + '・' + issue + '</button>' : '';
  }).join("");
  $("panel-view").textContent = "天下";
  $("detail-content").innerHTML =
    '<div class="overview-intro"><small>初平元年・反董卓聯軍</small>' +
    '<h2>天下局勢</h2><p>先選擇地圖上的城池，再進入內政、人事或軍事。季度結算會推進所有勢力。</p></div>' +
    '<div class="overview-player"><span>你所扮演的勢力</span><strong>' + htmlEscape(player?.name || "未選擇") +
    '・' + htmlEscape(player?.rulerName || "") + '</strong><div class="overview-player-stats">' +
    '<span>' + number(playerCities.length) + ' 座領地</span><span>' + number(armyCount) + ' 支出征軍</span>' +
    '<span>' + number(pendingOrders.length) + ' 項待執行命令</span></div></div>' +
    '<div class="overview-section-title">各方諸侯</div>' + factionRows +
    (neutralRows ? '<div class="overview-section-title">中立城池</div><div class="neutral-city-list">' + neutralRows + '</div>' : '') +
    (governanceAlertRows ? '<div class="overview-section-title">治理待處理</div><div class="neutral-city-list">' +
      governanceAlertRows + '</div>' : '') +
    '<div class="overview-section-title">戰場情報</div><div class="overview-alerts">' +
    '<div><strong>' + number(battleCount) + '</strong><span>待處理會戰</span></div>' +
    '<div><strong>' + number(siegeCount) + '</strong><span>進行中圍城</span></div></div>' +
    ((state.pendingBattles ?? []).length ? '<div class="battle-list">' +
      (state.pendingBattles ?? []).map((battle) => {
        const node = NODE_BY_ID.get(battle.locationNodeId);
        const count = battle.factionArmyIds
          ? battle.factionArmyIds.reduce((sum, side) => sum + side.armyIds.length, 0)
          : (battle.attackerArmyIds ?? [battle.attackerArmyId]).length +
            (battle.defenderArmyIds ?? [battle.defenderArmyId]).length;
        return '<button class="battle-list-item" data-open-battle="' + htmlEscape(battle.id) + '">' +
          '<strong>' + htmlEscape(node?.name || battle.locationNodeId) + '・待處理會戰</strong>' +
          '<small>' + count + ' 支軍隊參戰｜' +
          (battle.battleType === "pass" ? "關隘" : battle.battleType === "river_crossing" ? "渡口" : "野戰") +
          '</small></button>';
      }).join("") + '</div>' : '<div class="notice">目前沒有待處理野戰。</div>') +
    ((state.battleHistory ?? []).length ? '<div class="section-title">近期戰果</div>' +
      (state.battleHistory ?? []).slice(-3).reverse().map((battle) => {
        const node = NODE_BY_ID.get(battle.locationNodeId);
        const winner = battle.winnerFactionId
          ? (state.factions ?? []).find((faction) => faction.id === battle.winnerFactionId)
          : battle.sides?.[battle.winner];
        const members = winner?.armies ?? (winner ? [winner] : []);
        const leader = members[0] ? generalName((state.armies ?? []).find((army) => army.id === members[0].armyId)?.commanderGeneralId) : (winner?.name || "勝方");
        const totalLoss = battle.factions
          ? battle.factions.reduce((sum, side) => sum + (side.casualtyCount ?? 0), 0)
          : ["attacker", "defender"].reduce((sum, side) => {
            const value = battle.sides?.[side];
            return sum + (value?.casualtyCount ?? (value?.armies ?? []).reduce((subtotal, member) => subtotal + (member.casualtyCount ?? 0), 0));
          }, 0);
        return '<div class="battle-history-row"><strong>' + htmlEscape(node?.name || battle.locationNodeId) +
          '・' + htmlEscape(leader) + '勝</strong><small>' + (battle.factions ? battle.factions.length + ' 方混戰' : '雙方會戰') + '｜總傷亡 ' + number(totalLoss) + ' 人</small></div>';
      }).join("") + '</div>' : '') +
    '<div class="notice">地圖目前開放河內、冀州南部、東郡、中原、潁川、南陽與汝南的已建置城池。歷史駐地參照不等於可操作領土；其他州郡仍在擴充中。</div>';
  document.querySelectorAll("[data-overview-node]").forEach((button) => {
    button.addEventListener("click", () => selectNode(button.dataset.overviewNode));
  });
  document.querySelectorAll("[data-open-battle]").forEach((button) => {
    button.addEventListener("click", () => openBattlePanel(button.dataset.openBattle));
  });
}

function openBattlePanel(battleId) {
  selectedArmyId = null;
  selectedBattleId = battleId;
  currentView = "軍事";
  render();
}

function renderBattlePanel(battleId) {
  const pending = (state.pendingBattles ?? []).find((battle) => battle.id === battleId) ?? null;
  const result = pending ? null : (state.battleHistory ?? []).find((battle) => battle.battleId === battleId) ?? null;
  const record = pending ?? result;
  if (!record) {
    selectedBattleId = null;
    currentView = "天下";
    render();
    return;
  }
  const node = NODE_BY_ID.get(record.locationNodeId);
  const attackerIds = pending && !pending.factionArmyIds ? (pending.attackerArmyIds ?? [pending.attackerArmyId]) : [];
  const defenderIds = pending && !pending.factionArmyIds ? (pending.defenderArmyIds ?? [pending.defenderArmyId]) : [];
  const factionSides = pending?.factionArmyIds ?? result?.factions?.map((side) => ({
    factionId: side.factionId, armyIds: side.armyIds, armies: side.armies
  })) ?? [];
  const sideData = result?.sides ?? null;
  const sideMarkup = (sideName, title) => {
    const ids = sideName === "attacker" ? attackerIds : defenderIds;
    const sideResult = sideData?.[sideName];
    const members = pending
      ? ids.map((id) => ({ armyId: id, army: (state.armies ?? []).find((item) => item.id === id), casualtyCount: null, survivors: null }))
      : (sideResult?.armies ?? (sideResult ? [sideResult] : [])).map((member) => ({
          ...member, army: (state.armies ?? []).find((item) => item.id === member.armyId)
        }));
    const factionId = pending ? members[0]?.army?.factionId : sideResult?.factionId;
    const faction = (state.factions ?? []).find((item) => item.id === factionId);
    const total = members.reduce((sum, member) => sum + Object.values(
      member.army?.troops ?? member.survivors ?? {}
    ).reduce((subtotal, count) => subtotal + count, 0), 0);
    const losses = members.reduce((sum, member) => sum + (member.casualtyCount ?? 0), 0);
    return '<section class="battle-side-card ' + sideName + '"><div class="battle-side-heading">' +
      '<strong>' + title + '・' + htmlEscape(faction?.name || factionId || "勢力") + '</strong>' +
      '<span>' + members.length + ' 支軍隊</span></div><div class="battle-side-summary">' +
      '<b>' + number(total) + '</b><small>' + (pending ? "目前兵力" : "戰後存活") + '</small>' +
      (pending ? '' : '<b>' + number(losses) + '</b><small>傷亡</small>') + '</div>' +
      members.map((member) => {
        const army = member.army;
        const general = army ? generalName(army.commanderGeneralId) : member.armyId;
        const deputies = (army?.deputyGeneralIds ?? []).map((id) => generalName(id)).join("、");
        const count = Object.values(army?.troops ?? member.survivors ?? {}).reduce((sum, value) => sum + value, 0);
        return '<div class="battle-participant"><strong>' + htmlEscape(general) + '之軍</strong>' +
          '<span>' + number(pending ? count : member.casualtyCount ?? 0) +
          (pending ? ' 人' : ' 人傷亡') + '</span><small>' +
          (army ? '兵力 ' + number(count) + '｜士氣 ' + number(army.morale) +
            '｜' + (deputies ? '副將：' + htmlEscape(deputies) : '未配置副將') :
            '軍隊資料已不在目前編制') + '</small></div>';
      }).join("") + '</section>';
  };
  const pendingCount = factionSides.length ? factionSides.reduce((sum, side) => sum + (side.armyIds?.length ?? side.armies?.length ?? 0), 0) : attackerIds.length + defenderIds.length;
  const winnerFaction = result?.winnerFactionId ? (state.factions ?? []).find((item) => item.id === result.winnerFactionId) : null;
  const winnerSide = winnerFaction ? winnerFaction.name + "勢力" : result?.winner === "attacker" ? "進攻方" : result?.winner === "defender" ? "防守方" : "";
  const heading = factionSides.length >= 3 ? "三方以上混戰" : pending ? (pendingCount > 2 ? "多軍野戰會戰" : "戰略遭遇戰") : "會戰結果";
  $("panel-view").textContent = "戰場指揮";
  $("detail-content").innerHTML =
    '<div class="battle-panel-title"><small>' + (pending ? "待處理戰事" : "已完成戰事") + '</small><h2>' + heading + '</h2>' +
    '<p>' + htmlEscape(node?.name || record.locationNodeId) + '｜' +
    (record.battleType === "pass" ? "關隘地形" : record.battleType === "river_crossing" ? "河渡地形" : "野戰地形") +
    (record.routeCrossing ? '｜行軍途中接戰' : '') + '</p></div>' +
    (result ? '<div class="battle-result-banner">' + winnerSide + '獲勝｜戰鬥 ' +
      number(result.rounds) + ' 回合' + '</div>' :
      '<div class="notice">這場戰鬥在同一戰略節點結算。參戰軍隊仍各自保留編制；戰果不會合併軍隊或改寫其原本季末位置。</div>') +
    '<div class="battle-sides">' + (factionSides.length >= 3 ? factionSides.map((side) => {
      const members = pending
        ? side.armyIds.map((id) => ({ armyId: id, army: (state.armies ?? []).find((item) => item.id === id) }))
        : (side.armies ?? []).map((member) => ({ ...member, army: (state.armies ?? []).find((item) => item.id === member.armyId) }));
      const faction = (state.factions ?? []).find((item) => item.id === side.factionId);
      const total = members.reduce((sum, member) => sum + Object.values(member.army?.troops ?? member.survivors ?? {}).reduce((subtotal, count) => subtotal + count, 0), 0);
      const losses = members.reduce((sum, member) => sum + (member.casualtyCount ?? 0), 0);
      return '<section class="battle-side-card faction-side"><div class="battle-side-heading"><strong>' +
        htmlEscape(faction?.name || side.factionId) + '勢力</strong><span>' + members.length + ' 支軍隊</span></div>' +
        '<div class="battle-side-summary"><b>' + number(total) + '</b><small>' + (pending ? '目前兵力' : '戰後存活') +
        '</small>' + (pending ? '' : '<b>' + number(losses) + '</b><small>傷亡</small>') + '</div>' +
        members.map((member) => {
          const army = member.army;
          const count = Object.values(army?.troops ?? member.survivors ?? {}).reduce((sum, value) => sum + value, 0);
          const commander = army ? generalName(army.commanderGeneralId) : member.armyId;
          const deputies = (army?.deputyGeneralIds ?? []).map((id) => generalName(id)).join('、');
          return '<div class="battle-participant"><strong>' + htmlEscape(commander) + '之軍</strong><span>' +
            number(pending ? count : member.casualtyCount ?? 0) + (pending ? ' 人' : ' 人傷亡') +
            '</span><small>兵力 ' + number(count) + (army ? '｜士氣 ' + number(army.morale) + '｜副將：' + htmlEscape(deputies || '未配置') : '') +
            '</small></div>';
        }).join('') + '</section>';
    }).join('') : sideMarkup("attacker", "進攻方") + sideMarkup("defender", "防守方")) + '</div>' +
    (pending ? '<button id="open-tactical-battle" class="battle-resolve-button">進入戰術戰場</button><button id="resolve-selected-battle" class="army-command-button">略過戰場，直接結算</button>' :
      '<div class="notice">戰果已寫入戰史。各軍兵力、士氣與將領狀態已回寫。</div>') +
    '<button id="back-to-battle-map" class="army-command-button">返回天下地圖</button>';
  $("open-tactical-battle")?.addEventListener("click", () => openTacticalBattle(battleId));
  $("resolve-selected-battle")?.addEventListener("click", () => resolveBattle(battleId));
  $("back-to-battle-map")?.addEventListener("click", () => {
    selectedBattleId = null;
    currentView = "天下";
    render();
  });
}

function renderArmyPanel(army) {
  const faction = state.factions.find((item) => item.id === army.factionId);
  const currentNode = NODE_BY_ID.get(army.currentNodeId);
  const destination = army.destinationNodeId ? NODE_BY_ID.get(army.destinationNodeId) : null;
  const troopEntries = Object.entries(army.troops ?? {});
  const troopCount = troopEntries.reduce((sum, [, count]) => sum + count, 0);
  const troopRows = troopEntries.map(([type, count]) =>
    '<div class="order-item"><span>' + htmlEscape(type === "infantry" ? "步兵" : type === "cavalry" ? "騎兵" : type) +
    '</span><strong>' + number(count) + ' 人</strong></div>'
  ).join("");
  const deputies = (army.deputyGeneralIds ?? []).map((id) => generalName(id)).filter(Boolean);
  const statusLabels = {
    stationed: "駐紮", marching: "行軍中", arrived: "已抵達",
    out_of_supply: "補給中斷", retreating: "撤退中", leaderless: "失去主將",
    destroyed: "全軍覆沒", disbanded: "已解散"
  };
  const canCommand = army.factionId === state.playerFactionId &&
    !["marching", "out_of_supply", "destroyed", "disbanded", "leaderless"].includes(army.status);
  const route = Array.isArray(army.routeNodeIds) ? army.routeNodeIds : [];
  const routeLabel = route.length
    ? route.map((id) => NODE_BY_ID.get(id)?.name || id).join(" → ")
    : "尚未下達行軍命令";
  const destinationOptions = canCommand
    ? WORLD_GEOGRAPHY_190.nodes.filter((target) => target.id !== army.currentNodeId &&
        findRoute(WORLD_GEOGRAPHY_190, army.currentNodeId, target.id).ok
      ).map((target) => '<option value="' + htmlEscape(target.id) + '">' + htmlEscape(target.name) + '</option>').join("")
    : "";
  $("panel-view").textContent = "軍隊指揮";
  $("detail-content").innerHTML =
    '<div class="city-title">' + htmlEscape(generalName(army.commanderGeneralId)) + '之軍</div>' +
    '<div class="city-subtitle">' + htmlEscape(faction?.name || army.factionId) + '｜' +
    htmlEscape(statusLabels[army.status] || army.status || "狀態不明") + '</div>' +
    '<div class="owner-line">目前位置：' + htmlEscape(currentNode?.name || army.currentNodeId) +
    (destination ? '｜目的地：' + htmlEscape(destination.name) : '') + '</div>' +
    '<div class="section-title">軍隊編制</div><div class="stat-grid">' +
    stat("總兵力", troopCount, " 人") + stat("士氣", army.morale, " / 100") +
    stat("軍糧", army.food) + stat("主將統率", (state.generals.find((general) => general.id === army.commanderGeneralId)?.stats?.leadership ?? 0)) +
    '</div>' + troopRows +
    '<div class="section-title">將領</div><div class="order-item"><span>主將</span><strong>' +
    htmlEscape(generalName(army.commanderGeneralId)) + '</strong></div>' +
    '<div class="order-item"><span>副將</span><strong>' + htmlEscape(deputies.join("、") || "未配置") + '</strong></div>' +
    '<div class="section-title">行軍路線</div><div class="notice">' + htmlEscape(routeLabel) +
    (army.status === "marching" || army.status === "out_of_supply"
      ? '<p>已行軍 ' + number(Math.round(army.distanceTravelledKm ?? 0)) + ' / ' + number(Math.round(army.routeDistanceKm ?? 0)) +
        ' 公里；剩餘約 ' + number(Math.max(0, Math.round((army.routeDistanceKm ?? 0) - (army.distanceTravelledKm ?? 0)))) + ' 公里。</p>'
      : '') + '</div>' +
    (canCommand
      ? '<div class="section-title">下達新行軍命令</div><div class="notice">只列出道路網可抵達的地點；行軍、補給與遭遇均於季度結算推進。</div>' +
        '<div class="army-move-row"><select id="selected-army-destination">' + destinationOptions + '</select>' +
        '<button id="selected-army-move">下達行軍</button></div>'
      : '<div class="notice">此軍隊不屬於玩家或目前無法重新下達行軍命令。</div>') +
    '<button id="back-to-map" class="army-command-button">返回天下地圖</button>';
  $("selected-army-move")?.addEventListener("click", () => {
    const target = $("selected-army-destination")?.value;
    if (target) queueArmyMovement(army.id, target);
  });
  $("back-to-map")?.addEventListener("click", () => {
    selectedArmyId = null;
    currentView = "天下";
    render();
  });
}

function render() {
  if (!state) {
    setMessage("正在載入初平元年劇本與三國志11武將資料……");
    return;
  }
  document.querySelectorAll(".hud-nav-button").forEach((item) => item.classList.toggle("active", item.dataset.view === (overviewOpen || currentView === "天下" ? "勢" : currentView)));
  renderHeader();
  renderMap();
  const selectedArmy = selectedArmyId ? (state.armies ?? []).find((army) => army.id === selectedArmyId) : null;
  const node = NODE_BY_ID.get(selectedNodeId);
  const deployment = DEPLOYMENT_LOCATION_BY_ID.get(selectedNodeId);
  const city = cityForNode(selectedNodeId);
  const panel = $("detail-panel");
  const card = $("city-float-card");
  panel.classList.toggle("open", currentView !== "天下" || overviewOpen || Boolean(selectedBattleId) || Boolean(selectedArmy) || Boolean(deployment) || Boolean(node && !city));
  card.hidden = !cityCardOpen || currentView !== "天下" || overviewOpen || !city;
  if (selectedBattleId || selectedArmy) {
    panel.classList.add("open");
    card.hidden = true;
    if (selectedBattleId) renderBattlePanel(selectedBattleId);
    else renderArmyPanel(selectedArmy);
  } else if (currentView === "天下" && !deployment) {
    if (overviewOpen) {
      $("panel-view").textContent = "天下局勢";
      renderWorldOverview();
    } else if (city) {
      const owner = state.factions.find((item) => item.id === city.ownerFactionId);
      const governor = (state.generals ?? []).find((item) => item.id === city.governorGeneralId);
      const troops = Object.values(city.garrison ?? {}).reduce((sum, count) => sum + count, 0);
      card.innerHTML = '<button type="button" class="city-float-close" data-city-card-close aria-label="關閉城池卡片">×</button><div class="city-float-head"><div class="city-float-seal">城</div><div><div class="city-float-name">' + htmlEscape(city.name) + '</div><div class="city-float-owner">' + htmlEscape(owner?.name || "中立城池") + '｜太守 ' + htmlEscape(governor ? generalName(governor.id) : "未任命") + '</div></div></div>' +
        '<div class="city-float-stats"><span>兵力 <b>' + number(troops) + '</b></span><span>糧草 <b>' + number(city.food) + '</b></span><span>金 <b>' + number(city.gold) + '</b></span></div>' +
        '<div class="city-float-actions"><button data-card-view="軍事">⚔ 出征</button><button data-card-view="內政">城池內政</button><button data-card-view="人事">武將</button></div>';
      // Bind directly to the freshly rendered close button. The card's innerHTML
      // is replaced on every render, so delegated touch handling was unreliable
      // on some mobile WebViews.
      card.querySelector("[data-city-card-close]")?.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        dismissCityCard();
      });
      card.querySelectorAll("[data-card-view]").forEach((button) => button.addEventListener("click", () => {
        cityCardOpen = false;
        currentView = button.dataset.cardView;
        overviewOpen = false;
        render();
      }));
    }
  } else if (city) {
    $("panel-view").textContent = currentView;
    renderCityPanel(city, node);
  } else if (deployment) {
    $("panel-view").textContent = "歷史駐地";
    renderDeploymentLocation(deployment);
  } else if (node) {
    $("panel-view").textContent = "地理資訊";
    renderLandmark(node);
  }
}
function queueArmyCreation(cityId) {
  const commanderGeneralId = $("army-commander")?.value;
  const deputyGeneralIds = [$("army-deputy-1")?.value, $("army-deputy-2")?.value].filter(Boolean);
  const infantry = Number($("army-infantry")?.value ?? 0);
  const cavalry = Number($("army-cavalry")?.value ?? 0);
  const foodToLoad = Number($("army-food")?.value ?? 0);
  if (!commanderGeneralId || !Number.isSafeInteger(infantry) || !Number.isSafeInteger(cavalry) ||
      !Number.isSafeInteger(foodToLoad) || infantry < 0 || cavalry < 0 || foodToLoad < 0 ||
      infantry + cavalry <= 0 || deputyGeneralIds.includes(commanderGeneralId) ||
      new Set(deputyGeneralIds).size !== deputyGeneralIds.length) {
    setMessage("請檢查主副將、兵力與軍糧設定。");
    return;
  }
  const queuedArmies = (state.turn.pendingOrders ?? []).filter((order) => order.type === "CREATE_ARMY").length;
  const armyId = "army_" + state.turn.turnNumber + "_" + ((state.armies ?? []).length + queuedArmies + 1);
  const pendingOrders = [...(state.turn.pendingOrders ?? [])];
  pendingOrders.push({ type: "CREATE_ARMY", armyId, cityId, commanderGeneralId, deputyGeneralIds,
    troopAllocation: { infantry, cavalry }, foodToLoad });
  state = { ...state, turn: { ...state.turn, pendingOrders } };
  pendingPreview = null;
  setMessage("已下達編軍命令。兵力、糧食與武將配置將在季度預覽中驗證。");
  render();
}

function queueArmyMovement(armyId, destinationNodeId) {
  if (!destinationNodeId) return;
  const pendingOrders = [...(state.turn.pendingOrders ?? [])];
  if (pendingOrders.some((order) => order.type === "MOVE_ARMY" && order.armyId === armyId)) {
    setMessage("這支軍隊已有待執行的行軍命令。");
    return;
  }
  pendingOrders.push({ type: "MOVE_ARMY", armyId, destinationNodeId });
  state = { ...state, turn: { ...state.turn, pendingOrders } };
  pendingPreview = null;
  setMessage("已下達行軍命令。軍隊將依道路、關隘與補給推進。");
  render();
}

function queueArmySupply(armyId, cityId) {
  const input = document.querySelector('[data-army-supply-amount="' + armyId + '"]');
  const foodAmount = Number(input?.value ?? 0);
  if (!Number.isSafeInteger(foodAmount) || foodAmount <= 0) {
    setMessage("補給糧食必須是正整數。");
    return;
  }
  state = { ...state, turn: { ...state.turn, pendingOrders: [...(state.turn.pendingOrders ?? []),
    { type: "SUPPLY_ARMY", armyId, cityId, foodAmount }] } };
  pendingPreview = null;
  setMessage("已下達軍糧補給命令；糧食將由本城轉入軍隊，並在季度預覽中驗證。");
  render();
}

function queueRecruitment(cityId) {
  const count = Number($("recruit-count").value);
  if (!Number.isSafeInteger(count) || count < 100 || count > 2000 || count % 100 !== 0) {
    setMessage("徵兵數量須為100至2000之間的100倍數。"); return;
  }
  state = { ...state, turn: { ...state.turn, pendingOrders: [...(state.turn.pendingOrders || []), { type: "RECRUIT_TROOPS", cityId, troopType: "infantry", count }] } };
  setMessage("已下達徵兵命令：" + number(count) + "名步兵，將於季度結算時執行。");
  render();
}
function queueDevelopment(cityId, type) {
  const labels = {
    DEVELOP_AGRICULTURE: "開發農業",
    DEVELOP_COMMERCE: "發展商業",
    RESTORE_PUBLIC_ORDER: "恢復民心",
    UPGRADE_FORTIFICATION: "修築城防"
  };
  if (!labels[type]) return;
  const generalId = $("development-officer")?.value || null;
  if (generalId && (state.turn.pendingOrders ?? []).some((order) => order.generalId === generalId &&
      ["DEVELOP_AGRICULTURE", "DEVELOP_COMMERCE", "RESTORE_PUBLIC_ORDER", "UPGRADE_FORTIFICATION"].includes(order.type))) {
    setMessage("這名武將本季已主持其他內政專案，請改派其他武將。");
    return;
  }
  state = {
    ...state,
    turn: {
      ...state.turn,
      pendingOrders: [...(state.turn.pendingOrders || []), { type, cityId, levels: 1, ...(generalId ? { generalId } : {}) }]
    }
  };
  pendingPreview = null;
  setMessage("已下達命令：" + labels[type] + (generalId ? "，由" + generalName(generalId) + "主持" : "，未指定主持武將") + "。成本與效果將在季度預覽中顯示。");
  render();
}
function queueGovernorAppointment(cityId, generalId) {
  state = {
    ...state,
    turn: {
      ...state.turn,
      pendingOrders: [...(state.turn.pendingOrders || []), { type: "APPOINT_GOVERNOR", cityId, generalId }]
    }
  };
  pendingPreview = null;
  setMessage("已下達人事命令：任命武將為本城太守，將於季度確認後生效。");
  render();
}
function queueGeneralTransfer(generalId, fromCityId, toCityId) {
  state = {
    ...state,
    turn: {
      ...state.turn,
      pendingOrders: [...(state.turn.pendingOrders || []), { type: "MOVE_GENERAL", generalId, fromCityId, toCityId }]
    }
  };
  pendingPreview = null;
  const from = state.cities.find((city) => city.id === fromCityId);
  const to = state.cities.find((city) => city.id === toCityId);
  setMessage("已下達人事命令：調動武將由" + (from?.name || fromCityId) + "前往" + (to?.name || toCityId) + "，將於季度確認後生效。");
  render();
}
function generalName(generalId) {
  const source = san11Generals.find((general) => general.id === generalId);
  const inState = (state.generals || []).find((general) => general.id === generalId);
  return source?.displayName || source?.name || inState?.name || generalId;
}
function showOrders() {
  const orders = state.turn.pendingOrders || [];
  const labels = {
    RECRUIT_TROOPS: "徵募步兵",
    DEVELOP_AGRICULTURE: "開發農業",
    DEVELOP_COMMERCE: "發展商業",
    RESTORE_PUBLIC_ORDER: "恢復民心",
    UPGRADE_FORTIFICATION: "修築城防",
    APPOINT_GOVERNOR: "任命太守",
    MOVE_GENERAL: "調動武將",
    CREATE_ARMY: "編成軍隊",
    MOVE_ARMY: "軍隊行軍"
  };
  const html = orders.length ? orders.map((order) => {
    let detail = order.type === "RECRUIT_TROOPS" ? number(order.count) + "人" :
      order.type === "APPOINT_GOVERNOR" ? generalName(order.generalId) :
      order.type === "MOVE_GENERAL" ? generalName(order.generalId) + " → " + (state.cities.find((city) => city.id === order.toCityId)?.name || order.toCityId) :
      number(order.levels) + "級";
    return '<div class="order-item"><span>' + (labels[order.type] || order.type) + '</span><strong>' + htmlEscape(detail) + '</strong></div>';
  }).join("") : '<div class="notice">目前沒有待執行命令。</div>';
  $("detail-content").insertAdjacentHTML("beforeend", '<div class="section-title">待執行命令</div><div id="orders-live">' + html + '</div>');
}
function makeTurnPreview() {
  const result = previewSettlement(state, ECONOMY_RULES_V1, WORLD_GEOGRAPHY_190, MOVEMENT_RULES_V1, MILITARY_RULES_V1, CITY_DEVELOPMENT_RULES_V1);
  if (!result.ok) { setMessage("季度預覽失敗：" + result.error + " " + (result.details || []).join(" ")); return; }
  pendingPreview = result;
  const siegeRows = (result.newSieges ?? []).map((siege) => {
    const city = state.cities.find((item) => item.id === siege.cityId);
    const army = (result.armies ?? []).find((item) => item.id === siege.attackerArmyId);
    return '<div class="report-city"><strong>新形成圍城：</strong>' +
      htmlEscape(city?.name || siege.cityId) + '，' +
      htmlEscape(generalName(army?.commanderGeneralId)) + '之軍已抵達敵城，守軍 ' +
      number(Object.values(city?.garrison ?? {}).reduce((sum, count) => sum + count, 0)) + ' 人。</div>';
  }).join("");
  const encounterRows = (result.newBattles ?? []).map((battle) => {
    const attacker = (result.armies ?? []).find((army) => army.id === battle.attackerArmyId);
    const defender = (result.armies ?? []).find((army) => army.id === battle.defenderArmyId);
    return '<div class="report-city"><strong>軍隊遭遇：</strong>' +
      htmlEscape(NODE_BY_ID.get(battle.locationNodeId)?.name || battle.locationNodeId) +
      '，' + htmlEscape(generalName(attacker?.commanderGeneralId)) + '與' +
      htmlEscape(generalName(defender?.commanderGeneralId)) + '即將交戰。</div>';
  }).join("");
  const rows = result.cities.map((entry) => {
    const city = result.preparedState.cities.find((item) => item.id === entry.cityId) ||
      state.cities.find((item) => item.id === entry.cityId);
    const b = entry.calculation.breakdown, d = entry.calculation.delta;
    const governance = entry.calculation.governance;
    const governanceLine = governance?.governed === null ? "" :
      '<br>治理：太守 ' + (governance?.governed ? htmlEscape(generalName(governance.governorId)) : "未任命") +
      '｜收入效率 ' + Math.round((governance?.incomeModifier ?? 1) * 100) + '%' +
      '｜季度民心 ' + ((governance?.publicOrderDelta ?? 0) > 0 ? '+' : '') +
      number(governance?.publicOrderDelta ?? 0) +
      (governance?.supportOfficerCount ? '｜在城支援 ' + number(governance.supportOfficerCount) + ' 人' : '');
    return '<div class="report-city"><strong>' + (city ? city.name : entry.cityId) + '</strong><br>金錢：收入 ' + number(b.goldIncome) + '－支出 ' + number(b.goldExpense) + '＝淨變化 ' + number(d.gold) +
      '<br>糧食：產出 ' + number(b.agricultureFoodProduction) + '－消耗 ' + number(b.foodConsumption) + '＝淨變化 ' + number(d.food) +
      '<br>人口：' + number(city?.population ?? 0) + ' → ' + number(city?.population + entry.calculation.effects.populationDelta) +
      '（' + (entry.calculation.effects.populationDelta > 0 ? '+' : '') + number(entry.calculation.effects.populationDelta) + '）' +
      '<br>民心：' + number(city?.publicOrder ?? 0) + ' → ' +
      number(entry.calculation.projected.publicOrder) + governanceLine + '<br>警告：' + (entry.warnings.length ? entry.warnings.join("、") : "無") + '</div>';
  }).join("");
  const commandLabels = {
    RECRUIT_TROOPS: "徵募步兵",
    DEVELOP_AGRICULTURE: "開發農業",
    DEVELOP_COMMERCE: "發展商業",
    RESTORE_PUBLIC_ORDER: "恢復民心",
    UPGRADE_FORTIFICATION: "修築城防",
    APPOINT_GOVERNOR: "任命太守",
    MOVE_GENERAL: "調動武將"
  };
  const orders = result.commandResults.map((order) => {
    if (order.type === "RECRUIT_TROOPS") {
      return '<div class="report-city">命令：徵兵 ' + number(order.troopsAdded) + ' 人，消耗金錢 ' + number(order.costs.gold) + '、糧食 ' + number(order.costs.food) + '。</div>';
    }
    if (order.type === "APPOINT_GOVERNOR") {
      return '<div class="report-city">命令：' + commandLabels[order.type] + '，' + htmlEscape(generalName(order.generalId)) + '已接任太守。</div>';
    }
    if (order.type === "CREATE_ARMY") {
      return '<div class="report-city">命令：編成軍隊，主將 ' + htmlEscape(generalName(order.commanderGeneralId)) +
        '，兵力 ' + number(order.troopCount) + ' 人，裝載軍糧 ' + number(order.foodLoaded) + '。</div>';
    }
    if (order.type === "MOVE_ARMY") {
      return '<div class="report-city">命令：軍隊行軍，路線 ' +
        htmlEscape((order.route?.nodeIds ?? []).map((id) => NODE_BY_ID.get(id)?.name || id).join(" → ")) + '。</div>';
    }
    if (order.type === "MOVE_GENERAL") {
      const from = state.cities.find((city) => city.id === order.fromCityId);
      const to = state.cities.find((city) => city.id === order.toCityId);
      return '<div class="report-city">命令：' + commandLabels[order.type] + '，' + htmlEscape(generalName(order.generalId)) + '由' +
        htmlEscape(from?.name || order.fromCityId) + '調往' + htmlEscape(to?.name || order.toCityId) + '。</div>';
    }
    return '<div class="report-city">命令：' + (commandLabels[order.type] || order.type) +
      (order.officerId ? '｜主持：' + htmlEscape(generalName(order.officerId)) + '（專長 ' + number(order.officerSkill) +
        '，成果倍率 ' + Math.round((order.officerGainModifier ?? 1) * 100) + '%）' : '｜未指定主持武將') +
      '，' + order.field + ' +' + number(order.gain) + '，消耗金錢 ' + number(order.goldCost) + '。</div>';
  }).join("");
  const aiSiegeRows = (result.aiSiegeReports || []).map((report) => {
    const city = state.cities.find((item) => item.id === report.cityId);
    const action = report.action === "assault" ? "發動攻城" : "繼續圍困";
    const outcome = report.outcome === "captured" || report.outcome === "captured_by_starvation"
      ? "城池陷落"
      : report.outcome === "assault_repulsed" ? "攻城受挫" : report.outcome === "continued" ? "圍困推進" : report.outcome;
    return '<div class="report-city"><strong>電腦勢力圍城：</strong>' +
      htmlEscape(city?.name || report.cityId) + '，' + action + '；' + htmlEscape(outcome) +
      '<br><small>' + htmlEscape(report.reason) + '</small></div>';
  }).join("");
  const aiRows = (result.aiFactionReports || []).map((report) => {
    const decisions = report.decisions.map((decision) => {
      const city = state.cities.find((item) => item.id === decision.cityId);
      const order = decision.order;
      const action = order.type === "RECRUIT_TROOPS"
        ? "徵募步兵 " + number(order.count) + " 人"
        : order.type === "DEVELOP_AGRICULTURE" ? "開發農業"
        : order.type === "DEVELOP_COMMERCE" ? "發展商業"
        : order.type === "RESTORE_PUBLIC_ORDER" ? "恢復民心"
        : order.type === "APPOINT_GOVERNOR" ? "任命太守：" + generalName(order.generalId)
        : order.type === "CREATE_ARMY" ? "編成軍隊：" + generalName(order.commanderGeneralId) + "，" + number(Object.values(order.troopAllocation).reduce((sum, count) => sum + count, 0)) + " 人" : order.type;
      return '<div class="report-city">' + htmlEscape(city?.name || decision.cityId) + '：' + action +
        '<br><small>' + htmlEscape(decision.reason) + '</small></div>';
    }).join("");
    return '<div class="section-title">電腦勢力｜' + htmlEscape(report.factionName) + '</div>' + decisions;
  }).join("");
  $("turn-report").innerHTML =
    '<div class="notice">結算預覽不會修改目前存檔。確認後才會套用玩家命令、電腦勢力治理、城池收支與季度推進。</div>' +
    '<p>本季：' + result.from.year + '年 ' + SEASON_NAMES[result.from.season] + ' → 下一季：' + result.to.year + '年 ' + SEASON_NAMES[result.to.season] + '</p>' +
    orders + aiRows + aiSiegeRows + siegeRows + encounterRows + rows + (result.warnings.length ? '<div class="notice warning">警告：' + result.warnings.length + ' 項，請確認資源短缺。</div>' : "");
  $("turn-dialog").showModal();
}
function confirmTurn() {
  if (!pendingPreview) return;
  const result = settleTurn(state, ECONOMY_RULES_V1, WORLD_GEOGRAPHY_190, MOVEMENT_RULES_V1, MILITARY_RULES_V1, CITY_DEVELOPMENT_RULES_V1);
  if (!result.ok) { setMessage("結算失敗：" + result.error); return; }
  state = result.state;
  pendingPreview = null;
  $("turn-dialog").close();
  render();
  const encounterCount = result.report.newBattles?.length ?? 0;
  const siegeCount = result.report.newSieges?.length ?? 0;
  setMessage("季度結算完成：" + state.turn.year + "年" + SEASON_NAMES[state.turn.season] + "。已處理 " + result.report.cityCount + " 座城池。" + (siegeCount ? " 新增 " + siegeCount + " 處圍城，請至該城軍事面板決定攻城或圍困。" : "") + (encounterCount ? " 新增 " + encounterCount + " 場軍隊遭遇，請至軍事面板處理。" : ""));
}
function save() {
  const result = saveGame(STORAGE, "manual", state, { gameVersion: "0.1.0" });
  $("save-status").textContent = result.ok ? "已存檔 " + new Date(result.savedAt).toLocaleTimeString("zh-TW") : "存檔失敗：" + result.error;
  setMessage(result.ok ? "本機存檔完成。" : "存檔失敗：" + result.error);
}
function load() {
  const result = loadGame(STORAGE, "manual");
  if (!result.ok) { setMessage("讀檔失敗：" + result.error); return; }
  state = result.state; selectedArmyId = null; selectedBattleId = null; selectedGeneralId = state.factions.find((faction) => faction.id === state.playerFactionId)?.rulerGeneralId || null; selectedNodeId = ""; mapMode = "overview"; mapZoom = 1; overviewOpen = false; currentView = "天下"; render(); setMessage("已載入本機存檔。");
}
function downloadJson(raw) {
  const blob = new Blob([raw], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = "three-kingdoms-" + state.turn.year + "-turn-" + state.turn.turnNumber + ".json";
  document.body.append(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportSave() {
  const result = exportGameSave(state, { slotId: "manual", gameVersion: "0.1.0" });
  if (!result.ok) { setMessage("匯出失敗：" + result.error); return; }
  downloadJson(result.raw); setMessage("已匯出 JSON 存檔檔案。");
}
async function importSave(file) {
  try {
    const raw = await file.text();
    const result = importGameSave(raw);
    if (!result.ok) { setMessage("匯入失敗：" + result.error); return; }
    state = result.state; selectedArmyId = null; selectedGeneralId = state.factions.find((faction) => faction.id === state.playerFactionId)?.rulerGeneralId || null; selectedNodeId = ""; mapMode = "overview"; mapZoom = 1; overviewOpen = false; currentView = "天下"; render();
    setMessage("匯入成功。請確認劇本與存檔版本後繼續遊玩。");
  } catch { setMessage("無法讀取匯入檔案。"); }
}

document.querySelectorAll(".hud-nav-button").forEach((button) => button.addEventListener("click", () => {
  selectedArmyId = null;
  selectedBattleId = null;
  if (button.dataset.view === "勢") {
    currentView = "天下";
    overviewOpen = true;
  } else {
    currentView = button.dataset.view;
    overviewOpen = false;
  }
  document.querySelectorAll(".hud-nav-button").forEach((item) => item.classList.toggle("active", item === button));
  render();
}));
$("close-detail-panel").addEventListener("click", () => {
  currentView = "天下";
  overviewOpen = false;
  selectedArmyId = null;
  selectedBattleId = null;
  render();
});
$("map-zoom-in").addEventListener("click", () => { mapZoom = Math.min(2.6, +(mapZoom + 0.2).toFixed(2)); renderMap(); });
$("map-zoom-out").addEventListener("click", () => { mapZoom = Math.max(1, +(mapZoom - 0.2).toFixed(2)); renderMap(); });
$("world-map").addEventListener("click", (event) => {
  if (event.target.closest(".map-node, .army-map-marker, .battle-map-marker, .deployment-node")) return;
  cityCardOpen = false;
  selectedNodeId = "";
  selectedArmyId = null;
  selectedBattleId = null;
  currentView = "天下";
  overviewOpen = false;
  $("city-float-card").hidden = true;
  render();
});
document.addEventListener("pointerdown", (event) => {
  const card = $("city-float-card");
  if (!card || card.hidden || card.contains(event.target)) return;
  if (event.target.closest?.(".map-node, .army-map-marker, .battle-map-marker, .deployment-node")) return;
  dismissCityCard();
}, true);
// Capture the close action before mobile WebViews retarget or swallow the synthetic click.
document.addEventListener("click", (event) => {
  const closeButton = event.target.closest?.("[data-city-card-close]");
  if (!closeButton) return;
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
  dismissCityCard();
}, true);
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !cityCardOpen) return;
  const card = $("city-float-card");
  if (!card || card.hidden) return;
  event.preventDefault();
  dismissCityCard();
});
$("world-map").addEventListener("wheel", (event) => {
  event.preventDefault();
  mapZoom = Math.max(1, Math.min(2.6, +(mapZoom + (event.deltaY < 0 ? 0.12 : -0.12)).toFixed(2)));
  renderMap();
}, { passive: false });
$("preview-turn").addEventListener("click", makeTurnPreview);
$("confirm-turn").addEventListener("click", confirmTurn);
$("cancel-turn").addEventListener("click", () => $("turn-dialog").close());
$("close-dialog").addEventListener("click", () => $("turn-dialog").close());
$("tactical-dialog-close").addEventListener("click", () => $("tactical-battle-dialog").close());
$("save-game").addEventListener("click", save);
$("load-game").addEventListener("click", load);
$("export-game").addEventListener("click", exportSave);
$("import-game").addEventListener("click", () => $("import-file").click());
$("import-file").addEventListener("change", (event) => {
  const file = event.target.files && event.target.files[0];
  if (file) importSave(file);
  event.target.value = "";
});
document.querySelectorAll("[data-start-faction]").forEach((button) => {
  button.addEventListener("click", () => {
    try {
      state = createScenario190State(san11Generals, button.dataset.startFaction);
      selectedArmyId = null;
      selectedBattleId = null;
      const selectedFaction = state.factions.find((faction) => faction.id === state.playerFactionId);
      selectedGeneralId = selectedFaction?.rulerGeneralId || null;
      // Start on the complete strategic map; do not preselect the player's capital.
      selectedNodeId = "";
      mapMode = "overview";
      mapZoom = 1;
      overviewOpen = false;
      currentView = "天下";
      render();
      $("scenario-select-dialog").close();
      const faction = state.factions.find((item) => item.id === state.playerFactionId);
      setMessage("新局開始：你選擇了" + faction.name + "。本局起始資源與兵力採遊戲平衡值，非史實統計。");
    } catch (error) {
      setMessage("無法開始劇本：" + error.message);
    }
  });
});
loadSan11Generals().then((records) => {
  san11Generals = records;
  state = createScenario190State(records, "faction_dong_zhuo");
  selectedGeneralId = state.factions.find((faction) => faction.id === state.playerFactionId)?.rulerGeneralId || null;
  const mapCheck = validateWorldMap(WORLD_GEOGRAPHY_190);
  if (!mapCheck.valid) setMessage("地圖資料錯誤：" + mapCheck.errors.join(" "));
  render();
  $("scenario-select-dialog").showModal();
  setMessage("請選擇本局君主。初平元年正月，反董卓聯軍已經起兵。可選君主：董卓、張邈、韓馥。");
}).catch((error) => setMessage("無法載入武將資料：" + error.message));