// Bản tĩnh (GitHub Pages): trả lời các lời gọi /api/... bằng file JSON do lib/export.mjs xuất ra.
// Giữ đúng định dạng phản hồi của server để app.js không cần biết đang chạy ở chế độ nào.

const COMPARES = [1, 3, 7, 30];
const cache = new Map();
const load = (file) => {
  if (!cache.has(file)) cache.set(file, fetch(`data/${file}`).then((r) => (r.ok ? r.json() : null)));
  return cache.get(file);
};
// Phải khớp với fileKey trong lib/export.mjs
const fileKey = (s) => encodeURIComponent(String(s)).replace(/[%*']/g, "_")
  .replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i, "_$1");
const norm = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
const today = () => new Date().toLocaleDateString("sv-SE");
const READ_ONLY = { error: "Bản công khai chỉ để xem. Cập nhật dữ liệu trên máy chạy Chart Tracker." };

async function chart(q) {
  const d = await load(`chart/${q.get("store")}-${q.get("country")}-${q.get("category")}-${q.get("collection")}.json`);
  if (!d) return { date: null, compareDate: null, rows: [], dropped: [], dates: [] };
  const i = Math.max(0, COMPARES.indexOf(Number(q.get("compare") ?? 1)));
  const rows = d.rows.map(({ p, n, ...r }) => ({
    ...r, prevRank: p[i], delta: p[i] != null ? p[i] - r.rank : null, isNew: n[i],
  }));
  return { date: d.date, compareDate: d.cmp[i].compareDate, rows, dropped: d.cmp[i].dropped, dates: [d.date], sparkDates: d.sparkDates };
}

// Giống search() trong lib/queries.mjs
async function search(q) {
  const needle = norm(q.get("q") ?? "").trim();
  if (needle.length < 2) return { results: [] };
  const apps = (await load("search.json")) ?? [];
  const results = apps.filter((a) => a.n?.includes(needle))
    .map((a) => ({ ...a, titleHit: norm(a.title).includes(needle) }))
    .sort((x, y) => (y.titleHit - x.titleHit) || ((x.best?.rank ?? 1e9) - (y.best?.rank ?? 1e9))
      || (y.charts - x.charts) || String(y.lastSeen).localeCompare(String(x.lastSeen)))
    .slice(0, 25);
  return { results };
}

async function news(q) {
  const d = await load("news.json");
  if (!d) return { items: [], status: {}, sources: [] };
  const source = q.get("source"), needle = (q.get("q") ?? "").trim().toLowerCase();
  const since = new Date(Date.now() - Number(q.get("days") ?? 60) * 864e5).toISOString();
  const items = d.items.filter((n) => n.published >= since && (!source || n.source === source)
    && (q.get("onlyData") !== "1" || n.isData) && (q.get("onlyMatched") !== "1" || n.games.length)
    && (!needle || `${n.title} ${n.summary ?? ""}`.toLowerCase().includes(needle)));
  return { ...d, items };
}

async function game(q) {
  return (await load(`game/${q.get("store")}/${fileKey(q.get("appId"))}.json`))
    ?? { notFound: true };
}

export async function staticApi(path, opts) {
  if (opts?.method === "POST") return READ_ONLY;
  const url = new URL(path, location.href);
  const q = url.searchParams;
  switch (url.pathname.replace(/^.*\/api\//, "")) {
    case "meta": return load("meta.json");
    case "status": return load("status.json");
    case "overview": return load(`overview/${q.get("country") ?? "us"}-${q.get("compare") ?? 1}.json`);
    case "chart": return chart(q);
    case "search": return search(q);
    case "game": return game(q);
    case "news": return news(q);
    case "studio": return load("studio.json");
    case "studio/detail": return (await load(`studio/${fileKey(q.get("id"))}.json`)) ?? { notFound: true };
    case "highlights": return load(`highlights/${q.get("country") ?? "us"}.json`);
    case "scorecard": return load(`scorecard/${q.get("store")}-${q.get("country") ?? "us"}.json`);
    case "companies": return load("companies.json");
    case "waves": return load("waves.json");
    case "wavetags": return load("wavetags.json");
    case "period": return load(`period/${q.get("p")}.json`);
    case "digest": return (await load(`digest/${q.get("date") || "latest"}.json`)) ?? { digest: null, dates: [] };
    // Game mới: một file mỗi nước; Game tiềm năng + Puzzle của Android / iOS: một file mỗi store × nước
    case "newgames": {
      const country = q.get("country") ?? "us";
      return (await load(`newgames/${country}.json`)) ?? { country, items: [], trends: [], status: {} };
    }
    case "platform": return (await load(`platform/${q.get("store")}-${q.get("country") ?? "us"}.json`))
      ?? { store: q.get("store"), country: q.get("country"), date: null, items: [], rising: [] };
    case "developer": {
      const g = await game(q);
      const p = g?.publisher && await load(`publisher/${g.publisher.store}-${fileKey(g.publisher.devId)}.json`);
      return p ? { ...p, followed: true } : { error: "Bản công khai chỉ có danh sách game của nhà phát hành đang theo dõi." };
    }
    default: return {};
  }
}

