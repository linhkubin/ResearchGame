// API của tab "Steam" trong server Chart Tracker: /api/steam/<x>. Giao diện: public/steam.js.
// Bản công khai không có server: lib/steam/export.mjs xuất mỗi API thành file JSON, staticSteam trong public/steam.js đọc lại.
// Thêm API hoặc tham số mới thì sửa cả ba chỗ.
import { lastRun, lockHolder } from "./db.mjs";
import { meta, board, videos, game, search } from "./queries.mjs";
import { runDaily, dailyStatus } from "./daily.mjs";
import { steamPotential } from "./potential.mjs";

export const steamRoutes = {
  "GET /api/steam/meta": () => meta(),
  // elsewhere: đang lấy dữ liệu ở tiến trình khác (npm run steam, quy trình 08:30)
  "GET /api/steam/status": () => {
    const elsewhere = !dailyStatus.running && !!lockHolder("daily");
    return { ...dailyStatus, running: dailyStatus.running || elsewhere, elsewhere, lastRun: lastRun() };
  },
  "POST /api/steam/refresh": () => {
    const started = !dailyStatus.running && !lockHolder("daily");
    if (started) runDaily((m) => console.log("[steam]", m)).catch((e) => console.error("[steam] lỗi:", e));
    return { started };
  },
  "GET /api/steam/board": (q) => board(q.get("board"), q.get("date")),
  "GET /api/steam/videos": () => videos(),
  "GET /api/steam/potential": () => steamPotential(),
  "GET /api/steam/game": (q) => game(Number(q.get("appid"))) ?? { notFound: true },
  "GET /api/steam/search": (q) => ({ results: search(q.get("q")) }),
};
