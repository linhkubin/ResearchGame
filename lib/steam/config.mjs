// Cấu hình tab "Steam": game trên Steam toàn cầu (cửa hàng Mỹ), không liên quan tab Trung Quốc.
// store.steampowered.com bị chặn trên máy này (nhà mạng), nên mọi dữ liệu lấy qua api.steampowered.com (không cần key):
// IStoreTopSellersService, ISteamChartsService, IStoreQueryService, IStoreBrowseService, IStoreService. Ảnh và trailer lấy
// từ máy chủ steamstatic (video cho phép phát từ trang khác: Access-Control-Allow-Origin *).

export const STEAM = {
  country: "US",
  language: "english",
  // Tag Puzzle của Steam
  puzzleTag: 1664,
  // Game phát hành trong số ngày này được gắn nhãn "mới ra"
  freshDays: 30,
  // Số ngày lịch sử thứ hạng trong trang chi tiết game
  historyDays: 30,
  // Bảng theo dõi mỗi ngày. source:
  //  weekly: bán chạy trong tuần (IStoreTopSellersService/GetWeeklyTopSellers, giống Steam Charts)
  //  mostplayed: nhiều người chơi nhất theo số người chơi đỉnh trong ngày (ISteamChartsService/GetMostPlayedGames)
  //  query: truy vấn cửa hàng (IStoreQueryService/Query). sort 12 = bán chạy, 20 = mới & thịnh hành (đo thử, Steam không
  //         công bố). released / comingSoon: chỉ game đã ra / sắp ra; tags: tag bắt buộc; maxAgeDays: bỏ game ra lâu hơn.
  boards: [
    { key: "topsellers", name: "Bán chạy tuần này", source: "weekly", count: 100 },
    { key: "trending", name: "Mới & thịnh hành", source: "query", sort: 20, count: 200, released: true, maxAgeDays: 90 },
    { key: "upcoming", name: "Sắp ra mắt được chú ý", source: "query", sort: 12, count: 100, comingSoon: true },
    { key: "mostplayed", name: "Nhiều người chơi nhất", source: "mostplayed" },
    { key: "puzzle-top", name: "Puzzle bán chạy", source: "query", sort: 12, count: 100, released: true, tags: [1664] },
    { key: "puzzle-new", name: "Puzzle mới & thịnh hành", source: "query", sort: 20, count: 200, released: true, tags: [1664], maxAgeDays: 90 },
    { key: "puzzle-upcoming", name: "Puzzle sắp ra mắt", source: "query", sort: 12, count: 100, comingSoon: true, tags: [1664] },
  ],
};

// Tab phụ "Game tiềm năng" (lib/steam/potential.mjs): game ra trong releaseDays ngày đang có mặt trên các bảng, xếp theo
// điểm 0-100 = trọng số × (tốc độ đánh giá mỗi ngày, % đánh giá tích cực, số bảng có mặt, mới vào / tăng hạng bán chạy
// tuần, độ mới). Game dưới minReviews đánh giá chưa tính chất lượng. Số bảng có mặt chỉ đếm 3 bảng chung (bán chạy, mới &
// thịnh hành, nhiều người chơi): bảng Puzzle là tập con của bảng chung lọc theo tag, đếm vào sẽ cộng điểm oan cho game puzzle.
// Game sắp ra xếp riêng theo hạng bảng "Sắp ra mắt được chú ý" + mức tăng hạng (upcomingWeights); game chỉ có ở "Puzzle sắp
// ra mắt" (danh sách hẹp hơn nên hạng dễ cao) nhân thêm puzzleOnlyFactor.
export const POTENTIAL = {
  releaseDays: 90,
  minReviews: 20,
  weights: { velocity: 0.35, quality: 0.2, breadth: 0.15, climb: 0.15, fresh: 0.15 },
  upcomingWeights: { level: 0.75, climb: 0.25 },
  puzzleOnlyFactor: 0.7,
  limit: 150,
};

// Link tra cứu thêm trong trang chi tiết game. {id} = appid, {q} = tên game (đã mã hoá URL).
// Trang Steam có thể không mở được ở Việt Nam nếu không dùng VPN.
export const STEAM_LINKS = [
  { name: "Steam", desc: "Trang game (có thể cần VPN)", url: "https://store.steampowered.com/app/{id}/" },
  { name: "SteamDB", desc: "Lịch sử giá, người chơi", url: "https://steamdb.info/app/{id}/" },
  { name: "YouTube", desc: "Video gameplay", url: "https://www.youtube.com/results?search_query={q}+gameplay" },
  { name: "Bilibili", desc: "Video gameplay", url: "https://search.bilibili.com/all?keyword={q}" },
];
