const number = (v) => new Intl.NumberFormat("zh-TW").format(Number(v) || 0);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export async function loadSan11Generals() {
  const response = await fetch("../data/san11/general.json");
  if (!response.ok) throw new Error("無法載入三國志11武將資料：" + response.status);
  const records = await response.json();
  if (!Array.isArray(records)) throw new Error("武將資料格式錯誤");
  return records;
}
export function renderPersonnelView(root, generals, selectedId, city, onSelect) {
  const query = root.querySelector("#general-search")?.value || "";
  const selected = generals.find((g) => g.id === selectedId) || generals[0] || null;
  const filtered = generals.filter((g) => !query || g.name.includes(query) || String(g.id).includes(query));
  const roster = filtered.slice(0, 100).map((g) =>
    '<button class="general-row ' + (selected && selected.id === g.id ? "active" : "") + '" data-general-id="' + g.id + '">' +
    '<span class="general-seal">' + esc(g.name.slice(0,1)) + '</span><span class="general-row-name">' + esc(g.name) +
    '<small>編號 ' + g.id + ' · ' + esc(g.pic || "未提供肖像代碼") + '</small></span>' +
    '<span class="general-row-stats">' + g.command + ' / ' + g.mforce + '</span></button>'
  ).join("");
  const detail = selected ? '<section class="general-profile"><div class="general-profile-head"><div class="general-portrait-code">' +
    esc(selected.name.slice(0,1)) + '</div><div><h2>' + esc(selected.name) + '</h2><small>三國志11資料編號 ' + selected.id +
    ' · 肖像索引：' + esc(selected.pic || "無") + '</small></div></div><div class="general-stat-grid">' +
    [['統率',selected.command],['武力',selected.mforce],['智力',selected.intelligence],['政治',selected.politics],['魅力',selected.charm]]
    .map(([label,value]) => '<div class="general-stat"><span>'+label+'</span><strong>'+number(value)+'</strong></div>').join("") +
    '</div><div class="notice">此為既有三國志11資料。肖像索引已保留；本專案目前尚未找到對應的圖片檔，因此不會用新生成圖片替代。</div>' +
    '<div class="section-title">人物列傳</div><p class="general-bio">' + esc(selected.biography || "原始資料沒有列傳。").replace(/\r?\n/g,"<br>") +
    '</p><div class="section-title">目前遊戲配置</div><div class="notice">此測試劇本尚未配置武將所屬勢力與城市，不會擅自替人物編造歸屬。</div></section>' : '<div class="notice">沒有符合條件的武將。</div>';
  root.innerHTML = '<div class="section-title">武將名鑑</div><div class="personnel-summary"><strong>' + generals.length + '</strong><span>名既有武將資料</span><span class="source-tag">三國志11資料庫</span></div>' +
    '<input id="general-search" class="general-search" type="search" placeholder="搜尋武將姓名或編號" value="' + esc(query) + '">' +
    '<div class="general-browser"><div class="general-list"><div class="list-caption">搜尋結果 ' + filtered.length + ' 名（最多顯示100名）</div>' + (roster || '<div class="notice">沒有搜尋結果。</div>') +
    '</div><div class="general-detail">' + detail + '</div></div>';
  root.querySelector("#general-search").addEventListener("input", (event) => {
    const value = event.target.value;
    renderPersonnelView(root, generals, selectedId, city, onSelect);
    const next = root.querySelector("#general-search");
    next.value = value;
    next.focus();
    next.setSelectionRange(value.length,value.length);
  });
  root.querySelectorAll("[data-general-id]").forEach((button) => button.addEventListener("click", () => onSelect(Number(button.dataset.generalId))));
}
