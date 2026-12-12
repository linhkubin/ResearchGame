// Tab "Xu hướng Mỹ": từ khoá / sự kiện được tìm kiếm tăng đột biến trên Google ở Mỹ (Google Trends > Trending now), gom
// theo ngày / tuần / tháng để lấy ý tưởng game. Dữ liệu: lib/trends (quy trình 08:30 bước "trends", hoặc npm run trends),
// API /api/trends/… (lib/trends/routes.mjs). Bản công khai (window.STATIC_SITE): đọc file JSON do lib/trends/export.mjs xuất
// vào trends/data. Tab phụ theo đường dẫn #/trends/<day|week|month>; mọi id/lớp trong tab có tiền tố "gt-".

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const STATIC = !!window.STATIC_SITE;
const compact = new Intl.NumberFormat("vi", { notation: "compact", maximumFractionDigits: 1 });
const num = (n) => (n == null ? "–" : compact.format(n));
const ls = (k, v) => (v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v));
const fmtTime = (ts) => (ts ? new Date(ts * 1000).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "");
const ago = (ts) => {
  if (!ts) return "";
  const h = (Date.now() / 1000 - ts) / 3600;
  if (h < 1) return "vừa xong";
  if (h < 24) return `${Math.floor(h)} giờ trước`;
  return `${Math.floor(h / 24)} ngày trước`;
};
const dur = (h) => (h < 24 ? `${h} giờ` : `${Math.round(h / 24)} ngày`);

const cache = new Map();
const load = (file) => {
  if (!cache.has(file)) cache.set(file, fetch(`trends/data/${file}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return cache.get(file);
};
const api = (path, params = {}) => {
  if (STATIC) {
    if (path === "events") return load(`events/${params.geo}-${params.period}.json`).then((d) => d ?? { items: [], cats: [] });
    return load(`${path}.json`).then((d) => d ?? {});
  }
  const q = new URLSearchParams(params).toString();
  return fetch(`/api/trends/${path}${q ? `?${q}` : ""}`).then((r) => r.json());
};
const post = (path) => fetch(`/api/trends/${path}`, { method: "POST" }).then((r) => r.json());

const TABS = [
  { key: "day", name: "24 giờ qua" },
  { key: "week", name: "7 ngày" },
  { key: "month", name: "30 ngày" },
];
// Mặc định bỏ Thể thao (một nửa số xu hướng, chủ yếu từng trận đấu), Luật & chính phủ, Chính trị
const DEFAULT_OFF = [17, 10, 14];
const SORTS = [
  { key: "volume", name: "Lượt tìm (cả sự kiện)" }, { key: "recent", name: "Mới bắt đầu trước" },
  { key: "long", name: "Kéo dài lâu nhất" }, { key: "increase", name: "% tăng" },
];
const state = {
  view: "week", geo: ls("gt-geo") || "US", sort: ls("gt-sort") || "volume", q: "",
  off: new Set(JSON.parse(ls("gt-off") || "null") ?? DEFAULT_OFF), shown: 60,
};
let META = null, DATA = null, ready = null, seq = 0;

function buildShell() {
  $("#view-trends").innerHTML = `
    <div class="gt-head">
      <span class="gt-small">Từ khoá và sự kiện được tìm kiếm tăng đột biến trên Google ở Mỹ (Google Trends &gt; Trending now), gom các từ khoá cùng một câu chuyện thành một sự kiện. Dùng để bắt ý tưởng chủ đề / bối cảnh game theo thời sự, mùa, văn hoá đại chúng.</span>
      <span class="gt-status"><span id="gt-status"></span>${STATIC ? "" : `<button class="btn" id="gt-refresh">Lấy mới</button>`}</span>
    </div>
    <nav class="subtabs" aria-label="Khoảng thời gian">${TABS.map((t) => `<a class="subtab" href="#/trends/${t.key}" data-gt-tab="${t.key}">${t.name}</a>`).join("")}</nav>
    <div id="gt-cats" class="gt-cats"></div>
    <div class="gt-controls">
      ${(META?.geos?.length ?? 1) > 1 ? `<label>Nước <select id="gt-geo">${META.geos.map((g) => `<option>${g}</option>`).join("")}</select></label>` : ""}
      <label>Sắp xếp <select id="gt-sort">${SORTS.map((s) => `<option value="${s.key}">${s.name}</option>`).join("")}</select></label>
      <label class="grow">Lọc <input id="gt-q" type="search" placeholder="Từ khoá, truy vấn…"></label>
      <span class="gt-presets"><button class="btn" data-gt-preset="idea" title="Bỏ Thể thao, Luật & chính phủ, Chính trị">Gợi ý cho game</button><button class="btn" data-gt-preset="all">Tất cả chủ đề</button></span>
    </div>
    <div id="gt-main"></div>`;
  $("#gt-sort").value = state.sort;
  $("#gt-sort").onchange = (e) => { state.sort = e.target.value; ls("gt-sort", state.sort); state.shown = 60; render(); };
  if ($("#gt-geo")) {
    $("#gt-geo").value = state.geo;
    $("#gt-geo").onchange = async (e) => { state.geo = e.target.value; ls("gt-geo", state.geo); await loadData(); render(); };
  }
  let t;
  $("#gt-q").oninput = (e) => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value.trim().toLowerCase(); state.shown = 60; render(); }, 250); };
  $("#view-trends").addEventListener("click", (e) => {
    // "chỉ xem": tắt mọi chủ đề khác; bấm ô chủ đề: bật / tắt chủ đề đó
    const only = e.target.closest("[data-gt-only]");
    if (only) {
      const id = Number(only.dataset.gtOnly);
      state.off = new Set(Object.keys(META?.categories ?? {}).map(Number).filter((x) => x !== id));
      saveOff();
      return render();
    }
    const c = e.target.closest("[data-gt-cat]");
    if (c) {
      const id = Number(c.dataset.gtCat);
      if (state.off.has(id)) state.off.delete(id); else state.off.add(id);
      saveOff();
      return render();
    }
    const p = e.target.closest("[data-gt-preset]");
    if (p) { state.off = new Set(p.dataset.gtPreset === "idea" ? DEFAULT_OFF : []); saveOff(); return render(); }
    if (e.target.closest("[data-gt-more]")) { state.shown += 60; return render(); }
    const q = e.target.closest("[data-gt-q]");
    if (q) { e.preventDefault(); state.q = q.dataset.gtQ; $("#gt-q").value = state.q; return render(); }
  });
  if (!STATIC) $("#gt-refresh").onclick = async () => {
    const r = await post("refresh");
    $("#gt-status").textContent = r.started ? "Đang lấy xu hướng mới…" : "Đang có một lần lấy dữ liệu khác chạy";
    setTimeout(async () => { cache.clear(); await loadData(); render(); }, 6000);
  };
}
const saveOff = () => { ls("gt-off", JSON.stringify([...state.off])); state.shown = 60; };

async function loadData() {
  cache.clear();
  [META, DATA] = await Promise.all([api("meta"), api("events", { geo: state.geo, period: state.view })]);
  const lr = META?.lastRun;
  $("#gt-status").textContent = lr ? `Cập nhật ${new Date(lr.finished_at).toLocaleString("vi-VN")}${lr.failed ? ` · ${lr.failed} lỗi` : ""}` : "Chưa có dữ liệu";
  if (lr?.failed) $("#gt-status").title = JSON.parse(lr.errors || "[]").map((x) => `${x.what}: ${x.error}`).join("\n");
}

const catName = (c) => META?.categories?.[c]?.name ?? `Chủ đề ${c}`;
function renderCats() {
  const cats = DATA?.cats ?? [];
  const max = Math.max(1, ...cats.map((c) => c.volume));
  $("#gt-cats").innerHTML = cats.map((c) => {
    const off = state.off.has(c.cat);
    const idea = META?.categories?.[c.cat]?.idea;
    return `<button class="gt-cat${off ? " off" : ""}" data-gt-cat="${c.cat}" title="${esc(idea ? `Góc ý tưởng: ${idea}` : "")}\nBấm để bật / tắt chủ đề này">
      <span class="gt-bar" style="width:${Math.max(3, (c.volume / max) * 100).toFixed(1)}%"></span>
      <b>${esc(catName(c.cat))}</b> <span class="gt-small">${c.events} sự kiện · ${num(c.volume)}</span>
      <span class="gt-only" data-gt-only="${c.cat}" title="Chỉ xem chủ đề này">chỉ xem</span></button>`;
  }).join("");
}

const SORTERS = {
  volume: (a, b) => b.volume - a.volume, recent: (a, b) => b.started - a.started,
  long: (a, b) => b.hours - a.hours || b.volume - a.volume, increase: (a, b) => (b.increase ?? 0) - (a.increase ?? 0) || b.volume - a.volume,
};
function eventHtml(e, i) {
  const cat = e.cats[0];
  const idea = META?.categories?.[cat]?.idea;
  const extra = e.queries.filter((q) => q !== e.title).slice(0, 10);
  return `<article class="gt-ev">
    <div class="gt-rank">${i + 1}</div>
    ${e.picture ? `<img class="gt-pic" loading="lazy" referrerpolicy="no-referrer" src="${esc(e.picture)}" alt="" onerror="this.remove()">` : ""}
    <div class="gt-evbody">
      <div class="gt-title"><a href="https://www.google.com/search?q=${encodeURIComponent(e.title)}" target="_blank" rel="noopener noreferrer">${esc(e.title)}</a>
        ${e.active ? `<span class="gt-badge up">đang lên</span>` : ""}
        ${e.cats.slice(0, 3).map((c) => `<span class="gt-badge" data-gt-only="${c}" title="Chỉ xem chủ đề này">${esc(catName(c))}</span>`).join("")}</div>
      <div class="gt-meta"><b>${num(e.volume)}+</b> lượt tìm${e.n > 1 ? ` (${e.n} từ khoá)` : ""}${e.increase ? ` · tăng ${e.increase.toLocaleString("vi-VN")}%` : ""}
        · bắt đầu ${ago(e.started)} (${fmtTime(e.started)}) · ${e.active ? `đã kéo dài ${dur(e.hours)}` : `kéo dài ${dur(e.hours)}`}
        · <a href="https://trends.google.com/trends/explore?geo=${encodeURIComponent(state.geo)}&date=now%207-d&q=${encodeURIComponent(e.title)}" target="_blank" rel="noopener noreferrer">Google Trends ↗</a></div>
      ${extra.length ? `<div class="gt-qs">${extra.map((q) => `<a href="#" data-gt-q="${esc(q)}" title="Lọc theo từ này">${esc(q)}</a>`).join("")}</div>` : ""}
      ${e.news?.length ? `<div class="gt-news">${e.news.map((n) => `<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a> <span class="gt-small">${esc(n.source)}</span>`).join("<br>")}</div>` : ""}
      ${idea ? `<div class="gt-idea">💡 ${esc(idea)}</div>` : ""}
    </div>
  </article>`;
}

function render() {
  const my = ++seq;
  const view = $("#view-trends");
  view.querySelectorAll("[data-gt-tab]").forEach((a) => a.classList.toggle("active", a.dataset.gtTab === state.view));
  if (my !== seq) return;
  renderCats();
  const main = $("#gt-main");
  if (!DATA?.items?.length) { main.innerHTML = `<div class="gt-empty">Chưa có dữ liệu xu hướng.</div>`; return; }
  const q = state.q;
  const list = DATA.items.filter((e) => !state.off.has(e.cats[0] ?? 11)
    && (!q || e.title.includes(q) || e.queries.some((x) => x.toLowerCase().includes(q)))).sort(SORTERS[state.sort] ?? SORTERS.volume);
  const span = DATA.from ? `${fmtTime(DATA.from)} → ${fmtTime(DATA.to)}` : "";
  const monthNote = state.view === "month" && META?.from && DATA.to - META.from < 29 * 86400
    ? ` <b>Dữ liệu mới thu từ 10/12/2026 (Google chỉ cho xem 7 ngày gần nhất), nên 30 ngày đầy dần theo từng ngày.</b>` : "";
  main.innerHTML = `<p class="gt-hint">${DATA.total.toLocaleString("vi-VN")} sự kiện (${DATA.trends.toLocaleString("vi-VN")} từ khoá) bắt đầu trong ${span}; đang hiện ${list.length.toLocaleString("vi-VN")} sau bộ lọc (mỗi chủ đề tối đa ${({ day: 60, week: 150, month: 250 })[state.view]} sự kiện lớn nhất). Lượt tìm là mức sàn Google ước tính ("500K+"), cộng các từ khoá của cùng sự kiện. Bấm chủ đề ở trên để bật / tắt, bấm một truy vấn để lọc theo nó.${monthNote}</p>
    <div class="gt-list">${list.slice(0, state.shown).map(eventHtml).join("")}</div>
    ${list.length > state.shown ? `<div class="gt-more"><button class="btn" data-gt-more>Xem thêm (${list.length - state.shown})</button></div>` : ""}`;
}

// Gọi từ route() của app.js với tab phụ trong đường dẫn #/trends/<tab>
export async function showTrends(sub) {
  const view = TABS.some((t) => t.key === sub) ? sub : "week";
  const changed = view !== state.view;
  state.view = view;
  if (!ready) {
    ready = (async () => {
      META = await api("meta");
      buildShell();
      await loadData();
    })();
    await ready;
  } else {
    await ready;
    if (changed) { state.shown = 60; await loadData(); }
  }
  render();
}
