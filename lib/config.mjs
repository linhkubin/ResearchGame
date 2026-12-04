// Cấu hình theo dõi. Sửa danh sách dưới đây rồi khởi động lại server.

export const PORT = 4317;

// Số app lấy mỗi bảng xếp hạng. Thực tế store chỉ trả tối đa:
// Google Play 200 (một số bảng ít hơn), App Store 100 (Apple giới hạn dù thư viện cho xin 200)
export const NUM = 200;

// Số ngày hiển thị trên sparkline
export const SPARK_DAYS = 14;

export const STORES = [
  { key: "gplay", name: "Google Play" },
  { key: "ios", name: "App Store" },
];

export const COUNTRIES = [
  { code: "us", name: "Mỹ" },
  { code: "vn", name: "Việt Nam" },
  { code: "in", name: "Ấn Độ" },
  { code: "br", name: "Brazil" },
  { code: "gb", name: "Anh" },
];

// gplay / ios: tên hằng số trong thư viện scraper; null = store đó không có mục này
export const CATEGORIES = [
  { key: "all", name: "Tất cả game", gplay: "GAME", ios: "GAMES" },
  { key: "puzzle", name: "Puzzle", gplay: "GAME_PUZZLE", ios: "GAMES_PUZZLE" },
  { key: "casual", name: "Casual", gplay: "GAME_CASUAL", ios: null },
  { key: "arcade", name: "Arcade", gplay: "GAME_ARCADE", ios: "GAMES_ARCADE" },
];

export const COLLECTIONS = [
  { key: "free", name: "Top miễn phí", gplay: "TOP_FREE", ios: "TOP_FREE_IOS" },
  { key: "grossing", name: "Top doanh thu", gplay: "GROSSING", ios: "TOP_GROSSING_IOS" },
];

// Nguồn tin ngành. type "rss" (RSS/Atom) hoặc "sensortower" (trang blog, không có RSS).
// mobileOnly: nguồn tổng hợp cả PC/console, chỉ giữ bài có nhắc tới mobile.
export const NEWS_SOURCES = [
  { key: "mobilegamer", name: "mobilegamer.biz", type: "rss", url: "https://mobilegamer.biz/feed/" },
  { key: "gdr", name: "GameDev Reports", type: "rss", url: "https://gamedevreports.substack.com/feed" },
  { key: "sensortower", name: "Sensor Tower", type: "sensortower", url: "https://sensortower.com/blog" },
  { key: "naavik", name: "Naavik", type: "rss", url: "https://naavik.co/feed/" },
  { key: "dof", name: "Deconstructor of Fun", type: "rss", url: "https://www.deconstructoroffun.com/blog?format=rss" },
  { key: "lancaric", name: "Lancaric (UA/Playable)", type: "rss", url: "https://lancaric.substack.com/feed" },
  { key: "bog", name: "Business of Games", type: "rss", url: "https://businessofgames.icartic.com/feed" },
  { key: "pocketgamer", name: "Pocket Gamer", type: "rss", url: "https://www.pocketgamer.com/news/index.rss" },
  { key: "gamedeveloper", name: "Game Developer", type: "rss", url: "https://www.gamedeveloper.com/rss.xml", mobileOnly: true },
  { key: "gibiz", name: "GamesIndustry.biz", type: "rss", url: "https://www.gamesindustry.biz/feed", mobileOnly: true },
];

// Bỏ tin cũ hơn số ngày này
export const NEWS_MAX_AGE_DAYS = 120;
// Chu kỳ tự làm mới tin khi server chạy
export const NEWS_REFRESH_HOURS = 3;

// Nhà phát hành theo dõi sẵn. gplay/ios: regex khớp đúng tên tài khoản nhà phát hành trên store
// (một studio có thể có nhiều tài khoản, vd Lion Studios / Lion Studios Plus).
export const PUBLISHER_SEEDS = [
  { name: "Voodoo", gplay: /^VOODOO$/i, ios: /^Voodoo$/i },
  { name: "Rollic Games", gplay: /^Rollic Games$/i, ios: /^Rollic Games$/i },
  { name: "Supersonic", gplay: /^Supersonic Studios LTD$/i, ios: /^Supersonic Studios LTD$/i },
  { name: "SayGames", gplay: /^SayGames Ltd$/i, ios: /^SayGames LTD$/i },
  { name: "CrazyLabs", gplay: /^CrazyLabs LTD$/i, ios: /^Crazy Labs$/i },
  { name: "Homa", gplay: /^Homa$/i, ios: /^HOMA GAMES$/i },
  { name: "Lion Studios", gplay: /^Lion Studios( Plus)?$/i, ios: /^Lion Studios( Plus)?$/i },
  { name: "Grand Games", gplay: /^Grand Games A\.Ş\.$/i, ios: /^Grand Games A\.Ş\.$/i },
  { name: "Learnings (Oakever Games)", term: "Oakever Games", gplay: /^Oakever Games$/i, ios: /^Oakever Games$/i },
  { name: "Dream Games", gplay: /^Dream Games(, Ltd\.)?$/i, ios: /^Dream Games(, Ltd\.)?$/i },
  { name: "Peak", term: "Peak Games", gplay: /^Peak$/i, ios: /^Peak( Games)?$/i },
  { name: "Century Games", gplay: /^Century Games (Innovation )?Pte\. Ltd\.$/i, ios: /^Century Games (Innovation )?Pte\. Ltd\.$/i },
  { name: "Easybrain", gplay: /^Easybrain$/i, ios: /^Easybrain Ltd$/i },
  { name: "Lumi Games", gplay: /^Lumi Games$/i, ios: /^Lumi Games$/i },
  { name: "ABI Games", gplay: /^ABI GAMES PTE\. LTD\.$/i, ios: /^(ABI GLOBAL LTD\.|ABIGAMES PTE\. LTD)$/i },
  { name: "Miniclip", gplay: /^Miniclip\.com$/i, ios: /^Miniclip\.com$/i },
];
// Số app tối đa lấy mỗi nhà phát hành
export const PUBLISHER_MAX_APPS = 120;

// Giờ chạy quy trình hằng ngày (lấy chart, nhà phát hành, tin, tạo tóm tắt)
export const DAILY_TIME = "08:30";
// Quốc gia đưa vào bản tóm tắt mỗi sáng
export const DIGEST_COUNTRIES = ["us", "vn"];

// Đăng bản web tĩnh (chỉ đọc) lên GitHub Pages sau mỗi lần chạy quy trình hằng ngày.
// Bản tĩnh được xuất vào data/site rồi force-push lên nhánh `branch` của `repo`.
export const PUBLISH = {
  enabled: true,
  repo: "https://github.com/linhkubin/ResearchGame.git",
  branch: "gh-pages",
  // Chỉ xuất trang chi tiết cho game có trong chart trong số ngày này
  gameDays: 60,
};

// Game mới phát hành chưa vào top (tab Game mới). Quét riêng từng store theo từ khoá thể loại:
// App Store qua iTunes Search API (tối đa 200 kết quả mỗi từ khoá), Google Play qua tìm kiếm (~30-50 kết quả)
// rồi lan theo "game tương tự" của chính các game mới tìm được.
export const NEW_GAMES = {
  daily: true,
  // Chỉ giữ game phát hành trong số ngày này
  days: 60,
  // Quét riêng từng nước (kết quả tìm kiếm và số đánh giá App Store khác nhau theo nước). Google Play: lượt cài là số
  // toàn cầu nên mỗi app chỉ tra chi tiết một lần cho mọi nước.
  countries: ["us", "vn", "in", "br", "gb"],
  terms: [
    "sort puzzle", "color sort", "water sort", "ball sort", "block puzzle", "block blast", "merge", "match 3",
    "tile match", "triple match", "jam puzzle", "bus jam", "parking jam", "arrow puzzle", "screw puzzle",
    "nuts bolts", "hexa sort", "yarn puzzle", "idle", "tycoon", "simulator", "runner", "io game", "survival",
    "shooter", "tower defense", "solitaire", "mahjong", "word game", "sudoku", "brain test", "find differences",
    "hidden object", "cooking", "decorate", "farm", "card game", "rpg", "strategy", "puzzle game",
  ],
  // Google Play: mỗi nước lan theo "game tương tự" của bao nhiêu game mới (lượt cài cao nhất trước)
  similarSeeds: 40,
  // Giới hạn số app tra chi tiết mỗi lần chạy (Google Play, cộng mọi nước), tránh bị chặn
  maxLookups: 5000,
};

// Tab phụ "Game tiềm năng" của Android / iOS (lib/potential.mjs): game mới lên bảng hoặc mới phát hành đang tăng nhanh.
// Điểm 0-100 = trọng số × (tăng hạng so với compareDays ngày trước, hạng hiện tại, số bảng có mặt, độ mới, đà tăng
// lượt cài / đánh giá của tab Game mới). Game đã có mặt trên bảng của nước đó lâu hơn establishedDays ngày mà không tăng
// hạng thì không tính (đã thành game lớn, không còn là "tiềm năng").
export const POTENTIAL = {
  compareDays: 7,
  // Game phát hành trong số ngày này được coi là mới (App Store có sẵn ngày phát hành; Google Play lấy từ tab Game mới)
  releaseDays: 90,
  // Lần đầu lên bảng của nước đó trong số ngày này được coi là "mới lên bảng"
  freshDays: 30,
  establishedDays: 45,
  // Game ra lâu hơn số ngày này không tính là tiềm năng dù tăng hạng
  oldDays: 365,
  // Tăng ít nhất số bậc này (hạng tốt nhất) trong compareDays ngày thì vẫn tính dù không còn mới
  minClimb: 30,
  weights: { climb: 0.35, level: 0.2, breadth: 0.15, fresh: 0.15, momentum: 0.15 },
  // Game mới chưa vào bảng: đà tăng (phân vị trong tab Game mới) từ mức này
  minMomentum: 85,
  limit: 150,
};

// Mọi tổ hợp store × quốc gia × thể loại × bảng mà store hỗ trợ
export function allCombos() {
  const combos = [];
  for (const s of STORES)
    for (const c of COUNTRIES)
      for (const cat of CATEGORIES) {
        if (!cat[s.key]) continue;
        for (const col of COLLECTIONS)
          combos.push({ store: s.key, country: c.code, category: cat.key, collection: col.key });
      }
  return combos;
}
