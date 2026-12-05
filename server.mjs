import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import {
  PORT, STORES, COUNTRIES, CATEGORIES, COLLECTIONS, NEWS_REFRESH_HOURS, DAILY_TIME, DIGEST_COUNTRIES, NEW_GAMES,
} from "./lib/config.mjs";
import { lastRun, latestDate, today } from "./lib/db.mjs";
import { progress } from "./lib/fetcher.mjs";
import { chart, history, overview, appPresence, search, gameDetail, puzzleIds } from "./lib/queries.mjs";
import { getIcon, isAllowed } from "./lib/icons.mjs";
import { listNews, runNewsFetch, newsStatus } from "./lib/news.mjs";
import {
  listPublishers, publisherDetail, recentNewApps, followFromApp, unfollow, followedPublisherFor, pubStatus, developerApps,
} from "./lib/publishers.mjs";
import { getDigest, buildDigest, hasDigest } from "./lib/digest.mjs";
import { runDaily, dailyStatus, readDailyRun, runFromLog } from "./lib/daily.mjs";
import { listNewGames, runNewGamesFetch, newGamesStatus } from "./lib/newgames.mjs";
import { platformData } from "./lib/potential.mjs";
import { chinaRoutes } from "./lib/china/routes.mjs";
import { steamRoutes } from "./lib/steam/routes.mjs";

const PUBLIC = join(import.meta.dirname, "public");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json",
  ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg" };

const send = (res, code, body, type = "application/json") => {
  res.writeHead(code, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" });
  // File đọc từ đĩa (Buffer) gửi nguyên văn; object thì chuyển sang JSON
  res.end(type === "application/json" && !Buffer.isBuffer(body) ? JSON.stringify(body) : body);
};

async function readJson(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1e5) throw new Error("body too large");
  }
  return raw ? JSON.parse(raw) : {};
}

const comboFrom = (q) => ({
  store: q.get("store"), country: q.get("country"),
  category: q.get("category"), collection: q.get("collection"),
});

// Quy trình hằng ngày đang chạy ở đâu đó (server này, Task Scheduler hay npm run daily): đọc data/daily-status.json,
// tiến trình ghi file đã chết mà file vẫn báo đang chạy thì coi là bị dừng giữa chừng.
function dailyRun() {
  let run = readDailyRun();
  const fromLog = runFromLog();
  // File trạng thái cũ hơn lần chạy gần nhất trong log (lần đó chạy bằng code chưa ghi file): dùng bản dựng từ log
  if (fromLog && (!run || Date.parse(fromLog.startedAt) > Date.parse(run.startedAt) + 60000)) {
    if (run?.durations) for (const st of fromLog.steps) st.typical ??= run.durations[st.key] ?? null;
    run = fromLog;
  } else if (run && fromLog) {
    // Lần đầu chạy bằng code ghi file chưa có thời gian các bước: lấy từ log
    for (const st of run.steps) st.typical ??= fromLog.durations[st.key] ?? null;
  }
  if (!run) return null;
  if (run.running) {
    let alive = !!run.pid;
    try { if (run.pid) process.kill(run.pid, 0); } catch (e) { alive = e.code === "EPERM"; }
    if (!alive) {
      run.running = false;
      run.aborted = true;
      run.finishedAt ??= run.steps.map((st) => st.end ?? st.start).filter(Boolean).sort().at(-1) ?? null;
      for (const st of run.steps) {
        if (st.status === "running") Object.assign(st, { status: "error", error: "bị dừng giữa chừng ở bước này" });
        else if (st.status === "pending") st.status = "skipped";
      }
    }
  }
  run.now = new Date().toISOString();
  return run;
}

const startDaily = () => runDaily((m) => console.log("[daily]", m)).catch((e) => console.error("[daily] lỗi:", e));
const startNewsFetch = () => runNewsFetch().catch((e) => console.error("[news] lỗi:", e));

const routes = {
  // Tab "Trung Quốc": /api/china/…
  ...chinaRoutes,
  // Tab "Steam": /api/steam/…
  ...steamRoutes,
  "GET /api/meta": () => ({
    stores: STORES, countries: COUNTRIES, categories: CATEGORIES, collections: COLLECTIONS,
    latest: latestDate(), lastRun: lastRun(), dailyTime: DAILY_TIME, digestCountries: DIGEST_COUNTRIES,
    puzzleIds: puzzleIds(), newGamesCountries: NEW_GAMES.countries,
  }),
  "GET /api/daily-run": () => dailyRun() ?? { steps: [] },
  "GET /api/status": () => ({
    ...progress, running: dailyStatus.running || progress.running || !!dailyRun()?.running,
    daily: dailyStatus, publishers: { running: pubStatus.running, done: pubStatus.done, total: pubStatus.total },
    lastRun: lastRun(), latest: latestDate(),
  }),
  "POST /api/refresh": () => {
    const started = !dailyStatus.running;
    if (started) startDaily();
    return { started, running: true };
  },
  "GET /api/chart": (q) => chart(comboFrom(q), q.get("date"), Number(q.get("compare") ?? 1)),
  "GET /api/history": (q) => ({
    history: history(comboFrom(q), q.get("appId")),
    presence: appPresence(q.get("store"), q.get("appId")),
  }),
  "GET /api/overview": (q) => overview(q.get("country") ?? "us", Number(q.get("compare") ?? 1),
    Number(q.get("minDelta") ?? 10)),

  "GET /api/search": (q) => ({ results: search(q.get("q") ?? "") }),
  "GET /api/game": (q) => {
    const d = gameDetail(q.get("store"), q.get("appId"));
    if (!d) return { notFound: true };
    return { ...d, publisher: followedPublisherFor(d.app.store, d.app.appId, d.app.developer) };
  },

  "GET /api/news": (q) => listNews({
    source: q.get("source") || null,
    onlyData: q.get("onlyData") === "1",
    onlyMatched: q.get("onlyMatched") === "1",
    q: q.get("q"),
    days: Number(q.get("days") ?? 60),
  }),
  "POST /api/news/refresh": () => {
    const started = !newsStatus.running;
    if (started) startNewsFetch();
    return { started };
  },

  "GET /api/publishers": () => ({
    publishers: listPublishers(), newApps: recentNewApps(14),
    status: { running: pubStatus.running, done: pubStatus.done, total: pubStatus.total, errors: pubStatus.errors },
  }),
  "GET /api/publisher": (q) => publisherDetail(q.get("store"), q.get("devId")) ?? { notFound: true },
  "GET /api/developer": (q) => developerApps(q.get("store"), q.get("appId")),
  "POST /api/publishers/follow": async (q, body) => followFromApp(body.store, body.appId),
  "POST /api/publishers/unfollow": async (q, body) => { unfollow(body.store, body.devId); return { ok: true }; },

  "GET /api/newgames": (q) => listNewGames(q.get("country") || "us"),
  // Tab phụ Game tiềm năng và Puzzle của Android / iOS
  "GET /api/platform": (q) => platformData(q.get("store") === "ios" ? "ios" : "gplay", q.get("country") || "us"),
  "POST /api/newgames/refresh": () => {
    const started = !newGamesStatus.running && !dailyStatus.running;
    if (started) runNewGamesFetch().catch((e) => console.error("[newgames] lỗi:", e));
    return { started };
  },

  "GET /api/digest": (q) => getDigest(q.get("date")),
  "POST /api/digest/rebuild": () => ({ digest: buildDigest() }),
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const route = routes[`${req.method} ${url.pathname}`];
  try {
    if (req.method === "GET" && url.pathname === "/icon") {
      const src = url.searchParams.get("u");
      if (!isAllowed(src)) return send(res, 400, { error: "bad icon url" });
      const img = await getIcon(src);
      if (!img) return send(res, 502, { error: "icon unavailable" });
      res.writeHead(200, { "Content-Type": img.type, "Cache-Control": "public, max-age=604800" });
      return res.end(img.body);
    }
    if (route) {
      const body = req.method === "POST" ? await readJson(req) : null;
      return send(res, 200, await route(url.searchParams, body));
    }
    if (req.method !== "GET") return send(res, 404, { error: "not found" });
    const file = normalize(join(PUBLIC, url.pathname === "/" ? "index.html" : url.pathname));
    if (!file.startsWith(PUBLIC)) return send(res, 403, { error: "forbidden" });
    const body = await readFile(file);
    send(res, 200, body, TYPES[extname(file)] ?? "application/octet-stream");
  } catch (e) {
    if (e.code === "ENOENT") return send(res, 404, { error: "not found" });
    console.error(e);
    send(res, 500, { error: String(e.message ?? e) });
  }
});

// Sau DAILY_TIME mà hôm nay chưa có tóm tắt thì chạy quy trình (dự phòng nếu Task Scheduler lỡ giờ).
// Database trống thì chạy ngay để có dữ liệu xem.
function ensureDaily() {
  if (dailyStatus.running) return;
  const now = new Date();
  const hhmm = now.toTimeString().slice(0, 5);
  if (!latestDate() || (hhmm >= DAILY_TIME && !hasDigest(today()))) startDaily();
}

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Chart Tracker: http://localhost:${PORT}`);
  ensureDaily();
  setInterval(ensureDaily, 15 * 60 * 1000);
  // Tin ngành: lấy ngay khi khởi động, sau đó định kỳ
  startNewsFetch();
  setInterval(startNewsFetch, NEWS_REFRESH_HOURS * 3600 * 1000);
});
