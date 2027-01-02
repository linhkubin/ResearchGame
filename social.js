// Hai tab "Instagram" (#/instagram/<tab>) và "X" (#/x/<tab>): game mobile được nhắc trên hai mạng. Dữ liệu: lib/social, API
// /api/social/…?net=ig|x; bản công khai (window.STATIC_SITE) đọc social/data/<net>/*.json. Mỗi mạng một trạng thái riêng (NETS).
import { ytLink } from "./links.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const STATIC = !!window.STATIC_SITE;
const compact = new Intl.NumberFormat("vi", { notation: "compact", maximumFractionDigits: 1 });
const num = (n) => (n == null ? "–" : compact.format(n));
const full = (n) => Number(n ?? 0).toLocaleString("vi-VN");
const lc = (s) => String(s ?? "").toLowerCase();
const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
const nowS = () => Date.now() / 1000;
const ago = (ts) => {
  const h = (nowS() - ts) / 3600;
  return !ts ? "" : h < 1 ? "vừa đăng" : h < 24 ? `${Math.floor(h)} giờ trước` : h < 24 * 60 ? `${Math.floor(h / 24)} ngày trước` : dmy(new Date(ts * 1000).toLocaleDateString("sv-SE"));
};
const ls = (k, v) => (v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v));

const TABS = [["games", "Game được nhắc"], ["new", "Bài mới"], ["top", "Nhiều tương tác nhất"], ["unknown", "Chưa rõ game"], ["kinds", "Kiểu chơi"], ["search", "Tìm kiếm"]];
const CATS = [["game", "Game mobile + chưa rõ", (c) => c === "mobile" || c === "unknown"], ["mobile", "Chỉ game mobile", (c) => c === "mobile"], ["all", "Tất cả", () => true]];
const PERIODS = [7, 14, 30, 90, 180];
// Số đo chính: X có lượt xem; trang tìm kiếm Instagram chỉ cho lượt thích (1 lượt thích ~ 20 lượt xem khi bài thiếu số kia)
// Trên 40 bình luận / 100 thích hầu như luôn là bài bảo người xem bình luận để nhận link tải, không phải bàn luận thật: xếp cuối
const talk = (p) => { const r = (p.likes ?? 0) >= 1000 ? (p.comments ?? 0) / p.likes : null; return r > 0.4 ? 0 : r; };
const over = (p) => (p.followers ? (p.views ?? 0) / (p.followers + 1000) : null); // +1000: tài khoản vài người theo dõi không nhảy lên đầu
// Cách sắp xếp: [tên nút, lấy số từ bài / game / kiểu chơi, chú thích]. Bấm nút đang chọn thì đảo chiều; dòng không có số luôn xếp cuối.
// Instagram không cho lượt xem ở trang tìm kiếm (0 bài có) nên nút đó mờ đi; số chia sẻ cũng gần như không có nên bỏ.
const NO_VIEWS = "Instagram không cho biết lượt xem ở trang tìm kiếm";
const makeSorts = (net, unit) => ({
  created: ["Ngày đăng", (p) => p.created],
  likes: ["Lượt thích", (p) => p.likes],
  views: ["Lượt xem", net === "ig" ? null : (p) => p.views, net === "ig" ? NO_VIEWS : ""],
  comments: ["Bình luận", (p) => p.comments],
  ...(net === "x" ? { shares: ["Chia sẻ", (p) => p.shares] } : {}),
  perDay: ["Tăng / ngày", (p) => p.perDay, `${unit} tăng mỗi ngày. Bài quá ${net === "x" ? 7 : 14} ngày phải được thấy ở hai ngày khác nhau mới đo được, chưa có số thì xếp cuối`],
  ...(net === "x" ? { followers: ["Người theo dõi", (p) => p.followers, "Số người theo dõi tác giả"], odd: ["Vượt cỡ tài khoản", over, "Lượt xem ÷ người theo dõi: bài của tài khoản nhỏ mà rất nhiều người xem"] }
    : { odd: ["Bàn luận nhiều", talk, "Bình luận ÷ lượt thích, chỉ tính bài từ 1.000 lượt thích"] }),
});
const sum = (f) => (r) => (r.posts.some((p) => p[f] != null) ? r.posts.reduce((a, p) => a + (p[f] ?? 0), 0) : null);
const makeGroupSorts = (net, kinds) => ({
  authors: ["Số người đăng", (r) => r.authors],
  posts: ["Số bài", (r) => r.posts.length],
  created: ["Bài mới nhất", (r) => (r.posts.length ? Math.max(...r.posts.map((p) => p.created ?? 0)) : null)],
  likes: ["Lượt thích", sum("likes")],
  views: ["Lượt xem", net === "ig" ? null : sum("views"), net === "ig" ? NO_VIEWS : ""],
  comments: ["Bình luận", sum("comments")],
  perDay: ["Tăng / ngày", sum("perDay")],
  ...(kinds ? { growth: ["Tăng so với trước", (r) => r.posts.length - r.prev.length, "Số bài so với khoảng thời gian liền trước"] } : { released: ["Ngày phát hành", (r) => (r.g.released ? Date.parse(r.g.released) : null)] }),
});
// dir: -1 lớn / mới trước, 1 nhỏ / cũ trước. Bằng nhau thì bài nhiều tương tác hơn trước
const sorter = (get, dir, tie) => (a, b) => { const x = get(a), y = get(b); return (x == null) - (y == null) || (x == null ? 0 : (x - y) * dir) || tie(b) - tie(a); };
const PAGE = 60;
const NETS = {
  ig: {
    net: "ig", view: "instagram", name: "Instagram", period: 30, unit: "Lượt thích", main: "likes", heat: (p) => p.likes ?? (p.views ?? 0) / 20,
    postUrl: (p) => `https://www.instagram.com/p/${p.id}/`, userUrl: (a) => `https://www.instagram.com/${encodeURIComponent(a)}/`,
    embed: (p) => `https://www.instagram.com/p/${p.id}/embed/captioned/`, searchUrl: (q) => `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(q)}`,
  },
  x: {
    net: "x", view: "x", name: "X", period: 14, unit: "Lượt xem", main: "views", heat: (p) => p.views ?? (p.likes ?? 0) * 20,
    postUrl: (p) => `https://x.com/${encodeURIComponent(p.author)}/status/${p.id}`, userUrl: (a) => `https://x.com/${encodeURIComponent(a)}`,
    embed: (p) => `https://platform.twitter.com/embed/Tweet.html?id=${p.id}&lang=vi`, searchUrl: (q) => `https://x.com/search?q=${encodeURIComponent(q)}&f=top`,
  },
};
const fetchJson = (path, body) => fetch(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined).then((r) => (r.ok ? r.json() : null));

function create(N) {
  const heat = N.heat, unit = N.unit.toLowerCase(), POST_SORTS = makeSorts(N.net, N.unit), GAME_SORTS = makeGroupSorts(N.net), KIND_SORTS = makeGroupSorts(N.net, true);
  const sortsOf = (tab) => (tab === "games" ? GAME_SORTS : tab === "kinds" ? KIND_SORTS : POST_SORTS);
  const total = (posts) => posts.reduce((a, p) => a + (N.net === "ig" ? p.likes ?? 0 : p.views ?? 0), 0);
  const root = document.getElementById(`view-${N.view}`), $ = (s) => root.querySelector(s), key = (k) => `so-${N.net}-${k}`;
  const saved = (k) => { try { return JSON.parse(ls(key(k))) ?? {}; } catch { return {}; } };
  const st = {
    tab: "games", cat: ls(key("cat")) || "game", lang: ls(key("lang")) || "en", period: Number(ls(key("period"))) || N.period, puzzle: ls(key("puzzle")) === "1",
    sort: { games: "authors", new: "created", top: N.main, unknown: N.main, kinds: "authors", search: N.main, ...saved("sort") }, dir: saved("dir"), old: false, q: "", game: null, shown: PAGE, query: "",
  };
  let WAVES = null, pick = 0;
  let META = null, DATA = null, status = {}, timer = null, notice = null, wasBusy = false, loading = null;
  const byId = new Map();
  const api = (name) => (STATIC ? fetchJson(`social/data/${N.net}/${name}.json`) : fetchJson(`/api/social/${name}?net=${N.net}`)).catch(() => null);
  const gameOf = (k) => DATA?.games?.[k];

  function shell() {
    const opts = (o, cur) => o.map(([v, n]) => `<option value="${v}"${String(v) === String(cur) ? " selected" : ""}>${n}</option>`).join("");
    root.classList.add("social");
    root.innerHTML = `
      <div class="so-head"><span class="so-small">Game mobile được nhắc trên ${N.name}: tìm theo từ khoá game, theo kiểu chơi puzzle và theo tên các game đang lên của Chart Tracker.</span>
        <span class="so-status"><span data-so="status"></span>${STATIC ? "" : `<button class="btn" data-so-act="login">Mở Chrome để đăng nhập</button><button class="btn" data-so-act="refresh">Lấy bài mới</button>`}</span></div>
      <div data-so="notice"></div>
      <nav class="subtabs" aria-label="Tab phụ của ${N.name}">${TABS.map(([k, n]) => `<a class="subtab" href="#/${N.view}/${k}" data-so-tab="${k}">${n}</a>`).join("")}</nav>
      <div class="so-controls">
        <label data-for="games new top unknown kinds">Đăng trong <select data-so-f="period">${opts(PERIODS.map((d) => [d, `${d} ngày`]), st.period)}</select></label>
        <label data-for="new top games">Loại <select data-so-f="cat">${opts(CATS, st.cat)}</select></label>
        <label data-for="games new top unknown kinds">Ngôn ngữ <select data-so-f="lang">${opts([["en", "Tiếng Anh + chưa rõ"], ["all", "Tất cả"]], st.lang)}</select></label>
        <label class="grow" data-for="new top unknown games">Lọc <input type="search" data-so-f="q" placeholder="Tên game, chữ trong bài, tác giả…"></label>
        <label class="check" data-for="new top games"><span><input type="checkbox" data-so-f="puzzle"${st.puzzle ? " checked" : ""}> Chỉ puzzle</span></label>
        <label class="check" data-for="games"><span><input type="checkbox" data-so-f="old"> Hiện cả game ra hơn 1 năm</span></label>
      </div>
      <div class="so-sort" data-so="sort" role="group" aria-label="Sắp xếp"></div>
      <div data-so="main"></div><dialog class="so-dialog"></dialog>`;
    let t;
    root.addEventListener("input", (e) => {
      const f = e.target.dataset?.soF;
      if (!f) return;
      const v = e.target.type === "checkbox" ? e.target.checked : f === "period" ? Number(e.target.value) : e.target.value;
      st[f] = v;
      if (["period", "cat", "lang"].includes(f)) ls(key(f), v);
      if (f === "puzzle") ls(key(f), v ? "1" : "0");
      st.shown = PAGE;
      clearTimeout(t);
      t = setTimeout(render, f === "q" ? 250 : 0);
    });
    root.addEventListener("input", (e) => { if (e.target.matches?.("[data-so-find]")) { clearTimeout(t); t = setTimeout(() => findGames(e.target), 250); } });
    root.addEventListener("submit", (e) => { e.preventDefault(); if (e.target.matches(".so-pick")) return e.target.querySelector(".so-found button")?.focus(); runSearch(new FormData(e.target).get("q")); });
    root.addEventListener("click", onClick);
    $("dialog").addEventListener("close", () => { $("dialog").innerHTML = ""; });
  }

  function onClick(e) {
    const dlg = $("dialog"), hit = (sel) => e.target.closest(sel);
    if (dlg.open && (e.target === dlg || hit("[data-so-close]"))) return dlg.close();
    const act = hit("[data-so-act]")?.dataset.soAct;
    if (act === "refresh") return start("refresh");
    if (act === "login") return openBrowser();
    if (act === "more") { st.shown += PAGE; return render(); }
    if (act === "clear") { st.game = null; return render(); }
    if (act === "widen") { st.period = 180; $('[data-so-f="period"]').value = "180"; return render(); }
    if (act === "notgame") { e.stopPropagation(); return label(hit("[data-so-id]")?.dataset.soId ?? dlg.dataset.id, { none: true }); }
    const set = hit("[data-so-set]");
    if (set) return label(dlg.dataset.id, JSON.parse(set.dataset.soSet));
    const by = hit("[data-so-by]")?.dataset.soBy;
    if (by) {
      if (sortKey() === by) st.dir[st.tab] = -dirOf(); else { st.sort[st.tab] = by; delete st.dir[st.tab]; }
      ls(key("sort"), JSON.stringify(st.sort)); ls(key("dir"), JSON.stringify(st.dir));
      st.shown = PAGE;
      return render();
    }
    const again = hit("[data-so-q]");
    if (again) { st.query = again.dataset.soQ; return render(); }
    const g = hit("[data-so-game]");
    if (g) {
      e.preventDefault();
      if (dlg.open) dlg.close();
      st.game = g.dataset.soGame;
      st.shown = PAGE;
      if (["new", "top"].includes(st.tab)) return render();
      // Tab phụ khác: mở bài của game này
      location.hash = `#/${N.view}/top`;
      return;
    }
    const card = hit("[data-so-id]");
    if (card && !hit("a[href]")) openPost(card.dataset.soId);
  }

  // ---------- trạng thái ----------
  const REASONS = { browser: "Chrome đang mở để đăng nhập: đóng cửa sổ đó trước đã.", running: "Đang có một lần lấy dữ liệu Instagram / X chạy, chờ xong rồi thử lại.", nochrome: "Không thấy Chrome trên máy (đường dẫn ở lib/social/config.mjs).", empty: "Hãy nhập từ khoá." };
  const say = (text) => { notice = text; notices(); };
  async function start(what, extra = {}) {
    const r = await fetchJson(`/api/social/${what}`, { net: N.net, ...extra }).catch(() => null);
    say(r?.started ? null : REASONS[r?.reason] ?? "Không gọi được server.");
    poll();
  }
  async function openBrowser() {
    const r = await fetchJson("/api/social/open-browser", { net: N.net }).catch(() => null);
    say(r?.opened ? null : REASONS[r?.reason] ?? `Không mở được Chrome${r?.reason ? `: ${esc(r.reason)}` : ""}.`);
    poll();
  }
  function notices() {
    const out = [], login = status.logins?.[N.net] ?? META?.login, last = META?.lastRun?.summary?.[N.net];
    if (notice) out.push(["warn", notice]);
    if (status.verify) out.push(["warn", `${esc(status.verify.net)} đang đòi xác minh: hãy tự làm trong cửa sổ Chrome giữa màn hình, còn ${Math.max(0, Math.round((status.verify.until - Date.now()) / 1000))} giây.`]);
    if (status.browser) out.push(["info", "Chrome đang mở để bạn đăng nhập. Đăng nhập bằng <b>tài khoản phụ</b>, xong thì đóng cửa sổ đó rồi bấm <b>Lấy bài mới</b>."]);
    else if (login && !login.ok || !login) {
      out.push(["info", STATIC ? `Chưa đăng nhập ${N.name} trong công cụ nên ${N.net === "x" ? "chưa có bài" : "chỉ có một số reel cũ từ trang công khai"}.`
        : N.net === "x" ? "X không cho xem gì khi chưa đăng nhập. Bấm <b>Mở Chrome để đăng nhập</b>, tự đăng nhập bằng <b>tài khoản phụ</b> (đọc bằng công cụ có nguy cơ bị khoá tài khoản), đóng cửa sổ rồi bấm <b>Lấy bài mới</b>."
          : "Chưa đăng nhập, Instagram chỉ cho xem vài trang reel cũ. Muốn có bài mới: bấm <b>Mở Chrome để đăng nhập</b>, tự đăng nhập bằng <b>tài khoản phụ</b> (đọc bằng công cụ có nguy cơ bị khoá tài khoản), đóng cửa sổ rồi bấm <b>Lấy bài mới</b>."]);
    }
    if (status.cool?.[N.net]) out.push(["warn", `${N.name} vừa có cảnh báo với tài khoản, quy trình hằng ngày tạm nghỉ mạng này tới ${new Date(status.cool[N.net].until).toLocaleDateString("vi-VN")} cho an toàn. Bạn nên tự vào xem tài khoản trước khi bấm lấy tiếp.`]);
    else if (status.left?.[N.net] === 0) out.push(["info", `Hôm nay đã đọc đủ số trang cho phép của ${N.name} (giữ ít để tài khoản an toàn), mai đọc tiếp.`]);
    if (!status.running && last?.stop === "limited") out.push(["warn", `${N.name} giới hạn số lần đọc nên lần gần nhất dừng sớm (${last.pages}/${last.planned} trang).`]);
    if (!status.running && last?.stop === "verify") out.push(["warn", `${N.name} đòi xác minh mà không ai làm nên lần gần nhất dừng sớm. Bấm <b>Mở Chrome để đăng nhập</b> để xem tài khoản.`]);
    $('[data-so="notice"]').innerHTML = out.map(([k, t]) => `<div class="so-notice ${k}">${t}</div>`).join("");
  }
  function setStatus() {
    const lr = META?.lastRun, c = META?.counts;
    $('[data-so="status"]').textContent = status.running ? `Đang lấy dữ liệu: ${status.detail || "mở Chrome"}…`
      : lr ? `Cập nhật ${new Date(lr.finished_at).toLocaleString("vi-VN")} · ${full(c?.total)} bài, ${full(c?.recent)} bài trong ${META.recentDays} ngày${lr.errors?.length ? ` · ${lr.errors.length} lỗi` : ""}` : "Chưa lấy dữ liệu lần nào";
    $('[data-so="status"]').title = (lr?.errors ?? []).map((x) => `${x.what}: ${x.error}`).join("\n");
    for (const b of root.querySelectorAll(".so-status button")) b.disabled = !!status.running || !!status.browser;
    notices();
  }
  async function poll() {
    if (STATIC) return;
    clearTimeout(timer);
    status = (await fetchJson("/api/social/status").catch(() => null)) ?? status;
    const busy = !!(status.running || status.browser);
    if (wasBusy && !busy) { await load(); render(); }
    wasBusy = busy;
    setStatus();
    clearTimeout(timer);
    if (!root.hidden) timer = setTimeout(poll, status.verify ? 1000 : busy ? 2500 : 30000);
  }
  async function load() {
    [META, DATA] = await Promise.all([api("meta"), api("posts")]);
    byId.clear();
    for (const p of DATA?.items ?? []) byId.set(p.id, p);
  }

  // ---------- sắp xếp ----------
  const sortKey = () => (sortsOf(st.tab)[st.sort[st.tab]]?.[1] ? st.sort[st.tab] : ["games", "kinds"].includes(st.tab) ? "authors" : N.main);
  const dirOf = () => st.dir[st.tab] ?? -1;
  const sorted = (list, tie = heat) => list.sort(sorter(sortsOf(st.tab)[sortKey()][1], dirOf(), tie));
  function sortBar() {
    const cur = sortKey(), d = dirOf(), time = ["created", "released"].includes(cur);
    $('[data-so="sort"]').innerHTML = `<span class="so-small">Sắp xếp</span>${Object.entries(sortsOf(st.tab)).map(([k, [name, get, hint]]) => `<button class="so-by${k === cur ? " on" : ""}" data-so-by="${k}"${get ? "" : " disabled"}${k === cur ? ` aria-pressed="true"` : ""} title="${esc([hint, k === cur ? `Đang xếp ${time ? (d < 0 ? "mới trước" : "cũ trước") : d < 0 ? "nhiều trước" : "ít trước"}, bấm để đảo chiều` : ""].filter(Boolean).join(". "))}">${name}${k === cur ? ` ${d < 0 ? "↓" : "↑"}` : ""}</button>`).join("")}`;
  }

  // ---------- danh sách bài ----------
  const langOk = (p) => st.lang === "all" || ["en", "un", "zxx", "qme", "qam", "qht"].includes(p.lang);
  const inText = (p, q) => lc(`${p.text} ${p.author} ${p.name} ${p.tags.join(" ")} ${p.games.map((g) => gameOf(g.key)?.name ?? "").join(" ")}`).includes(q);
  const isUnknown = (p) => !p.games.length && !p.wave && !p.label && (p.cat === "unknown" || p.cat === "mobile");
  function filtered({ game = st.game } = {}) {
    const min = nowS() - st.period * 86400, q = lc(st.q).trim(), cat = CATS.find(([k]) => k === st.cat)?.[2] ?? CATS[0][2];
    return (DATA?.items ?? []).filter((p) => (p.created ?? 0) >= min && !p.ad && langOk(p) && (st.tab === "unknown" && !game ? isUnknown(p) : game ? p.games.some((g) => g.key === game) : cat(p.cat)) && (!st.puzzle || st.tab === "unknown" || p.puzzle) && (!q || inText(p, q)));
  }
  // how "maybe": bài không ghi tên game, suy ra từ trang tìm đúng tên game đó; "user": người dùng tự gán
  const chips = (p) => p.games.map(({ key: k, how }) => ({ g: gameOf(k), how })).filter((x) => x.g).slice(0, 4).map(({ g, how }) => `<a href="#" class="so-game${how === "maybe" ? " maybe" : ""}" data-so-game="${esc(g.key)}" title="${how === "maybe" ? "Bài không ghi tên game, hiện ra khi tìm đúng tên game này. " : ""}Xem các bài nhắc game này">🎮 ${how === "maybe" ? "Có thể là " : ""}${esc(g.name)}</a>`).join("")
    + (p.wave ? `<a href="#/waves" class="so-game">Làn sóng ${esc(p.wave)}</a>` : "");
  // Số đang dùng để sắp xếp thì in đậm
  const stats = (p) => [["views", "▶"], ["likes", "♥"], ["comments", "💬"], ["shares", "↗"]].filter(([f]) => p[f] != null && (f !== "shares" || p.shares))
    .map(([f, icon]) => (sortKey() === f ? `<b>${icon} ${num(p[f])}</b>` : `${icon} ${num(p[f])}`)).join(" · ");
  const when = (p) => { const t = `<span title="${p.created ? new Date(p.created * 1000).toLocaleString("vi-VN") : ""}">${ago(p.created)}</span>`; return sortKey() === "created" ? `<b>${t}</b>` : t; };
  const oddText = (p) => (N.net === "ig" ? (talk(p) >= 0 ? ` · ${(talk(p) * 100).toFixed(1).replace(".", ",")} bình luận / 100 thích` : "") : p.followers ? ` · gấp ${num((p.views ?? 0) / p.followers)} lần số người theo dõi` : "");
  const card = (p) => `<article class="so-card" data-so-id="${esc(p.id)}">
      ${p.cover ? `<div class="so-thumb ${p.kind === "video" ? "video" : ""}"><img loading="lazy" referrerpolicy="no-referrer" src="${esc(p.cover)}" alt="" onerror="this.parentElement.remove()"></div>` : ""}
      <div class="so-body">
        <div>${p.perDay != null ? `<b class="so-up">+${num(p.perDay)}</b><span class="so-small"> ${unit}/ngày${p.est ? " (ước tính)" : ""}</span>` : `<span class="so-small">chưa đo được tốc độ</span>`}</div>
        <div class="so-text${p.cover ? "" : " long"}">${esc(p.text) || `<span class="so-small">(không có chữ)</span>`}</div>
        ${p.games.length || p.wave ? `<div class="so-games">${chips(p)}</div>` : ""}
        <div class="so-small"><a href="${esc(N.userUrl(p.author))}" target="_blank" rel="noopener noreferrer">@${esc(p.author)}</a> · ${when(p)}</div>
        <div class="so-small">${stats(p)}${sortKey() === "odd" ? oddText(p) : sortKey() === "followers" && p.followers ? ` · <b>${num(p.followers)} người theo dõi</b>` : ""}</div>
        ${st.tab === "unknown" && !STATIC ? `<div class="so-games"><button class="so-game">Chọn game</button><button class="so-game off" data-so-act="notgame" title="Bài này không nói về game mobile nào">Bỏ</button></div>` : ""}
      </div></article>`;
  const empty = (list) => {
    if (list.length) return "";
    const any = (DATA?.items ?? []).length, newest = Math.max(0, ...(DATA?.items ?? []).map((p) => p.created ?? 0));
    return `<div class="so-empty">${!any ? `Chưa có bài nào từ ${N.name}.` : newest < nowS() - st.period * 86400
      ? `Không có bài nào đăng trong ${st.period} ngày (bài mới nhất đang có: ${ago(newest)}). ${st.period < 180 ? `<button class="btn" data-so-act="widen">Xem 180 ngày</button>` : ""}` : "Không có bài nào khớp bộ lọc."}</div>`;
  };
  const grid = (list) => `<div class="so-grid">${list.slice(0, st.shown).map(card).join("")}</div>${list.length > st.shown ? `<div class="so-more"><button class="btn" data-so-act="more">Xem thêm (${full(list.length - st.shown)} bài)</button></div>` : ""}`;

  function renderPosts() {
    const g = st.game && gameOf(st.game), list = sorted(filtered());
    return `<p class="so-hint">${g ? `Bài nhắc <b>${esc(g.name)}</b>. <button class="btn" data-so-act="clear">Bỏ lọc game</button> ` : ""}${full(list.length)} bài đăng trong ${st.period} ngày.
      ${st.tab === "unknown" ? `Bài có vẻ nói về game nhưng không ghi tên game nào web nhận ra. ${STATIC ? "Muốn gán tên game thì mở web trên máy chạy Chart Tracker." : "Bấm vào bài để xem rồi chọn game; web nhớ lại và cộng bài đó cho game."}` : ""}
      ${st.tab === "new" && !g ? `Tốc độ đo giữa hai lần lấy dữ liệu cách nhau ít nhất 1 ngày; bài mới thấy một lần thì ước tính = ${unit} ÷ số ngày đã đăng.` : ""}</p>${empty(list) || grid(list)}`;
  }

  // ---------- game được nhắc ----------
  const miniNum = (p) => { const k = sortKey(); return k === "created" ? ago(p.created) : k === "comments" ? `💬 ${num(p.comments)}` : k === "likes" || p.views == null ? `♥ ${num(p.likes)}` : `▶ ${num(p.views)}`; };
  const mini = (p) => `<span class="so-mini" data-so-id="${esc(p.id)}" title="${esc(`@${p.author}: ${p.text.slice(0, 140)}`)}">${p.cover ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(p.cover)}" alt="" onerror="this.remove()">` : `<em>${esc(p.text.slice(0, 60))}</em>`}<i>${miniNum(p)}</i></span>`;
  const storeUrl = (g) => g.stores?.ios ?? g.stores?.gplay ?? null;
  const extLink = (url, text) => `<span class="tag link" role="link" tabindex="0" data-open="${esc(url)}">${text} ↗</span>`;
  // Ô game / kiểu chơi: xếp theo số nào thì hiện thêm tổng số đó, và các ảnh nhỏ cũng lấy bài đứng đầu theo số đó
  const extra = (posts) => {
    const k = sortKey(), n = (f) => posts.reduce((a, p) => a + (p[f] ?? 0), 0);
    return k === "created" ? `<div>bài mới nhất <b>${ago(Math.max(0, ...posts.map((p) => p.created ?? 0)))}</b></div>`
      : k === "comments" || k === "perDay" || (k === "likes" && N.main !== "likes") ? `<div><b>${k === "perDay" && posts.every((p) => p.perDay == null) ? "–" : num(n(k))}</b> ${{ comments: "bình luận", perDay: `${unit} tăng / ngày`, likes: "lượt thích" }[k]}</div>` : "";
  };
  const lead = (posts) => [...posts].sort(sorter(POST_SORTS[["created", "likes", "views", "comments", "perDay"].includes(sortKey()) ? sortKey() : N.main][1] ?? heat, -1, heat));
  function renderGames() {
    const by = new Map(), today = new Date(), oldBefore = new Date(today - (META?.oldDays ?? 365) * 864e5).toLocaleDateString("sv-SE");
    let hidden = 0;
    for (const p of filtered({ game: null })) for (const { key: k, how } of p.games) {
      const g = gameOf(k);
      if (!g || g.platform === "pc") continue;
      const r = by.get(k) ?? by.set(k, { g, posts: [], who: new Set(), heat: 0, link: false }).get(k);
      r.posts.push(p); r.who.add(p.author); r.heat += heat(p); r.link ||= how === "link";
    }
    let rows = [...by.values()].map((r) => ({ ...r, authors: r.who.size }));
    if (!st.old) { const n = rows.length; rows = rows.filter((r) => !r.g.released || r.g.released >= oldBefore); hidden = n - rows.length; }
    if (st.puzzle) rows = rows.filter((r) => r.g.puzzle);
    sorted(rows, (r) => r.heat);
    const hint = `<p class="so-hint">${full(rows.length)} game mobile được nhắc trong bài đăng ${st.period} ngày qua.${hidden ? ` Đang ẩn ${hidden} game ra hơn 1 năm.` : ""} Nhận ra game bằng link store trong bài (chắc chắn), hoặc tên / hashtag trùng kho game (có thể nhầm).</p>`;
    if (!rows.length) return hint + (empty(filtered({ game: null })) || `<div class="so-empty">Chưa nhận ra game nào trong các bài này.</div>`);
    return `${hint}<div class="so-list">${rows.slice(0, st.shown).map(({ g, posts, authors, heat: h, link }, i) => `<div class="so-row" data-so-game="${esc(g.key)}">
        <span class="so-rank">${i + 1}</span>${g.icon ? `<img class="so-icon" loading="lazy" src="${esc(g.icon)}" alt="">` : `<span class="so-icon"></span>`}
        <div class="so-info"><b>${esc(g.name)}</b><div class="so-small">${esc(g.developer ?? "")}</div>
          <div class="so-tags">${g.released ? `<span class="tag">Ra ${dmy(g.released)}</span>` : ""}${g.usRank ? `<span class="tag">#${g.usRank.rank} ${esc(g.usRank.chart)} ở Mỹ</span>` : ""}${g.source === "link" ? `<span class="tag up" title="Tìm thấy nhờ link store trong bài, chưa có trong dữ liệu Chart Tracker">Mới phát hiện</span>` : link ? `<span class="tag">Có link store</span>` : ""}${g.puzzle ? `<span class="tag">Puzzle</span>` : ""}
          ${ytLink(g.name)}${storeUrl(g) ? extLink(storeUrl(g), "Store") : ""}</div></div>
        <div class="so-nums"><div><b>${full(authors)}</b> người đăng</div><div><b>${full(posts.length)}</b> bài</div><div><b>${num(total(posts) || null)}</b> ${unit}</div>${extra(posts)}</div>
        <div class="so-minis">${lead(posts).slice(0, 4).map(mini).join("")}</div></div>`).join("")}</div>
      ${rows.length > st.shown ? `<div class="so-more"><button class="btn" data-so-act="more">Xem thêm (${full(rows.length - st.shown)} game)</button></div>` : ""}`;
  }

  // ---------- kiểu chơi ----------
  function renderKinds() {
    const now = nowS(), span = st.period * 86400;
    const rows = (META?.kinds ?? []).map((k) => {
      const all = (DATA?.items ?? []).filter((p) => p.kinds.includes(k.key) && !p.ad && langOk(p)), cur = all.filter((p) => p.created >= now - span), prev = all.filter((p) => p.created < now - span && p.created >= now - 2 * span);
      const games = new Map();
      for (const p of cur) for (const g of p.games) games.set(g.key, (games.get(g.key) ?? 0) + 1);
      return { k, posts: cur, cur: lead(cur), prev, authors: new Set(cur.map((p) => p.author)).size, views: total(cur), games: [...games].sort((a, b) => b[1] - a[1]).slice(0, 5) };
    });
    sorted(rows, (r) => r.views);
    return `<p class="so-hint">So các kiểu chơi trong ${st.period} ngày qua. Đây là số bài mà trang tìm kiếm của ${N.name} trả về, không phải toàn bộ bài trên mạng.</p>
      <div class="so-kinds">${rows.map((r) => `<div class="so-kind"><h3>${esc(r.k.name)}</h3>
        <div class="so-small"><b>${full(r.authors)}</b> người đăng · <b>${full(r.cur.length)}</b> bài (${st.period} ngày trước đó: ${full(r.prev.length)}) · <b>${num(r.views)}</b> ${unit}</div>${r.cur.length ? `<div class="so-small">${extra(r.cur)}</div>` : ""}
        ${r.cur.length ? `<div class="so-minis">${r.cur.slice(0, 5).map(mini).join("")}</div>` : ""}
        ${r.games.length ? `<div class="so-games">${r.games.map(([k]) => gameOf(k)).filter(Boolean).map((g) => `<a href="#" class="so-game" data-so-game="${esc(g.key)}">🎮 ${esc(g.name)}</a>`).join("")}</div>` : ""}</div>`).join("")}</div>`;
  }

  // ---------- tìm kiếm ----------
  function runSearch(q) {
    st.query = String(q ?? "").trim();
    st.shown = PAGE;
    render();
    if (st.query && !STATIC) start("search", { q: st.query });
  }
  function renderSearch() {
    const q = lc(st.query), src = `q:${q}`;
    const list = q ? (DATA?.items ?? []).filter((p) => p.src.includes(src) || inText(p, q)) : [];
    sorted(list);
    const mine = status.running && status.search?.net === N.net;
    return `<form class="so-search"><input type="search" name="q" value="${esc(st.query)}" placeholder="${N.net === "x" ? "Tên game, từ khoá, #hashtag, hoặc cú pháp tìm của X" : "Tên game hoặc từ khoá"}" aria-label="Từ khoá">
        <button class="btn primary"${status.running || status.browser ? " disabled" : ""}>${STATIC ? "Tìm trong dữ liệu đã lấy" : `Tìm trên ${N.name}`}</button>${q ? extLink(N.searchUrl(st.query), `Mở trên ${N.name}`) : ""}</form>
      ${DATA?.searches?.length ? `<div class="so-games so-past"><span class="so-small">Đã tìm:</span>${DATA.searches.map((s) => `<button class="so-game" data-so-q="${esc(s.label)}">${esc(s.label)} <span class="so-small">${s.seen}</span></button>`).join("")}</div>` : ""}
      ${mine ? `<p class="so-hint">Đang tìm "${esc(status.search.q)}" trong Chrome của công cụ, khoảng 20 giây…</p>` : ""}
      ${!q ? `<p class="so-hint">${STATIC ? "Bản công khai chỉ tìm được trong các bài đã lấy." : `Nhập từ khoá: công cụ mở Chrome, đọc trang tìm kiếm của ${N.name} rồi lưu lại. Bài đã có sẵn khớp từ khoá hiện ngay.`}</p>`
        : `<p class="so-hint">${full(list.length)} bài khớp "${esc(st.query)}", mọi ngày đăng và mọi ngôn ngữ.</p>${list.length ? grid(list) : mine ? "" : `<div class="so-empty">Chưa có bài nào khớp.</div>`}`}`;
  }

  // ---------- xem một bài ----------
  function openPost(id) {
    const p = byId.get(id), dlg = $("dialog");
    if (!p) return;
    dlg.innerHTML = `<div class="so-dhead"><div><b>@${esc(p.author)}</b> <span class="so-small">${esc(p.name ?? "")} · ${ago(p.created)}</span></div><a class="btn" href="${esc(N.postUrl(p))}" target="_blank" rel="noopener noreferrer">Mở trên ${N.name} ↗</a><button class="btn" data-so-close>Đóng</button></div>
      <div class="so-dbody"><iframe src="${esc(N.embed(p))}" title="Bài trên ${N.name}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
        <div class="so-dinfo"><div>${stats(p) || "Chưa có số liệu"}</div>${p.perDay != null ? `<div>+${num(p.perDay)} ${unit}/ngày${p.est ? " (ước tính)" : ""}</div>` : ""}
          ${p.followers ? `<div>${num(p.followers)} người theo dõi tác giả</div>` : ""}<p>${esc(p.text)}</p>${p.games.length || p.wave ? `<div class="so-games">${chips(p)}</div>` : ""}
          ${STATIC ? "" : picker(p)}
          <div class="so-small">Thấy ở: ${p.src.map((s) => esc(s.replace(/^gen:|^q:/, "").replace(/^kind:(.*)/, (_, k) => META?.kinds?.find((x) => x.key === k)?.name ?? k).replace(/^game:(.*)/, (_, k) => gameOf(k)?.name ?? k))).join(", ")}</div></div></div>`;
    dlg.dataset.id = id;
    dlg.showModal();
    if (!STATIC && !WAVES) fetchJson("/api/wavetags").catch(() => null).then((d) => { WAVES = d?.waves ?? []; const el = dlg.dataset.id === id && dlg.querySelector("[data-so-waves]"); if (el) el.innerHTML = waveButtons(); });
  }

  // ---------- gán bài cho một game (lưu ở bảng labels, chỉ có trên web chạy ở máy) ----------
  const setBtn = (v, html, title = "") => `<button type="button" class="so-set" data-so-set="${esc(JSON.stringify(v))}" title="${esc(title)}">${html}</button>`;
  const waveButtons = () => (WAVES?.length ? `<div class="so-small">Chỉ biết ý tưởng, chưa biết game nào:</div><div class="so-games">${WAVES.map((w) => setBtn({ wave: w.key }, `Làn sóng ${esc(w.name)}`, `${w.firms} hãng đang ra game kiểu này`)).join("")}</div>` : "");
  const picker = (p) => {
    const g = p.games.find((x) => x.how === "maybe"), sure = g && gameOf(g.key);
    return `<form class="so-pick"><b>${p.label ? "Sửa game của bài này" : p.games.length && !sure ? "Nhận nhầm game? Chọn lại" : "Bài này là game nào?"}</b>
      ${p.label ? `<div class="so-small">${p.label === "claude" ? "Claude gán theo ảnh bìa." : "Bạn đã gán bài này."} ${setBtn({ clear: true }, "Bỏ gán")}</div>` : ""}
      ${sure ? `<div class="so-games">${setBtn({ key: g.key }, `Đúng là ${esc(sure.name)}`)}</div>` : ""}
      <input type="search" data-so-find placeholder="Gõ tên game…" autocomplete="off" aria-label="Tên game"><div class="so-found"></div>
      <div data-so-waves>${waveButtons()}</div><div class="so-games">${setBtn({ none: true }, "Không phải game mobile")}</div></form>`;
  };
  async function findGames(input) {
    const q = input.value.trim(), my = ++pick, out = input.parentElement.querySelector(".so-found");
    if (q.length < 2) { out.innerHTML = ""; return; }
    const d = await fetchJson(`/api/social/find?q=${encodeURIComponent(q)}`).catch(() => null);
    if (my !== pick) return;
    out.innerHTML = (d?.items ?? []).map((g) => setBtn({ key: g.key }, `${g.icon ? `<img src="${esc(g.icon)}" alt="" onerror="this.remove()">` : ""}<span><b>${esc(g.name)}</b> <span class="so-small">${esc([g.developer, g.released && `ra ${dmy(g.released)}`, g.platform === "pc" && "PC"].filter(Boolean).join(" · "))}</span></span>`)).join("")
      + setBtn({ name: q }, `<span>Dùng tên "<b>${esc(q)}</b>" <span class="so-small">(game chưa có trong dữ liệu)</span></span>`);
  }
  async function label(id, v) {
    const dlg = $("dialog"), r = await fetchJson("/api/social/label", { net: N.net, id, ...v }).catch(() => null);
    if (!r?.ok) { dlg.close(); return say("Không lưu được, thử lại sau."); }
    await load();
    if (dlg.open) dlg.close();
    render();
  }

  function render() {
    if (!DATA) return;
    for (const a of root.querySelectorAll("[data-so-tab]")) a.classList.toggle("active", a.dataset.soTab === st.tab);
    for (const el of root.querySelectorAll("[data-for]")) el.hidden = !el.dataset.for.split(" ").includes(st.tab);
    sortBar();
    const main = $('[data-so="main"]'), typed = st.tab === "search" ? main.querySelector("input[name=q]")?.value : null;
    main.innerHTML = { games: renderGames, kinds: renderKinds, search: renderSearch }[st.tab]?.() ?? renderPosts();
    if (typed != null && typed !== st.query && document.activeElement === document.body) main.querySelector("input[name=q]").value = typed;
  }

  shell();
  return async (tab, gameKey) => {
    // #/instagram/game/<khoá>: bài của một game (nhãn ở tab Game tiềm năng dẫn tới đây)
    const byGame = tab === "game" && gameKey;
    // Nhãn đếm mọi ngôn ngữ trong 30 ngày: mở đúng chừng đó bài
    if (byGame) for (const [f, v] of [["period", Math.max(30, st.period)], ["lang", "all"]]) { st[f] = v; $(`[data-so-f="${f}"]`).value = String(v); }
    const next = byGame ? "top" : TABS.some(([k]) => k === tab) ? tab : "games";
    if (byGame) { st.game = gameKey; st.shown = PAGE; }
    if (next !== st.tab) { st.tab = next; st.shown = PAGE; if (!["new", "top"].includes(next)) st.game = null; }
    if (!DATA) { $('[data-so="main"]').innerHTML = `<div class="so-empty">Đang tải…</div>`; await (loading ??= load()); loading = null; DATA ??= { items: [], games: {}, searches: [] }; }
    setStatus();
    render();
    poll();
  };
}

const views = {};
export const showSocial = (net, tab, gameKey) => (views[net] ??= create(NETS[net]))(tab, gameKey);
