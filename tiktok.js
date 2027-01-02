// Tab "TikTok": video game trên TikTok (ưu tiên video đăng ở Mỹ) nhiều lượt xem và đang lên, cùng hashtag game đang lên ở
// Mỹ của TikTok Creative Center. Dữ liệu: lib/tiktok (quy trình 08:30 bước "tiktok", hoặc npm run tiktok), API
// /api/tiktok/… (lib/tiktok/routes.mjs). Bản công khai (window.STATIC_SITE): staticTiktok đọc file JSON do
// lib/tiktok/export.mjs xuất vào tiktok/data. Tab phụ theo đường dẫn #/tiktok/<tab>; mọi id/lớp trong tab có tiền tố "tt-".

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const STATIC = !!window.STATIC_SITE;
const compact = new Intl.NumberFormat("vi", { notation: "compact", maximumFractionDigits: 1 });
const num = (n) => (n == null ? "–" : compact.format(n));
const full = (n) => (n == null ? "–" : Number(n).toLocaleString("vi-VN"));
const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : "");
const lc = (s) => String(s ?? "").toLowerCase();
const tsDate = (ts) => (ts ? new Date(ts * 1000).toLocaleDateString("sv-SE") : "");
const ago = (ts) => {
  if (!ts) return "";
  const h = (Date.now() / 1000 - ts) / 3600;
  if (h < 1) return "vừa đăng";
  if (h < 24) return `${Math.floor(h)} giờ trước`;
  if (h < 24 * 60) return `${Math.floor(h / 24)} ngày trước`;
  return dmy(tsDate(ts));
};
const mmss = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");
const pct = (x) => (x == null ? "" : x >= 10 ? `×${(1 + x).toFixed(0)}` : `+${Math.round(x * 100)}%`);
const ls = (k, v) => (v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v));

// ---------- dữ liệu: server hoặc file tĩnh ----------
const cache = new Map();
const load = (file) => {
  if (!cache.has(file)) cache.set(file, fetch(`tiktok/data/${file}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return cache.get(file);
};
const staticTiktok = {
  meta: () => load("meta.json"),
  status: () => load("status.json"),
  videos: async () => (await load("videos.json")) ?? { items: [] },
  hashtags: async () => (await load("hashtags.json")) ?? { items: [] },
  accounts: async () => (await load("accounts.json")) ?? { items: [] },
  weekly: async () => (await load("weekly.json")) ?? { items: [], kinds: [], videos: {}, games: {} },
};
const api = (path) => (STATIC ? (staticTiktok[path] ?? (async () => ({})))() : fetch(`/api/tiktok/${path}`).then((r) => r.json()));
const post = (path) => fetch(`/api/tiktok/${path}`, { method: "POST" }).then((r) => r.json());
const videoUrl = (v) => `https://www.tiktok.com/@${encodeURIComponent(v.author || "_")}/video/${v.id}`;
const tagUrl = (t) => `https://www.tiktok.com/tag/${encodeURIComponent(t)}`;

// ---------- tab phụ, bộ lọc ----------
const TABS = [
  { key: "new", name: "Mới tuần này" },
  { key: "kinds", name: "Kiểu chơi" },
  { key: "games", name: "Game đang nổi" },
  { key: "rising", name: "Đang lên", sort: "perDay" },
  { key: "top", name: "Nhiều view nhất", sort: "plays" },
  { key: "puzzle", name: "Puzzle", sort: "perDay" },
  { key: "accounts", name: "Tài khoản game" },
  { key: "hashtags", name: "Hashtag" },
];
// Loại video (lib/tiktok/games.mjs: classify). Mặc định bỏ Roblox / Minecraft / PC-console / không giống video game
const CATS = [
  { key: "mobile+unknown", name: "Game mobile + chưa rõ", test: (c) => c === "mobile" || c === "unknown" },
  { key: "mobile", name: "Chỉ game mobile", test: (c) => c === "mobile" },
  { key: "roblox", name: "Roblox", test: (c) => c === "roblox" },
  { key: "minecraft", name: "Minecraft", test: (c) => c === "minecraft" },
  { key: "pc", name: "PC / console", test: (c) => c === "pc" },
  { key: "other", name: "Không giống video game", test: (c) => c === "other" },
  { key: "all", name: "Tất cả", test: () => true },
];
const CAT_NAMES = { mobile: "Mobile", unknown: "Chưa rõ nền tảng", roblox: "Roblox", minecraft: "Minecraft", pc: "PC / console", other: "Không giống video game" };
const HOW_NAMES = { name: "mô tả nêu tên game", mention: "nhắc @tài khoản của game", author: "đăng bởi tài khoản của game", tag: "hashtag trùng tên game", text: "mô tả có tên game" };
const GAME_SORTS = [
  { key: "perDay", name: "Lượt xem tăng / ngày" }, { key: "plays", name: "Tổng lượt xem" }, { key: "videos", name: "Số video" }, { key: "authors", name: "Số người đăng" },
];
const REGIONS = [
  { key: "US", name: "Đăng ở Mỹ" }, { key: "en", name: "Tiếng Anh (mọi nước)" }, { key: "all", name: "Tất cả" },
];
const PERIODS = [3, 7, 30, 90];
const SORTS = [
  { key: "perDay", name: "Lượt xem tăng / ngày" }, { key: "plays", name: "Tổng lượt xem" }, { key: "growth", name: "% tăng" },
  { key: "likes", name: "Lượt thích" }, { key: "newest", name: "Mới đăng trước" },
];
const SORTERS = {
  perDay: (a, b) => (b.perDay ?? -1) - (a.perDay ?? -1) || (b.plays ?? 0) - (a.plays ?? 0),
  plays: (a, b) => (b.plays ?? 0) - (a.plays ?? 0),
  growth: (a, b) => (b.growth ?? -1) - (a.growth ?? -1) || (b.perDay ?? -1) - (a.perDay ?? -1),
  likes: (a, b) => (b.likes ?? 0) - (a.likes ?? 0),
  newest: (a, b) => (b.created ?? 0) - (a.created ?? 0),
};
// Hashtag chung chung, không nói lên game nào: bỏ khỏi bảng "Hashtag hay gặp"
const GENERIC = new Set(("fyp foryou foryoupage fy fypシ fypage fypシ゚viral viral viralvideo viraltiktok trending trend trendingvideo tiktok "
  + "xyzbca capcut game games gaming gamer gamers gameplay mobilegame mobilegames mobilegaming gamingontiktok explore explorepage "
  + "funny foryourpage parati fypviral 4u 4you foru foryoupageofficiall tiktokgaming gamingvideos gamingclips videogames "
  + "videogame newgame newgames gamerecommendations iphonegames androidgames androidgame iosgames iosgame satisfyinggames "
  + "satisfying puzzlegame puzzlegames fun").split(" "));
// Tab "Mới tuần này"
const NEW_SHOW = [
  { key: "", name: "Tất cả", test: () => true },
  { key: "watch", name: "Game đang theo dõi (Game tiềm năng)", test: (x) => x.why === "early" || x.why === "rising" },
  { key: "first", name: "Mới có trên TikTok tuần này", test: (x) => x.isNew },
  { key: "grow", name: "Nhiều người đăng hơn tuần trước", test: (x) => x.authors >= 2 && x.authors > x.pAuthors },
];
const NEW_SORTS = [
  { key: "score", name: "Đáng chú ý nhất", by: () => 0 },
  { key: "authors", name: "Số người đăng", by: (a, b) => b.authors - a.authors || b.views - a.views },
  { key: "views", name: "Lượt xem tuần này", by: (a, b) => b.views - a.views },
  { key: "posts", name: "Bài đăng mới / ngày của hashtag", by: (a, b) => (b.tag?.postsPerDay ?? -1) - (a.tag?.postsPerDay ?? -1) || (b.tag?.posts ?? -1) - (a.tag?.posts ?? -1) },
  { key: "released", name: "Mới phát hành", by: (a, b) => String(gameOf(b.key)?.released ?? "").localeCompare(String(gameOf(a.key)?.released ?? "")) },
];
const PAGE = 120;
const state = {
  view: "new", newShow: ls("tt-nshow") || "", newSort: ls("tt-nsort") || "score", newOld: false, newPuzzle: ls("tt-npuzzle") === "1", region: ls("tt-region") || "US", cat: ls("tt-cat") || "mobile+unknown",
  gameSort: ls("tt-gsort") || "perDay", gamePuzzle: ls("tt-gpuzzle") === "1", period: Number(ls("tt-period")) || 30, ads: false, q: "",
  sorts: { rising: "perDay", top: "plays", puzzle: ls("tt-psort") || "perDay" }, shown: PAGE,
};
let META = null, WEEKLY = null, VIDEOS = null, HASHTAGS = null, ACCOUNTS = null, ready = null, renderSeq = 0, pollTimer = null;
const byId = new Map();

// ---------- khung giao diện (dựng một lần) ----------
function buildShell() {
  $("#view-tiktok").innerHTML = `
    <div class="tt-head">
      <span class="tt-small">Video game trên TikTok, ưu tiên video đăng ở Mỹ: nhiều lượt xem và đang lên. Danh sách lấy từ hashtag của từng game đang lên, hashtag kiểu chơi và hashtag game chung (gồm cả các hashtag game đứng đầu Creative Center ở Mỹ).</span>
      <span class="tt-status"><span id="tt-status"></span>${STATIC ? "" : `<button class="btn" id="tt-open" title="Mở Chrome riêng của công cụ để tự đăng nhập Creative Center / TikTok">Mở Chrome TikTok</button><button class="btn" id="tt-refresh">Lấy video mới</button>`}</span>
    </div>
    <div id="tt-notice"></div>
    <nav class="subtabs" aria-label="Tab phụ của TikTok">${TABS.map((t) => `<a class="subtab" href="#/tiktok/${t.key}" data-tt-tab="${t.key}">${t.name}</a>`).join("")}</nav>
    <div class="tt-controls">
      <label>Vùng <select id="tt-region">${REGIONS.map((r) => `<option value="${r.key}">${r.name}</option>`).join("")}</select></label>
      <label>Đăng trong <select id="tt-period">${PERIODS.map((d) => `<option value="${d}">${d} ngày</option>`).join("")}</select></label>
      <label class="tt-for-list">Loại <select id="tt-cat">${CATS.map((c) => `<option value="${c.key}">${c.name}</option>`).join("")}</select></label>
      <label class="tt-for-videos">Sắp xếp <select id="tt-sort">${SORTS.map((s) => `<option value="${s.key}">${s.name}</option>`).join("")}</select></label>
      <label class="grow tt-for-videos">Lọc <input id="tt-q" type="search" placeholder="Mô tả, tác giả, #hashtag…"></label>
      <label class="check tt-for-videos"><span><input id="tt-ads" type="checkbox"> Hiện quảng cáo</span></label>
    </div>
    <div id="tt-main"></div>
    <dialog id="tt-player" class="tt-dialog"></dialog>`;
  $("#tt-region").value = state.region;
  $("#tt-period").value = String(state.period);
  $("#tt-cat").value = state.cat;
  $("#tt-cat").onchange = (e) => { state.cat = e.target.value; ls("tt-cat", state.cat); state.shown = PAGE; render(); };
  $("#tt-region").onchange = (e) => { state.region = e.target.value; ls("tt-region", state.region); state.shown = PAGE; render(); };
  $("#tt-period").onchange = (e) => { state.period = Number(e.target.value); ls("tt-period", state.period); state.shown = PAGE; render(); };
  $("#tt-sort").onchange = (e) => {
    state.sorts[state.view] = e.target.value;
    if (state.view === "puzzle") ls("tt-psort", e.target.value);
    state.shown = PAGE;
    render();
  };
  $("#tt-ads").onchange = (e) => { state.ads = e.target.checked; render(); };
  let qTimer;
  $("#tt-q").oninput = (e) => { clearTimeout(qTimer); qTimer = setTimeout(() => { state.q = e.target.value; state.shown = PAGE; render(); }, 250); };
  if (!STATIC) {
    $("#tt-refresh").onclick = async () => {
      const r = await post("refresh");
      if (!r.started) setNotice(r.reason === "browser" ? "Chrome TikTok đang mở để đăng nhập: đóng cửa sổ đó trước khi lấy video mới."
        : "Đang có một lần lấy dữ liệu TikTok khác chạy, thử lại sau.");
      poll();
    };
    $("#tt-open").onclick = async () => {
      const r = await post("open-browser");
      setNotice(r.opened
        ? "Đã mở Chrome TikTok (cửa sổ Chrome mới trên màn hình). Đăng nhập Creative Center bằng tài khoản của bạn; nếu muốn TikTok ít đòi xác minh hơn, đăng nhập thêm TikTok bằng tài khoản phụ. Xong thì đóng cửa sổ đó."
        : r.reason === "open" ? "Chrome TikTok đang mở sẵn: tìm cửa sổ đó trên thanh tác vụ."
        : r.reason === "running" ? "Đang lấy dữ liệu TikTok, chờ xong rồi mở."
        : r.reason === "nochrome" ? "Không thấy Chrome trên máy (đường dẫn cấu hình ở lib/tiktok/config.mjs)."
        : `Không mở được Chrome: ${r.reason}`, true);
      poll();
    };
  }
  $("#view-tiktok").addEventListener("click", (e) => {
    const dlg = $("#tt-player");
    if (dlg.open && (e.target === dlg || e.target.closest("[data-tt-close]"))) return dlg.close();
    const tag = e.target.closest("[data-tt-tag]");
    if (tag) { e.preventDefault(); return filterTag(tag.dataset.ttTag); }
    const game = e.target.closest("[data-tt-game]");
    if (game) { e.preventDefault(); e.stopPropagation(); return filterGame(game.dataset.ttGame); }
    const more = e.target.closest("[data-tt-more]");
    if (more) { state.shown += PAGE; return render(); }
    const card = e.target.closest("[data-tt-id]");
    if (card && !e.target.closest("a[href]")) return openPlayer(card.dataset.ttId);
  });
  $("#tt-player").addEventListener("close", () => { $("#tt-player").innerHTML = ""; });
}

// Lọc video theo một hashtag (bấm hashtag ở bất kỳ đâu)
function filterTag(t) {
  if ($("#tt-player").open) $("#tt-player").close();
  state.q = `#${t}`;
  $("#tt-q").value = state.q;
  state.shown = PAGE;
  if (["new", "kinds", "hashtags"].includes(state.view)) location.hash = "#/tiktok/top";
  else render();
}

// Xem các video của một game (bấm tên game ở bất kỳ đâu)
function filterGame(key) {
  if ($("#tt-player").open) $("#tt-player").close();
  state.q = `game:${key}`;
  $("#tt-q").value = state.q;
  state.shown = PAGE;
  // Từ "Mới tuần này" / "Kiểu chơi" (tính mọi nước): xem video của game ở mọi nước, không thì phần lớn bị lọc mất
  if (["new", "kinds"].includes(state.view)) { state.region = "all"; $("#tt-region").value = "all"; }
  if (["new", "kinds", "games", "hashtags", "accounts"].includes(state.view)) location.hash = "#/tiktok/top";
  else render();
}
const gameOf = (key) => WEEKLY?.games?.[key] ?? VIDEOS?.games?.[key] ?? ACCOUNTS?.games?.[key] ?? null;

// ---------- trạng thái, thông báo ----------
let manualNotice = null;
function setNotice(text, sticky = false) {
  manualNotice = text ? { text, until: sticky ? Date.now() + 10 * 60e3 : Date.now() + 15e3 } : null;
  renderNotices();
}
let lastStatus = null;
function renderNotices() {
  const box = $("#tt-notice");
  if (!box) return;
  const out = [];
  const s = lastStatus ?? {};
  const sum = META?.lastRun?.summary ?? null;
  if (manualNotice && manualNotice.until > Date.now()) out.push(["info", manualNotice.text]);
  if (s.verify) {
    const left = Math.max(0, Math.round((s.verify.until - Date.now()) / 1000));
    out.push(["warn", `TikTok đang yêu cầu xác minh (${esc(s.verify.label)}): hãy tự kéo thanh trượt trong cửa sổ Chrome ở giữa màn hình. Còn chờ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}, quá thời gian thì bỏ qua phần video mới.`]);
  } else if (!s.running && sum?.verify === "skipped") {
    out.push(["warn", STATIC ? "Lần lấy dữ liệu gần nhất TikTok đòi xác minh nhưng không ai kéo thanh trượt, nên chưa có video mới (lượt xem của video đã có vẫn được cập nhật)."
      : "Lần lấy dữ liệu gần nhất TikTok đòi xác minh nhưng không ai kéo thanh trượt, nên chưa có video mới (lượt xem của video đã có vẫn được cập nhật). Khi ở máy, bấm <b>Lấy video mới</b>: nếu TikTok hỏi, kéo thanh trượt trong cửa sổ Chrome ở giữa màn hình."]);
  }
  if (!STATIC && !s.running && sum?.cc === "login") {
    out.push(["info", "Chưa có bảng hashtag Creative Center vì Chrome TikTok của công cụ chưa đăng nhập Creative Center. Bấm <b>Mở Chrome TikTok</b>, đăng nhập, đóng cửa sổ rồi bấm <b>Lấy video mới</b>."]);
  }
  // since: chỉ có khi chính server này mở Chrome (khi đó mới tự đóng sau 30 phút)
  if (s.userBrowser?.open) out.push(["info", `Chrome TikTok đang mở để đăng nhập (giữa màn hình, hoặc tìm trên thanh tác vụ). Đăng nhập xong thì đóng cửa sổ đó${s.userBrowser.since ? " (tự đóng sau 30 phút)" : ""}.`]);
  box.innerHTML = out.map(([k, t]) => `<div class="tt-notice ${k}">${t}</div>`).join("");
}

const STEP_NAMES = { browser: "lấy danh sách bằng Chrome", details: "đọc trang video", games: "tra tên game", prune: "dọn dữ liệu", export: "xuất bản tĩnh" };
function setStatus(s) {
  lastStatus = s;
  const el = $("#tt-status");
  if (!el) return;
  for (const id of ["#tt-refresh", "#tt-open"]) if ($(id)) $(id).disabled = !!s.running || !!s.userBrowser?.open;
  const lr = s.lastRun ?? META?.lastRun;
  if (s.running) el.textContent = s.elsewhere ? "Đang lấy dữ liệu TikTok ở tiến trình khác (quy trình 08:30 / npm run tiktok)…"
    : `Đang lấy dữ liệu TikTok: ${STEP_NAMES[s.step] ?? s.step ?? ""} ${s.detail ?? ""}`;
  else if (lr) {
    const c = META?.counts;
    el.textContent = `Cập nhật ${new Date(lr.finished_at).toLocaleString("vi-VN")}${c ? ` · ${full(c.total)} video, ${full(c.us)} đăng ở Mỹ` : ""}${lr.failed ? ` · ${lr.failed} lỗi` : ""}`;
    el.title = (JSON.parse(lr.errors || "[]") ?? []).map((x) => `${x.what}: ${x.error}`).join("\n");
  } else el.textContent = "Chưa có dữ liệu TikTok";
  renderNotices();
}
// Hỏi trạng thái: 1 giây khi đang chờ xác minh, 3 giây khi đang chạy / Chrome đăng nhập đang mở, 30 giây khi rảnh (để trang
// đang mở nhận ra lần lấy dữ liệu bắt đầu ở nơi khác, vd quy trình 08:30, và kịp hiện thông báo chờ xác minh). Chỉ hỏi khi tab
// TikTok đang hiện (showTiktok hỏi lại khi quay về tab). Vừa chạy xong (đang bận → rảnh) thì tải lại dữ liệu.
let busy = false, pollSeq = 0, pollPending = 0;
async function poll() {
  clearTimeout(pollTimer);
  pollTimer = null;
  const seq = ++pollSeq;
  pollPending++;
  // Server tạm không trả lời (vd đang khởi động lại): giữ trạng thái đang hiện, lát hỏi lại
  const s = await api("status").catch(() => null).finally(() => { pollPending--; });
  // Có lần hỏi mới hơn (vd vừa bấm nút) thì bỏ kết quả này
  if (seq !== pollSeq) return;
  if (s) {
    setStatus(s);
    const nowBusy = !!(s.running || s.userBrowser?.open);
    if (busy && !nowBusy) { await loadData(); render(); }
    busy = nowBusy;
  }
  if ($("#view-tiktok")?.hidden || seq !== pollSeq) return;
  pollTimer = setTimeout(poll, s?.verify ? 1000 : busy ? 3000 : 30000);
}

async function loadData() {
  cache.clear();
  [META, VIDEOS, HASHTAGS, ACCOUNTS, WEEKLY] = await Promise.all([api("meta"), api("videos"), api("hashtags"), api("accounts"), api("weekly").catch(() => null)]);
  META ??= {};
  byId.clear();
  for (const v of Object.values(WEEKLY?.videos ?? {})) byId.set(v.id, v);
  for (const v of VIDEOS?.items ?? []) byId.set(v.id, v);
  setStatus({ ...(lastStatus ?? {}), lastRun: META.lastRun });
}

// ---------- danh sách video ----------
// q: chữ bất kỳ, "#hashtag", hoặc "game:<khoá game>". Lọc theo game thì bỏ qua bộ lọc Loại (game đã chọn rõ)
function filtered({ useQuery = true } = {}) {
  const minTs = Date.now() / 1000 - state.period * 86400;
  const q = useQuery ? lc(state.q).trim() : "";
  const tag = q.startsWith("#") ? q.slice(1) : null;
  const game = q.startsWith("game:") ? q.slice(5) : null;
  const catOk = (CATS.find((c) => c.key === state.cat) ?? CATS[0]).test;
  return (VIDEOS?.items ?? []).filter((v) => (state.ads || !v.isAd)
    && (state.region === "all" || (state.region === "US" ? v.location === "US" : v.lang === "en"))
    && (v.created ?? 0) >= minTs
    && (game || catOk(v.cat))
    && (state.view !== "puzzle" || v.isPuzzle)
    && (!q || (game ? (v.games ?? []).some((g) => g.key === game)
      : tag ? v.hashtags.some((h) => h === tag)
      : lc(`${v.desc} ${v.author} ${v.nickname} ${v.hashtags.join(" ")} ${v.music} ${(v.games ?? []).map((g) => gameOf(g.key)?.name ?? "").join(" ")}`).includes(q))));
}
const gameChips = (v) => (v.games ?? []).map((g) => gameOf(g.key)).filter(Boolean)
  .map((g) => `<a href="#" class="tt-game" data-tt-game="${esc(g.key)}" title="Xem các video của game này">🎮 ${esc(g.name)}</a>`).join("");

function rateHtml(v) {
  if (v.perDay == null) return `<span class="tt-small">chưa đo được tốc độ</span>`;
  return `<b class="tt-up">+${num(v.perDay)}</b><span class="tt-small"> lượt xem/ngày${v.basis === "estimated" ? " (ước tính)" : ""}</span>${v.growth != null && v.growth > 0 ? ` <span class="tt-badge up">${pct(v.growth)}</span>` : ""}`;
}
const flagsHtml = (v) => `${v.location ? `<span class="tt-badge loc" title="Nơi đăng">${esc(v.location)}</span>` : ""}${v.isPuzzle ? `<span class="tt-badge pz">Puzzle</span>` : ""}${v.isAd ? `<span class="tt-badge ad" title="Video quảng cáo">QC</span>` : ""}`;
function cardHtml(v) {
  return `<article class="tt-card" data-tt-id="${esc(v.id)}">
    <div class="tt-thumb">${v.cover ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(v.cover)}" alt="" onerror="this.remove()">` : ""}
      <span class="tt-flags">${flagsHtml(v)}</span>
      <span class="tt-views">▶ ${num(v.plays)}</span>${v.duration ? `<span class="tt-dur">${mmss(v.duration)}</span>` : ""}
    </div>
    <div class="tt-body">
      <div class="tt-rate">${rateHtml(v)}</div>
      <div class="tt-desc" title="${esc(v.desc)}">${esc(v.desc) || `<span class="tt-small">(không có mô tả)</span>`}</div>
      ${v.games?.length ? `<div class="tt-games">${gameChips(v)}</div>` : ""}
      <div class="tt-meta"><a href="https://www.tiktok.com/@${encodeURIComponent(v.author || "")}" target="_blank" rel="noopener noreferrer">@${esc(v.author)}</a> · ${ago(v.created)}</div>
      <div class="tt-meta">♥ ${num(v.likes)} · 💬 ${num(v.comments)} · ↗ ${num(v.shares)}</div>
    </div>
  </article>`;
}

function renderVideos(main) {
  const sort = state.sorts[state.view] ?? "perDay";
  $("#tt-sort").value = sort;
  let list = filtered();
  const noRate = state.view === "rising" ? list.filter((v) => v.perDay == null).length : 0;
  if (state.view === "rising") list = list.filter((v) => v.perDay != null);
  list.sort(SORTERS[sort] ?? SORTERS.perDay);
  const measured = (VIDEOS?.items ?? []).some((v) => v.basis === "measured");
  const hints = {
    rising: `Xếp theo lượt xem tăng mỗi ngày, đo giữa hai lần lấy dữ liệu cách nhau ít nhất 1 ngày. Video đăng trong ${META?.estimateDays ?? 7} ngày chưa đo được thì ước tính = lượt xem ÷ số ngày đã đăng.${measured ? "" : " <b>Mới có dữ liệu một ngày: từ lần lấy sau mới đo được tốc độ cho mọi video.</b>"}${noRate ? ` ${noRate} video cũ hơn chưa đo được nên không hiện ở đây (xem tab Nhiều view nhất).` : ""}`,
    top: "Xếp theo tổng lượt xem (đổi ở ô Sắp xếp).",
    puzzle: "Video có từ khoá game giải đố trong mô tả / hashtag (puzzle, sort, screw, block blast, match 3, mahjong, solitaire…).",
  };
  const g = state.q.startsWith("game:") ? gameOf(state.q.slice(5)) : null;
  if (g) hints[state.view] = `Video của game <b>${esc(g.name)}</b> (mọi loại video). Xoá ô Lọc để xem lại tất cả.`;
  const regionNote = state.region === "US" ? " Chỉ video có nơi đăng là Mỹ (TikTok ghi theo máy người đăng); video chưa đọc trang chưa biết nơi đăng nên không hiện." : "";
  if (!list.length) {
    main.innerHTML = `<p class="tt-hint">${hints[state.view]}${regionNote}</p><div class="tt-empty">${VIDEOS?.items?.length ? "Không có video nào khớp bộ lọc." : "Chưa có dữ liệu TikTok."}</div>`;
    return;
  }
  main.innerHTML = `<p class="tt-hint">${hints[state.view]}${regionNote} <span class="tt-small">${full(list.length)} video.</span></p>
    <div class="tt-grid">${list.slice(0, state.shown).map(cardHtml).join("")}</div>
    ${list.length > state.shown ? `<div class="tt-more"><button class="btn" data-tt-more>Xem thêm (${full(list.length - state.shown)} video)</button></div>` : ""}`;
}

// ---------- trình phát + chi tiết ----------
function spark(points, w = 260, h = 46) {
  if (points.length < 2) return "";
  const vals = points.map((p) => p[1]);
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const xy = vals.map((v, i) => `${((i / (vals.length - 1)) * w).toFixed(1)},${(h - 3 - ((v - min) / span) * (h - 6)).toFixed(1)}`).join(" ");
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" class="tt-spark"><polyline points="${xy}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
const SOURCE_NAMES = (s) => (/^(tag|game|near):/.test(s) ? `#${s.slice(s.indexOf(":") + 1)}` : s === "explore:games" ? "Khám phá > Games" : s);
function openPlayer(id) {
  const v = byId.get(id);
  if (!v) return;
  const dlg = $("#tt-player");
  dlg.innerHTML = `
    <div class="tt-dhead"><div><b>@${esc(v.author)}</b>${v.nickname && v.nickname !== v.author ? ` <span class="tt-small">${esc(v.nickname)}</span>` : ""}
      ${v.followers ? `<span class="tt-small"> · ${num(v.followers)} người theo dõi</span>` : ""}</div>
      <a class="btn" href="${esc(videoUrl(v))}" target="_blank" rel="noopener noreferrer">Mở trên TikTok</a><button class="btn" data-tt-close>Đóng</button></div>
    <div class="tt-dbody">
      <iframe class="tt-frame" src="https://www.tiktok.com/player/v1/${encodeURIComponent(v.id)}?autoplay=1&amp;music_info=1&amp;description=0&amp;rel=0"
        allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="Video TikTok"></iframe>
      <div class="tt-info">
        <div class="tt-small">Video không phát trong khung? Bấm <b>Mở trên TikTok</b> (TikTok đôi khi chặn trình phát nhúng khi máy truy cập nhiều).</div>
        <div class="tt-rate">${rateHtml(v)}</div>
        <div class="tt-kv">
          <div>Lượt xem<b>${full(v.plays)}</b></div><div>Thích<b>${full(v.likes)}</b></div><div>Bình luận<b>${full(v.comments)}</b></div>
          <div>Chia sẻ<b>${full(v.shares)}</b></div><div>Lưu<b>${full(v.saves)}</b></div>
        </div>
        ${v.hist ? `<div><div class="tt-small">Lượt xem theo ngày (${dmy(v.hist[0][0])} → ${dmy(v.hist.at(-1)[0])})</div>${spark(v.hist)}</div>` : ""}
        <p class="tt-dtext">${esc(v.desc)}</p>
        ${v.games?.length ? `<div class="tt-games">${gameChips(v)} <span class="tt-small">(${[...new Set(v.games.map((x) => HOW_NAMES[x.how]))].join(", ")})</span></div>` : ""}
        ${v.named ? `<div class="tt-small">Tên game trong mô tả (chưa tìm thấy trên cửa hàng): ${v.named.map(esc).join(", ")}</div>` : ""}
        <div class="tt-small">Loại: ${esc(CAT_NAMES[v.cat] ?? v.cat ?? "–")}</div>
        ${v.hashtags.length ? `<div class="tt-tags">${v.hashtags.map((t) => `<a href="#" data-tt-tag="${esc(t)}" title="Lọc video có #${esc(t)}">#${esc(t)}</a>`).join("")}</div>` : ""}
        <div class="tt-small">Đăng ${v.created ? new Date(v.created * 1000).toLocaleString("vi-VN") : "–"}${v.duration ? ` · dài ${mmss(v.duration)}` : ""}
          · nơi đăng ${esc(v.location ?? "chưa rõ")} · ngôn ngữ ${esc(v.lang ?? "chưa rõ")}${v.isAd ? " · <b>video quảng cáo</b>" : ""}</div>
        ${v.music ? `<div class="tt-small">♪ ${esc(v.music)}</div>` : ""}
        <div class="tt-small">Số liệu ngày ${dmy(v.statsDate)} · thấy lần đầu ${dmy(v.firstSeen) || "–"}${v.sources.length ? ` · thấy ở ${v.sources.map(SOURCE_NAMES).map(esc).join(", ")}` : ""}</div>
      </div>
    </div>`;
  if (!dlg.open) dlg.showModal();
}

// ---------- hashtag ----------
function curveSvg(c) { return spark(c.map((v, i) => [i, v]), 120, 30); }
function rankDelta(h) {
  if (h.isNew) return `<span class="tt-badge new">MỚI</span>`;
  if (h.prevRank == null) return "";
  const d = h.prevRank - h.rank;
  return d > 0 ? `<span class="tt-badge up">▲ ${d}</span>` : d < 0 ? `<span class="tt-badge down">▼ ${-d}</span>` : `<span class="tt-small">–</span>`;
}
function renderHashtags(main) {
  const cc = HASHTAGS?.items ?? [];
  const ccHtml = cc.length ? `<div class="tt-table-wrap"><table class="tt-table">
      <thead><tr><th>#</th><th>Hashtag</th><th></th><th class="num">Bài đăng</th><th class="num">Lượt xem</th><th>7 ngày</th><th>Nhà sáng tạo nổi bật</th><th class="num">Video trong dữ liệu</th></tr></thead>
      <tbody>${cc.map((h) => `<tr>
        <td class="tt-rank">${h.rank}</td>
        <td><a href="${esc(tagUrl(h.name))}" target="_blank" rel="noopener noreferrer"><b>#${esc(h.name)}</b></a>${h.days > 1 ? `<div class="tt-small">${h.days} ngày trên bảng (30 ngày)</div>` : ""}</td>
        <td>${rankDelta(h)}</td>
        <td class="num">${num(h.posts)}</td><td class="num">${num(h.views)}</td>
        <td class="tt-curve" title="Độ phổ biến 7 ngày (tương đối)">${curveSvg(h.curve)}</td>
        <td class="tt-creators">${h.creators.map((c) => `<a href="https://www.tiktok.com/@${encodeURIComponent(c.handle)}" target="_blank" rel="noopener noreferrer" title="${esc(c.name)} · ${num(c.followers)} người theo dõi">@${esc(c.handle)}</a>`).join(" ")}</td>
        <td class="num">${h.videos ? `<a href="#" data-tt-tag="${esc(h.name)}">${h.videos} video</a>` : `<span class="tt-small">0</span>`}</td>
      </tr>`).join("")}</tbody></table></div>`
    : `<div class="tt-empty">${STATIC ? "Chưa có dữ liệu Creative Center." : "Chưa có dữ liệu Creative Center: bấm <b>Mở Chrome TikTok</b>, đăng nhập Creative Center, đóng cửa sổ rồi bấm <b>Lấy video mới</b>."}</div>`;
  // Hashtag hay gặp trong video đã lấy (theo bộ lọc vùng / thời gian), bỏ hashtag chung chung
  const agg = new Map();
  for (const v of filtered()) {
    for (const t of new Set(v.hashtags)) {
      if (GENERIC.has(t) || t.length < 3) continue;
      const a = agg.get(t) ?? { tag: t, n: 0, plays: 0, perDay: 0, top: null };
      a.n++;
      a.plays += v.plays ?? 0;
      a.perDay += v.perDay ?? 0;
      if (!a.top || (v.plays ?? 0) > (a.top.plays ?? 0)) a.top = v;
      agg.set(t, a);
    }
  }
  const rows = [...agg.values()].filter((a) => a.n >= 2).sort((a, b) => b.perDay - a.perDay || b.plays - a.plays).slice(0, 80);
  const aggHtml = rows.length ? `<div class="tt-table-wrap"><table class="tt-table">
      <thead><tr><th>Hashtag</th><th class="num">Số video</th><th class="num">Tổng lượt xem</th><th class="num">Lượt xem tăng / ngày</th><th>Video nhiều view nhất</th></tr></thead>
      <tbody>${rows.map((a) => `<tr>
        <td><a href="#" data-tt-tag="${esc(a.tag)}"><b>#${esc(a.tag)}</b></a> <a class="tt-small" href="${esc(tagUrl(a.tag))}" target="_blank" rel="noopener noreferrer">TikTok ↗</a></td>
        <td class="num">${a.n}</td><td class="num">${num(a.plays)}</td><td class="num">${a.perDay ? `+${num(a.perDay)}` : "–"}</td>
        <td class="tt-topvid" data-tt-id="${esc(a.top.id)}">${esc((a.top.desc || "").slice(0, 70))} <span class="tt-small">▶ ${num(a.top.plays)}</span></td>
      </tr>`).join("")}</tbody></table></div>`
    : `<div class="tt-empty">Chưa đủ video để thống kê hashtag (cần hashtag xuất hiện ở ít nhất 2 video).</div>`;
  main.innerHTML = `
    <h3 class="tt-h">Hashtag game đang lên ở Mỹ <span class="tt-small">TikTok Creative Center, ngành Games, 7 ngày${HASHTAGS?.date ? `, ngày ${dmy(HASHTAGS.date)}` : ""}${HASHTAGS?.prevDate ? ` (so với ${dmy(HASHTAGS.prevDate)})` : ""}</span></h3>
    <p class="tt-hint">Xếp hạng của TikTok cho hashtag ngành Games đang thịnh hành ở Mỹ; lượt xem và số bài đăng tính trong 7 ngày, đường cong là độ phổ biến từng ngày (tương đối). Bấm tên hashtag để mở trang hashtag trên TikTok. ${META?.ccTopTags ? `${META.ccTopTags} hashtag đứng đầu được lấy thêm video mỗi ngày.` : ""}</p>
    ${ccHtml}
    <h3 class="tt-h">Hashtag hay gặp trong video đã lấy <span class="tt-small">theo bộ lọc vùng / thời gian ở trên</span></h3>
    <p class="tt-hint">Gộp hashtag của các video trong dữ liệu (bỏ hashtag chung chung như #fyp, #gaming), xếp theo tổng lượt xem tăng mỗi ngày. Bấm hashtag để xem các video đó.</p>
    ${aggHtml}`;
}

// ---------- mới tuần này, kiểu chơi ----------
const miniHtml = (ids) => `<div class="tt-minis">${(ids ?? []).map((id) => byId.get(id)).filter(Boolean).map((v) => `<span class="tt-mini" data-tt-id="${esc(v.id)}" title="${esc(`${ago(v.created)} · ${(v.desc || "").slice(0, 120)}`)}">${v.cover ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(v.cover)}" alt="" onerror="this.remove()">` : ""}<i>▶ ${num(v.plays)}</i></span>`).join("") || `<span class="tt-small">–</span>`}</div>`;
// Số tuần này, dòng nhỏ là tuần trước; mũi tên khi đổi rõ (ít nhất 3 và lệch từ 30%)
function weekCell(now, prev) {
  const big = Math.max(now, prev) >= 3, r = prev ? now / prev : now ? 9 : 1;
  const mark = big && r >= 1.3 ? ` <span class="tt-up">▲</span>` : big && r <= 0.7 ? ` <span class="tt-dn">▼</span>` : "";
  return `<b>${num(now)}</b>${mark}<div class="tt-small">tuần trước ${num(prev)}</div>`;
}
const tagCell = (t) => (!t?.checked ? `<span class="tt-small">chưa đọc</span>`
  : `<a href="${esc(tagUrl(t.tag))}" target="_blank" rel="noopener noreferrer">#${esc(t.tag)}</a><div class="tt-small">${t.posts == null ? "chưa rõ số bài" : `${num(t.posts)} bài đăng`}${t.postsPerDay ? ` · <span class="tt-up">+${num(t.postsPerDay)}/ngày</span>` : ""}${t.views ? ` · ${num(t.views)} lượt xem` : ""}${t.noisy ? ` · <span title="Hashtag trùng một từ thông dụng: chỉ ${t.rel}% video nói về game">lẫn chủ đề khác</span>` : ""}</div>`);
const runNote = () => {
  const r = WEEKLY?.runs;
  return r && r.prev < r.now ? ` <b>Tuần trước chỉ lấy dữ liệu ${r.prev} ngày (tuần này ${r.now} ngày) nên số tuần trước có thể thiếu.</b>` : "";
};
function renderNew(main) {
  const all = WEEKLY?.items ?? [], cfg = WEEKLY?.watchCfg ?? {};
  const active = (x) => x.v7 || x.p7 || x.tag?.posts;
  const base = all.filter((x) => (state.newOld || !x.old) && (!state.newPuzzle || gameOf(x.key)?.puzzle));
  const show = NEW_SHOW.find((s) => s.key === state.newShow) ?? NEW_SHOW[0];
  const rows = base.filter((x) => active(x) && show.test(x)).sort((NEW_SORTS.find((s) => s.key === state.newSort) ?? NEW_SORTS[0]).by);
  const silent = base.filter((x) => !active(x) && x.tag);
  const age = (g) => (g.released ? Math.max(0, Math.round((Date.parse(WEEKLY.date) - Date.parse(g.released)) / 864e5)) : null);
  const badges = (x, g) => [
    x.isNew ? `<span class="tt-badge new" title="Thấy lần đầu ${dmy(x.firstSeen)}; mọi video tìm được đều đăng trong 7 ngày qua">Mới có trên TikTok</span>` : "",
    x.why === "early" ? `<span class="tt-badge up" title="Đang ở mục Sắp bứt phá của tab Game tiềm năng">Sắp bứt phá</span>` : x.why === "rising" ? `<span class="tt-badge up" title="Chưa vào bảng xếp hạng nhưng đang tăng nhanh">Chưa vào bảng</span>` : "",
    g.puzzle ? `<span class="tt-badge pz2">Puzzle</span>` : "", age(g) != null && age(g) <= 90 ? `<span class="tt-badge">Ra ${age(g)} ngày</span>` : "",
  ].filter(Boolean).join(" ");
  main.innerHTML = `<p class="tt-hint">Game được nhắc trong video TikTok đăng 7 ngày qua, so với 7 ngày trước đó, tính mọi nước. Mỗi ngày công cụ còn mở hashtag của ${cfg.early ?? ""} game "Sắp bứt phá" và ${cfg.rising ?? ""} game "Chưa vào bảng nhưng đang tăng nhanh" ở Mỹ (tab Game tiềm năng) để xem đã có ai đăng chưa. Nhiều <b>người đăng</b> khác nhau đáng tin hơn nhiều video từ một tài khoản.${runNote()}</p>
    <div class="tt-gctl">
      <label>Hiện <select id="tt-nshow">${NEW_SHOW.map((s) => `<option value="${s.key}"${s.key === state.newShow ? " selected" : ""}>${s.name}</option>`).join("")}</select></label>
      <label>Xếp theo <select id="tt-nsort">${NEW_SORTS.map((s) => `<option value="${s.key}"${s.key === state.newSort ? " selected" : ""}>${s.name}</option>`).join("")}</select></label>
      <label class="tt-chk"><input type="checkbox" id="tt-npuzzle"${state.newPuzzle ? " checked" : ""}> Chỉ game puzzle</label>
      <label class="tt-chk"><input type="checkbox" id="tt-nold"${state.newOld ? " checked" : ""}> Hiện cả game ra hơn 1 năm</label>
      <span class="tt-small">${full(rows.length)} game</span>
    </div>
    ${rows.length ? `<div class="tt-table-wrap"><table class="tt-table tt-gtable">
      <thead><tr><th>#</th><th>Game</th><th class="num">Người đăng</th><th class="num">Video mới</th><th class="num">Lượt xem</th><th>Hashtag của game</th><th>Hạng ở Mỹ</th><th>Video nổi bật (14 ngày)</th></tr></thead>
      <tbody>${rows.slice(0, state.shown).map((x, i) => {
        const g = gameOf(x.key);
        return `<tr><td class="tt-rank">${i + 1}</td>
          <td><div class="tt-gname">${g.icon ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(g.icon)}" alt="" onerror="this.remove()">` : `<span class="tt-noicon">🎮</span>`}
            <div><a href="#" data-tt-game="${esc(x.key)}" title="Xem các video của game này"><b>${esc(g.name)}</b></a><div class="tt-bdg">${badges(x, g)}</div>
            <div class="tt-small">${g.developer ? `${esc(g.developer)} · ` : ""}${storeLinks(g) || "không có link cửa hàng"}</div></div></div></td>
          <td class="num">${weekCell(x.authors, x.pAuthors)}</td>
          <td class="num">${weekCell(x.v7, x.p7)}${x.us ? `<div class="tt-small">${x.us} đăng ở Mỹ</div>` : ""}</td>
          <td class="num">${weekCell(x.views, x.pViews)}</td>
          <td>${x.tag ? tagCell(x.tag) : `<span class="tt-small">không theo dõi riêng</span>`}</td>
          <td>${rankHtml(g)}</td><td>${miniHtml(x.top)}</td></tr>`;
      }).join("")}</tbody></table></div>
      ${rows.length > state.shown ? `<div class="tt-more"><button class="btn" data-tt-more>Xem thêm (${full(rows.length - state.shown)} game)</button></div>` : ""}`
    : `<div class="tt-empty">${all.length ? "Không có game nào khớp bộ lọc." : "Chưa có dữ liệu TikTok."}</div>`}
    ${silent.length && ["", "watch"].includes(state.newShow) ? `<h3 class="tt-h">Đang lên nhưng chưa có gì trên TikTok <span class="tt-small">${silent.length} game trong tab Game tiềm năng, hashtag chưa có bài đăng nào</span></h3>
      <div class="tt-unnamed">${silent.map((x) => { const g = gameOf(x.key); return `<span><b>${esc(g.name)}</b> <span class="tt-small">${storeLinks(g)}</span></span>`; }).join("")}</div>` : ""}`;
  const set = (id, prop, f) => { $(id).onchange = (e) => { f(e.target[prop]); state.shown = PAGE; render(); }; };
  set("#tt-nshow", "value", (v) => { state.newShow = v; ls("tt-nshow", v); });
  set("#tt-nsort", "value", (v) => { state.newSort = v; ls("tt-nsort", v); });
  set("#tt-npuzzle", "checked", (v) => { state.newPuzzle = v; ls("tt-npuzzle", v ? "1" : "0"); });
  set("#tt-nold", "checked", (v) => { state.newOld = v; });
}
function renderKinds(main) {
  const rows = [...(WEEKLY?.kinds ?? [])].sort((a, b) => b.authors - a.authors || b.views - a.views);
  main.innerHTML = `<p class="tt-hint">So các kiểu chơi puzzle: video đăng 7 ngày qua mà TikTok xếp vào hashtag của kiểu đó, hoặc nhắc tới một game thuộc kiểu đó, so với 7 ngày trước (▲ / ▼ khi lệch từ 30%). Số bài đăng của hashtag do TikTok báo, tính từ trước tới nay; mức tăng mỗi ngày có từ lần đọc thứ hai.${runNote()}</p>
    ${rows.length ? `<div class="tt-table-wrap"><table class="tt-table">
      <thead><tr><th>Kiểu chơi</th><th class="num">Người đăng</th><th class="num">Video mới</th><th class="num">Lượt xem</th><th>Hashtag</th><th>Game được nhắc tuần này</th><th>Video nổi bật (14 ngày)</th></tr></thead>
      <tbody>${rows.map((k) => `<tr><td><b>${esc(k.name)}</b></td><td class="num">${weekCell(k.authors, k.pAuthors)}</td><td class="num">${weekCell(k.v7, k.p7)}</td><td class="num">${weekCell(k.views, k.pViews)}</td>
        <td>${k.tags.map(tagCell).join("")}</td>
        <td>${k.games.map(({ key, n }) => `<a href="#" class="tt-game" data-tt-game="${esc(key)}">${esc(gameOf(key)?.name ?? key)} <span class="tt-small">${n}</span></a>`).join(" ") || `<span class="tt-small">–</span>`}</td>
        <td>${miniHtml(k.top)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="tt-empty">Chưa có dữ liệu TikTok.</div>`}`;
}

// ---------- game đang nổi ----------
const storeLinks = (g) => [["ios", "App Store"], ["gplay", "Google Play"], ["steam", "Steam"]]
  .filter(([k]) => g.stores?.[k]).map(([k, n]) => `<a href="${esc(g.stores[k])}" target="_blank" rel="noopener noreferrer">${n}</a>`).join(" · ");
const rankHtml = (g) => (g.usRank ? `<b>#${g.usRank.rank}</b> <span class="tt-small">${esc(g.usRank.chart)} · ${g.usRank.store === "ios" ? "iOS" : "Android"}</span>`
  : g.platform === "pc" ? `<span class="tt-small">game PC</span>` : `<span class="tt-small">chưa vào top 200 Mỹ</span>`);
function renderGames(main) {
  const agg = new Map();
  const unnamed = new Map();
  for (const v of filtered()) {
    for (const x of v.named ?? []) {
      const k = lc(x);
      const a = unnamed.get(k) ?? { name: x, n: 0, plays: 0, top: v };
      a.n++; a.plays += v.plays ?? 0;
      if ((v.plays ?? 0) > (a.top.plays ?? 0)) a.top = v;
      unnamed.set(k, a);
    }
    for (const { key } of v.games ?? []) {
      const g = gameOf(key);
      if (!g || (state.gamePuzzle && !g.puzzle)) continue;
      const a = agg.get(key) ?? { g, n: 0, plays: 0, perDay: 0, authors: new Set(), top: null, newest: 0, vids: [] };
      a.n++;
      a.plays += v.plays ?? 0;
      a.perDay += v.perDay ?? 0;
      if (v.author) a.authors.add(v.author);
      if (!a.top || (v.plays ?? 0) > (a.top.plays ?? 0)) a.top = v;
      a.newest = Math.max(a.newest, v.created ?? 0);
      a.vids.push(v);
      agg.set(key, a);
    }
  }
  const sorters = {
    perDay: (a, b) => b.perDay - a.perDay || b.plays - a.plays, plays: (a, b) => b.plays - a.plays,
    videos: (a, b) => b.n - a.n || b.plays - a.plays, authors: (a, b) => b.authors.size - a.authors.size || b.plays - a.plays,
  };
  const rows = [...agg.values()].sort(sorters[state.gameSort] ?? sorters.perDay);
  const accBy = new Map();
  for (const a of ACCOUNTS?.items ?? []) if (a.game && !accBy.has(a.game)) accBy.set(a.game, a);
  const thumbs = (a) => a.vids.sort((x, y) => (y.plays ?? 0) - (x.plays ?? 0)).slice(0, 3).map((v) => `<span class="tt-mini" data-tt-id="${esc(v.id)}" title="${esc((v.desc || "").slice(0, 120))}">${v.cover ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(v.cover)}" alt="" onerror="this.remove()">` : ""}<i>▶ ${num(v.plays)}</i></span>`).join("");
  const table = rows.length ? `<div class="tt-table-wrap"><table class="tt-table tt-gtable">
      <thead><tr><th>#</th><th>Game</th><th>Hạng ở Mỹ</th><th class="num">Video</th><th class="num">Người đăng</th><th class="num">Tổng lượt xem</th><th class="num">Lượt xem tăng / ngày</th><th>Video nhiều view nhất</th></tr></thead>
      <tbody>${rows.slice(0, 150).map((a, i) => {
        const acc = accBy.get(a.g.key);
        return `<tr>
        <td class="tt-rank">${i + 1}</td>
        <td><div class="tt-gname">${a.g.icon ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(a.g.icon)}" alt="" onerror="this.remove()">` : `<span class="tt-noicon">🎮</span>`}
          <div><a href="#" data-tt-game="${esc(a.g.key)}" title="Xem các video của game này"><b>${esc(a.g.name)}</b></a>
            ${a.g.puzzle ? `<span class="tt-badge pz2">Puzzle</span>` : ""}${a.g.platform === "pc" ? `<span class="tt-badge">PC</span>` : ""}
            <div class="tt-small">${a.g.developer ? `${esc(a.g.developer)} · ` : ""}${storeLinks(a.g) || "không có link cửa hàng"}${acc ? ` · <a href="https://www.tiktok.com/@${encodeURIComponent(acc.handle)}" target="_blank" rel="noopener noreferrer">@${esc(acc.handle)}</a>` : ""}</div></div></div></td>
        <td>${rankHtml(a.g)}</td>
        <td class="num"><a href="#" data-tt-game="${esc(a.g.key)}">${a.n}</a></td><td class="num">${a.authors.size}</td>
        <td class="num">${num(a.plays)}</td><td class="num">${a.perDay ? `<b class="tt-up">+${num(a.perDay)}</b>` : "–"}</td>
        <td><div class="tt-minis">${thumbs(a)}</div></td>
      </tr>`;
      }).join("")}</tbody></table></div>`
    : `<div class="tt-empty">${VIDEOS?.items?.length ? "Không có game nào khớp bộ lọc (thử Vùng: Tất cả, Đăng trong: 90 ngày)." : "Chưa có dữ liệu TikTok."}</div>`;
  const un = [...unnamed.values()].sort((a, b) => b.plays - a.plays).slice(0, 40);
  main.innerHTML = `<p class="tt-hint">Gộp các video theo game được nhắc tới: mô tả nêu tên ("Game: …"), nhắc @tài khoản của game, đăng bởi tài khoản của game, hashtag hoặc mô tả trùng tên một game trong dữ liệu Chart Tracker (bảng xếp hạng, game mới, nhà phát hành, Steam) hay tìm thấy trên App Store Mỹ. Tên game chung chung (vd "Car Driving", "Brain Puzzle") chỉ nhận khi mô tả nêu đúng tên. Bấm tên game hoặc số video để xem các video. ${state.region === "US" ? "<b>Vùng đang là Đăng ở Mỹ:</b> chỉ tính video đã biết đăng ở Mỹ; chọn Tất cả để thấy nhiều game hơn." : ""}</p>
    <div class="tt-gctl">
      <label>Xếp theo <select id="tt-gsort">${GAME_SORTS.map((x) => `<option value="${x.key}"${x.key === state.gameSort ? " selected" : ""}>${x.name}</option>`).join("")}</select></label>
      <label class="tt-chk"><input type="checkbox" id="tt-gpuzzle"${state.gamePuzzle ? " checked" : ""}> Chỉ game puzzle</label>
      <span class="tt-small">${full(rows.length)} game</span>
    </div>
    ${table}
    ${un.length ? `<h3 class="tt-h">Tên game nêu trong mô tả nhưng chưa tìm thấy trên cửa hàng <span class="tt-small">quy trình hằng ngày tra dần trên App Store Mỹ</span></h3>
      <div class="tt-unnamed">${un.map((a) => `<span class="tt-topvid" data-tt-id="${esc(a.top.id)}" title="Mở video nhiều view nhất">${esc(a.name)} <span class="tt-small">${a.n} video · ▶ ${num(a.plays)}</span></span>`).join("")}</div>` : ""}`;
  $("#tt-gsort").onchange = (e) => { state.gameSort = e.target.value; ls("tt-gsort", state.gameSort); render(); };
  $("#tt-gpuzzle").onchange = (e) => { state.gamePuzzle = e.target.checked; ls("tt-gpuzzle", state.gamePuzzle ? "1" : "0"); render(); };
}

// ---------- tài khoản game ----------
const SRC_NAMES = { manual: "tự thêm", author: "tác giả video", mention: "được nhắc trong video", guess: "đoán theo tên game" };
const signed = (n, digits = 0) => (n == null ? "–" : n > 0 ? `+${digits ? n.toFixed(digits) : num(n)}` : n < 0 ? `−${digits ? (-n).toFixed(digits) : num(-n)}` : "0");
function renderAccounts(main) {
  const items = ACCOUNTS?.items ?? [];
  const hint = `<p class="tt-hint">Tài khoản TikTok chính thức của game, đọc trong Chrome của công cụ cùng lúc với các trang hashtag (${ACCOUNTS?.perRun ?? 10} tài khoản mỗi ngày, lâu chưa đọc nhất trước). Danh sách tự lớn dần: tác giả video có tên trùng tên game, @tài khoản được nhắc trong video, và tài khoản đoán theo tên các game puzzle đứng đầu bảng xếp hạng Mỹ (chỉ nhận khi tên hiển thị trùng tên game và tài khoản có dấu xác minh hoặc phần giới thiệu nói về game). Tự thêm tài khoản: <code>TIKTOK.accounts.manual</code> trong lib/tiktok/config.mjs. Mức tăng mỗi ngày có từ lần đọc thứ hai.</p>`;
  if (!items.length) { main.innerHTML = `${hint}<div class="tt-empty">Chưa đọc tài khoản game nào: lần lấy dữ liệu tới sẽ bắt đầu.</div>`; return; }
  const rows = [...items].sort((a, b) => (b.followersPerDay ?? -1e12) - (a.followersPerDay ?? -1e12) || (b.followers ?? 0) - (a.followers ?? 0));
  main.innerHTML = `${hint}<div class="tt-table-wrap"><table class="tt-table">
    <thead><tr><th>Tài khoản</th><th>Game</th><th class="num">Người theo dõi</th><th class="num">Tăng / ngày</th><th class="num">Lượt thích</th><th class="num">Video</th><th class="num">Video mới / ngày</th><th>Video gần đây trong dữ liệu</th><th>Đọc ngày</th></tr></thead>
    <tbody>${rows.map((a) => {
      const g = a.game ? gameOf(a.game) : null;
      const vids = (a.recent ?? []).map((r) => byId.get(r.id) ?? r).slice(0, 4);
      return `<tr>
        <td><div class="tt-gname">${a.avatar ? `<img class="round" loading="lazy" referrerpolicy="no-referrer" src="${esc(a.avatar)}" alt="" onerror="this.remove()">` : ""}
          <div><a href="https://www.tiktok.com/@${encodeURIComponent(a.handle)}" target="_blank" rel="noopener noreferrer"><b>@${esc(a.handle)}</b></a>${a.verified ? ` <span title="Tài khoản đã xác minh">✔</span>` : ""}
          <div class="tt-small">${esc(a.nickname ?? "")} · ${SRC_NAMES[a.source] ?? esc(a.source)}</div></div></div></td>
        <td>${g ? `<a href="#" data-tt-game="${esc(g.key)}">${esc(g.name)}</a>${g.puzzle ? ` <span class="tt-badge pz2">Puzzle</span>` : ""}<div class="tt-small">${rankHtml(g)}</div>` : esc(a.gameName ?? "–")}</td>
        <td class="num">${num(a.followers)}</td>
        <td class="num">${a.followersPerDay > 0 ? `<b class="tt-up">${signed(a.followersPerDay)}</b>` : signed(a.followersPerDay)}</td>
        <td class="num">${num(a.hearts)}${a.heartsPerDay ? `<div class="tt-small">${signed(a.heartsPerDay)}/ngày</div>` : ""}</td>
        <td class="num">${num(a.videos)}</td><td class="num">${a.videosPerDay == null ? "–" : a.videosPerDay.toFixed(1)}</td>
        <td><div class="tt-minis">${vids.map((v) => `<span class="tt-mini" data-tt-id="${esc(v.id)}" title="${esc((v.desc || "").slice(0, 120))}">${v.cover ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(v.cover)}" alt="" onerror="this.remove()">` : ""}<i>▶ ${num(v.plays)}</i></span>`).join("") || `<span class="tt-small">–</span>`}</div>
          ${a.recentCount ? `<div class="tt-small">${a.recentCount} video trong 30 ngày, ${a.recent7} trong 7 ngày</div>` : ""}</td>
        <td class="tt-small">${dmy(a.statsDate)}</td>
      </tr>`;
    }).join("")}</tbody></table></div>`;
}

// ---------- điều khiển ----------
function render() {
  const seq = ++renderSeq;
  const view = $("#view-tiktok");
  view.dataset.ttView = state.view;
  view.querySelectorAll("[data-tt-tab]").forEach((a) => a.classList.toggle("active", a.dataset.ttTab === state.view));
  const main = $("#tt-main");
  try {
    if (seq !== renderSeq) return;
    if (state.view === "new") renderNew(main);
    else if (state.view === "kinds") renderKinds(main);
    else if (state.view === "hashtags") renderHashtags(main);
    else if (state.view === "games") renderGames(main);
    else if (state.view === "accounts") renderAccounts(main);
    else renderVideos(main);
  } catch (e) {
    main.innerHTML = `<div class="tt-empty">Lỗi: ${esc(e.message)}</div>`;
  }
}

// Gọi từ route() của app.js với tab phụ trong đường dẫn #/tiktok/<tab>
export async function showTiktok(sub) {
  const view = TABS.some((t) => t.key === sub) ? sub : "new";
  if (view !== state.view) state.shown = PAGE;
  state.view = view;
  if (!ready) {
    buildShell();
    ready = loadData().then(() => { if (!STATIC) poll(); });
  }
  await ready;
  if (!STATIC && !pollTimer && !pollPending) poll();
  if ($("#tt-player")?.open) $("#tt-player").close();
  render();
}
