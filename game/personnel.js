import { loadSan11GeneralDatabase } from "../src/data/generals.js";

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

export function renderPersonnelView(root, generals, selectedId, city, onSelect) {
  const query = root.querySelector("#general-search")?.value || "";
  const selected = generals.find((g) => g.id === selectedId) || generals[0] || null;
  const filtered = generals.filter((g) => !query || g.name.includes(query) || String(g.source.recordId).includes(query));
  const roster = filtered.slice(0, 100).map((g) =>
    '<button class="general-row ' + (selected && selected.id === g.id ? "active" : "") + '" data-general-id="' + g.id + '">' +
    portraitMarkup(g, "general-thumb", "general-thumb-fallback") +
    '<span class="general-row-name">' + esc(g.name) +
    '<small>原始編號 ' + esc(g.source.recordId) + ' · ' + esc(g.portraitId || "未提供肖像代碼") + '</small></span>' +
    '<span class="general-row-stats">' + g.stats.leadership + ' / ' + g.stats.war + '</span></button>'
  ).join("");
  const detail = selected ? '<section class="general-profile"><div class="general-profile-head">' +
    portraitMarkup(selected, "general-portrait", "general-portrait-fallback") +
    '<div><h2>' + esc(selected.name) + '</h2><small>三國志11資料編號 ' + selected.id +
    ' · 肖像索引：' + esc(selected.portraitId || "無") + '</small></div></div><div class="general-stat-grid">' +
    [["統率",selected.stats.leadership],["武力",selected.stats.war],["智力",selected.stats.intelligence],["政治",selected.stats.politics],["魅力",selected.stats.charisma]]
    .map(([label,value]) => '<div class="general-stat"><span>'+label+'</span><strong>'+number(value)+'</strong></div>').join("") +
    '</div><div class="notice">使用既有三國志11人物肖像圖庫；依武將姓名對應原圖，未找到的肖像會明確標示，不會以生成圖替代。</div>' +
    '<div class="section-title">人物列傳</div><p class="general-bio">' + esc(selected.biography || "原始資料沒有列傳。").replace(/\r?\n/g,"<br>") +
    '</p><div class="section-title">目前遊戲配置</div><div class="notice">此測試劇本尚未配置武將所屬勢力與城市，不會擅自替人物編造歸屬。</div></section>' : '<div class="notice">沒有符合條件的武將。</div>';
  root.innerHTML = '<div class="section-title">武將名鑑</div><div class="personnel-summary"><strong>' + generals.length + '</strong><span>名既有武將資料</span><span class="source-tag">三國志11資料庫</span></div>' +
    '<input id="general-search" class="general-search" type="search" placeholder="搜尋武將姓名或編號" value="' + esc(query) + '">' +
    '<div class="general-browser"><div class="general-list"><div class="list-caption">搜尋結果 ' + filtered.length + ' 名（最多顯示100名）</div>' + (roster || '<div class="notice">沒有搜尋結果。</div>') +
    '</div><div class="general-detail">' + detail + '</div></div>' +
    '<div class="portrait-credit">肖像來源：<a href="https://github.com/renmu123/koei_san_character_img" target="_blank" rel="noopener noreferrer">renmu123／koei_san_character_img</a>。圖像由原始圖庫載入，未複製進本遊戲儲存庫。</div>';
  root.querySelectorAll(".portrait-frame img").forEach((img) => img.addEventListener("error", () => {
    img.hidden = true;
    const fallback = img.parentElement.querySelector(".portrait-missing");
    if (fallback) fallback.hidden = false;
  }, { once: true }));
  root.querySelector("#general-search").addEventListener("input", (event) => {
    const value = event.target.value;
    renderPersonnelView(root, generals, selectedId, city, onSelect);
    const next = root.querySelector("#general-search");
    next.value = value;
    next.focus();
    next.setSelectionRange(value.length,value.length);
  });
  root.querySelectorAll("[data-general-id]").forEach((button) => button.addEventListener("click", () => onSelect(button.dataset.generalId)));
}
