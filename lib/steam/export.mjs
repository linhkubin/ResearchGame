// Xuất bản tĩnh (chỉ đọc) của tab "Steam" vào data/site/steam/data; lệnh đăng của Chart Tracker đẩy lên cùng web.
// Mỗi API thành một file JSON; public/steam.js (chế độ tĩnh) đọc lại. Thêm API thì sửa cả routes.mjs và steam.js.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { db, lastRun } from "./db.mjs";
import { meta, board, videos, game, searchIndex } from "./queries.mjs";
import { steamPotential } from "./potential.mjs";

export const SITE = join(import.meta.dirname, "..", "..", "data", "site", "steam");

// dir: thư mục đích, mặc định data/site/steam (để thử bản tĩnh thì xuất ra chỗ khác)
export function exportSite(dir = SITE) {
  // Chỉ xoá dữ liệu cũ của chính tab Steam
  rmSync(join(dir, "data"), { recursive: true, force: true });
  let files = 0;
  const write = (path, data) => {
    const file = join(dir, "data", path);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, JSON.stringify(data));
    files++;
  };
  const m = meta();
  write("meta.json", { ...m, dates: m.latest ? [m.latest] : [], static: true, exportedAt: new Date().toISOString() });
  write("status.json", { running: false, static: true, lastRun: lastRun() });
  for (const b of m.boards) write(`board/${b.key}.json`, board(b.key, null));
  write("videos.json", videos());
  write("potential.json", steamPotential());
  const index = searchIndex();
  write("search.json", index);
  // Trang chi tiết cho mọi game đang có trên bảng mới nhất
  for (const { appid } of db.prepare(`SELECT DISTINCT r.appid FROM ranks r
      JOIN (SELECT board, MAX(date) AS d FROM ranks GROUP BY board) m ON m.board = r.board AND m.d = r.date`).all()) {
    const g = game(appid);
    if (g) write(`game/${appid}.json`, g);
  }
  return { files };
}
