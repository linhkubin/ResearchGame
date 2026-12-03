// Lấy dữ liệu tab "Steam" rồi xuất bản tĩnh vào data/site/steam: npm run steam
// (node steam-daily.mjs --no-export: chỉ lấy dữ liệu, không đụng data/site)
// Quy trình 08:30 (lib/daily.mjs, bước "steam") chạy file này trong tiến trình con có giới hạn thời gian.
import { runDaily, dailyStatus } from "./lib/steam/daily.mjs";

const stamp = () => new Date().toLocaleString("vi-VN");
const timer = setInterval(() => {
  if (dailyStatus.detail) console.log(`[${stamp()}]   ${dailyStatus.step}: ${dailyStatus.detail}`);
}, 15000);

console.log(`[${stamp()}] Bắt đầu lấy dữ liệu Steam`);
const ran = await runDaily((msg) => console.log(`[${stamp()}] ${msg}`), { skipExport: process.argv.includes("--no-export") });
clearInterval(timer);
if (ran) console.log(`[${stamp()}] Xong${dailyStatus.errors.length ? ` (${dailyStatus.errors.length} lỗi)` : ""}`);
process.exit(0);
