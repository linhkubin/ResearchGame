// Chỉ xuất lại bản tĩnh của tab "Steam" vào data/site/steam (không lấy dữ liệu mới): npm run steam-export
import { exportSite } from "./lib/steam/export.mjs";

const t = Date.now();
console.log(`Đã xuất ${exportSite().files} file vào data/site/steam trong ${((Date.now() - t) / 1000).toFixed(1)} giây.`);
process.exit(0);
