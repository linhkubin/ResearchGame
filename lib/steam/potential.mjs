// Tab phụ "Game tiềm năng" của Steam: game ra trong POTENTIAL.releaseDays ngày đang lên, và game sắp ra được chú ý.
// Đánh giá chỉ có số mới nhất (bảng app_stats bắt đầu lưu theo ngày từ 12/2026), nên tốc độ = số đánh giá / số ngày từ khi
// phát hành (số đánh giá trên Steam tỉ lệ khá đều với số bản bán). Bảng bán chạy tuần có sẵn số tuần trên bảng và hạng
// tuần trước do Steam trả (ranks.extra).
import { db, latestDate } from "./db.mjs";
import { STEAM, POTENTIAL } from "./config.mjs";
import { shape } from "./queries.mjs";

const parse = (s, fallback) => { try { return s ? JSON.parse(s) : fallback; } catch { return fallback; } };
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
// Game đã ra được xét khi có mặt ở một trong các bảng này (bảng sắp ra mắt chỉ dùng cho danh sách sắp ra). Độ phủ chỉ đếm
// bảng chung: bảng Puzzle là tập con của bảng chung lọc theo tag Puzzle.
const RELEASED_BOARDS = new Set(["topsellers", "trending", "mostplayed", "puzzle-top", "puzzle-new"]);
const BREADTH_BOARDS = new Set(["topsellers", "trending", "mostplayed"]);

export function steamPotential() {
  const P = POTENTIAL;
  const date = latestDate();
  if (!date) return { date: null, items: [], upcoming: [] };
  const prevDate = db.prepare(`SELECT MAX(date) AS d FROM ranks WHERE date < ?`).get(date)?.d ?? null;
  const names = new Map(db.prepare(`SELECT board, name FROM boards`).all().map((b) => [b.board, b.name]));
  const sizes = new Map(db.prepare(`SELECT board, COUNT(*) AS n FROM ranks WHERE date = ? GROUP BY board`).all(date).map((r) => [r.board, r.n]));
  const prev = new Map(prevDate ? db.prepare(`SELECT board, appid, rank FROM ranks WHERE date = ?`).all(prevDate)
    .map((r) => [`${r.board}|${r.appid}`, r.rank]) : []);

  const byApp = new Map();
  for (const r of db.prepare(`
    SELECT r.board, r.rank, r.extra, a.* FROM ranks r JOIN apps a ON a.appid = r.appid
    WHERE r.date = ? AND (a.app_type = 0 OR a.app_type IS NULL)`).all(date)) {
    const x = byApp.get(r.appid) ?? byApp.set(r.appid, { a: r, boards: [] }).get(r.appid);
    const p = prev.get(`${r.board}|${r.appid}`) ?? null;
    x.boards.push({ board: r.board, name: names.get(r.board) ?? r.board, rank: r.rank, size: sizes.get(r.board) ?? 100,
      prev: p, extra: parse(r.extra, {}) });
  }

  const W = P.weights;
  const items = [], upcoming = [];
  for (const { a, boards } of byApp.values()) {
    const g = shape(a);
    const tagids = parse(a.tagids, []);
    // Tag Puzzle chỉ đáng tin khi nằm trong 6 tag đầu (Steam xếp tag theo số người gắn; game kinh dị, hành động hay có
    // Puzzle ở cuối danh sách)
    const puzzle = tagids.slice(0, 6).includes(STEAM.puzzleTag);
    const base = { ...g, isPuzzle: puzzle, boards: boards.sort((x, y) => x.rank / x.size - y.rank / y.size) };
    if (a.coming_soon) {
      // Chấm theo hạng ở bảng chung "Sắp ra mắt được chú ý"; game chỉ có ở "Puzzle sắp ra mắt" (hẹp hơn, hạng dễ cao) bị
      // nhân puzzleOnlyFactor
      const general = boards.find((b) => b.board === "upcoming");
      const pz = boards.find((b) => b.board === "puzzle-upcoming");
      const best = general ?? pz;
      if (!best) continue;
      const climb = best.prev ? best.prev - best.rank : null;
      const UW = P.upcomingWeights;
      const score = UW.level * clamp01(1 - (best.rank - 1) / best.size) + UW.climb * clamp01((climb ?? 0) / 20 + 0.5);
      upcoming.push({ ...base, best: { board: best.board, name: best.name, rank: best.rank, size: best.size }, climb,
        puzzleRank: pz?.rank ?? null, puzzleOnly: !general,
        potential: Math.round(100 * score * (general ? 1 : P.puzzleOnlyFactor)) });
      continue;
    }
    const age = a.release_date && a.release_date <= date ? daysBetween(a.release_date, date) : null;
    if (age == null || age > P.releaseDays) continue;
    const on = boards.filter((b) => RELEASED_BOARDS.has(b.board));
    if (!on.length) continue;
    const top = boards.find((b) => b.board === "topsellers");
    // Mới vào top bán chạy tuần (Steam trả số tuần liên tiếp) hoặc tăng hạng so với tuần trước
    const newToTop = !!top && (top.extra.weeks == null || top.extra.weeks <= 2);
    const weekClimb = top?.extra.lastWeekRank ? top.extra.lastWeekRank - top.rank : null;
    const dayClimb = Math.max(0, ...on.map((b) => (b.prev ? b.prev - b.rank : 0)));
    const reviews = a.review_count ?? 0;
    items.push({
      ...base, age, reviews, reviewPct: a.review_pct, perDay: Math.round((reviews / Math.max(1, age)) * 10) / 10,
      best: { board: on[0].board, name: on[0].name, rank: on[0].rank, size: on[0].size },
      onTop: !!top, topRank: top?.rank ?? null, newToTop, weekClimb, dayClimb, peak: boards.find((b) => b.board === "mostplayed")?.extra.peak ?? null,
      breadthN: on.filter((b) => BREADTH_BOARDS.has(b.board)).length,
    });
  }

  // Tốc độ đánh giá: phân vị trong các ứng viên
  const rates = items.map((i) => i.perDay).sort((x, y) => x - y);
  for (const i of items) {
    const velocity = rates.length > 1 ? rates.filter((v) => v < i.perDay).length / (rates.length - 1) : 0.5;
    const quality = i.reviews >= P.minReviews ? clamp01(((i.reviewPct ?? 0) - 60) / 35) : 0.3;
    const climb = Math.max(i.newToTop ? 0.6 : 0, i.weekClimb ? clamp01(i.weekClimb / 40) : 0, clamp01(i.dayClimb / 30));
    i.parts = { velocity, quality, breadth: clamp01(i.breadthN / 3), climb, fresh: clamp01(1 - i.age / P.releaseDays) };
    i.potential = Math.round(100 * (W.velocity * velocity + W.quality * quality + W.breadth * i.parts.breadth
      + W.climb * climb + W.fresh * i.parts.fresh));
  }
  items.sort((x, y) => y.potential - x.potential);
  upcoming.sort((x, y) => y.potential - x.potential);
  return {
    date, prevDate,
    rules: { releaseDays: P.releaseDays, minReviews: P.minReviews, weights: W, upcomingWeights: P.upcomingWeights, puzzleOnlyFactor: P.puzzleOnlyFactor },
    items: items.slice(0, P.limit), upcoming: upcoming.slice(0, P.limit),
  };
}
