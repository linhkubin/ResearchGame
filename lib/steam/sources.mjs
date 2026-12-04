// Lấy dữ liệu Steam qua api.steampowered.com (store.steampowered.com bị chặn trên máy này).
// Các dịch vụ IStore*/ISteamCharts* nhận tham số dạng input_json, không cần key.
import { db, today } from "./db.mjs";
import { STEAM } from "./config.mjs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const context = () => ({ language: STEAM.language, country_code: STEAM.country });

// Mạng tới Steam hỏng hẳn (NET_DOWN_AFTER request liên tiếp lỗi mạng cả 3 lần): trong NET_DOWN_MS sau đó request báo lỗi
// ngay thay vì thử lại (mỗi request treo mất tới ~110 giây), để bước Steam của quy trình hằng ngày không vượt giới hạn thời
// gian (lib/daily.mjs). Lỗi HTTP không tính vì Steam vẫn trả lời.
const NET_DOWN_AFTER = 2, NET_DOWN_MS = 10 * 60 * 1000;
let netFails = 0, netDownUntil = 0;
const isNetError = (e) => e?.name === "TimeoutError" || e?.name === "AbortError" || /fetch failed/i.test(e?.message ?? "");

async function steam(path, input) {
  if (Date.now() < netDownUntil) throw new Error("Bỏ qua: không kết nối được Steam (các request trước đều lỗi mạng)");
  const url = `https://api.steampowered.com/${path}${input ? `?input_json=${encodeURIComponent(JSON.stringify(input))}` : ""}`;
  let last;
  // Thử lại 3 lần, chờ 5 rồi 15 giây (lỗi mạng thoáng qua). Lỗi DNS (nhà mạng chặn tên miền) thì thử lại không giúp được.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30000) });
      netFails = 0;
      if (!res.ok) throw new Error(`Steam HTTP ${res.status}`);
      return (await res.json()).response ?? {};
    } catch (e) {
      last = e;
      if (attempt < 2) await sleep(attempt === 0 ? 5000 : 15000);
    }
  }
  if (isNetError(last) && ++netFails >= NET_DOWN_AFTER) netDownUntil = Date.now() + NET_DOWN_MS;
  throw last;
}

// Danh sách appid của một bảng, theo thứ tự hạng. Trả về [{ appid, extra }]
export async function fetchBoard(b) {
  if (b.source === "weekly") {
    const r = await steam("IStoreTopSellersService/GetWeeklyTopSellers/v1",
      { country_code: STEAM.country, context: context(), page_start: 0, page_count: b.count });
    return (r.ranks ?? []).map((x) => ({ appid: x.appid, extra: { lastWeekRank: x.last_week_rank || null, weeks: x.consecutive_weeks ?? null } }));
  }
  if (b.source === "mostplayed") {
    const r = await steam("ISteamChartsService/GetMostPlayedGames/v1");
    return (r.ranks ?? []).map((x) => ({ appid: x.appid, extra: { peak: x.peak_in_game ?? null, lastWeekRank: x.last_week_rank || null } }));
  }
  const filters = { type_filters: { include_games: true } };
  if (b.released) filters.released_only = true;
  if (b.comingSoon) filters.coming_soon_only = true;
  if (b.tags?.length) filters.tagids_must_match = [{ tagids: b.tags }];
  const out = [];
  for (let start = 0; start < b.count; start += 100) {
    const r = await steam("IStoreQueryService/Query/v1",
      { query: { start, count: Math.min(100, b.count - start), sort: b.sort, filters }, context: context() });
    const ids = (r.ids ?? []).map((x) => ({ appid: x.appid }));
    out.push(...ids);
    if (ids.length < 100) break;
    await sleep(500);
  }
  return out;
}

const upApp = db.prepare(`
  UPDATE apps SET name = ?, short_desc = ?, developers = ?, publishers = ?, tagids = ?, release_date = ?, coming_soon = ?,
    release_msg = ?, price = ?, price_cents = ?, discount_pct = ?, is_free = ?, review_count = ?, review_pct = ?, review_label = ?,
    header = ?, capsule = ?, platforms = ?, trailers = ?, screenshots = ?, updated = ?, app_type = ?
  WHERE appid = ?`);
const ASSET = "https://shared.akamai.steamstatic.com/store_item_assets/";
const VIDEO = "https://video.akamai.steamstatic.com/store_trailers/";
const asset = (it, file) => (file && it.assets?.asset_url_format ? ASSET + it.assets.asset_url_format.replace("${FILENAME}", file) : null);

// Ngày ra của game sắp ra: coming_soon_display là kiểu hiển thị ("date_full", "date_month"…), không phải chữ.
// null = hiện ngày đầy đủ từ release_date.
function releaseMsg(rel, comingSoon) {
  if (rel.custom_release_date_message) return rel.custom_release_date_message;
  if (!comingSoon) return null;
  const d = rel.steam_release_date ? new Date(rel.steam_release_date * 1000) : null;
  switch (rel.coming_soon_display) {
    case "date_full": return d ? null : "Sắp ra";
    case "date_month": return d ? `Tháng ${d.getUTCMonth() + 1}/${d.getUTCFullYear()}` : "Sắp ra";
    case "date_quarter": return d ? `Quý ${Math.floor(d.getUTCMonth() / 3) + 1}/${d.getUTCFullYear()}` : "Sắp ra";
    case "date_year": return d ? `Năm ${d.getUTCFullYear()}` : "Sắp ra";
    case "text_tba": return "Chưa công bố";
    default: return "Sắp ra";
  }
}

// Chi tiết game (tên, tag, đánh giá, giá, ngày ra, ảnh, trailer) theo lô 100 appid
export async function fetchDetails(appids, onProgress = () => {}) {
  const date = today();
  let done = 0;
  for (let i = 0; i < appids.length; i += 100) {
    const ids = appids.slice(i, i + 100);
    const r = await steam("IStoreBrowseService/GetItems/v1", {
      ids: ids.map((appid) => ({ appid })), context: context(),
      data_request: { include_basic_info: true, include_tag_count: 20, include_reviews: true, include_release: true, include_assets: true,
        include_platforms: true, include_trailers: true, include_screenshots: true },
    });
    db.exec("BEGIN");
    try {
      for (const it of r.store_items ?? []) {
        if (!it.appid || it.success !== 1) continue;
        const rel = it.release ?? {};
        const rev = it.reviews?.summary_filtered ?? {};
        const bpo = it.best_purchase_option ?? {};
        const trailers = (it.trailers?.highlights ?? []).slice(0, 4).map((t) => ({
          name: t.trailer_name,
          thumb: t.screenshot_medium ? `${ASSET}steam/apps/${t.screenshot_medium}` : null,
          poster: t.screenshot_full ? `${ASSET}steam/apps/${t.screenshot_full}` : null,
          micro: (t.microtrailer ?? []).find((m) => m.type === "video/mp4")?.filename ? VIDEO + t.microtrailer.find((m) => m.type === "video/mp4").filename : null,
          hls: (t.adaptive_trailers ?? []).find((a) => a.encoding === "hls_h264")?.cdn_path
            ? VIDEO + t.adaptive_trailers.find((a) => a.encoding === "hls_h264").cdn_path : null,
        })).filter((t) => t.micro || t.hls);
        const shots = (it.screenshots?.all_ages_screenshots ?? []).slice(0, 6).map((s) => ASSET + s.filename);
        upApp.run(it.name ?? null, it.basic_info?.short_description ?? null,
          JSON.stringify((it.basic_info?.developers ?? []).map((d) => d.name)), JSON.stringify((it.basic_info?.publishers ?? []).map((d) => d.name)),
          JSON.stringify((it.tags ?? []).map((t) => t.tagid)),
          rel.steam_release_date ? new Date(rel.steam_release_date * 1000).toLocaleDateString("sv-SE") : null,
          it.is_coming_soon ? 1 : 0, releaseMsg(rel, it.is_coming_soon),
          bpo.formatted_final_price ?? (it.is_free ? "Free" : null), bpo.final_price_in_cents != null ? Number(bpo.final_price_in_cents) : null,
          bpo.discount_pct ?? null, it.is_free ? 1 : 0,
          rev.review_count ?? null, rev.percent_positive ?? null, rev.review_score_label ?? null,
          asset(it, it.assets?.header), asset(it, it.assets?.main_capsule),
          JSON.stringify({ windows: !!it.platforms?.windows, mac: !!it.platforms?.mac, linux: !!it.platforms?.steamos_linux, deck: it.platforms?.steam_deck_compat_category ?? null }),
          JSON.stringify(trailers), JSON.stringify(shots), date, it.type ?? null, it.appid);
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    done += ids.length;
    onProgress(done, appids.length);
    await sleep(500);
  }
}

// Tên tag (tiếng Anh) theo tagid
export async function fetchTags() {
  const r = await steam(`IStoreService/GetTagList/v1/?language=${STEAM.language}`);
  const up = db.prepare(`INSERT OR REPLACE INTO tags (tagid, name) VALUES (?, ?)`);
  db.exec("BEGIN");
  try {
    for (const t of r.tags ?? []) up.run(t.tagid, t.name);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return (r.tags ?? []).length;
}
