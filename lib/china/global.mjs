// Tab phụ "Chưa có ở Mỹ" của Trung Quốc: game Trung Quốc mới nổi (danh sách của tab Game tiềm năng, kể cả game sắp ra) đã
// có ở Mỹ / thị trường quốc tế chưa. Mỗi game được đối chiếu ba cách:
//  1. Cùng app: app App Store Trung Quốc có cùng id trên App Store Mỹ (iTunes lookup); app Android (应用宝, Xiaomi) có cùng
//     tên gói trên Google Play Mỹ.
//  2. Tên trùng / gần giống với game trong dữ liệu Chart Tracker (bảng xếp hạng + game mới của Mỹ, Việt Nam, Ấn Độ, Brazil,
//     Anh; game Steam). Tên Trung dịch sang tiếng Anh (bảng tr_en) rồi so theo từ.
//  3. Tìm trên App Store Mỹ theo tên tiếng Anh và tên gốc (iTunes Search API, không cần key).
// Kết quả tra mạng (1, 3) lưu ở bảng global_check, tra lại sau GLOBAL.recheckDays ngày; so khớp với dữ liệu sẵn có (2)
// tính lại mỗi lần vì dữ liệu đổi hằng ngày. Đây là ước lượng: game Trung ra quốc tế thường đổi tên hẳn, nên "chưa thấy"
// nghĩa là chưa tìm ra, không chắc chắn là chưa có.
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import gplay from "google-play-scraper";
import { db, today, daysAgo } from "./db.mjs";
import { chinaPotential } from "./potential.mjs";
import { en, translateManyEn } from "./translate.mjs";
import { GLOBAL } from "./config.mjs";
import { UA, sleep } from "./http.mjs";

db.exec(`CREATE TABLE IF NOT EXISTS global_check (
  key TEXT PRIMARY KEY, title TEXT, title_en TEXT, checked TEXT, same TEXT, matches TEXT
)`);

const DATA = join(import.meta.dirname, "..", "..", "data");
const parse = (s, fallback) => { try { return s ? JSON.parse(s) : fallback; } catch { return fallback; } };
const STOP = new Set(["the", "a", "an", "of", "and", "game", "games", "mobile", "online", "edition", "version", "official",
  "new", "hd", "3d", "2d", "tm", "for", "to", "in", "on", "my"]);
const HAS_CJK = /[㐀-鿿]/;
const tokens = (s) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
  .split(" ").filter((t) => t && !STOP.has(t));
// Tên tiếng Trung: so nguyên chuỗi đã bỏ dấu câu (không tách từ được)
const cjkKey = (s) => String(s ?? "").normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();

// Độ giống của hai tên: hệ số Dice trên tập từ (0..1). Tên tiếng Trung: trùng nguyên chuỗi = 1, chứa nhau = 0.8
function sim(a, b) {
  if (HAS_CJK.test(a) || HAS_CJK.test(b)) {
    const x = cjkKey(a), y = cjkKey(b);
    if (!x || !y) return 0;
    return x === y ? 1 : x.length >= 3 && y.length >= 3 && (x.includes(y) || y.includes(x)) ? 0.8 : 0;
  }
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const t of A) if (B.has(t)) n++;
  return dice(n, A.size, B.size);
}
// Chung n từ trong hai tên dài x, y từ. Tên một từ trùng nhau ("Hero") dễ trùng nhầm: tính mức "tương tự"; chỉ chung một từ
// thì không tính (tránh "Transformers: A New Age" ~ "Age of Origins")
function dice(n, x, y) {
  const d = (2 * n) / (x + y);
  if (Math.min(x, y) < 2) return d === 1 ? 0.7 : 0;
  return n < 2 ? 0 : d;
}

// Danh sách tên game ở thị trường quốc tế trong dữ liệu sẵn có
function openRO(file) { try { return new DatabaseSync(join(DATA, file), { readOnly: true }); } catch { return null; } }
function localIndex() {
  const out = [];
  const main = openRO("charts.db");
  if (main) {
    const seen = new Set();
    for (const a of main.prepare(`SELECT store, app_id, title, developer, url FROM apps`).all()) {
      seen.add(`${a.store}|${a.app_id}`);
      out.push({ title: a.title, developer: a.developer, url: a.url, where: a.store === "ios" ? "App Store (bảng xếp hạng)" : "Google Play (bảng xếp hạng)", appId: a.app_id, store: a.store });
    }
    for (const a of main.prepare(`SELECT store, app_id, title, developer, url FROM new_games`).all()) {
      if (seen.has(`${a.store}|${a.app_id}`)) continue;
      out.push({ title: a.title, developer: a.developer, url: a.url, where: a.store === "ios" ? "App Store (game mới)" : "Google Play (game mới)", appId: a.app_id, store: a.store });
    }
    main.close();
  }
  const steam = openRO("steam.db");
  if (steam) {
    for (const a of steam.prepare(`SELECT appid, name, developers FROM apps WHERE name IS NOT NULL`).all()) {
      out.push({ title: a.name, developer: parse(a.developers, [])[0] ?? null, url: `https://store.steampowered.com/app/${a.appid}`, where: "Steam" });
    }
    steam.close();
  }
  // Chỉ mục ngược: từ → các game có từ đó; tên tiếng Trung → các game cùng tên
  const byToken = new Map(), byCjk = new Map();
  out.forEach((x, i) => {
    x.cjk = HAS_CJK.test(x.title);
    if (x.cjk) { const k = cjkKey(x.title); if (k) (byCjk.get(k) ?? byCjk.set(k, []).get(k)).push(i); }
    x.n = new Set(tokens(x.title)).size;
    for (const t of new Set(tokens(x.title))) (byToken.get(t) ?? byToken.set(t, []).get(t)).push(i);
  });
  return { out, byToken, byCjk };
}
function localMatches(index, title, titleEn) {
  const res = new Map();
  for (const i of index.byCjk.get(cjkKey(title)) ?? []) res.set(i, 1);
  const A = new Set(tokens(titleEn));
  if (A.size) {
    const shared = new Map();
    for (const t of A) for (const i of index.byToken.get(t) ?? []) shared.set(i, (shared.get(i) ?? 0) + 1);
    for (const [i, n] of shared) {
      const d = dice(n, A.size, index.out[i].n);
      if (d >= GLOBAL.simSimilar && d > (res.get(i) ?? 0)) res.set(i, d);
    }
  }
  return [...res].map(([i, s]) => ({ ...index.out[i], sim: Math.round(s * 100) / 100 }));
}

// Ứng viên: game tiềm năng (đã ra / đang lên) + game sắp ra đứng đầu
function candidates() {
  const p = chinaPotential("");
  const list = [...p.items.map((r) => ({ ...r, list: "potential" })),
    ...(p.upcoming ?? []).slice(0, GLOBAL.upcoming).map((r) => ({ ...r, list: "upcoming" }))];
  return { date: p.date, list };
}

const getCheck = db.prepare(`SELECT * FROM global_check WHERE key = ?`);
const putCheck = db.prepare(`INSERT OR REPLACE INTO global_check (key, title, title_en, checked, same, matches) VALUES (?, ?, ?, ?, ?, ?)`);

async function itunes(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`iTunes HTTP ${res.status}`);
  return (await res.json()).results ?? [];
}
const isGame = (r) => r.primaryGenreName === "Games" || (r.genres ?? []).includes("Games");
const shortItunes = (r, how) => ({ title: r.trackName, developer: r.artistName, url: r.trackViewUrl, where: "App Store Mỹ", how });

// Tra mạng cho các game chưa tra hoặc đã tra quá recheckDays ngày. Trả về số game đã tra.
export async function runGlobalCheck(onProgress = () => {}, onError = () => {}) {
  const { list } = candidates();
  await translateManyEn(list.map((r) => r.title)).catch((e) => onError("dịch tên sang tiếng Anh", e));
  const since = daysAgo(GLOBAL.recheckDays);
  const todo = list.filter((r) => !(getCheck.get(r.key)?.checked >= since)).slice(0, GLOBAL.maxGames);
  let requests = 0;

  // 1a. App Store: cùng id trên App Store Mỹ (lookup gộp nhiều id một lần)
  const iosIds = [...new Set(todo.flatMap((r) => r.members.filter((m) => m.source === "ios").map((m) => m.appId)))];
  const inUs = new Map();
  for (let i = 0; i < iosIds.length; i += 100) {
    try {
      for (const x of await itunes(`https://itunes.apple.com/lookup?id=${iosIds.slice(i, i + 100).join(",")}&country=us`)) inUs.set(String(x.trackId), x);
    } catch (e) { onError("App Store Mỹ (lookup)", e); }
    requests++;
    await sleep(GLOBAL.delayMs);
  }

  let done = 0;
  for (const r of todo) {
    const titleEn = en(r.title);
    const same = [], found = [];
    for (const m of r.members) {
      if (m.source === "ios" && inUs.has(String(m.appId))) same.push(shortItunes(inUs.get(String(m.appId)), "cùng app trên App Store Mỹ"));
    }
    // 1b. Google Play: cùng tên gói (app Android Trung Quốc thường không lên Google Play, gói khác khi ra quốc tế)
    for (const m of r.members.filter((x) => (x.source === "tencent" || x.source === "xiaomi") && /^[a-z][\w.]+\.[\w.]+$/i.test(x.appId))) {
      try {
        const a = await gplay.app({ appId: m.appId, country: "us" });
        same.push({ title: a.title, developer: a.developer, url: a.url, where: "Google Play Mỹ", how: "cùng gói trên Google Play Mỹ" });
      } catch { /* không có trên Google Play Mỹ */ }
      requests++;
      await sleep(800);
    }
    // 3. Tìm trên App Store Mỹ theo tên tiếng Anh, và tên gốc khi không có bản App Store Trung Quốc
    const terms = [titleEn, r.members.some((m) => m.source === "ios") ? null : r.title].filter(Boolean);
    for (const term of terms) {
      try {
        const res = await itunes(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=us&entity=software&limit=15`);
        for (const x of res.filter(isGame)) {
          const s = Math.max(sim(r.title, x.trackName), titleEn ? sim(titleEn, x.trackName) : 0);
          if (s >= GLOBAL.simSimilar) found.push({ ...shortItunes(x, "tìm trên App Store Mỹ"), sim: Math.round(s * 100) / 100 });
        }
      } catch (e) { onError("App Store Mỹ (tìm)", e); }
      requests++;
      await sleep(GLOBAL.delayMs);
    }
    found.sort((a, b) => b.sim - a.sim);
    putCheck.run(r.key, r.title, titleEn, today(), JSON.stringify(same), JSON.stringify(found.slice(0, 5)));
    onProgress(++done, todo.length);
  }
  return { checked: done, requests };
}

// Dữ liệu tab: mỗi ứng viên kèm trạng thái ở Mỹ / quốc tế
export function chinaGlobal() {
  const { date, list } = candidates();
  if (!date) return { date: null, items: [] };
  const index = localIndex();
  const items = list.map((r) => {
    const titleEn = en(r.title);
    const c = getCheck.get(r.key);
    const same = parse(c?.same, []);
    const matches = parse(c?.matches, []).filter((m) => m.sim >= GLOBAL.simSimilar);
    // 2. So với dữ liệu sẵn có
    for (const x of localMatches(index, r.title, titleEn)) {
      matches.push({ title: x.title, developer: x.developer, url: x.url, where: x.where, how: "trong dữ liệu Chart Tracker", sim: x.sim });
    }
    // Bỏ trùng theo link, giữ độ giống cao nhất
    const byUrl = new Map();
    for (const m of matches.sort((a, b) => b.sim - a.sim)) if (!byUrl.has(m.url)) byUrl.set(m.url, m);
    const top = [...byUrl.values()].slice(0, 4);
    const best = top[0]?.sim ?? 0;
    const status = same.length ? "same" : best >= GLOBAL.simSame ? "name" : best >= GLOBAL.simSimilar ? "similar"
      : c ? "none" : "unchecked";
    return {
      key: r.key, list: r.list, title: r.title, titleVi: r.titleVi, titleEn, icon: r.icon, source: r.source, appId: r.appId,
      developer: r.developer, tagline: r.tagline, taglineVi: r.taglineVi, tags: r.tags, genres: r.genres, puzzle: r.puzzle,
      members: r.members, released: r.released, firstSeen: r.firstSeen, potential: r.potential,
      gain: r.gain ?? null, climb: r.climb ?? null, isNewRelease: r.isNewRelease ?? false, discovered: r.discovered ?? false,
      onNewBoard: r.onNewBoard ?? false, newEntry: r.newEntry ?? false, upcoming: r.list === "upcoming" || !!r.upcoming,
      fans: r.fans ?? null, reserve: r.reserve ?? null, tapScore: r.tapScore ?? null,
      global: { status, checked: c?.checked ?? null, same, matches: top },
    };
  });
  const count = (s) => items.filter((i) => i.global.status === s).length;
  return {
    date, rules: { simSame: GLOBAL.simSame, simSimilar: GLOBAL.simSimilar, recheckDays: GLOBAL.recheckDays },
    counts: { none: count("none"), similar: count("similar"), name: count("name"), same: count("same"), unchecked: count("unchecked") },
    items,
  };
}
