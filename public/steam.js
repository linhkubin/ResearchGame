// Tab "Steam": game trên Steam toàn cầu (cửa hàng Mỹ). Không liên quan tab Trung Quốc.
// Dữ liệu: lib/steam (quy trình 08:30 bước "steam", hoặc npm run steam), API /api/steam/… (lib/steam/routes.mjs).
// Bản công khai (window.STATIC_SITE): staticSteam đọc file JSON do lib/steam/export.mjs xuất vào steam/data.
// Tab phụ theo đường dẫn #/steam/<tab>; mọi id/lớp trong tab có tiền tố "st-". Giao diện tự dựng trong #view-steam.

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const STATIC = !!window.STATIC_SITE;
const compact = new Intl.NumberFormat("vi", { notation: "compact", maximumFractionDigits: 1 });
const num = (n) => (n == null ? "" : compact.format(n));
const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : "");
const lc = (s) => String(s ?? "").toLowerCase();

// ---------- dữ liệu: server hoặc file tĩnh ----------
const cache = new Map();
const load = (file) => {
  if (!cache.has(file)) cache.set(file, fetch(`steam/data/${file}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return cache.get(file);
};
const staticSteam = {
  meta: () => load("meta.json"),
  status: () => load("status.json"),
  board: async (p) => (await load(`board/${encodeURIComponent(p.board)}.json`)) ?? { date: null, rows: [] },
  videos: async () => (await load("videos.json")) ?? { items: [] },
  potential: async () => (await load("potential.json")) ?? { date: null, items: [], upcoming: [], rules: {} },
  game: async (p) => (await load(`game/${Number(p.appid)}.json`)) ?? { notFound: true },
  search: async (p) => {
    const needle = lc(p.q).trim();
    const all = (await load("search.json")) ?? [];
    return { results: needle ? all.filter((a) => lc(`${a.name} ${a.developers.join(" ")}`).includes(needle)).slice(0, 60) : [] };
  },
};
const api = (path, params = {}) => (STATIC ? (staticSteam[path] ?? (async () => ({})))(params)
  : fetch(`/api/steam/${path}?${new URLSearchParams(params)}`).then((r) => r.json()));

// ---------- tab phụ ----------
const TABS = [
  { key: "topsellers", name: "Bán chạy", board: "topsellers", hint: "Top bán chạy trong tuần trên Steam (doanh thu, cửa hàng Mỹ), như Steam Charts nhưng chỉ tính game (bỏ Steam Deck, phần mềm)." },
  { key: "trending", name: "Mới & thịnh hành", board: "trending", hint: "Game ra trong 90 ngày đang thịnh hành trên cửa hàng Steam." },
  { key: "potential", name: "Game tiềm năng", board: null },
  { key: "upcoming", name: "Sắp ra mắt", board: "upcoming", hint: "Game sắp ra được chú ý nhất (cửa hàng Steam xếp theo độ phổ biến, gần với lượng wishlist)." },
  { key: "mostplayed", name: "Nhiều người chơi", board: "mostplayed", hint: "Xếp theo số người chơi cùng lúc cao nhất trong ngày (Steam Charts), chỉ tính game (bỏ phần mềm như Wallpaper Engine)." },
  { key: "puzzle", name: "Puzzle", board: null, hint: "Game gắn tag Puzzle trên Steam (tag do người chơi gắn, nên có cả game kinh dị / phiêu lưu có giải đố)." },
  { key: "videos", name: "Video gameplay", board: null },
  { key: "search", name: "Tìm game", board: null },
];
const PUZZLE_LISTS = [
  { key: "puzzle-new", name: "Mới & thịnh hành" }, { key: "puzzle-top", name: "Bán chạy" }, { key: "puzzle-upcoming", name: "Sắp ra mắt" },
];
const state = { view: "topsellers", ptMode: "released", ptPuzzle: false, puzzleList: "puzzle-new", date: "", q: "", tag: "", onlyFresh: false, vPuzzle: true, vBoard: "",
  sort: localStorage.getItem("st-sort") || "" };

// ---------- sắp xếp (bảng xếp hạng và video) ----------
// "Đánh giá cao nhất": game dưới MIN_REVIEWS đánh giá xếp sau, để game 100% từ vài đánh giá không đứng đầu.
// Ngày phát hành: game sắp ra chưa có ngày cụ thể (chỉ có "Q1 2027"…) luôn xếp cuối.
const MIN_REVIEWS = 50;
const SORTS = [
  { key: "", name: "Thứ hạng" },
  { key: "rating", name: "Đánh giá cao nhất" },
  { key: "reviews", name: "Nhiều đánh giá nhất" },
  { key: "newest", name: "Mới phát hành trước" },
  { key: "oldest", name: "Phát hành sớm nhất / sắp ra gần nhất" },
];
const rankOf = (g) => g.rank ?? 1e9;
const SORTERS = {
  rating: (a, b) => ((b.reviews ?? 0) >= MIN_REVIEWS) - ((a.reviews ?? 0) >= MIN_REVIEWS)
    || (b.reviewPct ?? -1) - (a.reviewPct ?? -1) || (b.reviews ?? 0) - (a.reviews ?? 0) || rankOf(a) - rankOf(b),
  reviews: (a, b) => (b.reviews ?? 0) - (a.reviews ?? 0) || rankOf(a) - rankOf(b),
  newest: (a, b) => !a.released - !b.released || String(b.released ?? "").localeCompare(String(a.released ?? "")) || rankOf(a) - rankOf(b),
  oldest: (a, b) => !a.released - !b.released || String(a.released ?? "").localeCompare(String(b.released ?? "")) || rankOf(a) - rankOf(b),
};
const sortRows = (rows) => (SORTERS[state.sort] ? [...rows].sort(SORTERS[state.sort]) : rows);
const sortNote = () => (state.sort === "rating" ? ` Xếp theo % đánh giá tích cực; game dưới ${MIN_REVIEWS} đánh giá xếp sau.`
  : state.sort === "newest" || state.sort === "oldest" ? " Game chưa có ngày phát hành cụ thể xếp cuối." : "");
let META = null, ready = null, renderSeq = 0;
const boardName = (key) => META?.boards?.find((b) => b.key === key)?.name ?? key;

// ---------- khung giao diện (dựng một lần) ----------
function buildShell() {
  $("#view-steam").innerHTML = `
    <div class="st-head">
      <span class="st-small">Game trên Steam toàn cầu (cửa hàng Mỹ). Dữ liệu lấy qua API Steam; trang store.steampowered.com có thể cần VPN ở Việt Nam.</span>
      <span class="st-status"><span id="st-status"></span>${STATIC ? "" : `<button class="btn" id="st-refresh">Cập nhật Steam</button>`}</span>
    </div>
    <nav class="subtabs" aria-label="Tab phụ của Steam">${TABS.map((t) => `<a class="subtab" href="#/steam/${t.key}" data-st-tab="${t.key}">${t.name}</a>`).join("")}</nav>
    <div class="st-controls">
      <label class="st-for-puzzle">Danh sách <select id="st-plist">${PUZZLE_LISTS.map((l) => `<option value="${l.key}">${l.name}</option>`).join("")}</select></label>
      <label class="st-for-board">Ngày <select id="st-date"></select></label>
      <label class="st-for-board">Tag <select id="st-tag"></select></label>
      <label class="st-for-videos">Danh sách <select id="st-vboard"></select></label>
      <label class="st-for-potential">Hiện <select id="st-ptmode">
        <option value="released">Game đã ra (90 ngày)</option><option value="upcoming">Game sắp ra mắt</option>
      </select></label>
      <label class="st-for-board st-for-videos st-for-potential">Sắp xếp <select id="st-sort">${SORTS.map((o) => `<option value="${o.key}">${o.name}</option>`).join("")}</select></label>
      <label class="grow st-for-board st-for-videos st-for-potential st-for-search">Lọc <input id="st-q" type="search" placeholder="Tên game, nhà phát triển, tag…"></label>
      <label class="check st-for-board"><span><input id="st-fresh" type="checkbox"> Chỉ game mới ra</span></label>
      <label class="check st-for-videos"><span><input id="st-vpuzzle" type="checkbox" checked> Chỉ game puzzle</span></label>
      <label class="check st-for-potential"><span><input id="st-ptpuzzle" type="checkbox"> Chỉ game puzzle</span></label>
    </div>
    <div id="st-main"></div>
    <dialog id="st-detail" class="st-dialog"></dialog>
    <dialog id="st-player" class="st-dialog st-player"></dialog>`;
  $("#st-plist").onchange = (e) => { state.puzzleList = e.target.value; state.tag = ""; render(); };
  $("#st-date").onchange = (e) => { state.date = e.target.value; render(); };
  $("#st-tag").onchange = (e) => { state.tag = e.target.value; render(); };
  $("#st-vboard").onchange = (e) => { state.vBoard = e.target.value; render(); };
  $("#st-ptmode").onchange = (e) => { state.ptMode = e.target.value; render(); };
  $("#st-ptpuzzle").onchange = (e) => { state.ptPuzzle = e.target.checked; render(); };
  $("#st-sort").value = SORTS.some((o) => o.key === state.sort) ? state.sort : "";
  $("#st-sort").onchange = (e) => { state.sort = e.target.value; localStorage.setItem("st-sort", state.sort); render(); };
  $("#st-fresh").onchange = (e) => { state.onlyFresh = e.target.checked; render(); };
  $("#st-vpuzzle").onchange = (e) => { state.vPuzzle = e.target.checked; render(); };
  let qTimer;
  $("#st-q").oninput = (e) => { clearTimeout(qTimer); qTimer = setTimeout(() => { state.q = e.target.value; render(); }, 250); };
  if (!STATIC) $("#st-refresh").onclick = async () => {
    const r = await fetch("/api/steam/refresh", { method: "POST" }).then((x) => x.json());
    if (!r.started) $("#st-status").textContent = "Đang có một lần cập nhật Steam khác chạy, thử lại sau.";
    poll();
  };
  $("#view-steam").addEventListener("click", (e) => {
    const close = e.target.closest("[data-st-close]");
    for (const id of ["#st-detail", "#st-player"]) {
      const d = $(id);
      if (d.open && (e.target === d || (close && d.contains(close)))) return d.close();
    }
    // Phần tử gần chỗ bấm nhất thắng: nút "▶ Trailer" trong dòng bảng phát video, nút "Chi tiết game" trong thẻ video mở chi tiết
    const play = e.target.closest("[data-st-play]");
    const g = e.target.closest("[data-st-app]");
    if (g && (!play || play.contains(g)) && !e.target.closest("a[href]")) return openDetail(Number(g.dataset.stApp));
    if (play) { e.preventDefault(); const [appid, i] = play.dataset.stPlay.split(":"); return openPlayer(Number(appid), Number(i)); }
  });
  // Xem trước trailer ngắn khi rê chuột lên thẻ video
  $("#view-steam").addEventListener("mouseover", (e) => {
    const card = e.target.closest(".st-vcard[data-micro]");
    if (!card || card.querySelector("video")) return;
    const v = document.createElement("video");
    Object.assign(v, { src: card.dataset.micro, muted: true, loop: true, autoplay: true, playsInline: true });
    card.querySelector(".st-vmedia").append(v);
    card.addEventListener("mouseleave", () => v.remove(), { once: true });
  });
  $("#st-player").addEventListener("close", () => { stopHls(); $("#st-player").innerHTML = ""; });
}

// ---------- hiển thị chung ----------
function reviewHtml(g) {
  if (g.reviewPct == null || !g.reviews) return `<span class="st-small">Chưa có đánh giá</span>`;
  const cls = g.reviewPct >= 80 ? "good" : g.reviewPct >= 60 ? "mixed" : "bad";
  return `<span class="st-rev ${cls}" title="${esc(g.reviewLabel ?? "")}">${g.reviewPct}%</span> <span class="st-small">${num(g.reviews)} đánh giá</span>`;
}
const releaseHtml = (g) => (g.comingSoon ? `<span class="st-badge soon">${esc(g.releaseMsg || (g.released ? dmy(g.released) : "Sắp ra"))}</span>`
  : g.released ? `${dmy(g.released)}${g.isFresh ? ` <span class="st-badge fresh">mới ra</span>` : ""}` : "");
const priceHtml = (g) => (g.isFree ? "Miễn phí" : g.price ? `${esc(g.price)}${g.discount ? ` <span class="st-badge sale">-${g.discount}%</span>` : ""}` : "");
// Tag Puzzle luôn đứng đầu (nếu game có), vì nó hay nằm ngoài vài tag đầu mà Steam xếp theo số người gắn
const tagsHtml = (g, n = 4) => (g.isPuzzle ? [{ name: "Puzzle" }, ...g.tags.filter((t) => t.name !== "Puzzle")] : g.tags)
  .slice(0, n).map((t) => `<span class="st-tag${t.name === "Puzzle" ? " puzzle" : ""}">${esc(t.name)}</span>`).join("");
function deltaHtml(r) {
  if (r.isNew) return `<span class="st-badge new">MỚI VÀO</span>`;
  if (r.delta == null) return "";
  if (r.delta > 0) return `<span class="st-badge up">▲ ${r.delta}</span>`;
  if (r.delta < 0) return `<span class="st-badge down">▼ ${-r.delta}</span>`;
  return `<span class="st-small">–</span>`;
}
function extraHtml(key, r) {
  const x = r.extra ?? {};
  if (key === "mostplayed" && x.peak) return `${num(x.peak)} người chơi đỉnh`;
  if (key === "topsellers" && x.weeks) return `${x.weeks} tuần trên bảng${x.lastWeekRank ? ` · tuần trước #${x.lastWeekRank}` : ""}`;
  return "";
}
const gameCell = (g) => `<div class="st-game">${g.header ? `<img class="st-cap" loading="lazy" src="${esc(g.header)}" alt="" onerror="this.style.visibility='hidden'">` : ""}
  <div class="st-gtext"><b>${esc(g.name)}</b><span class="st-small">${esc(g.developers.join(", "))}</span></div></div>`;

// ---------- bảng xếp hạng ----------
async function renderBoard(main, seq, key) {
  const d = await api("board", { board: key, date: state.date });
  if (seq !== renderSeq) return;
  if (!d.rows?.length) return void (main.innerHTML = `<div class="st-empty">Chưa có dữ liệu.${STATIC ? "" : ` Bấm "Cập nhật Steam" để lấy (khoảng 30 giây).`}</div>`);
  const counts = new Map();
  // Đếm trên đúng tập tag mà bộ lọc dùng, để số trong ngoặc khớp số dòng sau khi lọc
  for (const r of d.rows) for (const t of r.tags) counts.set(t.name, (counts.get(t.name) ?? 0) + 1);
  const tags = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 40);
  $("#st-tag").innerHTML = `<option value="">Mọi tag</option>` + tags.map(([n, c]) => `<option value="${esc(n)}">${esc(n)} (${c})</option>`).join("");
  // Tag đang chọn không có trong bảng này thì bỏ lọc, để ô chọn và kết quả khớp nhau
  if (!tags.some(([n]) => n === state.tag)) state.tag = "";
  $("#st-tag").value = state.tag;
  const needle = lc(state.q).trim();
  const rows = sortRows(d.rows.filter((r) => (!state.tag || r.tags.some((t) => t.name === state.tag)) && (!state.onlyFresh || r.isFresh)
    && (!needle || lc([r.name, ...r.developers, ...r.tags.map((t) => t.name)].join(" ")).includes(needle))));
  const tab = TABS.find((t) => t.key === state.view);
  main.innerHTML = `
    <p class="hint">${esc(tab?.hint ?? "")} Ngày ${dmy(d.date)}${d.prevDate ? `, so với ${dmy(d.prevDate)}` : " (chưa có ngày trước để so sánh)"} · ${rows.length}/${d.rows.length} game.${sortNote()}</p>
    ${rows.length ? `<div class="panel flush st-table-wrap"><table class="st-table">
      <thead><tr><th class="num">#</th><th>Đổi</th><th>Game</th><th>Tag</th><th>Đánh giá</th><th>Phát hành</th><th>Giá</th><th></th></tr></thead>
      <tbody>${rows.map((r) => `<tr data-st-app="${r.appid}">
        <td class="num st-rank">${r.rank}</td><td>${deltaHtml(r)}</td><td>${gameCell(r)}</td><td>${tagsHtml(r)}</td>
        <td>${reviewHtml(r)}</td><td class="st-nowrap">${releaseHtml(r)}</td><td class="st-nowrap">${priceHtml(r)}</td>
        <td class="st-small">${extraHtml(key, r)}${r.trailers.length ? ` <button class="btn st-playbtn" data-st-play="${r.appid}:0" title="Xem trailer">▶ Trailer</button>` : ""}</td>
      </tr>`).join("")}</tbody></table></div>` : `<div class="st-empty">Không có game nào khớp bộ lọc.</div>`}`;
}

// ---------- game tiềm năng (lib/steam/potential.mjs) ----------
async function renderPotential(main, seq) {
  const d = await api("potential");
  if (seq !== renderSeq) return;
  const upcoming = state.ptMode === "upcoming";
  const all = (upcoming ? d.upcoming : d.items) ?? [];
  if (!all.length) return void (main.innerHTML = `<div class="st-empty">Chưa có dữ liệu.</div>`);
  const needle = lc(state.q).trim();
  // Puzzle ở đây: tag Puzzle nằm trong 6 tag đầu (lib/steam/potential.mjs), chặt hơn tag Puzzle ở các bảng
  const list = all.filter((g) => (!state.ptPuzzle || g.isPuzzle)
    && (!needle || lc([g.name, ...g.developers, ...g.tags.map((t) => t.name)].join(" ")).includes(needle)));
  const rows = state.sort ? sortRows(list) : list;
  const r = d.rules ?? {}, w = r.weights ?? {}, p = (x) => `${Math.round((x ?? 0) * 100)}%`;
  const pzFactor = String(r.puzzleOnlyFactor ?? 0.7).replace(".", ",");
  const why = (g) => (upcoming ? [
    `<span class="st-badge soon">#${g.best.rank} ${esc(g.best.name)}</span>`,
    g.climb > 0 ? `<span class="st-badge up">▲ ${g.climb} so với hôm trước</span>` : "",
    g.puzzleOnly ? `<span class="st-badge" title="Danh sách Puzzle hẹp hơn bảng chung nên hạng dễ cao: điểm nhân ${pzFactor}">Chỉ có ở danh sách Puzzle</span>`
      : g.puzzleRank ? `<span class="st-badge">Puzzle sắp ra #${g.puzzleRank}</span>` : "",
  ] : [
    g.newToTop ? `<span class="st-badge new">Mới vào top bán chạy tuần · #${g.topRank}</span>` : g.onTop ? `<span class="st-badge">Bán chạy tuần #${g.topRank}</span>` : "",
    g.weekClimb > 0 ? `<span class="st-badge up">▲ ${g.weekClimb} bậc so với tuần trước</span>` : "",
    `<span class="st-badge">${num(g.perDay)} đánh giá/ngày</span>`,
    g.breadthN >= 2 ? `<span class="st-badge">Có mặt ${g.breadthN} bảng</span>` : "",
    g.peak ? `<span class="st-badge">${num(g.peak)} người chơi đỉnh</span>` : "",
  ]).join("");
  main.innerHTML = `
    <p class="hint">${upcoming
      ? `Game sắp ra mắt trên bảng "Sắp ra mắt được chú ý" (Steam xếp theo độ phổ biến, gần với wishlist), điểm theo hạng ở bảng đó và mức tăng so với ngày trước.
        Game chỉ có ở danh sách "Puzzle sắp ra mắt" (hẹp hơn nên hạng dễ cao) chấm theo hạng ở danh sách đó rồi nhân ${pzFactor}.`
      : `Game ra trong ${r.releaseDays ?? 90} ngày đang có trên các bảng (bán chạy, mới & thịnh hành, nhiều người chơi, puzzle). Điểm 0–100 = ${p(w.velocity)} tốc độ đánh giá mỗi ngày (gần với tốc độ bán) + ${p(w.quality)} % đánh giá tích cực (từ ${r.minReviews ?? 20} đánh giá) + ${p(w.breadth)} số bảng chung có mặt (bán chạy, mới & thịnh hành, nhiều người chơi; bảng Puzzle không tính vì là tập con) + ${p(w.climb)} mới vào / tăng hạng bán chạy tuần + ${p(w.fresh)} độ mới.`}
      Ngày ${dmy(d.date)} · ${rows.length}/${all.length} game.${sortNote()}</p>
    ${rows.length ? `<div class="panel flush st-table-wrap"><table class="st-table">
      <thead><tr><th class="num">#</th><th>Game · vì sao tiềm năng</th><th>Điểm</th><th>Tag</th><th>Đánh giá</th><th>Phát hành</th><th>Giá</th><th></th></tr></thead>
      <tbody>${rows.map((g, i) => `<tr data-st-app="${g.appid}">
        <td class="num st-rank">${i + 1}</td>
        <td>${gameCell(g)}<div class="st-why">${why(g)}</div></td>
        <td class="st-nowrap"><span class="st-ptbar"><i style="width:${g.potential}%"></i></span> <b>${g.potential}</b></td>
        <td>${tagsHtml(g)}</td><td>${reviewHtml(g)}</td><td class="st-nowrap">${releaseHtml(g)}</td><td class="st-nowrap">${priceHtml(g)}</td>
        <td>${g.trailers?.length ? `<button class="btn st-playbtn" data-st-play="${g.appid}:0" title="Xem trailer">▶ Trailer</button>` : ""}</td>
      </tr>`).join("")}</tbody></table></div>` : `<div class="st-empty">Không có game nào khớp bộ lọc.</div>`}`;
}

// ---------- video gameplay (trailer) ----------
let videoApps = new Map();
async function renderVideos(main, seq) {
  const d = await api("videos");
  if (seq !== renderSeq) return;
  videoApps = new Map((d.items ?? []).map((g) => [g.appid, g]));
  const boards = [...new Set((d.items ?? []).flatMap((g) => g.boards))];
  $("#st-vboard").innerHTML = `<option value="">Mọi bảng</option>` + (META?.boards ?? []).filter((b) => boards.includes(b.key))
    .map((b) => `<option value="${esc(b.key)}">${esc(b.name)}</option>`).join("");
  $("#st-vboard").value = boards.includes(state.vBoard) ? state.vBoard : "";
  const needle = lc(state.q).trim();
  const items = sortRows((d.items ?? []).filter((g) => (!state.vPuzzle || g.isPuzzle) && (!state.vBoard || g.boards.includes(state.vBoard))
    && (!needle || lc([g.name, ...g.developers, ...g.tags.map((t) => t.name)].join(" ")).includes(needle))));
  const shown = items.slice(0, 200);
  main.innerHTML = `
    <p class="hint">Trailer chính thức trên Steam của game đang có trên các bảng (game puzzle trước). Rê chuột lên thẻ để xem đoạn ngắn,
      bấm để xem cả trailer ngay trên trang. ${items.length} game${items.length > shown.length ? `, hiện ${shown.length} đầu` : ""}.${sortNote()}</p>
    ${shown.length ? `<div class="st-vgrid">${shown.map((g) => {
      const t = g.trailers[0];
      return `<div class="st-vcard" data-st-play="${g.appid}:0" ${t.micro ? `data-micro="${esc(t.micro)}"` : ""} title="${esc(t.name)}">
        <div class="st-vmedia"><img loading="lazy" src="${esc(t.thumb || g.header || "")}" alt="" onerror="this.style.visibility='hidden'"><span class="st-vplay">▶</span>
          ${g.trailers.length > 1 ? `<span class="st-vcount">${g.trailers.length} trailer</span>` : ""}</div>
        <div class="st-vcap"><b>${esc(g.name)}</b>
          <div>${tagsHtml(g, 3)}</div>
          <span class="st-small">${g.comingSoon ? "Sắp ra" : g.released ? `Ra ${dmy(g.released)}` : ""}${g.reviews ? ` · ${g.reviewPct}% / ${num(g.reviews)} đánh giá` : ""}</span>
          <button type="button" class="st-linkbtn st-small" data-st-app="${g.appid}">Chi tiết game</button></div>
      </div>`;
    }).join("")}</div>` : `<div class="st-empty">Không có video nào khớp bộ lọc.</div>`}`;
}

// Phát trailer: HLS (hls.js, hoặc trình duyệt tự hỗ trợ như Safari); lỗi thì phát đoạn ngắn MP4
let hlsLoading = null;
const loadHls = () => (hlsLoading ??= new Promise((ok, fail) => {
  const s = document.createElement("script");
  s.src = "https://cdnjs.cloudflare.com/ajax/libs/hls.js/1.5.7/hls.min.js";
  s.onload = () => ok(window.Hls);
  s.onerror = () => fail(new Error("không tải được hls.js"));
  document.head.append(s);
}));
// Trình phát hls.js đang dùng: huỷ khi đổi trailer hoặc đóng cửa sổ, để không còn tải video ngầm
let curHls = null;
const stopHls = () => { curHls?.destroy(); curHls = null; };
async function openPlayer(appid, i = 0) {
  let g = videoApps.get(appid);
  if (!g) {
    const d = await api("game", { appid });
    g = d.app;
  }
  if (!g?.trailers?.length) return;
  const t = g.trailers[i] ?? g.trailers[0];
  const dlg = $("#st-player");
  stopHls();
  dlg.innerHTML = `
    <div class="st-dhead"><div><b>${esc(g.name)}</b><div class="st-small">${esc(t.name)}</div></div><button class="btn" data-st-close>Đóng</button></div>
    <video class="st-video" controls autoplay playsinline poster="${esc(t.poster || t.thumb || "")}"></video>
    ${g.trailers.length > 1 ? `<div class="st-tlist">${g.trailers.map((x, k) => `<button class="btn${k === i ? " primary" : ""}" data-st-play="${appid}:${k}">${esc(x.name)}</button>`).join("")}</div>` : ""}`;
  if (!dlg.open) dlg.showModal();
  const video = $(".st-video", dlg);
  const fallback = () => { if (t.micro) { video.src = t.micro; video.play().catch(() => {}); } };
  if (!t.hls) return fallback();
  if (video.canPlayType("application/vnd.apple.mpegurl")) {
    video.addEventListener("error", fallback, { once: true });
    video.src = t.hls;
    return;
  }
  try {
    const Hls = await loadHls();
    // Trong lúc chờ tải hls.js, người xem có thể đã đóng cửa sổ hoặc chọn trailer khác
    if (!video.isConnected) return;
    if (!Hls?.isSupported()) return fallback();
    const hls = new Hls();
    curHls = hls;
    hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) { if (curHls === hls) curHls = null; hls.destroy(); fallback(); } });
    hls.loadSource(t.hls);
    hls.attachMedia(video);
  } catch { if (video.isConnected) fallback(); }
}

// ---------- tìm game ----------
async function renderSearch(main, seq) {
  if (!state.q.trim()) return void (main.innerHTML = `<div class="st-empty">Gõ tên game hoặc nhà phát triển vào ô Lọc.</div>`);
  const r = await api("search", { q: state.q });
  if (seq !== renderSeq) return;
  main.innerHTML = r.results?.length ? `<div class="st-sgrid">${r.results.map((g) => `<div class="st-item" data-st-app="${g.appid}">
    ${g.header ? `<img class="st-cap" loading="lazy" src="${esc(g.header)}" alt="">` : ""}<div><b>${esc(g.name)}</b>
    <div class="st-small">${esc(g.developers.join(", "))} · thấy lần cuối ${dmy(g.lastSeen)}</div></div></div>`).join("")}</div>` : `<div class="st-empty">Không tìm thấy.</div>`;
}

// ---------- chi tiết game ----------
function spark(points) {
  const W = 200, H = 40, P = 5, ranks = points.map((p) => p.rank);
  const lo = Math.min(...ranks), hi = Math.max(...ranks);
  const x = (i) => (points.length === 1 ? W / 2 : P + (i * (W - 2 * P)) / (points.length - 1));
  const y = (r) => (hi === lo ? H / 2 : P + ((r - lo) * (H - 2 * P)) / (hi - lo));
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polyline points="${points.map((p, i) => `${x(i).toFixed(1)},${y(p.rank).toFixed(1)}`).join(" ")}"
    fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
async function openDetail(appid) {
  const dlg = $("#st-detail");
  dlg.innerHTML = `<div class="st-empty">Đang tải…</div>`;
  if (!dlg.open) dlg.showModal();
  const d = await api("game", { appid });
  if (d.notFound || !d.app) return void (dlg.innerHTML = `<div class="st-empty">Không tìm thấy game.</div><div class="st-dhead"><span></span><button class="btn" data-st-close>Đóng</button></div>`);
  const g = d.app;
  // Gom theo bảng (không dùng Object.groupBy: Safari trước 17.4 không có)
  const groups = new Map();
  for (const h of d.history ?? []) groups.set(h.board, [...(groups.get(h.board) ?? []), h]);
  const byBoard = [...groups.values()];
  const q = encodeURIComponent(g.name);
  const plat = [g.platforms?.windows && "Windows", g.platforms?.mac && "Mac", g.platforms?.linux && "Linux"].filter(Boolean).join(", ");
  dlg.innerHTML = `
    <div class="st-dhead">${g.header ? `<img class="st-dheader" src="${esc(g.header)}" alt="">` : ""}
      <div><h2>${esc(g.name)}</h2><div class="st-small">${esc(g.developers.join(", "))}${g.publishers.length ? ` · phát hành: ${esc(g.publishers.join(", "))}` : ""}</div>
        <div style="margin-top:4px">${tagsHtml(g, 10)}</div></div>
      <button class="btn" data-st-close>Đóng</button></div>
    <div class="st-dbody">
      <div class="st-kv">
        <div>Đánh giá<b>${g.reviews ? `${g.reviewPct}% · ${num(g.reviews)}` : "–"}</b><span class="st-small">${esc(g.reviewLabel ?? "")}</span></div>
        <div>Phát hành<b>${g.comingSoon ? esc(g.releaseMsg || "Sắp ra") : dmy(g.released) || "–"}</b></div>
        <div>Giá<b>${priceHtml(g) || "–"}</b></div>
        <div>Nền tảng<b>${esc(plat || "–")}</b></div>
        <div>Thấy lần đầu<b>${dmy(g.firstSeen) || "–"}</b></div>
      </div>
      ${g.desc ? `<p>${esc(g.desc)}</p>` : ""}
      ${g.trailers.length ? `<div><h3>Trailer</h3><div class="st-tlist">${g.trailers.map((t, k) => `<button class="st-tthumb" data-st-play="${g.appid}:${k}" title="${esc(t.name)}">
        <img loading="lazy" src="${esc(t.thumb || "")}" alt=""><span>▶ ${esc(t.name)}</span></button>`).join("")}</div></div>` : ""}
      ${g.screenshots?.length ? `<div><h3>Ảnh</h3><div class="st-shots">${g.screenshots.map((s) => `<a href="${esc(s)}" target="_blank" rel="noopener"><img loading="lazy" src="${esc(s)}" alt=""></a>`).join("")}</div></div>` : ""}
      <div><h3>Thứ hạng gần đây</h3><div class="st-hist">${byBoard.map((pts) => {
        const last = pts.at(-1), dlt = pts[0].rank - last.rank;
        return `<div class="st-hcard"><div class="st-small">${esc(last.name)}</div><b>#${last.rank}</b>
          <span class="st-small">${pts.length > 1 ? `${pts.length} ngày · ${dlt > 0 ? "▲" + dlt : dlt < 0 ? "▼" + -dlt : "đứng yên"}` : dmy(last.date)}</span>${spark(pts)}</div>`;
      }).join("") || `<span class="st-small">Không có trên bảng nào gần đây.</span>`}</div></div>
      <div><h3>Tra cứu thêm</h3><div class="st-links">${(META?.links ?? []).map((l) => `<a href="${esc(l.url.replace("{id}", g.appid).replace("{q}", q))}" target="_blank" rel="noopener noreferrer">${esc(l.name)}<small>${esc(l.desc)}</small></a>`).join("")}</div></div>
    </div>`;
  dlg.scrollTop = 0;
}

// ---------- điều khiển ----------
function render() {
  const seq = ++renderSeq;
  const view = $("#view-steam");
  view.dataset.stView = state.view;
  view.querySelectorAll("[data-st-tab]").forEach((a) => a.classList.toggle("active", a.dataset.stTab === state.view));
  const main = $("#st-main");
  const tab = TABS.find((t) => t.key === state.view);
  const run = state.view === "videos" ? renderVideos(main, seq) : state.view === "search" ? renderSearch(main, seq)
    : state.view === "potential" ? renderPotential(main, seq)
    : renderBoard(main, seq, tab.board ?? state.puzzleList);
  run.catch((e) => { main.innerHTML = `<div class="st-empty">Lỗi: ${esc(e.message)}</div>`; });
}

async function loadMeta() {
  cache.clear();
  META = (await api("meta")) ?? { boards: [], dates: [] };
  $("#st-date").innerHTML = `<option value="">Mới nhất</option>` + (META.dates ?? []).map((d) => `<option value="${d}">${dmy(d)}</option>`).join("");
  $("#st-date").value = state.date;
  setStatus({ lastRun: META.lastRun });
}

// Tên bước của lib/steam/daily.mjs
const STEP_NAMES = { tags: "tên tag", boards: "danh sách bảng", details: "chi tiết game", save: "lưu bảng", export: "xuất bản tĩnh" };
function setStatus(s) {
  const el = $("#st-status"), btn = $("#st-refresh");
  if (btn) btn.disabled = !!s.running;
  if (s.running) el.textContent = s.elsewhere ? "Đang cập nhật Steam ở tiến trình khác…"
    : `Đang cập nhật Steam: ${STEP_NAMES[s.step] ?? s.step ?? ""} ${s.detail ?? ""}`;
  else if (s.lastRun) el.textContent = `Dữ liệu Steam cập nhật ${new Date(s.lastRun.finished_at).toLocaleString("vi-VN")}${s.lastRun.failed ? ` · ${s.lastRun.failed} lỗi` : ""}`;
  else el.textContent = "Chưa có dữ liệu Steam";
}
async function poll() {
  const s = await api("status");
  setStatus(s ?? {});
  if (s?.running) setTimeout(poll, 3000);
  else { await loadMeta(); render(); }
}

// Gọi từ route() của app.js với tab phụ trong đường dẫn #/steam/<tab>
export async function showSteam(sub) {
  const view = TABS.some((t) => t.key === sub) ? sub : "topsellers";
  // Ô "Lọc" dùng chung cho mọi tab phụ: đổi tab thì xoá chữ cũ, kẻo chữ tìm ở tab Tìm game làm bảng khác trống trơn
  if (view !== state.view) {
    state.q = "";
    if ($("#st-q")) $("#st-q").value = "";
  }
  state.view = view;
  if (!ready) {
    buildShell();
    ready = loadMeta().then(() => { if (!STATIC) api("status").then((s) => s?.running && poll()); });
  }
  await ready;
  for (const id of ["#st-detail", "#st-player"]) if ($(id)?.open) $(id).close();
  render();
}
