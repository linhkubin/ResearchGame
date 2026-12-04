// Quy trình lấy dữ liệu tab "Steam": tên tag → danh sách các bảng → chi tiết game → lưu bảng → xuất bản tĩnh.
// Chạy bằng npm run steam (steam-daily.mjs); quy trình 08:30 của Chart Tracker gọi file đó ở bước "steam".
import { saveSnapshot, logRun, updateRun, today, daysAgo, ensureApps, acquireLock, releaseLock, db } from "./db.mjs";
import { STEAM } from "./config.mjs";
import { fetchBoard, fetchDetails, fetchTags, sleep } from "./sources.mjs";
import { exportSite } from "./export.mjs";

export const dailyStatus = { running: false, step: null, detail: "", errors: [] };

// skipExport: chỉ lấy dữ liệu, không xuất bản tĩnh (node steam-daily.mjs --no-export)
export async function runDaily(log = () => {}, { skipExport = false } = {}) {
  if (dailyStatus.running) return false;
  if (!acquireLock("daily")) {
    log("Bỏ qua: một tiến trình khác đang lấy dữ liệu Steam");
    return false;
  }
  const startedAt = new Date().toISOString();
  const date = today();
  Object.assign(dailyStatus, { running: true, step: null, detail: "", errors: [] });
  const onError = (what, e) => {
    const error = String(e?.message ?? e);
    dailyStatus.errors.push({ what, error });
    log(`  lỗi ${what}: ${error}`);
  };
  const step = (s, msg) => { dailyStatus.step = s; dailyStatus.detail = ""; log(msg); };
  let ok = 0, runId = null;
  try {
    step("tags", "Tên tag");
    try { log(`  ${await fetchTags()} tag`); } catch (e) { onError("tag", e); }

    step("boards", "Danh sách các bảng");
    const lists = [];
    for (const [i, b] of STEAM.boards.entries()) {
      dailyStatus.detail = b.name;
      try {
        lists.push({ b, ord: i, list: await fetchBoard(b) });
      } catch (e) { onError(`bảng ${b.name}`, e); }
      await sleep(500);
    }

    step("details", "Chi tiết game");
    const ids = [...new Set(lists.flatMap((l) => l.list.map((x) => x.appid)))];
    ensureApps(ids);
    try {
      await fetchDetails(ids, (d, t) => { dailyStatus.detail = `${d}/${t}`; });
    } catch (e) { onError("chi tiết game", e); }

    step("save", "Lưu bảng");
    const infoOf = db.prepare(`SELECT release_date, app_type FROM apps WHERE appid = ?`);
    for (const { b, ord, list } of lists) {
      // Bảng "mới & thịnh hành": bỏ game phát hành lâu hơn maxAgeDays (Steam trả lẫn game cũ đang bán chạy trở lại)
      const since = b.maxAgeDays ? daysAgo(b.maxAgeDays, date) : null;
      const rows = list.filter((x) => {
        const a = infoOf.get(x.appid);
        // Chỉ giữ game: bảng bán chạy / nhiều người chơi của Steam có cả phần cứng (Steam Deck), phần mềm (Wallpaper Engine)
        if (a?.app_type != null && a.app_type !== 0) return false;
        return !since || (a?.release_date ?? "") >= since;
      });
      if (!rows.length) continue;
      const n = saveSnapshot(date, b, ord, rows);
      ok++;
      log(`  ${b.name}: ${n} game`);
    }

    // Chụp số đánh giá của hôm nay cho mọi game trên bảng (lịch sử để tính tốc độ đánh giá). Chỉ game lấy được chi tiết
    // hôm nay (cột updated do fetchDetails ghi): bước chi tiết lỗi thì số cũ không bị ghi thành số của hôm nay.
    db.prepare(`INSERT OR REPLACE INTO app_stats (date, appid, review_count, review_pct)
      SELECT ?, appid, review_count, review_pct FROM apps
      WHERE updated >= ? AND appid IN (SELECT appid FROM ranks WHERE date = ?)`).run(date, date, date);

    // Ghi lần chạy trước khi xuất, để bản tĩnh hiện đúng giờ cập nhật của lần này
    runId = logRun(startedAt, ok, dailyStatus.errors);
    if (skipExport) log("Bỏ qua bước xuất bản tĩnh");
    else {
      step("export", "Xuất bản tĩnh vào data/site/steam");
      try { log(`  ${exportSite().files} file`); } catch (e) { onError("xuất web", e); }
    }
  } finally {
    if (runId == null) logRun(startedAt, ok, dailyStatus.errors);
    else updateRun(runId, ok, dailyStatus.errors);
    releaseLock("daily");
    Object.assign(dailyStatus, { running: false, step: null, detail: "" });
  }
  return true;
}
