// Tóm tắt biến động theo tuần / tháng / quý (#/digest/<week|month|quarter>). Dữ liệu: lib/periods.mjs (API /api/period,
// bản công khai đọc data/period/<kỳ>.json).
import { outLinks } from "./links.js";

const $ = (s) => document.querySelector(s);
const dm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
let seq = 0;

export async function showPeriod(period, C) {
  const el = $("#view-period"), my = ++seq;
  el.innerHTML = `<div class="panel center muted">Đang tính…</div>`;
  const d = await C.api(`/api/period?p=${encodeURIComponent(period)}`);
  if (my !== seq) return;
  if (!d?.date) { el.innerHTML = `<div class="panel center muted">Chưa có dữ liệu.</div>`; return; }

  const row = (g, right, sub = "") => `<li><a class="row-link" href="${C.gameHref(g.store, g.appId)}">${C.iconImg(g)}
    <div class="meta"><div class="title">${C.esc(g.title)}</div><div class="dev">${C.esc(g.company)}${sub}</div><div class="tags">${outLinks(g)}</div></div>
    <div class="right">${right}</div></a></li>`;
  const list = (title, items, fn, hint) => `<div><h3 title="${C.esc(hint)}">${title}</h3><ul class="list">${items.length ? items.map(fn).join("") : `<li class="empty">Không có.</li>`}</ul></div>`;
  const change = (now, before) => {
    const x = Math.round((now - before) * 10) / 10;
    return x ? `<span class="tag ${x > 0 ? "up" : "down"}">${x > 0 ? "+" : ""}${x}</span>` : `<span class="tag">không đổi</span>`;
  };

  const sections = d.countries.map((c) => {
    if (!c.enough) return `<section class="panel"><h2>${C.esc(c.name)}</h2><p class="muted">Chưa đủ dữ liệu để so sánh.</p></section>`;
    const range = `${dm(c.cur.from)}–${dm(c.cur.to)} (${c.cur.days} ngày có dữ liệu) so với ${dm(c.prev.from)}–${dm(c.prev.to)} (${c.prev.days} ngày)`;
    const kinds = c.kinds.map((k) => `<tr><td>${C.esc(k.name)}</td><td class="num">${k.before}</td><td class="num"><strong>${k.now}</strong></td><td>${change(k.now, k.before)}</td></tr>`).join("");
    const firms = [...c.companiesUp, ...c.companiesDown].map((f) => `<tr><td>${C.esc(f.name)}</td><td class="num">${f.before}</td><td class="num"><strong>${f.now}</strong></td><td>${change(f.now, f.before)}</td></tr>`).join("");
    const table = (first, body) => `<div class="table-wrap"><table><thead><tr><th>${first}</th><th class="num">Trước</th><th class="num">Kỳ này</th><th></th></tr></thead><tbody>${body || `<tr><td class="muted center" colspan="4">Không có thay đổi đáng kể.</td></tr>`}</tbody></table></div>`;
    return `<section class="panel">
      <h2>${C.esc(c.name)}</h2>
      <p class="hint">${range}.${c.halves ? ` Chưa đủ dữ liệu cho ${C.esc(d.name)} trước, nên so nửa sau với nửa đầu của kỳ này.` : ""}</p>
      <h3>Đánh giá nhanh</h3>
      <ul class="pr-notes">${c.notes.map((n) => `<li>${C.esc(n)}</li>`).join("")}</ul>
      <div class="grid3 inner">
        <div><h3 title="Số game trung bình mỗi ngày trong top ${d.top} bảng Puzzle miễn phí, cộng cả hai store">Kiểu puzzle</h3>${table("Kiểu", kinds)}</div>
        <div><h3 title="Số vị trí trung bình mỗi ngày trên bảng miễn phí (Tất cả game + Puzzle, hai store)">Công ty lên / xuống</h3>${table("Công ty", firms)}</div>
        ${list("Vừa phát hành đã vào bảng", c.releases, (g) => row(g, `<div class="rankmove">#${g.rank}</div>`, g.released ? ` · ra ${dm(g.released)}` : ""), "Game có ngày phát hành nằm trong kỳ")}
      </div>
      <div class="grid3 inner">
        ${list("Mới chen vào", c.entered, (g) => row(g, `<div class="rankmove">#${g.rank}</div>`, ` · ${g.days}/${c.cur.days} ngày`), `Kỳ trước không có trong top ${d.top}`)}
        ${list("Tăng hạng mạnh", c.climbers, (g) => row(g, `<div class="rankmove">#${g.from} → #${g.to}</div>`), "Hạng trung bình hai kỳ, lên từ 10 bậc")}
        ${list("Rơi khỏi bảng", c.fallen, (g) => row(g, `<div class="rankmove">từng #${g.from}</div>`), `Trụ ít nhất nửa kỳ trước, kỳ này không còn trong top ${d.top}`)}
      </div>
    </section>`;
  }).join("");

  el.innerHTML = `<div class="digest-head"><div><h2>Xu hướng theo ${C.esc(d.name)}</h2>
    <p class="hint">${d.days} ngày tính lùi từ ${dm(d.date)}, so với ${d.days} ngày liền trước. Bảng miễn phí Tất cả game và Puzzle, top ${d.top}, gộp Android + iOS. Các câu đánh giá rút thẳng từ số liệu, không phải dự báo.</p></div></div>${sections}`;
}
