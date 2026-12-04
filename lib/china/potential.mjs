// Tab phụ "Game tiềm năng" của Trung Quốc, hai danh sách:
//  items: game trong Bảng tổng hợp mới phát hành, mới lên bảng, đang ở bảng game mới, hoặc điểm tổng hợp tăng mạnh, so
//    với ngày có dữ liệu gần nhất cách đây ít nhất POTENTIAL.compareDays ngày (quy trình hay chạy bù nên có ngày không
//    có dữ liệu: so với ngày thật sự có, chia theo số ngày thật).
//    Điểm 0-100 = trọng số × (điểm tổng hợp tăng thêm, điểm tổng hợp hiện tại, số nguồn có mặt, độ mới, độ hút trên TapTap).
//  upcoming: game chưa ra trên bảng đặt trước (TapTap 预约, 应用宝 预约), Bảng tổng hợp không tính các bảng này.
//    Điểm 0-100 = trọng số × (hạng trên bảng đặt trước, độ hút trên TapTap, mức tăng hạng trên bảng đó).
import { db, latestDate, daysAgo } from "./db.mjs";
import { aggregate, aggregateOn, withGenres, reserveRows, nameKey } from "./queries.mjs";
import { SOURCES, NEW_GAMES, POTENTIAL } from "./config.mjs";

const parse = (s, fallback) => { try { return s ? JSON.parse(s) : fallback; } catch { return fallback; } };
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const KIND = Object.fromEntries(SOURCES.map((s) => [s.key, s.kind]));
const inList = (cfg, r) => (cfg[r.source] ?? []).includes(r.board);
// Độ hút trên TapTap: max(theo dõi, đặt trước); phân vị trong danh sách, game không có trên TapTap tính 0.3
const hypeOf = (i) => Math.max(i.fans ?? 0, i.reserve ?? 0);
const hasHype = (i) => i.fans != null || i.reserve != null;
function hypeScores(list) {
  const sorted = list.filter(hasHype).map(hypeOf).sort((a, b) => a - b);
  return (i) => (hasHype(i) ? (sorted.length > 1 ? sorted.filter((v) => v < hypeOf(i)).length / (sorted.length - 1) : 0.5) : 0.3);
}

export function chinaPotential(kind = "") {
  const P = POTENTIAL;
  const date = latestDate();
  if (!date) return { date: null, thenDate: null, items: [], upcoming: [] };
  kind = kind === "app" || kind === "mini" ? kind : "";
  const firstDay = db.prepare(`SELECT MIN(date) AS d FROM ranks`).get().d;
  const thenDate = db.prepare(`SELECT MAX(date) AS d FROM ranks WHERE date <= ?`).get(daysAgo(P.compareDays, date)).d
    ?? (firstDay < date ? firstDay : null);
  const span = thenDate ? daysBetween(thenDate, date) : null;

  // Thể loại tính trên mọi nguồn của cụm như Bảng tổng hợp (withGenres), không chỉ game dẫn đầu
  const now = withGenres(aggregate(date, kind, Infinity)).rows;
  const then = new Map();
  let thenSize = 0;
  if (thenDate) {
    const list = aggregateOn(thenDate, kind);
    thenSize = list.length;
    list.forEach((c, i) => then.set(c.key, { rank: i + 1, score: c.score }));
  }
  // App đang ở bảng game mới / bảng đặt trước hôm nay. aggregateOn chỉ giữ bảng điểm cao nhất của mỗi nguồn (game vừa ở
  // bảng hot vừa ở bảng mới chỉ còn bảng hot) và bỏ hẳn bảng đặt trước, nên tra thẳng bảng ranks.
  const newSet = new Set(), reserveSet = new Set();
  for (const r of db.prepare(`SELECT source, board, app_id FROM ranks WHERE date = ?`).all(date)) {
    if (inList(NEW_GAMES.newBoards, r)) newSet.add(`${r.source}|${r.app_id}`);
    if (inList(NEW_GAMES.reserveBoards, r)) reserveSet.add(`${r.source}|${r.app_id}`);
  }
  const onSet = (set, r) => r.members.some((m) => set.has(`${m.source}|${m.appId}`));
  // TapTap: lượt theo dõi / đặt trước, điểm (thang 10), nhãn; theo app và theo tên (cho game chỉ có ở 应用宝)
  const tap = new Map(), tapByName = new Map();
  for (const a of db.prepare(`SELECT app_id, title, score, stats, last_seen FROM apps WHERE source = 'taptap'`).all()) {
    const t = { score: a.score, ...parse(a.stats, {}), lastSeen: a.last_seen };
    tap.set(a.app_id, t);
    const k = nameKey(a.title);
    if (k && !(tapByName.get(k)?.lastSeen > t.lastSeen)) tapByName.set(k, t);
  }
  const tapOf = (r) => r.members.filter((m) => m.source === "taptap").map((m) => tap.get(m.appId)).find(Boolean)
    ?? tapByName.get(r.key) ?? null;
  const tapFields = (t) => ({
    tapScore: t?.score ?? null, fans: t?.fans ?? null, reserve: t?.reserve ?? null, testing: !!t?.labels?.includes?.("测试"),
  });

  const W = P.weights;
  const items = [];
  for (const r of now) {
    const prev = then.get(r.key);
    const gain = thenDate ? Math.round(r.score - (prev?.score ?? 0)) : null;
    const climb = thenDate ? (prev?.rank ?? thenSize + 1) - r.rank : null;
    const onNewBoard = onSet(newSet, r);
    // Biết ngày phát hành thì theo ngày đó; không thì theo việc đang ở bảng đặt trước
    const upcoming = r.released ? r.released > date : onSet(reserveSet, r);
    const age = r.released && r.released <= date ? daysBetween(r.released, date) : null;
    const isNewRelease = age != null && age <= P.releaseDays;
    const known = r.firstSeen > firstDay;
    const daysOnChart = daysBetween(r.firstSeen, date);
    const discovered = known && daysOnChart <= P.freshDays;
    const old = age != null && age > P.oldDays;
    const isNewish = isNewRelease || discovered || onNewBoard || upcoming;
    // Game có mặt từ ngày đầu, không biết ngày phát hành: chỉ tính khi tăng rất mạnh (tránh game lớn đã có từ lâu)
    const candidate = !old && (isNewish || (gain != null && gain >= P.minGain && (known || gain >= P.minGain * 2)));
    if (!candidate) continue;
    // TapTap của chính cụm (không tra theo tên: cụm trong Bảng tổng hợp đã gộp TapTap nếu game có trên đó)
    const t = r.members.filter((m) => m.source === "taptap").map((m) => tap.get(m.appId)).find(Boolean) ?? null;
    items.push({
      ...r, gain, climb, thenRank: prev?.rank ?? null, age, isNewRelease, discovered, daysOnChart, onNewBoard, upcoming,
      ...tapFields(t),
    });
  }
  const hype = hypeScores(items);
  for (const i of items) {
    const fresh = i.isNewRelease ? clamp01(1 - i.age / P.releaseDays)
      : i.discovered ? Math.max(0.3, 1 - i.daysOnChart / P.freshDays) : i.onNewBoard || i.upcoming ? 0.5 : 0;
    const parts = {
      gain: clamp01((i.gain ?? 0) / 100),
      level: clamp01(i.score / 150),
      breadth: clamp01(i.members.length / 3),
      fresh,
      hype: clamp01(hype(i) + (i.tapScore >= 8 ? 0.1 : 0)),
    };
    i.parts = parts;
    i.potential = Math.round(100 * (W.gain * parts.gain + W.level * parts.level + W.breadth * parts.breadth
      + W.fresh * parts.fresh + W.hype * parts.hype));
  }
  items.sort((a, b) => b.potential - a.potential);

  // Sắp ra mắt: hạng trên bảng đặt trước (members[0] là bảng tốt nhất), so với hạng trên chính bảng đó ở thenDate
  const rankThen = new Map(thenDate ? db.prepare(`SELECT source, board, app_id, rank FROM ranks WHERE date = ?`).all(thenDate)
    .filter((r) => inList(NEW_GAMES.reserveBoards, r)).map((r) => [`${r.source}|${r.app_id}|${r.board}`, r.rank]) : []);
  const UW = P.upcomingWeights;
  const upcoming = reserveRows(date).filter((r) => !kind || r.members.some((m) => KIND[m.source] === kind)).map((r) => {
    const m = r.members[0];
    const thenRank = rankThen.get(`${m.source}|${m.appId}|${m.board}`) ?? null;
    return {
      ...r, thenRank, climb: thenRank ? thenRank - m.rank : null, newEntry: !!thenDate && !thenRank, ...tapFields(tapOf(r)),
    };
  });
  const upHype = hypeScores(upcoming);
  for (const i of upcoming) {
    // Có mặt ở cả TapTap và 应用宝 thì cộng thêm
    const level = clamp01(1 - i.best + (i.members.length > 1 ? 0.15 : 0));
    const move = i.newEntry ? 0.7 : i.climb == null ? 0.5 : clamp01(0.5 + i.climb / 30);
    i.parts = { level, hype: upHype(i), climb: move };
    i.potential = Math.round(100 * (UW.level * level + UW.hype * i.parts.hype + UW.climb * move));
  }
  upcoming.sort((a, b) => b.potential - a.potential);

  return {
    date, thenDate, span, kind,
    rules: {
      compareDays: P.compareDays, releaseDays: P.releaseDays, freshDays: P.freshDays, oldDays: P.oldDays, minGain: P.minGain,
      weights: W, upcomingWeights: UW,
    },
    total: items.length, items: items.slice(0, P.limit),
    upcomingTotal: upcoming.length, upcoming: upcoming.slice(0, P.limit),
  };
}
