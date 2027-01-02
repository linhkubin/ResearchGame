// Tab "Studio": game mới của các studio đang theo dõi, studio đang đổ vào kiểu gì, hồ sơ từng studio, gợi ý studio nên theo
// dõi. Dữ liệu: lib/studio.mjs (API /api/studio, /api/studio/detail; bản công khai đọc data/studio.json và data/studio/…).
// Đường dẫn #/studio/<new|trend|list|suggest>, hồ sơ một studio: #/studio/s/<tên>. Mọi id/lớp có tiền tố "sd-".
import { PUZZLE_KINDS, PUZZLE_OTHER, puzzleKindName } from "./puzzle.js";
import { ytLink } from "./links.js";

const $ = (s, el = document) => el.querySelector(s);
const STATIC = !!window.STATIC_SITE;
const compact = new Intl.NumberFormat("vi", { notation: "compact", maximumFractionDigits: 1 });
const num = (n) => (n == null ? "–" : compact.format(n));
const full = (n) => Number(n).toLocaleString("vi-VN");
const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
const norm = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").toLowerCase();
const ls = (k, v) => (v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v));
const between = (a, b) => Math.round((Date.parse(b + "T12:00:00") - Date.parse(a + "T12:00:00")) / 864e5);

let C; // hàm dùng chung app.js đưa sang: { api, post, esc, safeUrl, iconImg, gameHref, tikTag, meta }
let D = null, seq = 0, poll = null;

const TABS = [
  { key: "new", name: "Game mới ra" },
  { key: "trend", name: "Studio đang làm kiểu gì" },
  { key: "list", name: "Danh sách studio" },
  { key: "company", name: "Công ty" },
  { key: "suggest", name: "Gợi ý theo dõi" },
];
const PERIODS = [7, 14, 30, 90, 180, 365];
const STAGES = [
  { key: "", name: "Tất cả", test: () => true },
  { key: "out", name: "Đã phát hành", test: (g) => g.stage === "out" },
  { key: "early", name: "Đang chạy thử / sắp ra", test: (g) => g.stage === "test" || g.stage === "soon" },
  { key: "chart", name: "Đang trên bảng Mỹ", test: (g) => g.rank },
];
// Tốc độ để xếp hạng: lượt cài mỗi ngày; game chỉ có trên App Store thì quy đổi thô ~50 lượt cài cho mỗi đánh giá
const pace = (g) => Math.max(g.gplay?.perDay ?? 0, (g.ios?.perDay ?? 0) * 50);
// Ngày / số ngày tính là "mới": lên store thứ hai cũng tính
const when = (g) => g.port?.date ?? g.released ?? g.firstSeen;
const ageOf = (g) => g.port?.age ?? (g.stage === "out" ? g.age : g.stage === "soon" ? 0 : between(g.firstSeen, D.date));
const SORTS = [
  { key: "new", name: "Mới nhất", by: (a, b) => when(b).localeCompare(when(a)) || pace(b) - pace(a) },
  { key: "pace", name: "Tăng nhanh nhất", by: (a, b) => pace(b) - pace(a) },
  { key: "rank", name: "Hạng ở Mỹ", by: (a, b) => (a.rank?.rank ?? 1e9) - (b.rank?.rank ?? 1e9) || pace(b) - pace(a) },
];
const LIST_SORTS = [
  { key: "last90", name: "Ra nhiều game nhất (90 ngày)", by: (a, b) => b.last90 - a.last90 || b.year - a.year },
  { key: "hits", name: "Nhiều game lên top 50 Mỹ nhất", by: (a, b) => b.hits - a.hits || b.charting - a.charting },
  { key: "rate", name: "Tỉ lệ lên top 50 cao nhất", by: (a, b) => rate(b) - rate(a) || b.year - a.year },
  { key: "last", name: "Vừa ra game", by: (a, b) => String(b.last ?? "").localeCompare(String(a.last ?? "")) },
  { key: "name", name: "Tên", by: (a, b) => a.name.localeCompare(b.name) },
];
// Tỉ lệ chỉ so được khi studio ra từ 3 game trở lên
const rate = (s) => (s.year >= 3 ? s.hits / s.year : -1);

const state = {
  view: "new", id: null, days: Number(ls("sd-days")) || 30, group: ls("sd-group") ?? "", kind: ls("sd-kind") ?? "", stage: "", sort: ls("sd-sort") || "new", q: "",
  span: Number(ls("sd-span")) || 90, listSort: ls("sd-lsort") || "last90", allGenres: false, shown: 100,
};

// ---------- mảnh giao diện dùng chung ----------
const CHART = { free: "miễn phí", grossing: "doanh thu", paid: "trả phí" };
const catName = (k) => (k === "all" ? "Tất cả game" : C.meta?.categories?.find((c) => c.key === k)?.name ?? k);
const colName = (k) => CHART[k] ?? C.meta?.collections?.find((c) => c.key === k)?.name ?? k;
const rankTxt = (r) => `${catName(r.category)} · ${colName(r.collection)} · ${r.store === "ios" ? "iOS" : "Android"}`;
const rankCell = (r) => (r ? `<strong class="sd-rank">#${r.rank}</strong><div class="sd-small">${C.esc(rankTxt(r))}</div>` : `<span class="muted">–</span>`);
const studioHref = (name) => `#/studio/s/${encodeURIComponent(name)}`;
const kindTag = (g) => (g.kind ? `<span class="tag pz" title="Kiểu puzzle (đoán theo tên game)">${C.esc(puzzleKindName(g.kind))}</span>`
  : g.genre ? `<span class="tag">${C.esc(g.genre.split(",")[0])}</span>` : "");
const groupName = (k) => D?.groups?.find((x) => x.key === k)?.name ?? "Tự thêm";
// Game đang trên bảng: mở trang chi tiết trong web; không thì mở store
function gameLink(g) {
  const a = g.rank ? g[g.rank.store] : null;
  if (a) return `href="${C.gameHref(g.rank.store, a.appId)}"`;
  return `href="${C.safeUrl((g.gplay ?? g.ios).url)}" target="_blank" rel="noopener"`;
}
function tik(g) {
  for (const s of ["gplay", "ios"]) if (g[s]) { const t = C.tikTag({ store: s, appId: g[s].appId }); if (t) return t; }
  return "";
}
function stageTag(g) {
  if (g.stage === "test") return `<span class="badge new" title="Google Play chưa ghi ngày phát hành dù game đã có trên store: thường là đang chạy thử">Đang chạy thử</span>`;
  if (g.port && g.port.age <= 90) return `<span class="badge new" title="Đã có ở ${g.port.store === "ios" ? "Android" : "iOS"} từ ${dmy(g.released)}">Mới lên ${g.port.store === "ios" ? "iOS" : "Android"} ${dmy(g.port.date).slice(0, 5)}</span>`;
  if (g.stage === "soon") return `<span class="badge new">Sắp ra ${dmy(g.released)}</span>`;
  return "";
}
function dateCell(g) {
  if (g.stage === "out") return `<span class="nowrap">${dmy(g.released)}</span><div class="sd-small">${g.age <= 0 ? "hôm nay" : g.age < 60 ? `${g.age} ngày` : g.age < 700 ? `${Math.round(g.age / 30)} tháng` : `${(g.age / 365).toFixed(1).replace(".", ",")} năm`}</div>`;
  if (g.stage === "soon") return `<span class="nowrap">${dmy(g.released)}</span><div class="sd-small">đặt trước</div>`;
  return `<span class="muted">chưa rõ</span><div class="sd-small">thấy ${dmy(g.firstSeen)}</div>`;
}
function storeCell(a, unit) {
  if (!a) return `<span class="muted">–</span>`;
  const day = a.perDay ? `<div class="sd-small" title="${a.measured ? "Đo trong khoảng 7 ngày qua" : "Trung bình từ khi ra"}">${a.measured ? "" : "TB "}+${num(a.perDay >= 10 ? Math.round(a.perDay) : a.perDay)}/ngày</div>` : "";
  return `<a href="${C.safeUrl(a.url)}" target="_blank" rel="noopener" title="${a.total == null ? "Mở trên store" : `${full(a.total)} ${unit} · mở trên store`}">${a.total == null ? "Mở ↗" : num(a.total)}</a>${day}`;
}
const gameCell = (g) => `<a class="game" ${gameLink(g)}>${C.iconImg(g)}<div class="meta"><div class="title" title="${C.esc(g.fullTitle)}">${C.esc(g.title)}</div>
  <div class="tags">${stageTag(g)}${kindTag(g)}${tik(g)}${ytLink(g.title)}</div></div></a>`;
const opts = (list, cur, key = "key", name = "name") => list.map((o) => `<option value="${C.esc(o[key])}"${String(o[key]) === String(cur) ? " selected" : ""}>${C.esc(o[name])}</option>`).join("");
const groupOpts = () => opts([{ key: "", name: "Mọi studio" }, ...D.groups, ...(D.studios.some((s) => !s.group) ? [{ key: "own", name: "Tự thêm" }] : [])], state.group);
const inGroup = (() => { let of = null, src = null; return (name) => {
  if (!state.group) return true;
  if (src !== D) { src = D; of = new Map(D.studios.map((s) => [s.name, s.group ?? "own"])); }
  return of.get(name) === state.group;
}; })();

// ---------- Công ty: gộp các tài khoản con về công ty mẹ (lib/companies.mjs) ----------
let companies = null;
async function renderCompany() {
  shell(`<p class="muted">Đang tính…</p>`);
  companies = await C.api("/api/companies");
  if (state.view !== "company") return;
  if (!companies?.date) { $("#sd-main").innerHTML = `<div class="panel muted">Chưa có dữ liệu.</div>`; return; }
  const link = (g) => `<a class="sd-chip" href="${C.gameHref(g.store, g.appId)}" title="${C.esc(g.title)} · #${g.rank}">${C.iconImg(g)}<span>#${g.rank}</span></a>`;
  const delta = (c) => (c.count === c.before ? "" : `<span class="tag ${c.count > c.before ? "up" : "down"}">${c.count > c.before ? "+" : ""}${c.count - c.before}</span>`);
  const rows = (q) => companies.companies.filter((c) => !q || norm(`${c.name} ${c.devs.join(" ")} ${c.games.map((g) => g.title).join(" ")}`).includes(q))
    .map((c) => `<tr><td><strong>${C.esc(c.name)}</strong><div class="sd-small" title="${C.esc(c.devs.join(" · "))}">${c.devs.length > 1 ? `${c.devs.length} tên nhà phát triển: ` : ""}${C.esc(c.devs.slice(0, 3).join(", "))}${c.devs.length > 3 ? "…" : ""}</div></td>
      <td class="num"><strong>${c.count}</strong> ${delta(c)}</td><td class="num">${c.top50}</td><td class="num">#${c.best}</td><td class="num">${c.fresh}</td>
      <td><div class="sd-chips">${c.games.map(link).join("")}</div></td></tr>`).join("") || `<tr><td class="muted center" colspan="6">Không có công ty khớp.</td></tr>`;
  $("#sd-main").innerHTML = `
    <p class="hint">Game đang có trên các bảng xếp hạng Mỹ ngày ${dmy(companies.date)}, gộp mọi tài khoản store về một công ty (Android + iOS cùng tên tính một game). Cột thay đổi so với ${dmy(companies.past)}. Công ty mẹ chỉ gộp theo thương vụ ghi trong lib/companies.mjs, có thể còn thiếu.</p>
    <input type="search" id="sd-cq" placeholder="Tìm công ty, nhà phát triển hoặc game…" aria-label="Tìm công ty">
    <div class="panel flush"><div class="table-wrap"><table class="sd-table"><thead><tr><th>Công ty</th><th class="num">Game trên bảng</th><th class="num">Top 50</th><th class="num">Hạng cao nhất</th><th class="num" title="Game phát hành trong 90 ngày (chỉ tính nhà phát triển có trong kho)">Mới 90 ngày</th><th>Game (tối đa 12)</th></tr></thead><tbody id="sd-crows">${rows("")}</tbody></table></div></div>`;
  $("#sd-cq").addEventListener("input", (e) => { $("#sd-crows").innerHTML = rows(norm(e.target.value).trim()); });
}

// ---------- khung ----------
function shell(body) {
  $("#view-studio").innerHTML = `
    <div class="sd-head"><span class="sd-small" id="sd-meta"></span></div>
    <nav class="subtabs sd-tabs" aria-label="Tab phụ của Studio">${TABS.map((t) => `<a class="subtab${state.view === t.key || (state.view === "s" && t.key === "list") ? " active" : ""}" href="#/studio/${t.key}">${t.name}</a>`).join("")}</nav>
    <div id="sd-main">${body}</div>`;
  renderMeta();
}
function renderMeta() {
  const el = $("#sd-meta");
  if (!el || !D) return;
  const st = D.status ?? {}, bad = D.studios.flatMap((s) => s.accounts.filter((a) => a.error).map((a) => `${s.name} (${a.store === "ios" ? "App Store" : "Google Play"}): ${a.error}`));
  el.innerHTML = `${st.running ? `Đang lấy dữ liệu ${st.done}/${st.total} tài khoản… ` : ""}Theo dõi <strong>${D.studios.length} studio</strong> (${D.studios.reduce((a, s) => a + s.accounts.length, 0)} tài khoản store) · cập nhật ${D.lastFetch ? new Date(D.lastFetch).toLocaleString("vi-VN") : "chưa có"} cùng quy trình hằng ngày${bad.length ? ` · <span class="down" title="${C.esc(bad.join("\n"))}">${bad.length} tài khoản lỗi</span>` : ""}`;
}

// ---------- 1. Game mới ra ----------
function newItems() {
  const q = norm(state.q).trim();
  return D.items.filter((g) => {
    // Game chạy thử có từ trước khi theo dõi studio, và game đặt trước còn hơn 30 ngày mới ra: chỉ hiện khi chọn xem riêng loại này
    if (g.oldTest || (g.stage === "soon" && between(D.date, g.released) > 30) ? state.stage !== "early" : ageOf(g) > state.days) return false;
    return inGroup(g.studio) && STAGES.find((s) => s.key === state.stage).test(g)
      && (!state.kind || (state.kind === "puzzle" ? g.kind : g.kind === state.kind))
      && (!q || norm(`${g.fullTitle} ${g.studio}`).includes(q));
  }).sort(SORTS.find((s) => s.key === state.sort).by);
}
function renderNew() {
  shell(`
    <div class="sd-ctl">
      <label>Ra trong <select id="sd-days">${opts(PERIODS.map((d) => ({ key: d, name: `${d} ngày` })), state.days)}</select></label>
      <label>Studio <select id="sd-group">${groupOpts()}</select></label>
      <label>Kiểu <select id="sd-kind">${opts([{ key: "", name: "Mọi game" }, { key: "puzzle", name: "Mọi puzzle" }, ...PUZZLE_KINDS, PUZZLE_OTHER], state.kind)}</select></label>
      <label>Hiện <select id="sd-stage">${opts(STAGES, state.stage)}</select></label>
      <label>Xếp theo <select id="sd-sort">${opts(SORTS, state.sort)}</select></label>
      <label class="grow">Lọc <input id="sd-q" type="search" placeholder="Tên game hoặc studio…" value="${C.esc(state.q)}"></label>
    </div>
    <div id="sd-body"></div>`);
  const on = (id, key, save, map = (v) => v) => { $(id).onchange = (e) => { state[key] = map(e.target.value); if (save) ls(save, e.target.value); state.shown = 100; newBody(); }; };
  on("#sd-days", "days", "sd-days", Number); on("#sd-group", "group", "sd-group"); on("#sd-kind", "kind", "sd-kind");
  on("#sd-stage", "stage"); on("#sd-sort", "sort", "sd-sort");
  $("#sd-q").oninput = (e) => { state.q = e.target.value; state.shown = 100; newBody(); };
  newBody();
}
function gameTable(items, withStudio, extra = () => "") {
  return `<div class="panel flush"><div class="table-wrap"><table class="sd-table">
    <thead><tr><th>Game</th>${withStudio ? "<th>Studio</th>" : ""}<th>Ngày ra</th><th class="num" title="Lượt cài toàn cầu trên Google Play">Lượt cài Android</th><th class="num" title="Số đánh giá ở Mỹ trên App Store">Đánh giá iOS</th><th>Hạng ở Mỹ</th></tr></thead>
    <tbody>${items.map((g) => `<tr${g.gone ? ` class="sd-gone"` : ""}>
      <td>${gameCell(g)}${extra(g)}</td>
      ${withStudio ? `<td><a class="sd-studio" href="${studioHref(g.studio)}">${C.esc(g.studio)}</a></td>` : ""}
      <td>${dateCell(g)}</td><td class="num">${storeCell(g.gplay, "lượt cài")}</td><td class="num">${storeCell(g.ios, "đánh giá")}</td><td>${rankCell(g.rank)}</td>
    </tr>`).join("")}</tbody></table></div></div>`;
}
function newBody() {
  const items = newItems(), el = $("#sd-body");
  const early = items.filter((g) => g.stage !== "out").length;
  el.innerHTML = items.length ? `
    <p class="hint">${items.length} game của ${new Set(items.map((g) => g.studio)).size} studio${early ? `, trong đó ${early} game đang chạy thử hoặc sắp ra` : ""}. Tính theo ngày phát hành trên store; Android và iOS của cùng một game gộp làm một dòng.</p>
    ${gameTable(items.slice(0, state.shown), true)}
    ${items.length > state.shown ? `<div class="sd-more"><button class="btn" id="sd-more">Xem thêm ${Math.min(100, items.length - state.shown)} game</button></div>` : ""}`
    : `<div class="panel center muted">Không có game phù hợp. Thử chọn khoảng thời gian dài hơn hoặc bỏ bớt bộ lọc.</div>`;
  const more = $("#sd-more");
  if (more) more.onclick = () => { state.shown += 100; newBody(); };
}

// ---------- 2. Studio đang làm kiểu gì ----------
// Chữ quá chung trong tên game, không nói lên chủ đề
const COMMON = new Set(("the a an of and to in on for my your with 3d 2d game games puzzle puzzles match matching sort sorting color colors colour "
  + "colorful block blocks jam blast merge word words tile tiles master challenge brain relax relaxing fun new pro go out off up it is by from vs io "
  + "free offline online classic mini super simulator sim idle tycoon tap play plus run rush world saga adventure story time life quest hero heroes "
  + "legends battle war city crush pop solitaire quiz trivia mobile live day days line fit big all lite").split(" "));
function themes(items) {
  const m = new Map();
  for (const g of items) for (const w of new Set(norm(g.title).split(/[^\p{L}\p{N}]+/u))) {
    if (w.length < 3 || COMMON.has(w) || /^\d+$/.test(w)) continue;
    const k = w.length > 4 ? w.replace(/s$/, "") : w; // "arrows" ~ "arrow"
    const t = m.get(k) ?? m.set(k, { games: [], forms: {} }).get(k);
    t.games.push(g);
    t.forms[w] = (t.forms[w] ?? 0) + 1;
  }
  return [...m].map(([word, { games, forms }]) => ({ word, name: Object.entries(forms).sort((a, b) => b[1] - a[1])[0][0], games, studios: new Set(games.map((g) => g.studio)).size }))
    .filter((t) => t.studios >= 3).sort((a, b) => b.studios - a.studios || b.games.length - a.games.length).slice(0, 24);
}
function renderTrend() {
  const spans = [30, 60, 90, 180];
  shell(`
    <div class="sd-ctl">
      <label>So trong <select id="sd-span">${opts(spans.map((d) => ({ key: d, name: `${d} ngày qua với ${d} ngày trước đó` })), state.span)}</select></label>
      <label>Studio <select id="sd-group">${groupOpts()}</select></label>
      <label class="sd-chk"><span><input type="checkbox" id="sd-all"${state.allGenres ? " checked" : ""}> Hiện cả thể loại không phải puzzle</span></label>
    </div><div id="sd-body"></div>`);
  $("#sd-span").onchange = (e) => { state.span = Number(e.target.value); ls("sd-span", state.span); trendBody(); };
  $("#sd-group").onchange = (e) => { state.group = e.target.value; ls("sd-group", state.group); trendBody(); };
  $("#sd-all").onchange = (e) => { state.allGenres = e.target.checked; trendBody(); };
  trendBody();
}
function trendBody() {
  const n = state.span, all = D.items.filter((g) => inGroup(g.studio) && g.stage !== "soon" && !g.oldTest);
  const cur = all.filter((g) => ageOf(g) < n), prev = all.filter((g) => ageOf(g) >= n && ageOf(g) < 2 * n);
  const keyOf = (g) => (g.kind ? `p:${g.kind}` : state.allGenres && g.genre ? `g:${g.genre.split(",")[0].trim()}` : null);
  const rows = new Map();
  const row = (k) => rows.get(k) ?? rows.set(k, { k, cur: [], prev: [] }).get(k);
  for (const g of cur) if (keyOf(g)) row(keyOf(g)).cur.push(g);
  for (const g of prev) if (keyOf(g)) row(keyOf(g)).prev.push(g);
  const cnt = (l) => new Set(l.map((g) => g.studio)).size;
  const list = [...rows.values()].map((r) => ({ ...r, s: cnt(r.cur), ps: cnt(r.prev), hit: r.cur.filter((g) => g.best && g.best.rank <= 50) }))
    .filter((r) => r.cur.length || r.prev.length).sort((a, b) => (a.k === "p:other") - (b.k === "p:other") || b.s - a.s || b.cur.length - a.cur.length);
  const move = (a, b) => (a > b ? ` <span class="up">▲</span>` : a < b ? ` <span class="down">▼</span>` : "");
  const chips = (l) => l.slice().sort((a, b) => (a.rank?.rank ?? 1e6) - (b.rank?.rank ?? 1e6) || pace(b) - pace(a)).slice(0, 5)
    .map((g) => `<a class="sd-chip" ${gameLink(g)} title="${C.esc(`${g.fullTitle} · ${g.studio}${g.rank ? ` · #${g.rank.rank} ${rankTxt(g.rank)}` : ""}`)}">${C.iconImg(g)}<span>${C.esc(g.title)}</span></a>`).join("");
  const th = themes(cur);
  $("#sd-body").innerHTML = `
    ${th.length ? `<section class="panel"><h2>Chủ đề nhiều studio cùng làm</h2>
      <p class="hint">Chữ xuất hiện trong tên game mới của từ 3 studio trở lên, ${n} ngày qua. Bấm để xem các game đó.</p>
      <div class="sd-themes">${th.map((t) => `<button class="sd-theme" data-word="${C.esc(t.word)}" title="${C.esc(t.games.map((g) => `${g.title} (${g.studio})`).join("\n"))}"><b>${C.esc(t.name)}</b> ${t.studios} studio · ${t.games.length} game</button>`).join("")}</div></section>` : ""}
    <div class="panel flush"><div class="table-wrap"><table class="sd-table">
      <thead><tr><th>Kiểu</th><th class="num">Studio làm</th><th class="num">Game mới</th><th class="num" title="Game ra trong khoảng này đã từng vào top 50 một bảng ở Mỹ">Vào top 50 Mỹ</th><th>Game đứng cao / tăng nhanh nhất</th></tr></thead>
      <tbody>${list.map((r) => `<tr data-kind="${C.esc(r.k)}"><td><strong>${C.esc(r.k.startsWith("p:") ? puzzleKindName(r.k.slice(2)) : r.k.slice(2))}</strong></td>
        <td class="num">${r.s}${move(r.s, r.ps)}<div class="sd-small">trước ${r.ps}</div></td><td class="num">${r.cur.length}${move(r.cur.length, r.prev.length)}<div class="sd-small">trước ${r.prev.length}</div></td>
        <td class="num">${r.hit.length || `<span class="muted">0</span>`}</td><td><div class="sd-chips">${chips(r.cur) || `<span class="muted">Không có game mới</span>`}</div></td></tr>`).join("")}</tbody></table></div></div>
    <p class="hint">Chỉ đếm game của studio đang theo dõi còn trên store. Kiểu puzzle đoán theo tên game nên có thể lệch vài game.</p>`;
  $("#sd-body").onclick = (e) => {
    const w = e.target.closest("[data-word]"), tr = e.target.closest("tr[data-kind]");
    if (!w && (!tr || e.target.closest("a"))) return;
    // Mở tab Game mới ra với bộ lọc tương ứng (không lưu làm mặc định)
    Object.assign(state, { q: w ? w.dataset.word : "", kind: !w && tr.dataset.kind.startsWith("p:") ? tr.dataset.kind.slice(2) : "", stage: "", days: PERIODS.find((d) => d >= n) ?? 90, keep: true });
    if (!w && tr.dataset.kind.startsWith("g:")) return;
    location.hash = "#/studio/new";
  };
}

// ---------- 3. Danh sách studio ----------
function renderList() {
  shell(`
    <div class="sd-ctl">
      <label>Nhóm <select id="sd-group">${groupOpts()}</select></label>
      <label>Xếp theo <select id="sd-lsort">${opts(LIST_SORTS, state.listSort)}</select></label>
      <label class="grow">Lọc <input id="sd-lq" type="search" placeholder="Tên studio…"></label>
    </div><div id="sd-body"></div>`);
  let q = "";
  const body = () => {
    const list = D.studios.filter((s) => inGroup(s.name) && (!q || norm(`${s.name} ${s.accounts.map((a) => a.name).join(" ")}`).includes(q)))
      .sort(LIST_SORTS.find((s) => s.key === state.listSort).by);
    $("#sd-body").innerHTML = `<div class="panel flush"><div class="table-wrap"><table class="sd-table">
      <thead><tr><th>Studio</th><th class="num">Game mới 90 ngày</th><th class="num">Ra trong 1 năm</th><th class="num" title="Game ra trong 1 năm qua từng vào top 50 một bảng ở Mỹ, công cụ chỉ lưu hạng từ 15/10/2026 nên game lên top trước đó không được tính">Vào top 50 Mỹ<div class="sd-small">từ 15/10/2026</div></th><th>Đang trên bảng Mỹ</th><th>Hay làm</th><th>Game gần nhất</th></tr></thead>
      <tbody>${list.map((s) => `<tr data-href="${studioHref(s.name)}">
        <td><a class="game" href="${studioHref(s.name)}">${C.iconImg({ icon: s.icon, title: s.name })}<div class="meta"><div class="title">${C.esc(s.name)}</div><div class="dev">${C.esc(groupName(s.group).replace(/ \(.*/, ""))} · ${s.total} game</div></div></a></td>
        <td class="num">${s.last90}<div class="sd-small">trước đó ${s.prev90}</div></td><td class="num">${s.year}</td>
        <td class="num">${s.hits}${s.year >= 3 ? `<div class="sd-small">${Math.round((s.hits / s.year) * 100)}%</div>` : ""}</td>
        <td>${s.charting ? `${s.charting} game<div class="sd-small" title="${C.esc(rankTxt(s.top.rank))}">${C.esc(s.top.title)} #${s.top.rank.rank}</div>` : `<span class="muted">–</span>`}</td>
        <td><div class="tags">${s.kinds.map((k) => `<span class="tag pz">${C.esc(puzzleKindName(k.key))} ${k.n}</span>`).join("") || `<span class="muted">–</span>`}</div></td>
        <td class="nowrap">${s.last ? dmy(s.last) : "–"}${s.test ? `<div class="sd-small">${s.test} game chạy thử</div>` : ""}</td></tr>`).join("")
        || `<tr><td colspan="7" class="muted center">Không có studio phù hợp.</td></tr>`}</tbody></table></div></div>`;
  };
  $("#sd-group").onchange = (e) => { state.group = e.target.value; ls("sd-group", state.group); body(); };
  $("#sd-lsort").onchange = (e) => { state.listSort = e.target.value; ls("sd-lsort", state.listSort); body(); };
  $("#sd-lq").oninput = (e) => { q = norm(e.target.value).trim(); body(); };
  $("#sd-body").onclick = (e) => { const tr = e.target.closest("tr[data-href]"); if (tr && !e.target.closest("a")) location.hash = tr.dataset.href; };
  body();
}

// ---------- 4. Gợi ý ----------
function renderSuggest() {
  shell(`
    ${STATIC ? "" : `<form class="sd-ctl" id="sd-add"><label class="grow">Thêm studio bằng link một game của họ <input id="sd-url" type="url" required placeholder="https://play.google.com/store/apps/details?id=…  hoặc  https://apps.apple.com/us/app/…/id…"></label><button class="btn primary">Theo dõi</button><span class="sd-small" id="sd-addmsg"></span></form>`}
    <div class="sd-ctl"><label class="sd-chk"><span><input type="checkbox" id="sd-all"${state.allGenres ? " checked" : ""}> Hiện cả studio không làm puzzle</span></label></div>
    <div id="sd-body"></div>`);
  const body = () => {
    const list = D.suggest.filter((s) => state.allGenres || s.puzzle * 2 >= s.n); // ít nhất nửa số game là puzzle
    $("#sd-body").innerHTML = `<p class="hint">Studio chưa theo dõi có game ra trong 1 năm qua đã lên bảng xếp hạng Mỹ trong 60 ngày gần nhất, xếp theo số game và hạng cao tới đâu.</p>
      <div class="panel flush"><div class="table-wrap"><table class="sd-table"><thead><tr><th>Studio</th><th class="num">Game lên bảng</th><th>Game nổi bật (hạng tốt nhất ở Mỹ)</th>${STATIC ? "" : "<th></th>"}</tr></thead>
      <tbody>${list.map((s) => `<tr><td><strong>${C.esc(s.name)}</strong><div class="sd-small">${s.accounts.map((a) => (a.store === "ios" ? "App Store" : "Google Play")).filter((x, i, l) => l.indexOf(x) === i).join(" · ")}</div></td>
        <td class="num">${s.n}${s.puzzle && s.puzzle < s.n ? `<div class="sd-small">${s.puzzle} puzzle</div>` : ""}</td>
        <td><div class="sd-chips">${s.games.map((g) => `<a class="sd-chip" href="${C.gameHref(g.store, g.appId)}" title="${C.esc(`#${g.rank.rank} ${rankTxt(g.rank)} · ra ${dmy(g.released)}`)}">${C.iconImg(g)}<span>${C.esc(g.title)} <b>#${g.rank.rank}</b></span></a>`).join("")}</div></td>
        ${STATIC ? "" : `<td><button class="btn" data-follow="${D.suggest.indexOf(s)}">Theo dõi</button></td>`}</tr>`).join("") || `<tr><td class="muted center" colspan="4">Chưa có gợi ý.</td></tr>`}</tbody></table></div></div>`;
  };
  body();
  $("#sd-all").onchange = (e) => { state.allGenres = e.target.checked; body(); };
  if (STATIC) return;
  const follow = async (btn, payload, say) => {
    btn.disabled = true; say("Đang lấy danh sách game…");
    const r = await C.post("/api/studio/follow", payload).catch((e) => ({ error: String(e.message ?? e) }));
    btn.disabled = false;
    if (r?.error || !r?.studio) return say(`Lỗi: ${r?.error ?? "không theo dõi được"}`);
    D = null;
    location.hash = studioHref(r.studio);
  };
  $("#sd-body").onclick = (e) => {
    const b = e.target.closest("[data-follow]");
    if (!b) return;
    const s = D.suggest[Number(b.dataset.follow)];
    follow(b, { name: s.name, apps: s.accounts.map((a) => ({ store: a.store, appId: a.appId })) }, (t) => { b.textContent = t; });
  };
  $("#sd-add").onsubmit = (e) => { e.preventDefault(); follow($("#sd-add button"), { url: $("#sd-url").value.trim() }, (t) => { $("#sd-addmsg").textContent = t; }); };
}

// ---------- hồ sơ một studio ----------
async function renderStudio(id, my) {
  // Link cũ "<store>:<mã tài khoản>": đổi về tên studio
  const s = D.studios.find((x) => x.name === id || x.accounts.some((a) => `${a.store}:${a.devId}` === id));
  if (!s) return shell(`<div class="panel center muted">Chưa theo dõi studio này. <a href="#/studio/list">Về danh sách</a></div>`);
  shell(`<p class="muted">Đang tải…</p>`);
  const d = await C.api(`/api/studio/detail?id=${encodeURIComponent(s.name)}`);
  if (my !== seq) return;
  if (!d || d.notFound) return shell(`<div class="panel center muted">Không có dữ liệu studio này.</div>`);
  const kinds = new Map();
  for (const g of d.games) if (g.kind) kinds.set(g.kind, (kinds.get(g.kind) ?? 0) + 1);
  const gone = d.games.filter((g) => g.gone).length;
  let kind = "", shown = 100;
  const stat = (label, value, note) => `<div class="stat"><span>${label}</span><strong>${value}</strong><em>${note}</em></div>`;
  shell(`
    <div class="page-head game-head">${C.iconImg({ icon: d.icon, title: d.name }, "icon big")}
      <div class="grow"><h2>${C.esc(d.name)}</h2><div class="tags"><span class="tag">${C.esc(groupName(d.group))}</span>
        ${d.accounts.map((a) => `<a class="tag link" href="${C.safeUrl(a.url)}" target="_blank" rel="noopener">${a.store === "ios" ? "App Store" : "Google Play"}: ${C.esc(a.name)} ↗</a>`).join("")}</div>
        ${d.accounts.filter((a) => a.error).map((a) => `<p class="down">${a.store === "ios" ? "App Store" : "Google Play"}: ${C.esc(a.error)}</p>`).join("")}</div>
      ${STATIC ? "" : `<button class="btn" id="sd-unfollow">Bỏ theo dõi</button>`}
    </div>
    <div class="stats">
      ${stat("Game mới 90 ngày", d.last90, `90 ngày trước đó: ${d.prev90}`)}
      ${stat("Ra trong 1 năm", d.year, d.year >= 3 ? `khoảng ${d.year >= 12 ? `${Math.round(d.year / 12)} game mỗi tháng` : `${Math.round(12 / d.year)} tháng một game`}` : "ít ra game mới")}
      ${stat("Từng vào top 50 Mỹ", `${d.hits}/${d.year}`, "game ra 1 năm qua; hạng chỉ lưu từ 15/10/2026")}
      ${stat("Đang trên bảng Mỹ", d.charting, d.top ? `cao nhất: ${C.esc(d.top.title)} #${d.top.rank.rank}` : "chưa có")}
    </div>
    <div class="sd-ctl"><label>Kiểu <select id="sd-pk">${opts([{ key: "", name: `Mọi game (${d.games.length})` }, ...[...PUZZLE_KINDS, PUZZLE_OTHER].filter((k) => kinds.has(k.key)).map((k) => ({ key: k.key, name: `${k.name} (${kinds.get(k.key)})` }))], "")}</select></label>
      <span class="sd-small">Mới nhất trước.${gone ? ` ${gone} game không còn trên store, xếp cuối.` : ""}${d.unknown ? ` ${d.unknown} game chưa tra được ngày ra.` : ""}${d.accounts.some((a) => a.capped) ? " Store chỉ cho xem một phần danh sách của studio này, game cũ có thể thiếu." : ""}</span></div>
    <div id="sd-body"></div>`);
  const body = () => {
    const list = d.games.filter((g) => !kind || g.kind === kind);
    $("#sd-body").innerHTML = gameTable(list.slice(0, shown), false, (g) => (g.gone ? `<div class="sd-small">không còn thấy từ ${dmy(g.gone)}</div>` : g.best && !g.rank && g.best.rank <= 50 ? `<div class="sd-small">từng lên #${g.best.rank} ${C.esc(rankTxt(g.best))}</div>` : ""))
      + (list.length > shown ? `<div class="sd-more"><button class="btn" id="sd-more">Xem thêm ${Math.min(100, list.length - shown)} game</button></div>` : "");
    const more = $("#sd-more");
    if (more) more.onclick = () => { shown += 100; body(); };
  };
  $("#sd-pk").onchange = (e) => { kind = e.target.value; shown = 100; body(); };
  const un = $("#sd-unfollow");
  if (un) un.onclick = async () => {
    if (!confirm(`Bỏ theo dõi ${d.name}? Danh sách game đã lưu của studio này cũng bị xoá.`)) return;
    await C.post("/api/studio/unfollow", { name: d.name });
    D = null;
    location.hash = "#/studio/list";
  };
  body();
}

// ---------- vào tab ----------
export async function showStudio(sub, id, ctx) {
  C = ctx;
  const my = ++seq;
  clearTimeout(poll);
  state.view = sub === "s" && id ? "s" : TABS.some((t) => t.key === sub) ? sub : "new";
  // Bộ lọc do bấm từ tab "Studio đang làm kiểu gì" chỉ dùng cho lần mở đó
  if (state.keep) state.keep = false;
  else if (state.view === "new") Object.assign(state, { q: "", stage: "", kind: ls("sd-kind") ?? "", days: Number(ls("sd-days")) || 30 });
  state.shown = 100;
  if (!D) {
    $("#view-studio").innerHTML = `<p class="muted">Đang tải…</p>`;
    const d = await C.api("/api/studio").catch(() => null);
    if (my !== seq) return;
    if (!d?.studios?.length) { $("#view-studio").innerHTML = `<div class="panel center muted">Chưa có dữ liệu studio. Dữ liệu được lấy trong quy trình hằng ngày.</div>`; return; }
    D = d;
  }
  if (state.view === "s") await renderStudio(id, my);
  else ({ new: renderNew, trend: renderTrend, list: renderList, suggest: renderSuggest, company: renderCompany })[state.view]();
  // Đang lấy dữ liệu: vài giây xem lại tiến độ, xong thì nạp số mới
  if (!STATIC && D?.status?.running) poll = setTimeout(() => { if (my === seq && document.body.dataset.view === "studio") { D = null; showStudio(sub, id, ctx); } }, 8000);
}
