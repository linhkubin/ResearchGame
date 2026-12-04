// Truy vấn cho tab "Steam" (API /api/steam/… và bản xuất tĩnh)
import { db, latestDate, lastRun, daysAgo } from "./db.mjs";
import { STEAM, STEAM_LINKS } from "./config.mjs";

const parse = (s, fallback) => { try { return s ? JSON.parse(s) : fallback; } catch { return fallback; } };

// Tên tag theo tagid; đọc lại khi bảng tags còn trống (server mở trước lần lấy dữ liệu đầu tiên)
let tagNames = new Map();
function tagName(id) {
  if (!tagNames.size) tagNames = new Map(db.prepare(`SELECT tagid, name FROM tags`).all().map((t) => [t.tagid, t.name]));
  return tagNames.get(id) ?? null;
}

export function shape(a) {
  const tagids = parse(a.tagids, []);
  return {
    appid: a.appid, name: a.name ?? `App ${a.appid}`, desc: a.short_desc,
    developers: parse(a.developers, []), publishers: parse(a.publishers, []),
    tags: tagids.slice(0, 10).map((id) => ({ id, name: tagName(id) })).filter((t) => t.name),
    isPuzzle: tagids.includes(STEAM.puzzleTag),
    released: a.release_date, comingSoon: !!a.coming_soon, releaseMsg: a.release_msg,
    price: a.price, discount: a.discount_pct, isFree: !!a.is_free,
    reviews: a.review_count, reviewPct: a.review_pct, reviewLabel: a.review_label,
    header: a.header, capsule: a.capsule, platforms: parse(a.platforms, {}), trailers: parse(a.trailers, []),
    firstSeen: a.first_seen, lastSeen: a.last_seen,
  };
}

export function meta() {
  return {
    boards: db.prepare(`SELECT board AS key, name FROM boards ORDER BY ord`).all(),
    latest: latestDate(), lastRun: lastRun(), freshDays: STEAM.freshDays, links: STEAM_LINKS,
    dates: db.prepare(`SELECT DISTINCT date FROM ranks ORDER BY date DESC LIMIT 60`).all().map((r) => r.date),
  };
}

const boardStmt = db.prepare(`
  SELECT r.rank, r.extra, a.*, p.rank AS prev,
    (SELECT COUNT(*) FROM ranks x WHERE x.board = r.board AND x.appid = r.appid) AS days
  FROM ranks r
  JOIN apps a ON a.appid = r.appid
  LEFT JOIN ranks p ON p.date = ? AND p.board = r.board AND p.appid = r.appid
  WHERE r.date = ? AND r.board = ?
  ORDER BY r.rank`);

// Một bảng trong một ngày, so với snapshot liền trước của chính bảng đó
export function board(key, date) {
  date = date || db.prepare(`SELECT MAX(date) AS d FROM ranks WHERE board = ?`).get(key)?.d;
  if (!date) return { date: null, prevDate: null, rows: [] };
  const prevDate = db.prepare(`SELECT MAX(date) AS d FROM ranks WHERE board = ? AND date < ?`).get(key, date)?.d ?? null;
  const freshFrom = daysAgo(STEAM.freshDays, date);
  const rows = boardStmt.all(prevDate ?? "", date, key).map((r) => ({
    ...shape(r), rank: r.rank, extra: parse(r.extra, {}), prev: r.prev ?? null,
    delta: r.prev ? r.prev - r.rank : null, isNew: !!prevDate && !r.prev,
    isFresh: !!r.release_date && r.release_date >= freshFrom && !r.coming_soon, days: r.days,
  }));
  return { date, prevDate, rows };
}

// Trailer của mọi game trên các bảng mới nhất: game puzzle trước, rồi theo hạng tốt nhất
export function videos() {
  const date = latestDate();
  if (!date) return { date: null, items: [] };
  const rows = db.prepare(`
    SELECT a.*, GROUP_CONCAT(r.board) AS on_boards, MIN(r.rank) AS best FROM ranks r
    JOIN (SELECT board, MAX(date) AS d FROM ranks GROUP BY board) m ON m.board = r.board AND m.d = r.date
    JOIN apps a ON a.appid = r.appid
    GROUP BY a.appid`).all();
  const items = rows.map((a) => ({ ...shape(a), boards: String(a.on_boards).split(","), best: a.best }))
    .filter((a) => a.trailers.length)
    .sort((x, y) => y.isPuzzle - x.isPuzzle || x.best - y.best);
  return { date, items };
}

export function game(appid) {
  const a = db.prepare(`SELECT * FROM apps WHERE appid = ?`).get(appid);
  if (!a) return null;
  const history = db.prepare(`
    SELECT r.date, r.board, b.name, r.rank FROM ranks r JOIN boards b ON b.board = r.board
    WHERE r.appid = ? AND r.date >= ? ORDER BY b.ord, r.date`).all(appid, daysAgo(STEAM.historyDays));
  return { app: { ...shape(a), screenshots: parse(a.screenshots, []) }, history };
}

// Mọi game từng lên bảng (cho ô tìm kiếm và bản tĩnh)
export function searchIndex() {
  // Theo bảng ranks chứ không theo first_seen: lấy lại bảng trong ngày sẽ ghi đè snapshot, game rớt khỏi lần lấy sau không còn tính
  return db.prepare(`SELECT appid, name, developers, header, last_seen FROM apps WHERE name IS NOT NULL AND appid IN (SELECT appid FROM ranks)
    ORDER BY last_seen DESC`).all().map((a) => ({ appid: a.appid, name: a.name, developers: parse(a.developers, []), header: a.header, lastSeen: a.last_seen }));
}
export function search(q) {
  const needle = String(q ?? "").trim().toLowerCase();
  if (!needle) return [];
  return searchIndex().filter((a) => `${a.name} ${a.developers.join(" ")}`.toLowerCase().includes(needle)).slice(0, 60);
}
