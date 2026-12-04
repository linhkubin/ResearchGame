// Database riêng của tab "Steam": data/steam.db
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const DATA_DIR = join(import.meta.dirname, "..", "..", "data");
mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(join(DATA_DIR, "steam.db"));
// WAL + chờ khoá: server 4317 và npm run steam có thể dùng database cùng lúc
db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 10000;");

db.exec(`
  CREATE TABLE IF NOT EXISTS apps (
    appid INTEGER PRIMARY KEY,
    name TEXT, short_desc TEXT, developers TEXT, publishers TEXT,
    tagids TEXT, release_date TEXT, coming_soon INTEGER, release_msg TEXT,
    price TEXT, price_cents INTEGER, discount_pct INTEGER, is_free INTEGER,
    review_count INTEGER, review_pct INTEGER, review_label TEXT,
    header TEXT, capsule TEXT, platforms TEXT, trailers TEXT, screenshots TEXT,
    first_seen TEXT, last_seen TEXT, updated TEXT, app_type INTEGER
  );
  CREATE TABLE IF NOT EXISTS boards (
    board TEXT PRIMARY KEY, name TEXT, ord INTEGER
  );
  CREATE TABLE IF NOT EXISTS ranks (
    date TEXT NOT NULL, board TEXT NOT NULL, rank INTEGER NOT NULL, appid INTEGER NOT NULL, extra TEXT,
    PRIMARY KEY (date, board, rank)
  );
  CREATE INDEX IF NOT EXISTS ranks_app ON ranks (appid);
  CREATE TABLE IF NOT EXISTS tags (tagid INTEGER PRIMARY KEY, name TEXT);
  -- Số đánh giá theo ngày của game trên bảng (bảng apps chỉ giữ số mới nhất); bắt đầu lưu từ 12/2026
  CREATE TABLE IF NOT EXISTS app_stats (
    date TEXT NOT NULL, appid INTEGER NOT NULL, review_count INTEGER, review_pct INTEGER,
    PRIMARY KEY (date, appid)
  );
  CREATE TABLE IF NOT EXISTS runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, started_at TEXT, finished_at TEXT, ok INTEGER, failed INTEGER, errors TEXT
  );
  CREATE TABLE IF NOT EXISTS locks (name TEXT PRIMARY KEY, pid INTEGER, started_at TEXT);
`);
// app_type: trường type của IStoreBrowseService (0 game, 6 phần mềm, 10 phần cứng…). Database cũ chưa có cột này.
if (!db.prepare(`PRAGMA table_info(apps)`).all().some((c) => c.name === "app_type")) db.exec(`ALTER TABLE apps ADD COLUMN app_type INTEGER`);

// Ngày theo giờ máy, dạng YYYY-MM-DD
export const today = () => new Date().toLocaleDateString("sv-SE");
export const daysAgo = (n, from = today()) => {
  const d = new Date(from + "T12:00:00");
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString("sv-SE");
};

const upsertBoard = db.prepare(`INSERT INTO boards (board, name, ord) VALUES (?, ?, ?)
  ON CONFLICT (board) DO UPDATE SET name = excluded.name, ord = excluded.ord`);
const delSnapshot = db.prepare(`DELETE FROM ranks WHERE date = ? AND board = ?`);
const insRank = db.prepare(`INSERT INTO ranks (date, board, rank, appid, extra) VALUES (?, ?, ?, ?, ?)`);
const touchApp = db.prepare(`INSERT INTO apps (appid, first_seen, last_seen) VALUES (?, ?, ?)
  ON CONFLICT (appid) DO UPDATE SET first_seen = COALESCE(apps.first_seen, excluded.first_seen), last_seen = excluded.last_seen`);
// Tạo sẵn dòng cho appid (chưa tính là "thấy trên bảng") để lấy chi tiết trước khi lọc bảng theo ngày phát hành
const insBare = db.prepare(`INSERT OR IGNORE INTO apps (appid) VALUES (?)`);
export function ensureApps(appids) {
  db.exec("BEGIN");
  try {
    for (const id of appids) insBare.run(id);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

// Ghi đè snapshot của một bảng trong ngày (chạy lại cùng ngày sẽ thay thế). list: [{ appid, extra }]
export function saveSnapshot(date, board, ord, list) {
  const seen = new Set();
  const rows = list.filter((x) => x.appid && !seen.has(x.appid) && seen.add(x.appid));
  db.exec("BEGIN");
  try {
    upsertBoard.run(board.key, board.name, ord);
    delSnapshot.run(date, board.key);
    rows.forEach((x, i) => {
      touchApp.run(x.appid, date, date);
      insRank.run(date, board.key, i + 1, x.appid, x.extra ? JSON.stringify(x.extra) : null);
    });
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return rows.length;
}

export function logRun(startedAt, ok, errors) {
  return Number(db.prepare(`INSERT INTO runs (started_at, finished_at, ok, failed, errors) VALUES (?, ?, ?, ?, ?)`)
    .run(startedAt, new Date().toISOString(), ok, errors.length, JSON.stringify(errors)).lastInsertRowid);
}
export function updateRun(id, ok, errors) {
  db.prepare(`UPDATE runs SET finished_at = ?, ok = ?, failed = ?, errors = ? WHERE id = ?`)
    .run(new Date().toISOString(), ok, errors.length, JSON.stringify(errors), id);
}
export const lastRun = () => db.prepare(`SELECT * FROM runs ORDER BY id DESC LIMIT 1`).get() ?? null;
export const latestDate = () => db.prepare(`SELECT MAX(date) AS d FROM ranks`).get()?.d ?? null;

// Khoá giữa các tiến trình (server, npm run steam, quy trình 08:30): mỗi lúc chỉ một lần lấy dữ liệu.
// Khoá của tiến trình đã chết, hoặc giữ quá 60 phút, coi như hết hạn.
const alive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
};
export function lockHolder(name) {
  const l = db.prepare(`SELECT * FROM locks WHERE name = ?`).get(name);
  if (!l || Date.now() - Date.parse(l.started_at) > 60 * 60e3 || !alive(l.pid)) return null;
  return l;
}
export function acquireLock(name) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const cur = lockHolder(name);
    if (cur && cur.pid !== process.pid) {
      db.exec("ROLLBACK");
      return false;
    }
    db.prepare(`INSERT OR REPLACE INTO locks (name, pid, started_at) VALUES (?, ?, ?)`).run(name, process.pid, new Date().toISOString());
    db.exec("COMMIT");
    return true;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export const releaseLock = (name) => db.prepare(`DELETE FROM locks WHERE name = ? AND pid = ?`).run(name, process.pid);
