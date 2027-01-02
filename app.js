// ================= tiện ích chung =================
import { staticApi } from "./static-api.js";
import { outLinks, youtubeUrl } from "./links.js";
import { puzzleKind, matchPuzzle, countKinds, setPuzzleIds, puzzleKindName } from "./puzzle.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u) => (/^https:\/\//.test(u ?? "") ? esc(u) : "");
// Bỏ dấu để lọc ("lien quan" ~ "Liên Quân")
const norm = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

// Bản tĩnh trên GitHub Pages (lib/export.mjs chèn cờ này): đọc file JSON thay cho server
const STATIC = !!window.STATIC_SITE;
if (STATIC) document.documentElement.classList.add("static");
const api = (path, opts) => (STATIC ? staticApi(path, opts) : fetch(path, opts).then((r) => r.json()));
const post = (path, body) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });

// Icon: bản tĩnh dùng file chép kèm; bản local đi qua proxy server (tránh bị Google chặn 429)
const iconSrc = (u) => (/^icons\//.test(u ?? "") ? u : /^https:\/\//.test(u ?? "") ? (STATIC ? u : `/icon?u=${encodeURIComponent(u)}`) : "");
const iconImg = (a, cls = "icon") =>
  `<img class="${cls}" src="${iconSrc(a.icon)}" alt="" loading="lazy" data-letter="${esc((a.title ?? "?").trim().charAt(0).toUpperCase())}">`;

// Ảnh lỗi: thay bằng ô chữ cái đầu
document.addEventListener("error", (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.dataset.letter) return;
  const tile = document.createElement("span");
  tile.className = img.className + " icon-fallback";
  tile.textContent = img.dataset.letter;
  img.replaceWith(tile);
}, true);

const fmtDate = (d) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");
const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString("vi-VN") : "");
const relTime = (iso) => {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d) / 864e5);
  if (days <= 0) return "hôm nay";
  if (days === 1) return "hôm qua";
  if (days < 30) return `${days} ngày trước`;
  return d.toLocaleDateString("vi-VN");
};
const gameHref = (store, appId) => `#/game/${store}/${encodeURIComponent(appId)}`;
// Hồ sơ studio (tab Studio); nhận cả tên studio lẫn "<store>:<mã tài khoản>"
const studioHref = (id) => `#/studio/s/${encodeURIComponent(id)}`;
const storeBadge = (s) => `<span class="sbadge ${s}">${s === "gplay" ? "Google Play" : "App Store"}</span>`;
const fmtNum = (n) => Number(n).toLocaleString("vi-VN");

let meta = null;
let view = "overview";
let chartData = null;

// ---------- lưu lựa chọn ----------
const PREF_KEY = "chart-tracker-prefs";
const prefs = (() => { try { return JSON.parse(localStorage.getItem(PREF_KEY)) ?? {}; } catch { return {}; } })();
function savePrefs() {
  for (const id of ["country", "compare", "store", "category", "collection"]) prefs[id] = $("#" + id).value;
  try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch {}
}

// ---------- lọc game puzzle (thanh #genre-bar, dùng chung mọi tab danh sách game) ----------
// genre: "" = mọi game, "puzzle" = mọi puzzle, còn lại = một kiểu trong PUZZLE_KINDS (public/puzzle.js)
let genre = prefs.genre ?? "";
const pzTag = (kind) => (kind ? `<span class="tag pz" title="Kiểu puzzle (đoán theo tên game)">${esc(puzzleKindName(kind))}</span>` : "");

// Lọc danh sách theo lựa chọn puzzle; toKey(item) -> { title, store, appId, hint }.
// Đồng thời vẽ thanh lọc với số game của từng kiểu trong danh sách (trước khi lọc puzzle).
// unique(item): khoá gộp khi một game xuất hiện nhiều lần (vd nhiều bảng), để đếm theo game chứ không theo dòng
function puzzleFilter(items, toKey, unique) {
  const seen = new Map();
  const tagged = items.map((it) => {
    const kind = puzzleKind(toKey(it));
    if (unique) seen.set(unique(it), kind);
    return { it, kind };
  });
  const kinds = unique ? [...seen.values()] : tagged.map((t) => t.kind);
  renderGenreBar(kinds);
  return tagged.filter((t) => matchPuzzle(genre, t.kind));
}

function renderGenreBar(kinds) {
  const total = kinds.length, nPuzzle = kinds.filter(Boolean).length;
  const list = countKinds(kinds);
  // Kiểu đang chọn mà danh sách này không có: vẫn hiện (số 0) để bỏ chọn được
  if (genre && genre !== "puzzle" && !list.some((k) => k.key === genre)) list.push({ key: genre, name: puzzleKindName(genre), n: 0 });
  const chip = (key, name, n) =>
    `<button class="genre-chip${genre === key ? " on" : ""}${n ? "" : " zero"}" data-genre="${esc(key)}">${esc(name)}<span class="n">${n}</span></button>`;
  $("#genre-bar").innerHTML = `<span class="gb-label">Puzzle</span>`
    + chip("", "Mọi game", total) + chip("puzzle", "Tất cả puzzle", nPuzzle)
    + list.map((k) => chip(k.key, k.name, k.n)).join("")
    + `<span class="gb-hint" title="Puzzle = từng vào bảng Puzzle của store trong 30 ngày, hoặc tên/thể loại có từ khoá puzzle. Kiểu game đoán theo từ khoá trong tên.">Kiểu game đoán theo tên ⓘ</span>`;
}

function setGenre(g) {
  genre = g;
  prefs.genre = g;
  savePrefs();
  if (view === "chart") renderChart();
  else if (view === "newgames") renderNewGames();
  else if (view === "potential") renderPotential();
  else route();
}

const nameOf = (list, key, field = "key") => list.find((x) => x[field] === key)?.name ?? key;
const comboLabel = (c) => `${nameOf(meta.countries, c.country, "code")} · ${nameOf(meta.categories, c.category)} · ${nameOf(meta.collections, c.collection)}`;

function fillSelect(el, items, valueKey, saved) {
  el.innerHTML = items.map((x) => `<option value="${esc(x[valueKey])}">${esc(x.name)}</option>`).join("");
  if (saved && items.some((x) => x[valueKey] === saved)) el.value = saved;
}

// App Store không có mục Casual: ẩn thể loại không hỗ trợ theo store đang chọn
function refreshCategoryOptions() {
  const store = $("#store").value;
  const cur = $("#category").value;
  fillSelect($("#category"), meta.categories.filter((c) => c[store]), "key", cur || prefs.category);
}

function setNotice(text) {
  $("#notice").hidden = !text;
  $("#notice").textContent = text ?? "";
}

// ---------- khối hiển thị dùng chung ----------
function deltaBadge(r) {
  if (r.isNew) return `<span class="badge new">MỚI</span>`;
  if (r.delta == null) return `<span class="badge same">–</span>`;
  if (r.delta > 0) return `<span class="badge up">▲ ${r.delta}</span>`;
  if (r.delta < 0) return `<span class="badge down">▼ ${-r.delta}</span>`;
  return `<span class="badge same">0</span>`;
}

function sparkline(values) {
  const pts = values.map((v, i) => [i, v]).filter(([, v]) => v != null);
  if (pts.length < 2) return `<span class="muted">–</span>`;
  const w = 90, h = 26, n = values.length - 1 || 1;
  const max = Math.max(...pts.map(([, v]) => v)), min = Math.min(...pts.map(([, v]) => v));
  const span = Math.max(max - min, 1);
  const xy = pts.map(([i, v]) => [(i / n) * (w - 4) + 2, ((v - min) / span) * (h - 6) + 3]);
  const last = xy[xy.length - 1];
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
    <polyline points="${xy.map((p) => p.join(",")).join(" ")}"/><circle cx="${last[0]}" cy="${last[1]}" r="2.4"/></svg>`;
}

function appCell(a) {
  return `${iconImg(a)}
    <div class="meta"><div class="title">${esc(a.title)}</div><div class="dev">${esc(a.developer)}</div>`;
}

// Một dòng game trong danh sách (Tổng quan, Tóm tắt)
function listItem(it, extra = "", kind = null) {
  const move = it.prevRank ? `#${it.prevRank} → #${it.rank}` : `#${it.rank}`;
  return `<li><a class="row-link" href="${gameHref(it.store, it.appId)}">
    ${appCell(it)}
      <div class="tags">${pzTag(kind)}${extra || `<span class="tag">${esc(it.storeName)} · ${esc(it.categoryName)} · ${esc(it.collectionName)}</span>`}${outLinks(it)}</div>
    </div>
    <div class="right">${it.prevRank ? deltaBadge(it) : `<span class="badge new">MỚI</span>`}<div class="rankmove">${move}</div></div>
  </a></li>`;
}
const emptyLi = (t) => `<li class="empty">${esc(t)}</li>`;
const multiTags = (m) => m.hits.map((h) =>
  `<span class="tag">${esc(h.storeName)} · ${esc(h.categoryName)} · ${esc(h.collectionName)} ${h.prevRank ? `▲${h.delta}` : "mới"}</span>`).join("");

// ================= Tổng quan =================
let ovCache = null;
async function loadOverview() {
  const country = $("#country").value, compare = $("#compare").value;
  // Giữ bản vừa tải: đổi lựa chọn puzzle chỉ lọc lại, không gọi lại API (lần đầu có thể mất vài giây)
  const key = `${country}-${compare}`;
  if (ovCache?.key !== key) ovCache = { key, ov: await api(`/api/overview?country=${country}&compare=${compare}`) };
  const ov = ovCache.ov;
  const noCompare = ov.compared === 0;
  const msg = !ov.latest ? "Chưa có dữ liệu." : noCompare ? "Cần ít nhất 2 ngày dữ liệu để so sánh." : "Không có.";
  setNotice(ov.latest && noCompare
    ? `Mới có dữ liệu ngày ${fmtDate(ov.latest)}. Mục tăng hạng và game mới sẽ xuất hiện từ lần cập nhật ngày tiếp theo.`
    : null);
  renderPicks(country);
  const lists = rankLists(ov);
  const none = genre ? "Không có game thuộc kiểu puzzle đang chọn." : msg;
  const fill = (el, rows, max, withMulti) => {
    $(el).innerHTML = rows.length ? rows.slice(0, max).map(({ it, kind }) => listItem(it, withMulti ? multiTags(it) : "", kind)).join("")
      : emptyLi(ov.latest && !noCompare ? none : msg);
  };
  fill("#ov-multi", lists.multi, 30, true);
  fill("#ov-climbers", lists.climbers, 40);
  fill("#ov-new", lists.newcomers, 40);
}

// "Đáng chú ý hôm nay" (lib/highlights.mjs): chọn sẵn mỗi ngày; đang lọc puzzle thì dùng danh sách riêng của puzzle
const picksCache = {};
async function renderPicks(country) {
  const el = $("#ov-picks");
  picksCache[country] ??= await api(`/api/highlights?country=${country}`).catch(() => null);
  if ($("#country").value !== country) return;
  const d = picksCache[country];
  el.hidden = !d?.date;
  if (el.hidden) return;
  const list = genre ? d.puzzle.filter((g) => matchPuzzle(genre, g.kind)) : d.all;
  el.innerHTML = `<h2>Đáng chú ý hôm nay</h2>
    <p class="hint">Game sắp bứt phá nhất ở ${esc(countryName(country))}, dữ liệu ${fmtDate(d.date)}. Game đã chọn thì ${d.repeatDays} ngày sau mới hiện lại.</p>
    ${list.length ? `<div class="picks">${list.map((g) => `<a class="pick" href="${g.rising ? safeUrl(g.url) : gameHref(g.store, g.appId)}"${g.rising ? ` target="_blank" rel="noopener"` : ""}>
      <div class="pick-head">${iconImg(g)}<div class="meta"><div class="title" title="${esc(g.title)}">${esc(g.title)}</div><div class="dev">${esc(g.developer)}</div></div></div>
      <ul>${g.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
      <div class="tags">${pzTag(g.kind)}${g.stores.map((s) => `<span class="tag">${s === "ios" ? "iOS" : "Android"}</span>`).join("")}${outLinks(g)}</div></a>`).join("")}</div>`
      : `<p class="muted">Hôm nay không có game nào thuộc kiểu puzzle đang chọn.</p>`}`;
}

// Lọc puzzle cho bộ ba danh sách (Tổng quan, mỗi quốc gia trong Tóm tắt); thanh lọc đếm theo game, không theo dòng
const rankKey = (x) => ({ title: x.title, store: x.store, appId: x.appId, hint: x.category === "puzzle" ? "puzzle" : "" });
function rankLists(src, extraUnique = []) {
  const all = [...src.multi.map((x) => ["multi", x]), ...src.climbers.map((x) => ["climbers", x]), ...src.newcomers.map((x) => ["newcomers", x]), ...extraUnique];
  const kept = puzzleFilter(all, ([, x]) => rankKey(x), ([, x]) => `${x.store}:${x.appId}`);
  const out = { multi: [], climbers: [], newcomers: [], extra: [] };
  for (const { it: [list, x], kind } of kept) out[list in out ? list : "extra"].push({ it: x, kind });
  return out;
}

// ================= Bảng xếp hạng =================
function comboQuery() {
  return ["store", "country", "category", "collection"].map((k) => `${k}=${encodeURIComponent($("#" + k).value)}`).join("&");
}

async function loadChart(keepDate = false) {
  const date = keepDate ? $("#date").value : "";
  chartData = await api(`/api/chart?${comboQuery()}&compare=${$("#compare").value}${date ? `&date=${date}` : ""}`);
  $("#date").innerHTML = chartData.dates.map((d) => `<option value="${d}">${fmtDate(d)}</option>`).join("");
  if (chartData.date) $("#date").value = chartData.date;
  if (!chartData.date) setNotice("Bảng này chưa có dữ liệu.");
  else if (!chartData.compareDate) setNotice(`Dữ liệu ngày ${fmtDate(chartData.date)}. Chưa có ngày trước đó để so sánh thay đổi thứ hạng.`);
  else setNotice(`So sánh ${fmtDate(chartData.date)} với ${fmtDate(chartData.compareDate)}.`);
  renderChart();
}

function renderChart() {
  if (!chartData) return;
  const q = norm($("#search").value.trim());
  const mv = $("#movement").value;
  const store = $("#store").value;
  const cat = $("#category").value;
  const rows = puzzleFilter(chartData.rows.filter((r) => {
    if (q && !norm(`${r.title} ${r.developer}`).includes(q)) return false;
    if (mv === "up") return r.delta > 0;
    if (mv === "down") return r.delta < 0;
    if (mv === "new") return r.isNew;
    return true;
  }), (r) => ({ title: r.title, store, appId: r.appId, hint: cat === "puzzle" ? "puzzle" : "" }));
  $("#chart-body").innerHTML = rows.length ? rows.map(({ it: r, kind }) => `
    <tr data-href="${gameHref(store, r.appId)}">
      <td class="num rank">${r.rank}</td>
      <td class="num">${deltaBadge(r)}</td>
      <td><a class="game" href="${gameHref(store, r.appId)}">${appCell(r)}<div class="tags">${pzTag(kind)}${outLinks({ ...r, store })}</div></div></a></td>
      <td class="hide-sm">${sparkline(r.spark)}</td>
      <td class="num hide-sm">${r.score != null ? r.score.toFixed(1) : `<span class="muted">–</span>`}</td>
      <td class="hide-sm muted">${fmtDate(r.firstSeen)}</td>
    </tr>`).join("") : `<tr><td colspan="6" class="muted center">Không có game phù hợp.</td></tr>`;

  $("#dropped-count").textContent = chartData.dropped.length;
  $("#dropped").innerHTML = chartData.dropped.length
    ? chartData.dropped.map((d) => `<li><a class="row-link" href="${gameHref(store, d.appId)}">${appCell(d)}<div class="tags">${outLinks({ ...d, store })}</div></div><span class="rankmove">trước đó #${d.prevRank}</span></a></li>`).join("")
    : emptyLi("Không có.");
}

// ================= Tin ngành =================
let newsLoaded = false;
let newsPollTimer = null;

function gameChips(games) {
  return games.length ? `<div class="chips">${games.map((g) => `
    <a class="chip${g.climbing ? " climbing" : ""}" title="${esc(g.title)} · ${esc(g.label)}" href="${gameHref(g.store, g.appId)}">
      ${iconImg(g)} ${esc(g.name)} <span class="muted">#${g.rank}</span>${g.climbing ? ` <span class="up">▲ đang lên</span>` : ""}
    </a>`).join("")}</div>` : "";
}

function newsCard(n, withSummary = true) {
  return `<article class="news">
    <div class="news-top">
      <span class="news-src">${esc(n.sourceName)}</span>
      <span>${relTime(n.published)}</span>
      ${n.isData ? `<span class="flag data">Số liệu</span>` : ""}
    </div>
    <h3><a href="${safeUrl(n.link)}" target="_blank" rel="noopener">${esc(n.title)}</a></h3>
    ${withSummary && n.summary ? `<p>${esc(n.summary.length > 260 ? n.summary.slice(0, 260) + "…" : n.summary)}</p>` : ""}
    ${gameChips(n.games)}
  </article>`;
}

async function loadNews() {
  const params = new URLSearchParams({
    source: $("#news-source").value,
    days: $("#news-days").value,
    onlyData: $("#news-data").checked ? "1" : "0",
    onlyMatched: $("#news-matched").checked ? "1" : "0",
    q: $("#news-q").value.trim(),
  });
  const data = await api(`/api/news?${params}`);
  if (!newsLoaded) {
    const cur = $("#news-source").value;
    $("#news-source").innerHTML = `<option value="">Tất cả nguồn</option>` +
      data.sources.map((s) => `<option value="${esc(s.key)}">${esc(s.name)}</option>`).join("");
    $("#news-source").value = cur;
    newsLoaded = true;
  }
  setNotice(null);
  const st = data.status;
  const errs = st.errors?.length ? ` · ${st.errors.length} nguồn lỗi (${st.errors.map((e) => esc(e.source)).join(", ")})` : "";
  const matched = data.items.filter((i) => i.games.length).length;
  $("#news-meta").innerHTML = st.running
    ? "Đang lấy tin…"
    : `${data.items.length} bài · ${matched} bài nhắc game trong chart · cập nhật ${st.lastFetch ? fmtDateTime(st.lastFetch) : "chưa"}${errs}`;
  $("#news-refresh").disabled = st.running;
  $("#news-list").innerHTML = data.items.length ? data.items.map((n) => newsCard(n)).join("")
    : `<div class="panel muted center">Không có bài phù hợp.</div>`;
  clearTimeout(newsPollTimer);
  if (st.running) newsPollTimer = setTimeout(() => view === "news" && loadNews(), 2000);
}

// ================= Android / iOS =================
// Hai tab chính dùng chung dữ liệu bảng xếp hạng (store gplay / ios), mỗi tab có 4 tab phụ theo đường dẫn
// #/android/<tab phụ> (chart, newgames, potential, puzzle). Quốc gia chọn chung ở ô #country, mặc định Mỹ.
const PLATFORMS = { android: { store: "gplay", name: "Android" }, ios: { store: "ios", name: "iOS" } };
const PLATFORM_SUBS = [["chart", "Bảng xếp hạng"], ["newgames", "Game mới"], ["potential", "Game tiềm năng"], ["puzzle", "Puzzle"]];
let platform = PLATFORMS[prefs.platform] ? prefs.platform : "android";
const platStore = () => PLATFORMS[platform].store;
const countryName = (code) => nameOf(meta.countries, code, "code");
const pct = (w) => `${Math.round((w ?? 0) * 100)}%`;

// ================= Game mới (tab phụ của Android / iOS) =================
let ngData = null;   // danh sách game mới của một nước (ngData.country), cả hai store
let ngTrend = null;
const NG_SELECTS = ["ng-days", "ng-sort", "ng-genre", "ng-size", "ng-momentum", "ng-score", "ng-found", "ng-term"];
const NG_CHECKS = ["ng-noclone", "ng-nochart", "ng-rising", "ng-followed"];
// Quy mô tối thiểu: [lượt cài Android, số đánh giá iOS]
const NG_SIZE = { 1: [1e3, 10], 2: [1e4, 100], 3: [1e5, 1000], 4: [1e6, 10000] };
const GENRE_ALIAS = { Roleplaying: "Role Playing", "Role-Playing": "Role Playing" };
const ngGenres = (i) => [...new Set(String(i.genre ?? "").split(",").map((g) => g.trim()).filter((g) => g && g !== "Games" && g !== "Entertainment").map((g) => GENRE_ALIAS[g] ?? g))];
// Thể loại store + từ khoá đã tìm ra game (vd "sort puzzle") giúp nhận puzzle
const ngKindOf = (i) => puzzleKind({ title: i.title, store: i.store, appId: i.appId, hint: `${i.genre ?? ""} ${i.foundBy ?? ""}` });
const ngSize = (i) => (i.store === "gplay" ? i.minInstalls ?? 0 : (i.ratings ?? 0) * 100);
const ngGain = (i) => (i.store === "gplay" ? i.installsGain ?? 0 : (i.ratingsGain ?? 0) * 100);

// Lượt cài Google Play: số chính xác nếu đã có, không thì mốc của Google ("10,000+")
const installsTxt = (i) => (i.exactInstalls ? fmtNum(i.minInstalls) : esc(i.installs ?? "–"));

function saveNgPrefs() {
  prefs.ng = {};
  for (const id of NG_SELECTS) prefs.ng[id] = $("#" + id).value;
  for (const id of NG_CHECKS) prefs.ng[id] = $("#" + id).checked;
  savePrefs();
}

// Danh sách thể loại và từ khoá (kèm số game của store đang xem) cho hai ô chọn
function fillNgOptions() {
  const mine = ngData.items.filter((i) => i.store === platStore());
  const count = (keysOf) => {
    const m = new Map();
    for (const i of mine) for (const k of keysOf(i)) m.set(k, (m.get(k) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  };
  const fill = (id, all, list) => {
    const cur = $("#" + id).value || prefs.ng?.[id] || "";
    $("#" + id).innerHTML = `<option value="">${all}</option>` + list.map(([k, n]) => `<option value="${esc(k)}">${esc(k)} (${n})</option>`).join("");
    if (list.some(([k]) => k === cur)) $("#" + id).value = cur;
  };
  fill("ng-genre", "Tất cả thể loại", count(ngGenres));
  fill("ng-term", "Mọi đường tìm", count((i) => (i.foundBy ? [i.foundBy] : [])));
}

// Dữ liệu game mới của nước đang chọn (dùng ở tab phụ Game mới và Puzzle)
async function ensureNewGames(force = false) {
  const country = $("#country").value;
  if (!ngData || force || ngData.country !== country) {
    ngData = await api(`/api/newgames?country=${country}`);
    ngData.country ??= country;
    ngData.items ??= [];
  }
  return ngData;
}

async function loadNewGames(force = false) {
  await ensureNewGames(force);
  fillNgOptions();
  setNotice(null);
  renderNewGames();
  const st = ngData.status ?? {};
  $("#ng-refresh").disabled = !!st.running;
  if (st.running) setTimeout(() => view === "newgames" && loadNewGames(true), 5000);
}

function renderNewGames() {
  if (!ngData) return;
  const v = (id) => $("#" + id).value, on = (id) => $("#" + id).checked;
  const store = platStore(), days = Number(v("ng-days")), needle = norm(v("ng-q").trim());
  const genreSel = v("ng-genre"), term = v("ng-term"), minSize = NG_SIZE[v("ng-size")], minMom = Number(v("ng-momentum")) || 0;
  const minScore = Number(v("ng-score")) || 0, foundDays = Number(v("ng-found")) || 0;
  const foundSince = foundDays ? new Date(Date.now() - (foundDays - 1) * 864e5).toLocaleDateString("sv-SE") : "";
  const items = ngData.items.filter((i) => i.store === store && i.age <= days
    && (!on("ng-noclone") || !i.cluster) && (!on("ng-nochart") || !i.chart)
    && (!on("ng-rising") || ngGain(i) > 0) && (!on("ng-followed") || i.followed)
    && (!genreSel || ngGenres(i).includes(genreSel)) && (!term || i.foundBy === term)
    && (!minSize || (i.store === "gplay" ? (i.minInstalls ?? 0) >= minSize[0] : (i.ratings ?? 0) >= minSize[1]))
    && i.momentum >= minMom && (!minScore || (i.score ?? 0) >= minScore)
    && (!foundSince || (i.firstSeen ?? "") >= foundSince)
    && (!ngTrend || norm(i.title).replace(/[^\p{L}\p{N}]+/gu, " ").includes(ngTrend))
    && (!needle || norm(`${i.title} ${i.developer} ${i.genre}`).includes(needle)));
  const sorters = {
    momentum: (a, b) => b.momentum - a.momentum || ngSize(b) - ngSize(a),
    gain: (a, b) => ngGain(b) - ngGain(a) || b.momentum - a.momentum,
    size: (a, b) => ngSize(b) - ngSize(a),
    score: (a, b) => (b.score ?? 0) - (a.score ?? 0) || (b.ratings ?? 0) - (a.ratings ?? 0),
    released: (a, b) => b.released.localeCompare(a.released) || b.momentum - a.momentum,
    found: (a, b) => b.firstSeen.localeCompare(a.firstSeen) || b.released.localeCompare(a.released),
    accel: (a, b) => (b.accel ?? 0) - (a.accel ?? 0) || b.momentum - a.momentum,
  };
  items.sort(sorters[v("ng-sort")] ?? sorters.momentum);

  const st = ngData.status ?? {};
  const total = ngData.items.filter((i) => i.store === store).length;
  const errs = st.errors?.length ? ` · ${st.errors.length} lỗi` : "";
  const cname = esc(countryName(ngData.country));
  $("#ng-meta").innerHTML = (st.running ? `Đang quét ${st.done}/${st.total} từ khoá (${esc(st.step ?? "")})… ` : "")
    + (st.lastFetch
      ? `<strong>${items.length} game</strong> · tổng ${total} game ${PLATFORMS[platform].name} phát hành trong ${ngData.days} ngày, tìm thấy ở ${cname} · quét ${fmtDate(st.lastFetch)}${errs}. `
      : `<strong>Chưa có dữ liệu game mới ở ${cname}.</strong> Lần quét đầu cho nước này chạy trong quy trình hằng ngày. `)
    + `Tìm qua nhà phát triển đã biết, bảng xếp hạng, ${ngData.terms ?? 0} từ khoá thể loại và tên game đang nổi${store === "gplay" ? `, lan thêm theo "game tương tự"` : ""}. `
    + `Đà tăng = phân vị tốc độ trong cùng store (${store === "gplay" ? "lượt cài/ngày, số toàn cầu" : `đánh giá/ngày ở ${cname}`}). `
    + (ngData.quiet?.[store] ? `Đã ẩn ${fmtNum(ngData.quiet[store])} game ra quá ${ngData.quietRule.days} ngày mà dưới ${store === "gplay" ? `${fmtNum(ngData.quietRule.installs)} lượt cài` : `${ngData.quietRule.ratings} đánh giá`}. ` : "")
    + `Không phải toàn bộ game mới trên store.`;

  const tr = (ngData.trends ?? []).filter((t) => t[store]);
  $("#ng-trends").hidden = !tr.length;
  $("#ng-trends").innerHTML = `<h2>Kiểu game đang bị clone</h2>
    <p class="hint">Tên game có từ 3 studio cùng ra trong ${ngData.days} ngày (đếm cả hai store ở ${cname}). Bấm để lọc.</p>
    <div class="ng-trends">${tr.map((t) => `<button class="ng-trend${ngTrend === t.key ? " on" : ""}" data-trend="${esc(t.key)}">
      ${esc(t.name)} · ${t.devs} studio <span class="muted">(${PLATFORMS[platform].name} ${t[store]})</span></button>`).join("")}</div>`;

  $("#ng-body").innerHTML = items.length ? items.slice(0, 500).map((i) => {
    const href = i.chart ? gameHref(i.store, i.appId) : safeUrl(i.url);
    const ext = i.chart ? "" : ` target="_blank" rel="noopener"`;
    const sizeTxt = i.store === "gplay"
      ? `${installsTxt(i)}${i.ratings ? `<div class="muted">${fmtNum(i.ratings)} đánh giá</div>` : ""}`
      : `${fmtNum(i.ratings ?? 0)} đánh giá${i.score ? `<div class="muted">${i.score.toFixed(1)}★</div>` : ""}`;
    const speed = i.store === "gplay" ? (i.installsPerDay != null ? `${fmtNum(i.installsPerDay)}/ngày` : "–") : `${i.ratingsPerDay ?? 0} đg/ngày`;
    const g = i.store === "gplay" ? i.installsGain : i.ratingsGain;
    const gainTxt = g ? `<span class="up">+${fmtNum(g)}</span><div class="muted">${i.gainDays} ngày${i.accel ? ` · nhanh ×${i.accel}` : ""}</div>` : `<span class="muted">–</span>`;
    return `<tr>
      <td><a class="game" href="${href}"${ext}>${iconImg(i)}<div class="meta">
        <div class="title">${esc(i.title)}</div><div class="dev">${esc(i.developer)}</div>
        <div class="tags">${pzTag(ngKindOf(i))}
          ${i.chart ? `<span class="tag up">đã vào chart #${i.chart.rank}</span>` : ""}
          ${i.followed ? `<span class="tag">Studio đang theo dõi</span>` : ""}
          ${i.cluster ? `<span class="tag" title="Số studio cùng ra game trùng tên">${i.cluster} bản trùng tên</span>` : ""}
          ${ngGenres(i).map((g) => `<span class="tag hide-sm">${esc(g)}</span>`).join("")}${outLinks(i)}</div></div></a></td>
      <td>${fmtDate(i.released)}<div class="muted">${i.age} ngày</div></td>
      <td class="num">${sizeTxt}</td>
      <td class="num hide-sm">${speed}</td>
      <td class="num hide-sm">${gainTxt}</td>
      <td><span class="ng-bar" title="${i.momentum}/100"><i style="width:${i.momentum}%"></i></span> <span class="muted">${i.momentum}</span></td>
      <td class="hide-sm muted">${esc(i.foundBy ?? "")}${i.firstSeen ? `<div>thấy ${fmtDate(i.firstSeen)}</div>` : ""}</td>
    </tr>`;
  }).join("") : `<tr><td colspan="7" class="muted center">${total ? "Không có game phù hợp." : "Chưa có dữ liệu cho nước này."}</td></tr>`;
}

// ================= Game tiềm năng (tab phụ của Android / iOS) =================
// Dữ liệu từ /api/platform (lib/potential.mjs): mọi game đang trên các bảng của store ở nước đang chọn, kèm điểm tiềm năng.
let platData = null; // { key: "<store>-<nước>", d }
async function loadPlatform() {
  const store = platStore(), country = $("#country").value, key = `${store}-${country}`;
  if (platData?.key !== key) platData = { key, d: await api(`/api/platform?store=${store}&country=${country}`) };
  return platData.d;
}

// Số liệu TikTok của game ("<store>:<appId>" → { tag, posts, perDay, v7, authors… }, lib/tiktok/watch.mjs); không có thì bỏ qua
let ttTags = null;
async function loadTikTags() {
  ttTags ??= await fetch(window.STATIC_SITE ? "tiktok/data/gametags.json" : "/api/tiktok/gametags").then((r) => (r.ok ? r.json() : null)).then((d) => d?.items ?? {}).catch(() => ({}));
}
const ttOf = (i) => ttTags?.[`${i.store}:${i.appId}`];
function tikTag(i) {
  const t = ttOf(i);
  if (!t || !(t.posts || t.v7)) return "";
  return `<span class="tag${t.authors >= 3 && t.v7 ? " up" : ""}" title="Hashtag #${esc(t.tag)} trên TikTok, đọc ngày ${fmtDate(t.date)}: ${t.posts == null ? "chưa rõ số" : fmtNum(t.posts)} bài đăng${t.perDay ? `, thêm ${fmtNum(t.perDay)} bài mỗi ngày` : ""}; ${t.authors} người đăng trong 14 ngày">TikTok: ${t.v7 ? `${t.v7} video mới trong 7 ngày` : `${fmtNum(t.posts)} bài đăng`}</span>`;
}

// Instagram / X ("<store>:<appId>" → { key, ig, x }, lib/social/queries.mjs gameTags) và làn sóng game nhái (lib/waves.mjs waveTags)
let socTags = null, wvTags = null;
async function loadSocTags() {
  const get = (path) => fetch(path).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  [socTags, wvTags] = await Promise.all([socTags ?? get(STATIC ? "social/data/gametags.json" : "/api/social/gametags"), wvTags ?? api("/api/wavetags").catch(() => null)]);
  socTags ??= { items: {}, buzz: [] };
  wvTags ??= { items: {} };
}
const socOf = (i) => socTags?.items?.[`${i.store}:${i.appId}`];
const socHeat = (s) => (s?.ig?.total ?? 0) + (s?.x?.total ?? 0) / 20;
const compactNum = (n) => new Intl.NumberFormat("vi", { notation: "compact", maximumFractionDigits: 1 }).format(n);
function netTags(s) {
  if (!s) return "";
  return [["ig", "instagram", "Instagram", "thích", 1], ["x", "x", "X", "xem", 20]].map(([net, v, name, unit, w]) => {
    const t = s[net];
    return t?.total >= 100 * w ? // vài lượt thích thì chưa nói lên gì, và hay là bài nhận nhầm tên
       `<span class="tag link${t.authors >= 3 && t.total >= 1000 * w ? " up" : ""}" role="link" tabindex="0" data-open="#/${v}/game/${encodeURIComponent(s.key)}" title="${t.authors} người đăng ${t.posts} bài trong ${socTags.days} ngày${t.maybe ? `, trong đó ${t.maybe} bài không ghi tên game (có thể là game này)` : ""}. Bấm để xem bài.">${name}: ${t.authors} người · ${compactNum(t.total)} ${unit}</span>` : "";
  }).join("");
}
const socTag = (i) => netTags(socOf(i));
function waveTag(i) {
  const w = wvTags?.items?.[`${i.store}:${i.appId}`];
  return w ? `<span class="tag link" role="link" tabindex="0" data-open="#/waves" title="${w.firms} hãng ra game cùng ý tưởng trong 3 tuần qua">Làn sóng ${esc(w.name)}: ${w.firms} hãng</span>` : "";
}

const scoreBar = (n) => `<span class="ng-bar" title="Điểm tiềm năng ${n}/100"><i style="width:${n}%"></i></span> <strong>${n}</strong>`;
const chartTags = (i, n = 2) => i.charts.slice(0, n).map((c) => `<span class="tag">${esc(c.name)} #${c.rank}</span>`).join("")
  + (i.charts.length > n ? `<span class="tag">+${i.charts.length - n} bảng</span>` : "");
// Vì sao là tiềm năng: tăng hạng, mới lên bảng, mới phát hành, có mặt nhiều bảng, đà tăng lượt cài / đánh giá
function reasonTags(i, d) {
  const out = [];
  if ((i.climb ?? 0) >= 10) out.push(`<span class="tag up" title="So với ${fmtDate(d.compareDate)}">▲ ${i.climb} bậc · ${esc(i.climbChart ?? "")}</span>`);
  if (i.isFreshEntry) out.push(`<span class="badge new">Mới lên bảng${i.daysOnChart ? ` ${i.daysOnChart} ngày` : " hôm nay"}</span>`);
  if (i.isNewRelease) out.push(`<span class="tag">Phát hành ${i.age} ngày</span>`);
  if (i.charts.length >= 2) out.push(`<span class="tag">Có mặt ${i.charts.length} bảng</span>`);
  if ((i.steady ?? 0) >= 60) out.push(`<span class="tag up" title="Tỉ lệ ngày tăng hạng trong 10 ngày qua">Tăng đều ${i.steady}%</span>`);
  if ((i.crossLevel ?? 0) >= 40) out.push(`<span class="tag" title="Game cùng tên đang đứng cao trên bảng của store kia">Đang lên cả ở ${i.store === "ios" ? "Android" : "iOS"}</span>`);
  if (i.installsGain > 0) out.push(`<span class="tag up">+${fmtNum(i.installsGain)} lượt cài / ${i.gainDays} ngày</span>`);
  else if (i.ratingsGain > 0) out.push(`<span class="tag up">+${fmtNum(i.ratingsGain)} đánh giá / ${i.gainDays} ngày</span>`);
  if (i.accel) out.push(`<span class="tag up" title="Tốc độ gần đây so với trước đó">Tăng tốc ×${i.accel}</span>`);
  out.push(tikTag(i), socTag(i), waveTag(i));
  return out.join("");
}

async function loadPotential() {
  setNotice(null);
  await Promise.all([loadPlatform(), loadTikTags(), loadSocTags()]);
  renderPotential();
}

// Chấm điểm gợi ý cũ (lib/scorecard.mjs): game được gợi ý 2-4 tuần trước có lên nhóm đầu thật không
const cardCache = {};
const VERDICTS = { top: ["up", "Lên nhóm đầu"], up: ["up", "Có tăng"], flat: ["", "Đi ngang"], down: ["down", "Tụt hạng"] };
async function renderScorecard() {
  const el = $("#pt-card"), store = platStore(), country = $("#country").value, key = `${store}-${country}`;
  cardCache[key] ??= await api(`/api/scorecard?store=${store}&country=${country}`).catch(() => null);
  if (platStore() !== store || $("#country").value !== country) return;
  const d = cardCache[key], g = d?.groups?.[genre ? "puzzle" : "all"];
  el.hidden = !g?.total;
  if (el.hidden) return;
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0), { top, horizon } = d.days;
  const items = g.items.filter((i) => !genre || matchPuzzle(genre, puzzleKind({ title: i.title, store, appId: i.appId, hint: "puzzle" })));
  el.innerHTML = `<summary>Gợi ý cũ đúng tới đâu: ${g.hits}/${g.total} game${genre ? " puzzle" : ""} (${pct(g.hits, g.total)}%) đã lên nhóm đầu</summary>
    <p class="hint">Xét ${g.total} game từng nằm trong ${top} gợi ý đầu của một ngày từ ${fmtDate(d.from)} tới ${fmtDate(d.to)}, theo dõi ${horizon} ngày sau đó.
      "Nhóm đầu" là ví dụ top ${d.topRanks.puzzle} bảng Puzzle miễn phí hoặc top ${d.topRanks.all} bảng Tất cả game miễn phí.
      Để so sánh: game cùng điều kiện nhưng không được gợi ý chỉ có ${g.restHits}/${g.restTotal} (${pct(g.restHits, g.restTotal)}%) lên nhóm đầu.
      ${d.rebuilt ? `${d.rebuilt}/${d.logged} ngày là dựng lại bằng công thức hiện nay (công thức chọn dựa trên chính giai đoạn này nên tỉ lệ có thể đẹp hơn thực tế).` : ""}</p>
    <div class="table-wrap"><table><thead><tr><th>Game</th><th>Gợi ý ngày</th><th>Hạng lúc đó</th><th class="num">Cao nhất sau đó</th><th class="num hide-sm">Sau ${horizon} ngày</th><th>Kết quả</th></tr></thead>
    <tbody>${items.map((i) => `<tr><td><a class="game" href="${gameHref(store, i.appId)}">${appCell(i)}<div class="tags">${outLinks(i)}</div></div></a></td>
      <td class="nowrap">${fmtDate(i.date)}</td><td><strong>#${i.rank}</strong><div class="muted">${esc(i.chart)}</div></td>
      <td class="num">${i.best ? `#${i.best}` : "–"}</td><td class="num hide-sm">${i.end ? `#${i.end}` : `<span class="muted">ngoài bảng</span>`}</td>
      <td><span class="tag ${VERDICTS[i.verdict][0]}">${VERDICTS[i.verdict][1]}</span>${i.hit ? `<div class="muted">#${i.hit.rank} ${esc(i.hit.chart)}, sau ${i.hit.days} ngày</div>` : ""}</td></tr>`).join("")
      || `<tr><td colspan="6" class="muted center">Không có game thuộc kiểu đang chọn.</td></tr>`}</tbody></table></div>`;
}

function renderPotential() {
  const d = platData?.d;
  if (!d) return;
  renderScorecard();
  const r = d.rules ?? {}, w = r.weights ?? {};
  const type = $("#pt-type").value, needle = norm($("#pt-q").value.trim()), sort = $("#pt-sort").value, stage = $("#pt-stage").value;
  const pool = (d.items ?? []).filter((i) => i.candidate && (!stage || (i.stage ?? "early") === stage)
    && (!type || (type === "release" ? i.isNewRelease : type === "entry" ? i.isFreshEntry : (i.climb ?? 0) >= 30))
    && (!needle || norm(`${i.title} ${i.developer}`).includes(needle)));
  const rows = puzzleFilter(pool, (i) => ({ title: i.title, store: i.store, appId: i.appId, hint: i.inPuzzleChart ? "puzzle" : "" }));
  const freshness = (i) => i.age ?? (i.isFreshEntry ? i.daysOnChart : 1e4);
  const sorters = {
    potential: (a, b) => b.it.potential - a.it.potential,
    climb: (a, b) => (b.it.climb ?? -1e9) - (a.it.climb ?? -1e9) || b.it.potential - a.it.potential,
    rank: (a, b) => a.it.best.rank / a.it.best.size - b.it.best.rank / b.it.best.size,
    newest: (a, b) => freshness(a.it) - freshness(b.it) || b.it.potential - a.it.potential,
    installs: (a, b) => (b.it.installsGain ?? -1) - (a.it.installsGain ?? -1) || b.it.potential - a.it.potential,
    tiktok: (a, b) => (ttOf(b.it)?.authors ?? -1) - (ttOf(a.it)?.authors ?? -1) || (ttOf(b.it)?.posts ?? -1) - (ttOf(a.it)?.posts ?? -1) || b.it.potential - a.it.potential,
    social: (a, b) => socHeat(socOf(b.it)) - socHeat(socOf(a.it)) || b.it.potential - a.it.potential,
  };
  rows.sort(sorters[sort] ?? sorters.potential);
  const shown = rows.slice(0, r.limit ?? 150);
  const cname = d.country ? esc(countryName(d.country)) : "";
  $("#pt-meta").innerHTML = d.date
    ? `<strong>${rows.length} game tiềm năng</strong>${rows.length > shown.length ? ` (hiện ${shown.length} đầu)` : ""} trên các bảng ${PLATFORMS[platform].name} ở ${cname}, ngày ${fmtDate(d.date)}${d.compareDate ? `, so với ${fmtDate(d.compareDate)}` : ""}. `
      + `Game ra trong ${Math.round((r.oldDays ?? 365) / 30)} tháng qua; "Sắp bứt phá" là chưa vào nhóm đầu của bảng nào. `
      + `Điểm = ${pct(w.climb)} leo hạng 3 và 7 ngày + ${pct(w.free)} hạng miễn phí + ${pct(w.grossing)} hạng doanh thu + ${pct(w.cross)} đang lên ở store kia + ${pct(w.fresh)} độ mới + ${pct(w.steady)} tăng đều + ${pct(w.breadth)} số bảng có mặt.`
    : "Chưa có dữ liệu bảng xếp hạng cho nước này.";
  $("#pt-body").innerHTML = shown.length ? shown.map(({ it: i, kind }, n) => `
    <tr data-href="${gameHref(i.store, i.appId)}">
      <td class="num rank">${n + 1}</td>
      <td><a class="game" href="${gameHref(i.store, i.appId)}">${appCell(i)}<div class="tags">${pzTag(kind)}${reasonTags(i, d)}${outLinks(i)}</div></div></a></td>
      <td class="nowrap">${scoreBar(i.potential)}</td>
      <td class="hide-sm"><div class="tags">${chartTags(i, 3)}</div></td>
      <td class="hide-sm muted nowrap">${i.released ? fmtDate(i.released) : "–"}</td>
    </tr>`).join("") : `<tr><td colspan="5" class="muted center">Không có game phù hợp.</td></tr>`;

  // Game được nhắc nhiều trên Instagram / X mà chưa có trên bảng nào của nước này
  const charted = new Set((d.items ?? []).map((i) => i.appId));
  const buzz = (socTags?.buzz ?? []).filter((b) => b.store === d.store && !b.ids.some((id) => charted.has(id)) && (!needle || norm(`${b.title} ${b.developer}`).includes(needle))
    && (!genre || (b.puzzle && matchPuzzle(genre, puzzleKind({ title: b.title, store: b.store, appId: b.appId, hint: "puzzle" })))));
  $("#pt-buzz").hidden = !buzz.length;
  $("#pt-buzz").innerHTML = `<h2>Nổi trên mạng, chưa vào bảng</h2>
    <p class="hint">Game mới ra (trong ${socTags?.buzzAge ?? 90} ngày) đang được nhắc trên Instagram / X mà chưa có trên bảng nào ở ${cname}, nhiều tương tác nhất trước. Số bài tính trong ${socTags?.days ?? 30} ngày, chỉ gồm bài web đã lấy về.</p>
    ${buzz.length ? `<ul class="list">${buzz.map((b) => `<li><a class="row-link" href="${safeUrl(b.url)}" target="_blank" rel="noopener">${appCell(b)}
      <div class="tags"><span class="tag">${b.released > new Date().toLocaleDateString("sv-SE") ? "Dự kiến ra" : "Ra"} ${fmtDate(b.released)}</span>${b.installs ? `<span class="tag">${fmtNum(b.installs)} lượt cài</span>` : ""}${netTags(b)}${waveTag(b)}${outLinks(b)}</div></div>
      <span class="rankmove">ngoài bảng ↗</span></a></li>`).join("")}</ul>` : ""}`;

  // Game mới chưa vào bảng nào của nước này nhưng đà tăng cao
  const rising = (d.rising ?? []).filter((i) => (!needle || norm(`${i.title} ${i.developer}`).includes(needle))
    && matchPuzzle(genre, ngKindOf(i)));
  $("#pt-rising").innerHTML = `<h2>Chưa vào bảng nhưng đang tăng nhanh</h2>
    <p class="hint">Dấu hiệu sớm nhất: game mới phát hành, chưa có trên bảng nào ở ${cname}, xếp theo ${d.store === "gplay" ? "lượt cài" : "đánh giá"} mỗi ngày (thuộc nhóm ${100 - (r.minMomentum ?? 85)}% nhanh nhất trong tab Game mới).</p>
    ${rising.length ? `<ul class="list">${rising.map((i) => `<li><a class="row-link" href="${safeUrl(i.url)}" target="_blank" rel="noopener">${appCell(i)}
      <div class="tags">${pzTag(ngKindOf(i))}${i.age <= 14 ? `<span class="badge new">Ra ${i.age} ngày</span>` : `<span class="tag">Ra ${i.age} ngày</span>`}
        <span class="tag up">${i.store === "gplay" ? `${fmtNum(i.installsPerDay ?? 0)} lượt cài/ngày` : `${i.ratingsPerDay ?? 0} đánh giá/ngày`}</span>${i.accel ? `<span class="tag up">Tăng tốc ×${i.accel}</span>` : ""}
        <span class="tag">${i.store === "gplay" ? `${fmtNum(i.minInstalls ?? 0)} lượt cài` : `${fmtNum(i.ratings ?? 0)} đánh giá`}</span>${socTag(i)}${waveTag(i)}${outLinks(i)}</div></div>
      <span class="rankmove">ngoài bảng ↗</span></a></li>`).join("")}</ul>`
      : `<p class="muted">${d.rising?.length ? "Không có game phù hợp bộ lọc." : "Chưa có (cần dữ liệu tab Game mới của nước này)."}</p>`}`;
}

// ================= Puzzle (tab phụ của Android / iOS) =================
// Hai chế độ: puzzle đang trên bảng xếp hạng (từ /api/platform) và puzzle mới phát hành (tab Game mới). Thẻ theo kiểu
// puzzle (public/puzzle.js), bấm để lọc.
let pzKind = prefs.pzKind ?? "";
const PZ_SORTS = {
  chart: [["rank", "Hạng tốt nhất"], ["climb", "Tăng hạng nhiều nhất"], ["potential", "Điểm tiềm năng"], ["newest", "Mới phát hành / mới lên bảng"]],
  new: [["momentum", "Đà tăng"], ["released", "Mới phát hành"], ["size", "Lượt cài / đánh giá"]],
};
function fillPzSort() {
  const mode = $("#pz-mode").value, sel = $("#pz-sort"), cur = sel.value || prefs.pzSort?.[mode];
  sel.innerHTML = PZ_SORTS[mode].map(([k, n]) => `<option value="${k}">${n}</option>`).join("");
  if (PZ_SORTS[mode].some(([k]) => k === cur)) sel.value = cur;
}

async function loadPuzzle() {
  setNotice(null);
  fillPzSort();
  if ($("#pz-mode").value === "new") await ensureNewGames(); else await loadPlatform();
  renderPuzzle();
}

function renderPuzzle() {
  const mode = $("#pz-mode").value, sort = $("#pz-sort").value, needle = norm($("#pz-q").value.trim());
  const store = platStore();
  const chartMode = mode !== "new";
  const d = chartMode ? platData?.d : ngData;
  if (!d) return;
  const all = chartMode ? d.items ?? [] : (d.items ?? []).filter((i) => i.store === store);
  const kindOf = new Map(all.map((i) => [i, chartMode
    ? puzzleKind({ title: i.title, store: i.store, appId: i.appId, hint: i.inPuzzleChart ? "puzzle" : "" }) : ngKindOf(i)]));
  const puzzles = all.filter((i) => kindOf.get(i) && (!needle || norm(`${i.title} ${i.developer}`).includes(needle)));
  const isNew = chartMode ? (i) => i.isFreshEntry || (i.isNewRelease && i.age <= 30) : (i) => i.age <= 7;
  const rising = chartMode ? (i) => (i.climb ?? 0) > 0 : (i) => ngGain(i) > 0;
  const sorters = chartMode ? {
    rank: (a, b) => a.best.rank / a.best.size - b.best.rank / b.best.size,
    climb: (a, b) => (b.climb ?? -1e9) - (a.climb ?? -1e9),
    potential: (a, b) => b.potential - a.potential,
    newest: (a, b) => (a.age ?? (a.isFreshEntry ? a.daysOnChart : 1e4)) - (b.age ?? (b.isFreshEntry ? b.daysOnChart : 1e4)),
  } : {
    momentum: (a, b) => b.momentum - a.momentum || ngSize(b) - ngSize(a),
    released: (a, b) => b.released.localeCompare(a.released) || b.momentum - a.momentum,
    size: (a, b) => ngSize(b) - ngSize(a),
  };
  const lead = (list) => [...list].sort(chartMode ? sorters.rank : sorters.momentum)[0];

  // Thẻ theo kiểu puzzle: số game, số game mới, số đang tăng, game dẫn đầu
  const card = (key, name, list) => {
    const top = lead(list), fresh = list.filter(isNew).length, up = list.filter(rising).length;
    return `<button class="pz-card${pzKind === key ? " on" : ""}${list.length ? "" : " zero"}" data-pz-kind="${esc(key)}">
      <span class="pz-name">${esc(name)}</span><span class="pz-n">${list.length}</span>
      <span class="pz-sub">${fresh ? `<b class="up">${fresh} mới</b> · ` : ""}${up} đang tăng</span>
      <span class="pz-top">${top ? `Dẫn đầu: ${esc(top.title)}${chartMode ? ` (#${top.best.rank})` : ""}` : "Chưa có game"}</span></button>`;
  };
  const kinds = countKinds(puzzles.map((i) => kindOf.get(i))).sort((a, b) => b.n - a.n);
  if (pzKind && !kinds.some((k) => k.key === pzKind)) kinds.push({ key: pzKind, name: puzzleKindName(pzKind) });
  const cname = esc(countryName(chartMode ? d.country ?? $("#country").value : d.country));
  $("#pz-cards").innerHTML = `<div class="panel-head"><h2>Game puzzle ${chartMode ? "trên bảng xếp hạng" : "mới phát hành"} · ${PLATFORMS[platform].name} · ${cname}</h2></div>
    <p class="hint">${chartMode
      ? `Mọi game puzzle đang có trên các bảng (Tất cả game, Puzzle, Casual, Arcade × miễn phí, doanh thu) ngày ${fmtDate(d.date)}. "Mới" = lên bảng của nước này trong 30 ngày hoặc phát hành trong 30 ngày; "đang tăng" so với ${fmtDate(d.compareDate)}.`
      : `Game puzzle phát hành trong ${d.days ?? 60} ngày tìm thấy ở ${cname} (tab Game mới). "Mới" = phát hành trong 7 ngày; "đang tăng" = lượt cài / đánh giá tăng so với tuần trước.`}
      Kiểu puzzle đoán theo từ khoá trong tên; bấm một thẻ để chỉ xem kiểu đó, bấm lại để bỏ.</p>
    <div class="pz-grid">${card("", "Tất cả puzzle", puzzles)}${kinds.map((k) => card(k.key, k.name, puzzles.filter((i) => kindOf.get(i) === k.key))).join("")}</div>`;

  const list = puzzles.filter((i) => !pzKind || kindOf.get(i) === pzKind).sort(sorters[sort] ?? Object.values(sorters)[0]);
  $("#pz-meta").innerHTML = `<strong>${list.length} game</strong>${pzKind ? ` kiểu ${esc(puzzleKindName(pzKind))}` : ""}.`;
  if (chartMode) {
    $("#pz-head").innerHTML = `<tr><th class="num">#</th><th>Game</th><th>Hạng tốt nhất</th><th class="num">Tăng</th><th class="hide-sm">Có mặt ở</th>
      <th class="hide-sm">Lên bảng</th><th class="hide-sm">Phát hành</th><th class="hide-sm">Tiềm năng</th></tr>`;
    $("#pz-body").innerHTML = list.length ? list.slice(0, 400).map((i, n) => `
      <tr data-href="${gameHref(i.store, i.appId)}">
        <td class="num rank">${n + 1}</td>
        <td><a class="game" href="${gameHref(i.store, i.appId)}">${appCell(i)}<div class="tags">${pzTag(kindOf.get(i))}${isNew(i) ? `<span class="badge new">MỚI</span>` : ""}${outLinks(i)}</div></div></a></td>
        <td class="nowrap"><strong>#${i.best.rank}</strong><div class="muted">${esc(i.best.name)}</div></td>
        <td class="num">${i.climb == null ? `<span class="muted">–</span>` : i.climb > 0 ? `<span class="badge up">▲ ${i.climb}</span>` : i.climb < 0 ? `<span class="badge down">▼ ${-i.climb}</span>` : `<span class="badge same">0</span>`}</td>
        <td class="hide-sm"><div class="tags">${chartTags(i)}</div></td>
        <td class="hide-sm muted nowrap">${i.knownEntry ? `${fmtDate(i.firstSeen)}<div>${i.daysOnChart} ngày</div>` : `trước ${fmtDate(i.firstSeen)}`}</td>
        <td class="hide-sm muted nowrap">${i.released ? fmtDate(i.released) : "–"}</td>
        <td class="hide-sm nowrap">${i.candidate ? scoreBar(i.potential) : `<span class="muted">–</span>`}</td>
      </tr>`).join("") : `<tr><td colspan="8" class="muted center">Không có game puzzle phù hợp.</td></tr>`;
  } else {
    $("#pz-head").innerHTML = `<tr><th class="num">#</th><th>Game</th><th>Phát hành</th><th class="num">Lượt cài / đánh giá</th><th class="num hide-sm">Tăng</th><th>Đà tăng</th></tr>`;
    $("#pz-body").innerHTML = list.length ? list.slice(0, 400).map((i, n) => {
      const href = i.chart ? gameHref(i.store, i.appId) : safeUrl(i.url);
      const g = i.store === "gplay" ? i.installsGain : i.ratingsGain;
      return `<tr${i.chart ? ` data-href="${href}"` : ""}>
        <td class="num rank">${n + 1}</td>
        <td><a class="game" href="${href}"${i.chart ? "" : ` target="_blank" rel="noopener"`}>${appCell(i)}<div class="tags">${pzTag(kindOf.get(i))}
          ${i.chart ? `<span class="tag up">đã vào chart #${i.chart.rank}</span>` : ""}${outLinks(i)}</div></div></a></td>
        <td class="nowrap">${fmtDate(i.released)}<div class="muted">${i.age} ngày</div></td>
        <td class="num">${i.store === "gplay" ? installsTxt(i) : `${fmtNum(i.ratings ?? 0)} đánh giá`}</td>
        <td class="num hide-sm">${g ? `<span class="up">+${fmtNum(g)}</span>` : `<span class="muted">–</span>`}</td>
        <td><span class="ng-bar" title="${i.momentum}/100"><i style="width:${i.momentum}%"></i></span> <span class="muted">${i.momentum}</span></td>
      </tr>`;
    }).join("") : `<tr><td colspan="6" class="muted center">${all.length ? "Không có game puzzle phù hợp." : "Chưa có dữ liệu game mới cho nước này."}</td></tr>`;
  }
}

// ================= Tóm tắt =================
async function loadDigest(date) {
  setNotice(null);
  const el = $("#view-digest");
  const { digest: d, dates } = await api(`/api/digest${date ? `?date=${date}` : ""}`);
  if (!d) {
    el.innerHTML = `<div class="panel center muted">Chưa có bản tóm tắt. Bản đầu tiên sẽ được tạo sau lần cập nhật dữ liệu tiếp theo (mỗi ngày lúc ${esc(meta.dailyTime)}).
      <div style="margin-top:10px"><button class="btn" data-action="rebuild-digest">Tạo ngay từ dữ liệu hiện có</button></div></div>`;
    return;
  }
  // Gọi puzzleFilter một lần cho toàn bộ trang để thanh lọc đếm đúng; rồi tách lại theo quốc gia
  const tagged = rankLists({
    multi: d.countries.flatMap((c, ci) => c.multi.map((x) => ({ ...x, _c: ci }))),
    climbers: d.countries.flatMap((c, ci) => c.climbers.map((x) => ({ ...x, _c: ci }))),
    newcomers: d.countries.flatMap((c, ci) => c.newcomers.map((x) => ({ ...x, _c: ci }))),
  }, d.newApps.map((a) => ["newApps", { ...a, developer: a.publisher }]));
  const newApps = tagged.extra.map((t) => t.it);
  const countrySections = d.countries.map((c, ci) => {
    const msg = c.compared ? (genre ? "Không có game thuộc kiểu puzzle đang chọn." : "Không có.") : "Chưa đủ dữ liệu để so sánh.";
    const pick = (list) => tagged[list].filter((t) => t.it._c === ci);
    const li = (list, withMulti) => { const r = pick(list); return r.length ? r.map(({ it, kind }) => listItem(it, withMulti ? multiTags(it) : "", kind)).join("") : emptyLi(msg); };
    return `<section class="panel">
      <h2>${esc(c.name)}</h2>
      <div class="grid3 inner">
        <div><h3>Nổi bật trên nhiều bảng</h3><ul class="list">${li("multi", true)}</ul></div>
        <div><h3>Tăng hạng mạnh</h3><ul class="list">${li("climbers")}</ul></div>
        <div><h3>Mới vào top 50</h3><ul class="list">${li("newcomers")}</ul></div>
      </div>
    </section>`;
  }).join("");

  el.innerHTML = `
    <div class="digest-head">
      <div>
        <h2>Tóm tắt ngày ${fmtDate(d.date)}</h2>
        <p class="hint">Tạo lúc ${fmtDateTime(d.createdAt)} · so với ngày hôm trước · tự tạo mỗi ngày lúc ${esc(meta.dailyTime)}</p>
      </div>
      <div class="actions">
        <label class="inline">Ngày <select id="digest-date">${dates.map((x) => `<option value="${x}"${x === d.date ? " selected" : ""}>${fmtDate(x)}</option>`).join("")}</select></label>
        <button class="btn" data-action="rebuild-digest">Tạo lại</button>
      </div>
    </div>
    ${countrySections}
    <section class="panel">
      <h2>Game mới của studio đang theo dõi</h2>
      <p class="hint">Ra hoặc vừa phát hiện trong 3 ngày gần nhất. Xem đủ ở <a href="#/studio/new">tab Studio</a>.</p>
      ${newAppsList(newApps, genre ? "Không có game mới thuộc kiểu puzzle đang chọn." : "Không có game mới.")}
    </section>
    <section class="panel">
      <h2>Tin đáng đọc</h2>
      <p class="hint">Bài số liệu và bài nhắc tới game đang lên, 3 ngày gần nhất.</p>
      <div class="news-list">${d.news.length ? d.news.map((n) => newsCard(n, false)).join("") : `<p class="muted">Không có.</p>`}</div>
    </section>`;
  $("#digest-date")?.addEventListener("change", (e) => loadDigest(e.target.value));
}

function newAppsList(apps, empty) {
  if (!apps.length) return `<p class="muted">${esc(empty)}</p>`;
  return `<ul class="list">${apps.map((a) => `<li><a class="row-link" href="${safeUrl(a.url)}" target="_blank" rel="noopener">
    ${iconImg(a)}
    <div class="meta"><div class="title">${esc(a.title)}</div>
      <div class="dev">${esc(a.publisher)} · ${(a.stores ?? [a.store]).map(storeBadge).join(" ")}</div>
      <div class="tags"><span class="tag">thấy lần đầu ${fmtDate(a.firstSeen)}</span>
        ${a.stage === "test" ? `<span class="tag">đang chạy thử</span>` : ""}
        ${a.released ? `<span class="tag">phát hành ${esc(String(a.released).length > 12 ? fmtDate(a.released) : a.released)}</span>` : ""}
        ${a.installs ? `<span class="tag">${esc(a.installs)} lượt cài</span>` : ""}
        ${a.bestRank ? `<span class="tag up">đang ở #${a.bestRank}</span>` : ""}${outLinks(a)}</div>
    </div></a></li>`).join("")}</ul>`;
}

// ================= Trang chi tiết game =================
const LINE_COLORS = ["#3b5bdb", "#e8590c", "#2f9e44", "#c2255c", "#7048e8", "#1098ad", "#f08c00", "#5c940d", "#d6336c", "#495057"];
let game = null; // { data, visible:Set, period }

async function loadGame(store, appId) {
  setNotice(null);
  const el = $("#view-game");
  el.innerHTML = `<p class="muted">Đang tải…</p>`;
  const data = await api(`/api/game?store=${store}&appId=${encodeURIComponent(appId)}`);
  if (data.notFound) {
    el.innerHTML = `<div class="panel center muted">Game này chưa từng xuất hiện trong các bảng đang theo dõi.</div>`;
    return;
  }
  // Mặc định hiện 5 bảng game đang có hạng tốt nhất
  game = { data, visible: new Set(data.series.slice(0, 5).map((s) => s.key)), period: "30", devOpen: false, dev: null };
  renderGame();
}

// Tất cả game của nhà phát hành (bấm tên nhà phát hành ở đầu trang game)
function devAppsPanel() {
  const d = game.dev;
  if (!d) return `<p class="muted">Đang lấy danh sách game của nhà phát hành…</p>`;
  if (d.error || !d.publisher) return `<p class="down">${esc(d.error ?? "Không lấy được danh sách game.")}</p>`;
  const p = d.publisher;
  const inChart = d.apps.filter((a) => a.bestRank).length;
  return `<div class="panel-head"><h2>Game của ${esc(p.name)}</h2>
      <div class="actions">
        ${d.followed ? `<a class="btn" href="${studioHref(`${p.store}:${p.devId}`)}">Trang studio</a>`
          : `<button class="btn" data-action="follow" data-store="${esc(game.data.app.store)}" data-app="${esc(game.data.app.appId)}">+ Theo dõi</button>`}
        <button class="btn" data-action="dev-apps">Đóng</button>
      </div></div>
    <p class="hint">${d.apps.length} game · ${inChart} đang trong chart${d.followed ? "" : " · lấy trực tiếp từ store"}</p>
    <ul class="list dev-apps">${d.apps.map((a) => {
      const href = a.bestRank || a.charts ? gameHref(p.store, a.appId) : safeUrl(a.url);
      const ext = a.bestRank || a.charts ? "" : ` target="_blank" rel="noopener"`;
      const cur = a.appId === game.data.app.appId;
      return `<li${cur ? ` class="current"` : ""}><a class="row-link" href="${href}"${ext}>
        ${iconImg(a)}
        <div class="meta"><div class="title">${esc(a.title)}${a.isNew ? ` <span class="badge new">MỚI</span>` : ""}</div>
          <div class="tags">${a.bestRank ? `<span class="tag up">#${a.bestRank} · ${a.charts} bảng</span>` : `<span class="tag">ngoài chart ↗</span>`}
            ${a.score ? `<span class="tag">${Number(a.score).toFixed(1)}★</span>` : ""}
            ${a.released ? `<span class="tag">${esc(String(a.released).length > 12 ? fmtDate(a.released) : a.released)}</span>` : ""}${outLinks({ ...a, store: p.store })}</div>
        </div></a></li>`;
    }).join("")}</ul>`;
}

async function toggleDevApps() {
  game.devOpen = !game.devOpen;
  const el = $("#dev-apps");
  el.hidden = !game.devOpen;
  if (!game.devOpen) return;
  el.innerHTML = devAppsPanel();
  if (!game.dev) {
    const { app } = game.data;
    game.dev = await api(`/api/developer?store=${app.store}&appId=${encodeURIComponent(app.appId)}`)
      .catch((e) => ({ error: String(e.message ?? e) }));
    if (game?.data.app.appId === app.appId) $("#dev-apps").innerHTML = devAppsPanel();
  }
}

function renderGame() {
  const { data, visible, period } = game;
  const { app, stats, series } = data;
  const allDates = data.dates;
  const dates = period === "all" ? allDates : allDates.slice(-Number(period));
  const store = app.store;
  const seriesByKey = new Map(series.map((s, i) => [s.key, { ...s, color: LINE_COLORS[i % LINE_COLORS.length] }]));
  const shown = [...seriesByKey.values()].filter((s) => visible.has(s.key));
  const label = (key) => (key ? comboLabel(seriesByKey.get(key)) : "");
  const pub = data.publisher;

  $("#view-game").innerHTML = `
    <a class="back" href="javascript:history.back()">← Quay lại</a>
    <div class="page-head game-head">
      ${iconImg(app, "icon big")}
      <div class="grow">
        <h2>${esc(app.title)}</h2>
        <div class="dev"><button class="devlink" data-action="dev-apps" title="Xem tất cả game của nhà phát hành">${esc(app.developer)} ${game.devOpen ? "▴" : "▾"}</button> · ${storeBadge(store)}
          ${app.score != null ? ` · ${app.score.toFixed(1)}★` : ""}</div>
        <div class="tags">
          <a class="tag link" href="${safeUrl(app.url)}" target="_blank" rel="noopener">Mở trên store ↗</a>
          <a class="tag link" href="${youtubeUrl(app.title)}" target="_blank" rel="noopener">Tìm trên YouTube ↗</a>
          ${pub? `<a class="tag up" href="${studioHref(pub.studio ?? `${pub.store}:${pub.devId}`)}">Đang theo dõi studio</a>`
            : `<button class="tag link" data-action="follow" data-store="${esc(store)}" data-app="${esc(app.appId)}">+ Theo dõi nhà phát hành</button>`}
        </div>
      </div>
    </div>

    <section class="panel" id="dev-apps"${game.devOpen ? "" : " hidden"}>${game.devOpen ? devAppsPanel() : ""}</section>

    <div class="stats">
      <div class="stat"><span>Hạng tốt nhất</span><strong>${stats.bestRank ? `#${stats.bestRank}` : "–"}</strong><em>${esc(label(stats.bestChart))}${stats.bestDate ? ` · ${fmtDate(stats.bestDate)}` : ""}</em></div>
      <div class="stat"><span>Đang có mặt</span><strong>${stats.chartsNow}</strong><em>bảng xếp hạng</em></div>
      <div class="stat"><span>Số ngày trong chart</span><strong>${stats.daysInChart}</strong><em>từ ${fmtDate(stats.firstInChart)}</em></div>
      <div class="stat"><span>Tăng mạnh nhất 1 ngày</span><strong>${stats.bigJump ? `▲ ${stats.bigJump}` : "–"}</strong><em>${stats.bigJump ? `${esc(label(stats.bigJumpChart))} · ${fmtDate(stats.bigJumpDate)}` : "chưa có"}</em></div>
    </div>

    <section class="panel">
      <div class="panel-head"><h2>Diễn biến thứ hạng</h2>
        <label class="inline">Khoảng <select id="game-period">
          ${[["7", "7 ngày"], ["30", "30 ngày"], ["90", "90 ngày"], ["all", "Toàn bộ"]].map(([v, t]) => `<option value="${v}"${v === period ? " selected" : ""}>${t}</option>`).join("")}
        </select></label></div>
      <p class="hint">Theo dõi từ ${fmtDate(allDates[0])}. Bấm vào tên bảng để bật/tắt đường.</p>
      <div class="legend">${[...seriesByKey.values()].map((s) => `
        <button class="lg${visible.has(s.key) ? " on" : ""}" data-key="${esc(s.key)}" style="--c:${s.color}">
          <i></i>${esc(comboLabel(s))} <span class="muted">${s.current ? `#${s.current}` : "ngoài bảng"}${s.trend7 ? ` ${s.trend7 > 0 ? "▲" : "▼"}${Math.abs(s.trend7)}` : ""}</span>
        </button>`).join("")}</div>
      ${multiLineChart(shown, dates)}
    </section>

    <section class="panel">
      <div class="panel-head"><h2>Thứ hạng từng ngày</h2><button class="btn" data-action="csv">Xuất CSV</button></div>
      <p class="hint">Hiện các bảng đang bật ở trên. "rơi" = có theo dõi bảng đó nhưng game không có trong top; "–" = chưa theo dõi bảng đó vào ngày này.</p>
      ${dayTable(shown, dates)}
    </section>`;
}

function multiLineChart(shown, dates) {
  if (!shown.length) return `<p class="muted">Chọn ít nhất một bảng ở trên.</p>`;
  const w = 760, h = 260, pl = 40, pr = 12, pt = 12, pb = 28;
  const ranks = shown.flatMap((s) => dates.map((d) => s.ranks[d]).filter((r) => r != null));
  const max = Math.max(10, ...ranks);
  const n = Math.max(dates.length - 1, 1);
  const X = (i) => pl + (dates.length === 1 ? (w - pl - pr) / 2 : (i / n) * (w - pl - pr));
  const Y = (r) => pt + ((r - 1) / (max - 1)) * (h - pt - pb);
  const ticks = [...new Set([1, Math.round(max / 4), Math.round(max / 2), Math.round((3 * max) / 4), max])].filter((t) => t >= 1);
  const step = Math.max(1, Math.ceil(dates.length / 8));
  const lines = shown.map((s) => {
    // Ngắt đường ở ngày game không có trong bảng
    const segs = [];
    let cur = [];
    dates.forEach((d, i) => {
      const r = s.ranks[d];
      if (r == null) { if (cur.length) segs.push(cur); cur = []; } else cur.push([X(i), Y(r), d, r]);
    });
    if (cur.length) segs.push(cur);
    return segs.map((seg) => `${seg.length > 1 ? `<polyline points="${seg.map((p) => p.slice(0, 2).join(",")).join(" ")}" style="stroke:${s.color}"/>` : ""}
      ${seg.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="3" style="fill:${s.color}"><title>${esc(comboLabel(s))}\n${fmtDate(p[2])}: #${p[3]}</title></circle>`).join("")}`).join("");
  }).join("");
  return `<svg class="mchart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Biểu đồ thứ hạng">
    ${ticks.map((t) => `<line class="grid" x1="${pl}" x2="${w - pr}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${pl - 6}" y="${Y(t) + 4}" text-anchor="end">#${t}</text>`).join("")}
    ${dates.map((d, i) => (i % step === 0 || i === dates.length - 1) ? `<text x="${X(i)}" y="${h - 8}" text-anchor="middle">${fmtDate(d).slice(0, 5)}</text>` : "").join("")}
    <g class="lines">${lines}</g>
  </svg>`;
}

function dayTable(shown, dates) {
  if (!shown.length) return "";
  const allDates = game.data.dates;
  const cell = (s, d) => {
    if (s.start && d < s.start) return `<td class="num muted">–</td>`;
    const r = s.ranks[d];
    const prevDate = allDates[allDates.indexOf(d) - 1];
    const p = prevDate && (!s.start || prevDate >= s.start) ? s.ranks[prevDate] : undefined;
    if (r == null) return `<td class="num">${p != null ? `<span class="down">rơi</span>` : `<span class="muted">ngoài</span>`}</td>`;
    let mv = "";
    if (prevDate && p == null && (!s.start || prevDate >= s.start)) mv = ` <span class="new-t">vào</span>`;
    else if (p != null && p !== r) mv = p > r ? ` <span class="up">▲${p - r}</span>` : ` <span class="down">▼${r - p}</span>`;
    return `<td class="num">#${r}${mv}</td>`;
  };
  return `<div class="table-wrap"><table class="daytable">
    <thead><tr><th>Ngày</th>${shown.map((s) => `<th class="num"><i class="dot" style="background:${s.color}"></i>${esc(comboLabel(s))}</th>`).join("")}</tr></thead>
    <tbody>${[...dates].reverse().map((d) => `<tr><td>${fmtDate(d)}</td>${shown.map((s) => cell(s, d)).join("")}</tr>`).join("")}</tbody>
  </table></div>`;
}

function exportCsv() {
  const { data } = game;
  const head = ["Ngày", ...data.series.map((s) => comboLabel(s))];
  const rows = data.dates.map((d) => [d, ...data.series.map((s) => s.ranks[d] ?? "")]);
  const csv = [head, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = `${data.app.title.replace(/[^\p{L}\p{N}]+/gu, "-")}-thu-hang.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ================= tìm kiếm toàn cục =================
let searchTimer = null;
let searchResults = [];

async function runGlobalSearch() {
  const q = $("#gsearch").value.trim();
  const box = $("#gsearch-results");
  if (q.length < 2) { box.hidden = true; return; }
  const { results } = await api(`/api/search?q=${encodeURIComponent(q)}`);
  if ($("#gsearch").value.trim() !== q) return;
  searchResults = results;
  box.innerHTML = results.length ? results.map((r, i) => `
    <a class="gs-item${i === 0 ? " active" : ""}" href="${gameHref(r.store, r.appId)}">
      ${iconImg(r)}
      <div class="meta"><div class="title">${esc(r.title)}</div><div class="dev">${esc(r.developer)} · ${storeBadge(r.store)}</div></div>
      <div class="right">${r.best ? `<strong>#${r.best.rank}</strong><div class="rankmove">${r.charts} bảng</div>`
        : `<span class="muted">ngoài bảng</span><div class="rankmove">${r.last ? `lần cuối ${fmtDate(r.last.date)}` : ""}</div>`}</div>
    </a>`).join("") : `<div class="gs-empty">Không tìm thấy trong dữ liệu đã theo dõi.</div>`;
  box.hidden = false;
}

// ================= trạng thái cập nhật =================
// Tiến trình quy trình hằng ngày (lib/daily.mjs ghi data/daily-status.json, server đọc ở /api/daily-run): chạy ở server,
// Task Scheduler hay npm run daily đều hiện được. Bấm vào dòng trạng thái để mở bảng từng bước: xong / đang chạy / chưa chạy.
let wasRunning = false, runPanelOpen = false, lastRun, statusTimer = null;

const dur = (sec) => {
  if (sec == null) return "";
  sec = Math.max(0, Math.round(sec));
  if (sec < 60) return `${sec} giây`;
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} phút` : `${Math.floor(m / 60)} giờ ${m % 60 ? `${m % 60} phút` : ""}`.trim();
};
const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "");
const since = (iso, now) => (Date.parse(now ?? new Date().toISOString()) - Date.parse(iso)) / 1000;

// Giờ xong dự kiến: phần còn lại của bước đang chạy + thời gian các bước chưa chạy, theo lần chạy trước
function runEta(run) {
  // Các bước chạy cùng lúc: tính bước còn lâu nhất
  let left = 0, now = 0;
  for (const st of run.steps) {
    if (st.status === "running") now = Math.max(now, 30, (st.typical ?? 60) - since(st.start, run.now));
    else if (st.status === "pending") left += st.typical ?? 60;
  }
  left += now;
  return new Date(Date.parse(run.now ?? new Date().toISOString()) + left * 1000).toISOString();
}
function runFraction(run) {
  let total = 0, done = 0;
  for (const st of run.steps) {
    const t = st.typical ?? 60;
    total += t;
    if (st.status === "done" || st.status === "error") done += t;
    else if (st.status === "running") done += Math.min(t * 0.95, since(st.start, run.now));
  }
  return total ? done / total : 0;
}

const RUN_ICON = { done: "✓", running: "⟳", pending: "○", error: "✕", skipped: "–" };
function renderRunPanel(run) {
  const box = $("#run-panel");
  if (run === undefined) { box.innerHTML = `<p class="muted">Đang tải trạng thái…</p>`; return; }
  if (!run?.steps?.length) { box.innerHTML = `<p class="muted">Chưa có lần chạy nào được ghi lại.</p>`; return; }
  const doneN = run.steps.filter((x) => x.status === "done").length;
  const head = run.running
    ? `<b>Đang chạy dữ liệu mới</b> · bắt đầu ${hhmm(run.startedAt)} · xong ${doneN}/${run.steps.length} bước · dự kiến xong khoảng <b>${hhmm(runEta(run))}</b>`
    : run.aborted
      ? `<b class="run-bad">Lần chạy bắt đầu ${fmtDateTime(run.startedAt)} bị dừng giữa chừng</b> (khoảng ${hhmm(run.finishedAt)}; máy ngủ / tắt hoặc tiến trình bị tắt). Bấm "Cập nhật ngay" để chạy lại.`
      : `<b>Lần chạy gần nhất</b>: ${fmtDateTime(run.startedAt)} → ${hhmm(run.finishedAt)} (${dur(since(run.startedAt, run.finishedAt))})${run.steps.some((x) => x.status === "error") ? ` · <span class="run-bad">có bước lỗi</span>` : ""}`;
  const rows = run.steps.map((st) => {
    let info;
    if (st.status === "done") info = `xong ${hhmm(st.end)} · mất ${dur(since(st.start, st.end))}`;
    else if (st.status === "running") info = `đang chạy ${dur(since(st.start, run.now))}${st.typical ? ` · lần trước mất ${dur(st.typical)}` : ""}`;
    else if (st.status === "pending") info = `chưa chạy${st.typical ? ` · lần trước mất ${dur(st.typical)}` : ""}`;
    else if (st.status === "error") info = `lỗi${st.end ? ` lúc ${hhmm(st.end)}` : ""}: ${esc(st.error ?? "")}`;
    else info = "không chạy (quy trình đã dừng)";
    return `<li class="run-step ${st.status}"><span class="run-ico">${RUN_ICON[st.status] ?? ""}</span>
      <div><div class="run-name">${esc(st.name)}</div><div class="run-info">${info}</div>
      ${st.detail && (st.status === "running" || st.status === "error") ? `<div class="run-detail">${esc(st.detail)}</div>` : ""}</div></li>`;
  }).join("");
  box.innerHTML = `<div class="run-head">${head}</div><ol class="run-steps">${rows}</ol>
    <p class="run-foot muted">Quy trình tự chạy lúc 08:30 mỗi ngày (máy cần bật). Log đầy đủ: data/daily.log.</p>`;
}

async function pollStatus() {
  clearTimeout(statusTimer);
  let s;
  try { s = await api("/api/status"); } catch { statusTimer = setTimeout(pollStatus, 10000); return; }
  const run = STATIC ? null : await api("/api/daily-run").catch(() => null);
  lastRun = run;
  const running = s.running || !!run?.running;
  $("#progress").hidden = !running;
  $("#refresh").disabled = running;
  const text = $("#status-text");
  if (run?.running) {
    const i = run.steps.findIndex((x) => x.status === "running");
    const st = run.steps[i];
    text.textContent = st ? `Đang chạy dữ liệu mới · bước ${i + 1}/${run.steps.length}: ${st.name}${st.detail ? ` (${st.detail})` : ""} · xong khoảng ${hhmm(runEta(run))}`
      : "Đang chạy dữ liệu mới…";
    $("#progress-bar").style.width = `${Math.round(runFraction(run) * 100)}%`;
  } else if (s.running) {
    // Chỉ lấy lại bảng xếp hạng (không phải cả quy trình)
    text.textContent = `Đang lấy bảng xếp hạng ${s.done}/${s.total}…`;
    $("#progress-bar").style.width = `${Math.round((s.done / Math.max(s.total, 1)) * 100)}%`;
  } else {
    const last = s.lastRun ? fmtDateTime(s.lastRun.finished_at) : null;
    const warn = run?.aborted ? " · lần chạy gần nhất bị dừng giữa chừng" : run?.steps?.some((x) => x.status === "error") ? " · có bước lỗi" : "";
    text.textContent = last ? `Cập nhật: ${last}${warn}` : "Chưa có dữ liệu";
  }
  text.classList.toggle("run-warn", !running && !!run?.aborted);
  if (runPanelOpen) renderRunPanel(run);
  if (wasRunning && !running) { ovCache = null; platData = null; ngData = null; for (const c of [picksCache, cardCache]) for (const k in c) delete c[k]; route(); }
  wasRunning = running;
  statusTimer = setTimeout(pollStatus, running || runPanelOpen ? 3000 : 30000);
}

function toggleRunPanel(open = !runPanelOpen) {
  if (STATIC) return;
  runPanelOpen = open;
  $("#run-panel").hidden = !open;
  if (open) { renderRunPanel(lastRun); pollStatus(); }
}

// ================= điều hướng =================
// Tab chính: Tổng quan (tab phụ Tổng quan · Làn sóng game · Tin ngành), Tóm tắt, Android, iOS, Studio, Trung Quốc, Steam, TikTok,
// Instagram, X, Xu hướng Mỹ (Google Trends).
// Tab phụ của Tổng quan và Android / iOS hiện ở thanh #subnav; Studio, Trung Quốc, Steam và TikTok có thanh tab phụ riêng trong trang.
const OVERVIEW_SUBS = [["overview", "Tổng quan", "#/overview"], ["waves", "Làn sóng game", "#/waves"], ["news", "Tin ngành", "#/news"]];
const DIGEST_SUBS = [["day", "Hôm nay", "#/digest"], ["week", "Tuần", "#/digest/week"], ["month", "Tháng", "#/digest/month"], ["quarter", "Quý", "#/digest/quarter"]];
const SIMPLE_VIEWS = ["overview", "digest", "studio", "waves", "news", "china", "steam", "tiktok", "instagram", "x", "trends"];

// Tóm tắt theo tuần / tháng / quý: public/periods.js
async function loadPeriod(period) {
  setNotice(null);
  const { showPeriod } = await import("./periods.js");
  return showPeriod(period, { api, esc, iconImg, gameHref });
}

// "Làn sóng game" (tab phụ của Tổng quan): public/waves.js
async function loadWaves() {
  setNotice(null);
  const { showWaves } = await import("./waves.js");
  return showWaves({ api, esc, safeUrl, iconImg, storeBadge });
}

// Tab "Studio": public/studio.js; #/studio/<new|trend|list|suggest|company>, hồ sơ một studio: #/studio/s/<tên>
async function loadStudio(sub, id) {
  setNotice(null);
  const [{ showStudio }] = await Promise.all([import("./studio.js"), loadTikTags(), loadSocTags()]);
  return showStudio(sub, id, { api, post, esc, safeUrl, iconImg, gameHref, tikTag: (i) => tikTag(i) + socTag(i), meta });
}

// Tab "Trung Quốc": public/china.js (nạp khi mở tab lần đầu); tab phụ theo đường dẫn #/china/<tab>
async function loadChina(sub) {
  setNotice(null);
  const { showChina } = await import("./china.js");
  return showChina(sub);
}

// Tab "Steam": public/steam.js (nạp khi mở tab lần đầu); tab phụ theo đường dẫn #/steam/<tab>. Không liên quan tab Trung Quốc.
async function loadSteam(sub) {
  setNotice(null);
  const { showSteam } = await import("./steam.js");
  return showSteam(sub);
}

// Tab "TikTok": public/tiktok.js (nạp khi mở tab lần đầu); tab phụ theo đường dẫn #/tiktok/<tab>
async function loadTiktok(sub) {
  setNotice(null);
  const { showTiktok } = await import("./tiktok.js");
  return showTiktok(sub);
}

// Hai tab "Instagram" và "X": public/social.js (nạp khi mở tab lần đầu); tab phụ theo đường dẫn #/instagram/<tab>, #/x/<tab>;
// #/instagram/game/<khoá> = bài của một game
async function loadSocial(net, sub, key) {
  setNotice(null);
  const { showSocial } = await import("./social.js");
  return showSocial(net, sub, key);
}

// Tab "Xu hướng Mỹ": public/trends.js (nạp khi mở tab lần đầu); tab phụ theo đường dẫn #/trends/<day|week|month>
async function loadTrends(sub) {
  setNotice(null);
  const { showTrends } = await import("./trends.js");
  return showTrends(sub);
}

function renderSubnav(tab, sub) {
  const items = tab === "overview" ? OVERVIEW_SUBS
    : tab === "digest" ? DIGEST_SUBS
    : PLATFORMS[tab] ? PLATFORM_SUBS.map(([k, n]) => [k, n, `#/${tab}/${k}`]) : null;
  const nav = $("#subnav");
  nav.hidden = !items;
  nav.innerHTML = items ? items.map(([k, n, href]) => `<a class="subtab${k === sub ? " active" : ""}" href="${href}">${n}</a>`).join("") : "";
}

// v: khung đang hiện (view-<v>, và lớp for-<v> của các ô lọc); tab: tab chính sáng lên; sub: tab phụ sáng lên
function show(v, tab = v, sub = v) {
  view = v;
  document.body.dataset.view = v;
  document.body.dataset.tab = tab;
  document.querySelectorAll(".view").forEach((el) => { el.hidden = el.id !== `view-${v}`; });
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === tab));
  renderSubnav(tab, sub);
  // Thanh tab cuộn ngang trên màn hình hẹp: kéo tab đang mở vào tầm nhìn (chỉ cuộn thanh tab, không cuộn trang)
  const bar = document.querySelector(".tabs"), act = bar?.querySelector(".tab.active");
  if (act) {
    const r = act.getBoundingClientRect(), b = bar.getBoundingClientRect();
    if (r.left < b.left || r.right > b.right) bar.scrollLeft += r.left - b.left - 16;
  }
}

function route() {
  const [, name = "overview", a, b] = (location.hash || "#/overview").split("/").map(decodeURIComponent);
  $("#gsearch-results").hidden = true;
  if (name === "game" && a && b) { show("game", a === "ios" ? "ios" : "android", null); return loadGame(a, b); }
  // Đường dẫn cũ (trước 23/12/2026): trang Nhà phát hành nay là tab Studio
  if (name === "publishers") return location.replace("#/studio/list");
  if (name === "publisher" && a && b) return location.replace(studioHref(`${a}:${b}`));
  // Đường dẫn cũ (trước 12/2026): Bảng xếp hạng và Game mới nay là tab phụ của Android / iOS
  if (name === "chart" || name === "newgames") return location.replace(`#/${platform}/${name}`);
  if (PLATFORMS[name]) {
    platform = name;
    $("#store").value = platStore();
    refreshCategoryOptions();
    const sub = PLATFORM_SUBS.some(([k]) => k === a) ? a : "chart";
    show(sub, name, sub);
    prefs.platform = name;
    prefs.view = `${name}/${sub}`;
    savePrefs();
    if (sub === "chart") return loadChart();
    if (sub === "newgames") return loadNewGames();
    if (sub === "potential") return loadPotential();
    return loadPuzzle();
  }
  if (name === "digest" && DIGEST_SUBS.some(([k]) => k === a && k !== "day")) {
    show("period", "digest", a);
    prefs.view = "digest";
    savePrefs();
    return loadPeriod(a);
  }
  const v = SIMPLE_VIEWS.includes(name) ? name : "overview";
  show(v, v === "news" || v === "waves" ? "overview" : v, v === "digest" ? "day" : v);
  prefs.view = v;
  savePrefs();
  if (v === "overview") return loadOverview();
  if (v === "waves") return loadWaves();
  if (v === "news") return loadNews();
  if (v === "digest") return loadDigest();
  if (v === "studio") return loadStudio(a, b);
  if (v === "china") return loadChina(a);
  if (v === "steam") return loadSteam(a);
  if (v === "tiktok") return loadTiktok(a);
  if (v === "instagram") return loadSocial("ig", a, b);
  if (v === "x") return loadSocial("x", a, b);
  if (v === "trends") return loadTrends(a);
}

async function init() {
  meta = await api("/api/meta");
  setPuzzleIds(meta.puzzleIds);
  $("#genre-bar").addEventListener("click", (e) => {
    const b = e.target.closest("[data-genre]");
    if (b) setGenre(b.dataset.genre === genre ? "" : b.dataset.genre);
  });
  // Quốc gia mặc định Mỹ; store do tab Android / iOS quyết định (ô #store ẩn)
  fillSelect($("#country"), meta.countries, "code", prefs.country ?? "us");
  fillSelect($("#store"), meta.stores, "key", platStore());
  fillSelect($("#collection"), meta.collections, "key", prefs.collection);
  refreshCategoryOptions();
  if (prefs.compare) $("#compare").value = prefs.compare;

  for (const id of ["country", "compare", "category", "collection"])
    $("#" + id).addEventListener("change", () => { savePrefs(); route(); });
  $("#date").addEventListener("change", () => loadChart(true));
  $("#search").addEventListener("input", renderChart);
  $("#movement").addEventListener("change", renderChart);
  $("#refresh").addEventListener("click", async () => { await post("/api/refresh"); toggleRunPanel(true); });
  $("#status-text").addEventListener("click", () => toggleRunPanel());
  document.addEventListener("click", (e) => {
    if (runPanelOpen && !e.target.closest("#run-panel, #status-text, #refresh")) toggleRunPanel(false);
  });

  // Cả hàng trong bảng bấm được (bảng xếp hạng, game tiềm năng, puzzle)
  for (const id of ["#chart-body", "#pt-body", "#pz-body"]) $(id).addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-href]");
    if (tr && !e.target.closest("a")) location.hash = tr.dataset.href;
  });

  for (const id of ["news-source", "news-days", "news-data", "news-matched"]) $("#" + id).addEventListener("change", loadNews);
  let qTimer;
  $("#news-q").addEventListener("input", () => { clearTimeout(qTimer); qTimer = setTimeout(loadNews, 250); });
  $("#news-refresh").addEventListener("click", async () => { await post("/api/news/refresh"); loadNews(); });

  // Game mới: khôi phục bộ lọc đã lưu (thể loại và từ khoá điền sau khi có dữ liệu, xem fillNgOptions)
  for (const id of NG_SELECTS) if (prefs.ng?.[id] && [...$("#" + id).options].some((o) => o.value === prefs.ng[id])) $("#" + id).value = prefs.ng[id];
  for (const id of NG_CHECKS) $("#" + id).checked = !!prefs.ng?.[id];
  for (const id of [...NG_SELECTS, ...NG_CHECKS]) $("#" + id).addEventListener("change", () => { saveNgPrefs(); renderNewGames(); });
  $("#ng-q").addEventListener("input", renderNewGames);
  $("#ng-reset").addEventListener("click", () => {
    for (const id of NG_SELECTS) $("#" + id).selectedIndex = id === "ng-days" ? 3 : 0;
    for (const id of NG_CHECKS) $("#" + id).checked = false;
    $("#ng-q").value = ""; ngTrend = null;
    saveNgPrefs();
    renderNewGames();
  });
  $("#ng-trends").addEventListener("click", (e) => {
    const b = e.target.closest("[data-trend]");
    if (!b) return;
    ngTrend = ngTrend === b.dataset.trend ? null : b.dataset.trend;
    renderNewGames();
  });
  $("#ng-refresh").addEventListener("click", async () => {
    const r = await post("/api/newgames/refresh");
    if (!r.started) setNotice("Đang có quy trình cập nhật khác chạy, thử lại sau.");
    setTimeout(() => loadNewGames(true), 1500);
  });

  // Game tiềm năng
  for (const id of ["pt-stage", "pt-type", "pt-sort"]) $("#" + id).addEventListener("change", renderPotential);
  $("#pt-q").addEventListener("input", renderPotential);

  // Puzzle: chế độ (trên bảng / mới phát hành), sắp xếp, thẻ kiểu puzzle
  if (prefs.pzMode && [...$("#pz-mode").options].some((o) => o.value === prefs.pzMode)) $("#pz-mode").value = prefs.pzMode;
  $("#pz-mode").addEventListener("change", (e) => { prefs.pzMode = e.target.value; savePrefs(); loadPuzzle(); });
  $("#pz-sort").addEventListener("change", (e) => {
    prefs.pzSort = { ...prefs.pzSort, [$("#pz-mode").value]: e.target.value };
    savePrefs();
    renderPuzzle();
  });
  $("#pz-q").addEventListener("input", renderPuzzle);
  $("#pz-cards").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pz-kind]");
    if (!b) return;
    pzKind = pzKind === b.dataset.pzKind ? "" : b.dataset.pzKind;
    prefs.pzKind = pzKind;
    savePrefs();
    renderPuzzle();
  });

  // Tìm kiếm toàn cục
  $("#gsearch").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(runGlobalSearch, 200); });
  $("#gsearch").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && searchResults[0]) { location.hash = gameHref(searchResults[0].store, searchResults[0].appId); $("#gsearch").blur(); }
    if (e.key === "Escape") $("#gsearch-results").hidden = true;
  });
  $("#gsearch").addEventListener("focus", () => { if (searchResults.length && $("#gsearch").value.trim().length >= 2) $("#gsearch-results").hidden = false; });
  document.addEventListener("click", (e) => { if (!e.target.closest(".gsearch")) $("#gsearch-results").hidden = true; });

  // Các nút hành động trong trang (gắn một lần ở cấp document)
  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-action]");
    if (btn) {
      const act = btn.dataset.action;
      if (act === "rebuild-digest") { btn.disabled = true; await post("/api/digest/rebuild"); loadDigest(); }
      if (act === "follow") {
        btn.disabled = true; btn.textContent = "Đang lấy danh sách game…";
        const r = await post("/api/studio/follow", { apps: [{ store: btn.dataset.store, appId: btn.dataset.app }] });
        if (r.error) { btn.textContent = "Lỗi: " + r.error; return; }
        location.hash = studioHref(r.studio);
      }
      if (act === "csv") exportCsv();
      if (act === "dev-apps" && game) {
        await toggleDevApps();
        const b = document.querySelector(".devlink");
        if (b) b.textContent = `${game.data.app.developer} ${game.devOpen ? "▴" : "▾"}`;
        if (game.devOpen) $("#dev-apps").scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      return;
    }
    const lg = e.target.closest(".lg[data-key]");
    if (lg && game) {
      game.visible.has(lg.dataset.key) ? game.visible.delete(lg.dataset.key) : game.visible.add(lg.dataset.key);
      renderGame();
    }
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "game-period" && game) { game.period = e.target.value; renderGame(); }
  });

  window.addEventListener("hashchange", route);
  if (!location.hash && prefs.view) location.replace(`#/${prefs.view}`);
  route();
  pollStatus();
}

init();
