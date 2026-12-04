// Tab phụ "Game tiềm năng" của Trung Quốc: game mới (phát hành gần đây, mới lên bảng, đang ở bảng game mới / đặt trước)
// hoặc đang tăng mạnh trong Bảng tổng hợp, so với ngày có dữ liệu gần nhất cách đây ít nhất POTENTIAL.compareDays ngày
// (quy trình hay chạy bù nên có ngày không có dữ liệu: so với ngày thật sự có, chia theo số ngày thật).
// Điểm 0-100 = trọng số × (điểm tổng hợp tăng thêm, điểm tổng hợp hiện tại, số nguồn có mặt, độ mới, độ hút trên TapTap).
import { db, latestDate, daysAgo } from "./db.mjs";
import { aggregate, aggregateOn } from "./queries.mjs";
import { NEW_GAMES, POTENTIAL } from "./config.mjs";

const parse = (s, fallback) => { try { return s ? JSON.parse(s) : fallback; } catch { return fallback; } };
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const boardSet = (cfg) => new Set(Object.entries(cfg).flatMap(([src, list]) => list.map((b) => `${src}/${b}`)));

export function chinaPotential(kind = "") {
  const P = POTENTIAL;
  const date = latestDate();
  if (!date) return { date: null, thenDate: null, items: [] };
  kind = kind === "app" || kind === "mini" ? kind : "";
  const firstDay = db.prepare(`SELECT MIN(date) AS d FROM ranks`).get().d;
  const thenDate = db.prepare(`SELECT MAX(date) AS d FROM ranks WHERE date <= ?`).get(daysAgo(P.compareDays, date)).d
    ?? (firstDay < date ? firstDay : null);
  const span = thenDate ? daysBetween(thenDate, date) : null;

  const now = aggregate(date, kind, Infinity).rows;
  const then = new Map();
  let thenSize = 0;
  if (thenDate) {
    const list = aggregateOn(thenDate, kind);
    thenSize = list.length;
    list.forEach((c, i) => then.set(c.key, { rank: i + 1, score: c.score }));
  }
  const newBoards = boardSet(NEW_GAMES.newBoards), reserveBoards = boardSet(NEW_GAMES.reserveBoards);
  const tap = new Map(db.prepare(`SELECT app_id, score, stats FROM apps WHERE source = 'taptap'`).all()
    .map((a) => [a.app_id, { score: a.score, ...parse(a.stats, {}) }]));

  const W = P.weights;
  const items = [];
  for (const r of now) {
    const prev = then.get(r.key);
    const gain = thenDate ? Math.round(r.score - (prev?.score ?? 0)) : null;
    const climb = thenDate ? (prev?.rank ?? thenSize + 1) - r.rank : null;
    const boards = r.members.map((m) => `${m.source}/${m.board}`);
    const onNewBoard = boards.some((b) => newBoards.has(b));
    const upcoming = boards.some((b) => reserveBoards.has(b)) || (!!r.released && r.released > date);
    const age = r.released && r.released <= date ? daysBetween(r.released, date) : null;
    const isNewRelease = age != null && age <= P.releaseDays;
    const known = r.firstSeen > firstDay;
    const daysOnChart = daysBetween(r.firstSeen, date);
    const discovered = known && daysOnChart <= P.freshDays;
    // TapTap: lượt theo dõi / đặt trước và điểm (thang 10) của thành viên TapTap trong cụm
    const t = r.members.filter((m) => m.source === "taptap").map((m) => tap.get(m.appId)).find(Boolean) ?? null;
    const old = age != null && age > P.oldDays;
    const isNewish = isNewRelease || discovered || onNewBoard || upcoming;
    // Game có mặt từ ngày đầu, không biết ngày phát hành: chỉ tính khi tăng rất mạnh (tránh game lớn đã có từ lâu)
    const candidate = !old && (isNewish || (gain != null && gain >= P.minGain && (known || gain >= P.minGain * 2)));
    if (!candidate) continue;
    items.push({
      ...r, gain, climb, thenRank: prev?.rank ?? null, age, isNewRelease, discovered, daysOnChart, onNewBoard, upcoming,
      tapScore: t?.score ?? null, fans: t?.fans ?? null, reserve: t?.reserve ?? null, testing: !!t?.labels?.includes?.("测试"),
    });
  }

  // Độ hút trên TapTap: phân vị của max(theo dõi, đặt trước) trong các game ứng viên có TapTap
  const hypeOf = (i) => Math.max(i.fans ?? 0, i.reserve ?? 0);
  const sorted = items.filter((i) => i.fans != null || i.reserve != null).map(hypeOf).sort((a, b) => a - b);
  for (const i of items) {
    const hype = i.fans != null || i.reserve != null
      ? (sorted.length > 1 ? sorted.filter((v) => v < hypeOf(i)).length / (sorted.length - 1) : 0.5) : 0.3;
    const fresh = i.isNewRelease ? clamp01(1 - i.age / P.releaseDays)
      : i.discovered ? Math.max(0.3, 1 - i.daysOnChart / P.freshDays) : i.onNewBoard || i.upcoming ? 0.5 : 0;
    const parts = {
      gain: clamp01((i.gain ?? 0) / 100),
      level: clamp01(i.score / 150),
      breadth: clamp01(i.members.length / 3),
      fresh,
      hype: clamp01(hype + (i.tapScore >= 8 ? 0.1 : 0)),
    };
    i.parts = parts;
    i.potential = Math.round(100 * (W.gain * parts.gain + W.level * parts.level + W.breadth * parts.breadth
      + W.fresh * parts.fresh + W.hype * parts.hype));
  }
  items.sort((a, b) => b.potential - a.potential);
  return {
    date, thenDate, span, kind,
    rules: { compareDays: P.compareDays, releaseDays: P.releaseDays, freshDays: P.freshDays, oldDays: P.oldDays, minGain: P.minGain, weights: W },
    total: items.length, items: items.slice(0, P.limit),
  };
}
