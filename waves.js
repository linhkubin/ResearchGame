// "Làn sóng game" (#/waves, tab phụ của Tổng quan): ý tưởng đang được nhiều hãng làm theo cùng lúc. Dữ liệu: lib/waves.mjs (API /api/waves,
// bản công khai đọc data/waves.json). Hàm dùng chung (C) do public/app.js đưa vào.
import { outLinks } from "./links.js";

const $ = (s) => document.querySelector(s);
const dm = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");
const dts = (ts) => dm(new Date(ts * 1000).toLocaleDateString("sv-SE"));
const compact = new Intl.NumberFormat("vi", { notation: "compact", maximumFractionDigits: 1 });
const full = (n) => Number(n ?? 0).toLocaleString("vi-VN");
const NETS = {
  ig: { name: "Instagram", view: "instagram", unit: "lượt thích", url: (p) => `https://www.instagram.com/p/${p.id}/` },
  x: { name: "X", view: "x", unit: "lượt xem", url: (p) => `https://x.com/${encodeURIComponent(p.author)}/status/${p.id}` },
};
const SHOW = 6; // số game hiện sẵn, còn lại nằm trong "Xem thêm"
let seq = 0;

export async function showWaves(C) {
  const el = $("#view-waves"), my = ++seq;
  if (!el.innerHTML) el.innerHTML = `<div class="panel center muted">Đang tính…</div>`;
  const d = await C.api("/api/waves");
  if (my !== seq) return;
  if (!d?.date) { el.innerHTML = `<div class="panel center muted">Chưa có dữ liệu.</div>`; return; }
  const { esc } = C;

  const game = (g) => `<li><a class="row-link" href="${C.safeUrl(g.url)}" target="_blank" rel="noopener">${C.iconImg(g)}
    <div class="meta"><div class="title">${esc(g.title)}</div><div class="dev">${esc(g.developer)}</div>
      <div class="tags">${C.storeBadge(g.store)}<span class="tag">Ra ${dm(g.released)}</span>${g.usRank ? `<span class="tag up">#${g.usRank.rank} ${esc(g.usRank.chart)}</span>` : ""}${outLinks(g)}</div></div>
    <div class="right wv-size">${g.installs ? `<b>${full(g.installs)}</b><span>lượt cài</span>` : g.ratings ? `<b>${full(g.ratings)}</b><span>đánh giá</span>` : `<span>chưa có số</span>`}</div></a></li>`;
  const games = (w) => `<ul class="list">${w.list.slice(0, SHOW).map(game).join("")}</ul>${w.list.length > SHOW
    ? `<details class="wv-more"><summary>Xem thêm ${w.list.length - SHOW} game</summary><ul class="list">${w.list.slice(SHOW).map(game).join("")}</ul></details>` : ""}`;

  const social = (w) => Object.entries(NETS).map(([net, N]) => {
    const s = w.social?.[net];
    if (!s) return "";
    return `<div class="wv-net"><div><b>${N.name}</b> <span class="muted">${full(s.authors)} người đăng, ${s.total ? `${compact.format(s.total)} ${N.unit}, ` : ""}bài đầu ${dts(s.first)}${s.roblox ? `, ${s.roblox} bài về bản Roblox` : ""}</span></div>
      <div class="wv-posts">${s.top.map((p) => `<a href="${esc(N.url(p))}" target="_blank" rel="noopener noreferrer" title="${esc(`@${p.author} (${dts(p.created)}): ${p.text}`)}">
        ${p.cover ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(p.cover)}" alt="" onerror="this.remove()">` : ""}<em>${esc(p.text.slice(0, 70))}</em><i>${p.n ? `${net === "ig" ? "♥" : "▶"} ${compact.format(p.n)}` : `@${esc(p.author)}`}</i></a>`).join("")}</div></div>`;
  }).join("") || `<p class="muted">Chưa thấy bài Instagram / X nào về ý tưởng này trong số bài đã lấy.</p>`;

  const card = (w) => `<section class="panel wv-card">
    <div class="wv-head"><h2>${esc(w.name)}</h2>${w.kinds.map((k) => `<span class="tag">${esc(k)}</span>`).join("")}${w.also.length ? `<span class="muted">cùng nhóm: ${w.also.map(esc).join(", ")}</span>` : ""}</div>
    <p class="wv-sum"><b>${w.firms} hãng</b> ra game kiểu này trong ${d.span} ngày qua; ${d.base / 7} tuần trước đó ${w.before ? `có ${w.before} hãng` : "chưa có hãng nào"}.
      ${w.installs ? `Cả nhóm có <b>${full(w.installs)}</b> lượt cài trên Google Play. ` : ""}Game sớm nhất ra ${dm(w.firstRelease)}${w.shownAt ? `, web gom đủ ${d.minFirms} hãng ngày ${dm(w.shownAt)}` : ""}.
      <span class="muted" title="Game vừa ra 1-3 ngày có thể chưa được web tìm thấy nên tuần gần nhất thường thấp hơn thực tế">Theo tuần: ${w.last7} hãng trong 7 ngày qua, ${w.prev7} hãng 7 ngày trước đó.</span></p>
    <div class="wv-cols"><div><h3>Game trong nhóm</h3>${games(w)}</div><div><h3>Trên mạng xã hội</h3>${social(w)}</div></div>
  </section>`;

  const past = d.past.map((w) => `<tr><td><strong>${esc(w.name)}</strong>${w.kinds.length ? `<div class="muted">${w.kinds.map(esc).join(", ")}</div>` : ""}</td><td class="nowrap">${dm(w.firstRelease)} tới ${dm(w.end)}</td>
    <td class="num">${w.before}</td><td class="num"><strong>${w.firms}</strong></td><td class="num">${w.installs ? full(w.installs) : "–"}</td>
    <td class="hide-sm">${w.list.slice(0, 3).map((g) => `<a href="${C.safeUrl(g.url)}" target="_blank" rel="noopener">${esc(g.title)}</a>${g.usRank ? ` <span class="up">#${g.usRank.rank}</span>` : ""}`).join("<br>")}</td></tr>`).join("");

  el.innerHTML = `<div class="digest-head"><div><h2>Làn sóng game nhái</h2>
      <p class="hint">Ý tưởng mà nhiều hãng cùng ra game trong ${d.span} ngày qua, trong khi ${d.base / 7} tuần trước đó gần như chưa có. Tính từ tên các game mới ở cửa hàng Mỹ (Android + iOS), xếp theo số hãng, lượt cài và tiếng vang trên Instagram / X.
        Chỉ thấy được khi các hãng dùng chung chữ trong tên game; nhóm nào mỗi hãng đặt một tên khác hẳn thì không lộ ra ở đây.</p></div></div>
    ${d.waves.map(card).join("") || `<div class="panel center muted">${d.span} ngày qua không có ý tưởng nào được từ ${d.minFirms} hãng làm theo cùng lúc.</div>`}
    ${past ? `<section class="panel"><h2>Các làn sóng trước đó</h2><p class="hint">Tính lại tại các mốc cũ bằng cùng cách. Lượt cài là con số hôm nay, dùng để xem ý tưởng đó về sau có lớn lên không.</p>
      <div class="table-wrap"><table><thead><tr><th>Ý tưởng</th><th>Thời gian</th><th class="num">Hãng trước đó</th><th class="num">Hãng lúc rộ</th><th class="num">Lượt cài cả nhóm</th><th class="hide-sm">Game lớn nhất</th></tr></thead><tbody>${past}</tbody></table></div></section>` : ""}`;
}
