import { loadSan11GeneralDatabase } from "../src/data/generals.js";
import { calculateCityGovernance } from "../src/systems/economy-system.js";

const number = (v) => new Intl.NumberFormat("zh-TW").format(Number(v) || 0);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

const PORTRAIT_ROOT = "https://raw.githubusercontent.com/renmu123/koei_san_character_img/master/";
const PORTRAIT_OVERRIDES = Object.freeze({
  185: "san/313_s/孔伷 kong zhou.jpg",
  230: "san/313_s/司马伷 Sima zhou.jpg",
  264: "san/310_s/钟会.jpg",
  305: "san/310_s/辛毗.jpg",
  478: "san/310_s/田豫.jpg",
  506: "san/313_s/马云禄 ma yun lu.jpg"
});
const MISSING_PORTRAIT_IDS = new Set([126, 236, 250, 257, 258, 262, 277, 278, 617]);

function portraitUrl(general) {
  const sourceId = Number(general.source?.recordId);
  if (MISSING_PORTRAIT_IDS.has(sourceId)) return "";
  const path = PORTRAIT_OVERRIDES[sourceId] || ("san/311_s/" + general.name + ".jpg");
  return PORTRAIT_ROOT + path.split("/").map((part) => encodeURIComponent(part)).join("/");
}

export function getGeneralPortraitUrl(general) {
  return general && typeof general === "object" ? portraitUrl(general) : "";
}

function portraitMarkup(general, className, fallbackClassName) {
  const url = portraitUrl(general);
  if (!url) return '<span class="' + fallbackClassName + ' portrait-missing">未收錄</span>';
  return '<span class="portrait-frame ' + className + '"><img loading="lazy" src="' + esc(url) +
    '" alt="' + esc(general.name) + '肖像"><span class="' + fallbackClassName +
    ' portrait-missing" hidden>未收錄</span></span>';
}

export async function loadSan11Generals(options = {}) {
  return loadSan11GeneralDatabase(options);
}

export function renderPersonnelView(root, generals, selectedId, city, onSelect, gameState = {}, onAppoint = () => {}, onMove = () => {}) {
  const query = root.querySelector("#general-search")?.value || "";
  const selected = generals.find((g) => g.id === selectedId) || generals[0] || null;
  const gameGenerals = Array.isArray(gameState.generals) ? gameState.generals : [];
  const gameCities = Array.isArray(gameState.cities) ? gameState.cities : [];
  const cityGeneralIds = Array.isArray(city?.generalIds) ? city.generalIds : [];
  const selectedGameGeneral = selected ? gameGenerals.find((g) => g.id === selected.id) || null : null;
  const filtered = generals.filter((g) => !query || g.name.includes(query) || (g.displayName && g.displayName.includes(query)) || String(g.source.recordId).includes(query));
  const roster = filtered.slice(0, 100).map((g) =>
    '<button class="general-row ' + (selected && selected.id === g.id ? "active" : "") + '" data-general-id="' + esc(g.id) + '">' +
    portraitMarkup(g, "general-thumb", "general-thumb-fallback") +
    '<span class="general-row-name">' + esc(g.displayName || g.name) +
    '<small>原始編號 ' + esc(g.source.recordId) + ' · ' + esc(g.portraitId || "未提供肖像代碼") + '</small></span>' +
    '<span class="general-row-stats">' + number(g.stats.leadership) + ' / ' + number(g.stats.war) + '</span></button>'
  ).join("");

  const stationed = gameGenerals.filter((g) => cityGeneralIds.includes(g.id));
  const stationedHtml = stationed.length ? stationed.map((g) => {
    const source = generals.find((item) => item.id === g.id);
    const name = source ? (source.displayName || source.name) : (g.displayName || g.name || g.id);
    const post = city.governorGeneralId === g.id ? "太守" : "在城武將";
    return '<div class="personnel-roster-row"><strong>' + esc(name) + '</strong><span>' + post + '</span></div>';
  }).join("") : '<div class="notice">本城目前沒有已配置的在籍武將。劇本配置完成後，這裡會列出本城所有武將。</div>';

  let assignmentHtml = '<div class="notice">此人物目前尚未加入本劇本；資料庫名鑑不會自動替武將編造勢力或所在城市。</div>';
  if (selectedGameGeneral) {
    const location = selectedGameGeneral.location || {};
    if (location.type === "city") {
      const locationCity = gameCities.find((item) => item.id === location.id);
      assignmentHtml = '<div class="notice">目前所在：' + esc(locationCity?.name || location.id) +
        '；勢力：' + esc(selectedGameGeneral.factionId || "未配置") + '</div>';
    } else if (location.type === "prisoner") {
      const captor = gameState.factions?.find((faction) => faction.id === location.id);
      const origin = gameState.factions?.find((faction) => faction.id === selectedGameGeneral.factionId);
      assignmentHtml = '<div class="notice">目前狀態：俘虜；收押勢力：' + esc(captor?.name || location.id || "不明") +
        '；原屬勢力：' + esc(origin?.name || selectedGameGeneral.factionId || "不明") + '</div>';
    } else {
      assignmentHtml = '<div class="notice">目前狀態：' + esc(location.type || selectedGameGeneral.status || "未配置") + '</div>';
    }
  }

  const atSelectedCity = Boolean(selectedGameGeneral &&
    selectedGameGeneral.factionId === gameState.playerFactionId &&
    city.ownerFactionId === gameState.playerFactionId &&
    selectedGameGeneral.location?.type === "city" &&
    selectedGameGeneral.location.id === city.id &&
    cityGeneralIds.includes(selectedGameGeneral.id) &&
    selectedGameGeneral.factionId === city.ownerFactionId &&
    city.ownerFactionId);
  const friendlyDestinations = gameCities.filter((item) =>
    item.id !== city.id && city.ownerFactionId === gameState.playerFactionId && item.ownerFactionId === gameState.playerFactionId
  );
  let governancePreviewHtml = "";
  if (atSelectedCity) {
    const currentGovernance = calculateCityGovernance(city, gameGenerals);
    const candidateCity = { ...city, governorGeneralId: selectedGameGeneral.id };
    const candidateGovernance = calculateCityGovernance(candidateCity, gameGenerals);
    const currentPolitics = currentGovernance.governorPolitics;
    const candidatePolitics = candidateGovernance.governorPolitics;
    const buildCost = (politics) => politics === null ? 1.1 :
      Math.max(0.85, Math.min(1.15, 1 - (politics - 50) * 0.002));
    const currentCost = buildCost(currentPolitics);
    const candidateCost = buildCost(candidatePolitics);
    const pct = (value) => Math.round(value * 100) + "%";
    const signedPoints = (value) => (value > 0 ? "+" : "") + Math.round(value * 100) + " 個百分點";
    governancePreviewHtml =
      '<div class="governor-preview"><div class="section-title">太守任命效果預覽</div>' +
      '<div class="governor-preview-grid">' +
      '<div><small>收入效率</small><strong>' + pct(candidateGovernance.incomeModifier) + '</strong><em>' +
      signedPoints(candidateGovernance.incomeModifier - currentGovernance.incomeModifier) + '</em></div>' +
      '<div><small>建設成本</small><strong>' + pct(candidateCost) + '</strong><em>' +
      signedPoints(candidateCost - currentCost) + '</em></div>' +
      '<div><small>季度民心</small><strong>' + (candidateGovernance.publicOrderDelta > 0 ? "+" : "") +
      number(candidateGovernance.publicOrderDelta) + '</strong><em>' +
      signedPoints((candidateGovernance.publicOrderDelta - currentGovernance.publicOrderDelta) / 100) + '</em></div>' +
      '<div><small>其他治理武將</small><strong>' + number(candidateGovernance.supportOfficerCount) + ' 名</strong><em>不含新任太守</em></div>' +
      '</div><p>依目前在城武將能力計算；收入效率、建設成本與民心效果會在季度結算時套用。此預覽不會提前任命或改變命令。</p></div>';
  }
  let actionHtml = '<div class="notice">目前尚未建立此人物的劇本任職資料，因此任命與調動按鈕不會對未配置武將開放。</div>';
  if (atSelectedCity) {
    const isGovernor = city.governorGeneralId === selectedGameGeneral.id;
    const destinationOptions = friendlyDestinations.map((item) =>
      '<option value="' + esc(item.id) + '">' + esc(item.name || item.id) + '</option>'
    ).join("");
    actionHtml = '<div class="personnel-actions"><button id="appoint-governor" ' +
      (isGovernor ? "disabled" : "") + '>' + (isGovernor ? "目前已任命為太守" : "任命為本城太守") + '</button>' +
      (friendlyDestinations.length ? '<select id="general-destination">' + destinationOptions + '</select><button id="move-general">調往友方城市</button>' : "") +
      '</div>';
  } else if (selectedGameGeneral && selectedGameGeneral.location?.type === "city" &&
      selectedGameGeneral.factionId === gameState.playerFactionId && city.ownerFactionId === gameState.playerFactionId) {
    actionHtml = '<div class="personnel-actions"><button id="move-general-here">調入本城</button></div>';
  }

  const prisoners = gameGenerals.filter((general) =>
    general.status === "captured" &&
    general.location?.type === "prisoner" &&
    general.location.id === gameState.playerFactionId
  );
  const prisonerRows = prisoners.map((general) => {
    const source = generals.find((item) => item.id === general.id);
    const name = source ? (source.displayName || source.name) : (general.displayName || general.name || general.id);
    const originalFaction = gameState.factions?.find((faction) => faction.id === general.factionId);
    return '<button class="general-row prisoner-row ' + (selected && selected.id === general.id ? "active" : "") +
      '" data-general-id="' + esc(general.id) + '">' +
      (source ? portraitMarkup(source, "general-thumb", "general-thumb-fallback") : '<span class="general-thumb-fallback">' + esc(name.slice(0, 1)) + '</span>') +
      '<span class="general-row-name">' + esc(name) +
      '<small>原屬勢力：' + esc(originalFaction?.name || general.factionId || "不明") + '</small></span>' +
      '<span class="prisoner-status">俘虜</span></button>';
  }).join("");
  const prisonerPanel = '<section class="prisoner-roster-panel"><div class="section-title">俘虜名冊（' +
    number(prisoners.length) + '）</div>' +
    (prisoners.length ? '<div class="prisoner-roster">' + prisonerRows + '</div>' :
      '<div class="notice">目前沒有由本勢力收押的俘虜。</div>') +
    '<p class="prisoner-note">此處只記錄俘虜與原屬勢力；釋放、招降等人事命令尚未開放。</p></section>';
  const detail = selected ? '<section class="general-profile"><div class="general-profile-head">' +
    portraitMarkup(selected, "general-portrait", "general-portrait-fallback") +
    '<div><h2>' + esc(selected.displayName || selected.name) + '</h2><small>三國志11原始編號 ' + esc(selected.source.recordId) +
    ' · 肖像索引：' + esc(selected.portraitId || "無") + '</small></div></div><div class="general-stat-grid">' +
    [["統率",selected.stats.leadership],["武力",selected.stats.war],["智力",selected.stats.intelligence],["政治",selected.stats.politics],["魅力",selected.stats.charisma]]
    .map(([label,value]) => '<div class="general-stat"><span>'+label+'</span><strong>'+number(value)+'</strong></div>').join("") +
    '</div><div class="notice">使用既有三國志11人物肖像圖庫；依武將姓名對應原圖，未找到的肖像會明確標示，不會以生成圖替代。</div>' +
    '<div class="section-title">人物列傳</div><p class="general-bio">' + esc(selected.biography || "原始資料沒有列傳。").replace(/\r?\n/g,"<br>") +
    '</p><div class="section-title">目前任職與所在</div>' + assignmentHtml +
    '<div class="section-title">本城在籍武將（' + stationed.length + '）</div><div class="personnel-roster">' + stationedHtml + '</div>' +
    governancePreviewHtml + '<div class="section-title">人事命令</div>' + actionHtml + '</section>' : '<div class="notice">沒有符合條件的武將。</div>';

  root.innerHTML = '<div class="section-title">武將名鑑</div><div class="personnel-summary"><strong>' + generals.length + '</strong><span>名既有武將資料</span><span class="source-tag">三國志11資料庫</span></div>' +
    '<input id="general-search" class="general-search" type="search" placeholder="搜尋武將姓名或編號" value="' + esc(query) + '">' +
    '<div class="general-browser"><div class="general-list"><div class="list-caption">搜尋結果 ' + filtered.length + ' 名（最多顯示100名）</div>' + (roster || '<div class="notice">沒有搜尋結果。</div>') +
    '</div><div class="general-detail">' + detail + '</div></div>' +
    prisonerPanel +
    '<div class="portrait-credit">肖像來源：<a href="https://github.com/renmu123/koei_san_character_img" target="_blank" rel="noopener noreferrer">renmu123／koei_san_character_img</a>。圖像由原始圖庫載入，未複製進本遊戲儲存庫。</div>';

  root.querySelectorAll(".portrait-frame img").forEach((img) => img.addEventListener("error", () => {
    img.hidden = true;
    const fallback = img.parentElement.querySelector(".portrait-missing");
    if (fallback) fallback.hidden = false;
  }, { once: true }));
  root.querySelector("#general-search").addEventListener("input", (event) => {
    const value = event.target.value;
    renderPersonnelView(root, generals, selectedId, city, onSelect, gameState, onAppoint, onMove);
    const next = root.querySelector("#general-search");
    next.value = value;
    next.focus();
    next.setSelectionRange(value.length,value.length);
  });
  root.querySelectorAll("[data-general-id]").forEach((button) => button.addEventListener("click", () => onSelect(button.dataset.generalId)));
  root.querySelector("#appoint-governor")?.addEventListener("click", () => onAppoint(city.id, selected.id));
  root.querySelector("#move-general")?.addEventListener("click", () => {
    const destinationId = root.querySelector("#general-destination")?.value;
    if (destinationId) onMove(selected.id, city.id, destinationId);
  });
  root.querySelector("#move-general-here")?.addEventListener("click", () => {
    onMove(selected.id, selectedGameGeneral.location.id, city.id);
  });
}
