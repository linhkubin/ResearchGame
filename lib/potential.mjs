// Dữ liệu cho tab phụ "Game tiềm năng" và "Puzzle" của Android / iOS: mọi game đang có trên các bảng của một store ở
// một nước (bảng mới nhất của từng thể loại × loại bảng), kèm hạng tốt nhất, mức tăng so với POTENTIAL.compareDays
// ngày trước, lần đầu lên bảng ở nước đó, ngày phát hành và điểm tiềm năng. Trình duyệt tự lọc puzzle (public/puzzle.js).
import { db, today } from "./db.mjs";
import { CATEGORIES, COLLECTIONS, COUNTRIES, POTENTIAL } from "./config.mjs";
import { listNewGames } from "./newgames.mjs";

const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5);
const shiftDate = (d, days) => {
  const t = new Date(d + "T12:00:00");
  t.setDate(t.getDate() - days);
  return t.toLocaleDateString("sv-SE");
};
const clamp01 = (x) => Math.max(0, Math.min(1, x));
// "2016-03-10T09:18:21-07:00" (App Store) hoặc "2026-11-20" -> "YYYY-MM-DD"
const normDate = (d) => {
  if (!d) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(d)) return String(d).slice(0, 10);
  const t = new Date(d);
  return Number.isNaN(+t) ? null : t.toLocaleDateString("sv-SE");
};
const catName = (k) => CATEGORIES.find((c) => c.key === k)?.name ?? k;
const colName = (k) => COLLECTIONS.find((c) => c.key === k)?.name ?? k;

const latestStmt = db.prepare(`SELECT category, collection, MAX(date) AS d FROM ranks WHERE store = ? AND country = ? GROUP BY category, collection`);
const beforeStmt = db.prepare(`SELECT MAX(date) AS d FROM ranks WHERE store = ? AND country = ? AND category = ? AND collection = ? AND date <= ?`);
const earliestStmt = db.prepare(`SELECT MIN(date) AS d FROM ranks WHERE store = ? AND country = ? AND category = ? AND collection = ?`);
const rowsStmt = db.prepare(`SELECT rank, app_id FROM ranks WHERE store = ? AND country = ? AND category = ? AND collection = ? AND date = ? ORDER BY rank`);
// Lần đầu lên bảng (mọi thể loại) của từng app ở nước này
const firstSeenStmt = db.prepare(`SELECT app_id, MIN(date) AS f FROM ranks WHERE store = ? AND country = ? GROUP BY app_id`);
const startStmt = db.prepare(`SELECT MIN(date) AS d FROM ranks WHERE store = ? AND country = ?`);

export function platformData(store, country) {
  if (!COUNTRIES.some((c) => c.code === country)) country = "us";
  const P = POTENTIAL;
  const combos = latestStmt.all(store, country);
  if (!combos.length) return { store, country, date: null, items: [], rising: [] };
  const date = combos.reduce((m, c) => (c.d > m ? c.d : m), "");
  const dataStart = startStmt.get(store, country).d;

  // Hạng hiện tại và hạng cách đây compareDays ngày (snapshot gần nhất không muộn hơn mốc đó) của từng bảng
  const byApp = new Map();
  let compareDate = null;
  for (const c of combos) {
    const cur = rowsStmt.all(store, country, c.category, c.collection, c.d);
    const size = cur.length;
    const target = shiftDate(c.d, P.compareDays);
    const prevD = beforeStmt.get(store, country, c.category, c.collection, target).d
      ?? earliestStmt.get(store, country, c.category, c.collection).d;
    const hasPrev = prevD && prevD < c.d;
    if (hasPrev && (!compareDate || prevD < compareDate)) compareDate = prevD;
    const prev = new Map(hasPrev ? rowsStmt.all(store, country, c.category, c.collection, prevD).map((r) => [r.app_id, r.rank]) : []);
    for (const r of cur) {
      const a = byApp.get(r.app_id) ?? byApp.set(r.app_id, { charts: [] }).get(r.app_id);
      const before = hasPrev ? prev.get(r.app_id) ?? null : undefined;
      a.charts.push({
        category: c.category, collection: c.collection, name: `${catName(c.category)} · ${colName(c.collection)}`,
        rank: r.rank, size, prev: before ?? null,
        // Vào bảng sau mốc so sánh: tính như leo từ ngay dưới cuối bảng
        climb: before === undefined ? null : (before ?? size + 1) - r.rank,
      });
    }
  }

  const ids = [...byApp.keys()];
  const info = new Map();
  for (let i = 0; i < ids.length; i += 500) {
    const part = ids.slice(i, i + 500);
    for (const a of db.prepare(`SELECT app_id, title, developer, dev_id, icon, url, score, genre, released FROM apps
      WHERE store = ? AND app_id IN (${part.map(() => "?").join(",")})`).all(store, ...part)) info.set(a.app_id, a);
  }
  const firstSeen = new Map(firstSeenStmt.all(store, country).map((r) => [r.app_id, r.f]));
  // Ngày phát hành Google Play và đà tăng (phân vị lượt cài / đánh giá mỗi ngày) lấy từ tab Game mới của nước này
  const ng = listNewGames(country).items.filter((i) => i.store === store);
  const ngById = new Map(ng.map((i) => [i.appId, i]));
  // Ngày phát hành: App Store có sẵn trong bảng apps; Google Play lấy từ tab Game mới và bảng tra chi tiết ng_checked
  // (fillChartReleaseDates trong lib/newgames.mjs tra dần cho app trên bảng)
  const releasedOther = new Map([
    ...db.prepare(`SELECT app_id, released FROM ng_checked WHERE store = ? AND released IS NOT NULL`).all(store).map((r) => [r.app_id, r.released]),
    ...db.prepare(`SELECT app_id, released FROM new_games WHERE store = ? AND released IS NOT NULL`).all(store).map((r) => [r.app_id, r.released]),
  ]);

  const W = P.weights;
  const items = [];
  for (const [appId, a] of byApp) {
    const meta = info.get(appId) ?? {};
    const best = a.charts.reduce((m, c) => (c.rank < m.rank ? c : m), a.charts[0]);
    const climbs = a.charts.filter((c) => c.climb != null);
    const top = climbs.reduce((m, c) => (m && m.climb >= c.climb ? m : c), null);
    const climb = top ? top.climb : null;
    const climbNorm = climbs.length ? Math.max(...climbs.map((c) => c.climb / c.size)) : 0;
    const fs = firstSeen.get(appId) ?? date;
    // Lần đầu lên bảng đúng ngày đầu có dữ liệu: không biết thật sự lên bảng từ bao giờ
    const knownEntry = fs > dataStart;
    const daysOnChart = daysBetween(fs, date);
    const released = normDate(meta.released) || normDate(releasedOther.get(appId)) || normDate(ngById.get(appId)?.released) || null;
    const age = released ? daysBetween(released, date) : null;
    const isNewRelease = age != null && age >= 0 && age <= P.releaseDays;
    const isFreshEntry = knownEntry && daysOnChart <= P.freshDays;
    const n = ngById.get(appId);
    const momentum = n?.momentum ?? null;
    const established = (!knownEntry || daysOnChart > P.establishedDays) && !isNewRelease;
    // Game ra quá oldDays ngày (vd Brawl Stars tăng hạng nhờ sự kiện) không phải "tiềm năng"
    const old = age != null && age > P.oldDays;
    const candidate = !old && (isNewRelease || isFreshEntry
      || (climb != null && climb >= P.minClimb && (!established || climb >= P.minClimb * 2)));
    const fresh = isNewRelease ? clamp01(1 - age / P.releaseDays) : isFreshEntry ? Math.max(0.3, 1 - daysOnChart / P.freshDays) : 0;
    const parts = {
      climb: clamp01(climbNorm * 2),
      level: clamp01(1 - (best.rank - 1) / best.size),
      breadth: clamp01(a.charts.length / 3),
      fresh,
      momentum: momentum != null ? momentum / 100 : 0.4,
    };
    const score = Math.round(100 * (W.climb * parts.climb + W.level * parts.level + W.breadth * parts.breadth
      + W.fresh * parts.fresh + W.momentum * parts.momentum));
    items.push({
      store, appId, title: meta.title ?? appId, developer: meta.developer ?? "", devId: meta.dev_id ?? null, icon: meta.icon ?? null,
      url: meta.url ?? null, score: meta.score ?? null, genre: meta.genre ?? null, released, age,
      best: { rank: best.rank, size: best.size, name: best.name, category: best.category, collection: best.collection },
      charts: a.charts.sort((x, y) => x.rank - y.rank),
      inPuzzleChart: a.charts.some((c) => c.category === "puzzle"),
      climb, climbChart: top?.name ?? null, firstSeen: fs, knownEntry, daysOnChart, isNewRelease, isFreshEntry,
      momentum, installs: n?.installs ?? null, installsGain: n?.installsGain ?? null, ratingsGain: n?.ratingsGain ?? null,
      old, candidate, potential: score, parts,
    });
  }
  items.sort((x, y) => x.best.rank / x.best.size - y.best.rank / y.best.size);

  // Game mới chưa vào bảng nào của nước này nhưng đà tăng cao (phân vị lượt cài / đánh giá mỗi ngày trong tab Game mới)
  const rising = ng.filter((i) => !byApp.has(i.appId) && i.momentum >= P.minMomentum)
    .sort((x, y) => y.momentum - x.momentum || (y.installsPerDay ?? y.ratingsPerDay ?? 0) - (x.installsPerDay ?? x.ratingsPerDay ?? 0))
    .slice(0, 60)
    .map((i) => ({
      store, appId: i.appId, title: i.title, developer: i.developer, icon: i.icon, url: i.url, genre: i.genre,
      released: i.released, age: i.age, momentum: i.momentum, installs: i.installs, installsPerDay: i.installsPerDay,
      ratings: i.ratings, ratingsPerDay: i.ratingsPerDay, installsGain: i.installsGain, ratingsGain: i.ratingsGain, foundBy: i.foundBy,
    }));

  return {
    store, country, date, compareDate, dataStart, today: today(),
    rules: { compareDays: P.compareDays, releaseDays: P.releaseDays, freshDays: P.freshDays, establishedDays: P.establishedDays, oldDays: P.oldDays,
      minClimb: P.minClimb, minMomentum: P.minMomentum, weights: W, limit: P.limit },
    items, rising,
  };
}
