// Nút "YouTube" và "Store" trong ô game. Cả ô game đã là một thẻ <a> (mở trang chi tiết) nên không lồng thêm <a> được:
// dùng <span data-open> và một bộ nghe chung mở tab mới, không để cú bấm lan ra ô game.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const btn = (url, text, title) => `<span class="tag link" role="link" tabindex="0" data-open="${esc(url)}" title="${esc(title)}">${text} ↗</span>`;

export const youtubeUrl = (title) => `https://www.youtube.com/results?search_query=${encodeURIComponent(title ?? "")}`;
const storeUrl = (a) => (/^https:\/\//.test(a.url ?? "") ? a.url
  : a.store === "ios" ? `https://apps.apple.com/us/app/id${encodeURIComponent(a.appId)}`
    : `https://play.google.com/store/apps/details?id=${encodeURIComponent(a.appId)}`);

export const ytLink = (title) => btn(youtubeUrl(title), "YouTube", `Tìm "${title}" trên YouTube`);
export const outLinks = (a) => ytLink(a.title) + btn(storeUrl(a), "Store", a.store === "ios" ? "Mở trên App Store" : "Mở trên Google Play");

function open(e) {
  const el = e.target.closest?.("[data-open]");
  if (!el || (e.type === "auxclick" && e.button !== 1) || (e.type === "keydown" && e.key !== "Enter")) return;
  e.preventDefault();
  e.stopPropagation();
  if (el.dataset.open.startsWith("#")) location.hash = el.dataset.open; // mở trang khác của chính web này
  else window.open(el.dataset.open, "_blank", "noopener");
}
for (const type of ["click", "auxclick", "keydown"]) document.addEventListener(type, open, true);
