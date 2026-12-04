# Tab "Steam"

Theo dõi game trên Steam toàn cầu (cửa hàng Mỹ, tiếng Anh). Không liên quan tới tab Trung Quốc; chỉ dựng theo cùng khuôn: mã riêng ở `lib/steam/`, database riêng `data/steam.db`, API `/api/steam/…` trong server 4317, giao diện `public/steam.js` + `public/steam.css`, bản tĩnh xuất vào `data/site/steam`.

## Chạy

```
npm run steam                    # lấy dữ liệu hôm nay rồi xuất bản tĩnh (khoảng 20–30 giây)
npm run steam-export             # chỉ xuất lại bản tĩnh
node steam-daily.mjs --no-export # chỉ lấy dữ liệu, không đụng data/site
```

Trong web (server 4317) có nút "Cập nhật Steam" làm việc giống `npm run steam`.

Quy trình 08:30 của Chart Tracker tự chạy `steam-daily.mjs` ở bước "steam" (tiến trình con, giới hạn 25 phút), trước bước tóm tắt và đăng web. Mỗi request thử lại 3 lần (chờ 5 rồi 15 giây). Nếu 2 request liên tiếp đều lỗi mạng cả 3 lần, các request trong 10 phút sau báo lỗi ngay thay vì chờ, để bước Steam không chạy quá giới hạn khi mạng treo. Mỗi lúc chỉ một lần lấy dữ liệu (khoá trong bảng `locks` của `data/steam.db`).

## Nguồn dữ liệu

**`store.steampowered.com` bị chặn trên máy này** (có vẻ do nhà mạng; mọi request đều thất bại), nên không dùng trang cửa hàng, search JSON, `appdetails` hay `appreviews`. Mọi dữ liệu lấy qua `api.steampowered.com`, không cần key; các dịch vụ `IStore*`/`ISteamCharts*` nhận tham số trong `input_json`:

| Bảng | Nguồn | Ghi chú |
|---|---|---|
| Bán chạy tuần này | `IStoreTopSellersService/GetWeeklyTopSellers` (US, 100 game) | Như Steam Charts; có hạng tuần trước, số tuần liên tiếp |
| Mới & thịnh hành | `IStoreQueryService/Query`, `sort: 20`, đã phát hành | Bỏ game ra quá 90 ngày (Steam trả lẫn game cũ bán chạy trở lại) |
| Sắp ra mắt được chú ý | `IStoreQueryService/Query`, `sort: 12`, `coming_soon_only` | Gần với độ phổ biến / wishlist |
| Nhiều người chơi nhất | `ISteamChartsService/GetMostPlayedGames` (100 game) | Số người chơi cùng lúc cao nhất trong ngày |
| Puzzle bán chạy / mới & thịnh hành / sắp ra mắt | Như trên, thêm `tagids_must_match: [{ tagids: [1664] }]` (tag Puzzle) | Tag do người chơi gắn: có cả game kinh dị, phiêu lưu có giải đố |

- Giá trị `sort` của `IStoreQueryService/Query` không được Steam công bố, mà là đo thử ngày 03/12/2026: `12` cho ra game bán chạy (CoD, CS2, Marvel Rivals…); `20` cho ra game mới đang thịnh hành; `2` là ngày phát hành tăng dần. Nếu Steam đổi nghĩa, sửa `STEAM.boards` trong `config.mjs`.
- Chi tiết game: `IStoreBrowseService/GetItems` theo lô 100 appid, gồm tên, mô tả ngắn, nhà phát triển, tag (id), đánh giá (`percent_positive`, `review_count`), giá, ngày ra, nền tảng, ảnh, trailer, ảnh chụp màn hình. Game sắp ra: `coming_soon_display` là kiểu hiển thị (`date_full`, `date_month`…), không phải chữ.
- Chỉ giữ game: bảng bán chạy / nhiều người chơi của Steam có cả phần cứng (Steam Deck) và phần mềm (Wallpaper Engine). Khi lưu bảng, app có `type` khác 0 (trường `type` của `GetItems`: 0 game, 6 phần mềm, 10 phần cứng…) bị bỏ rồi đánh số lại hạng, nên hạng có thể lệch 1–3 bậc so với Steam Charts.
- Tên tag: `IStoreService/GetTagList`.
- Ảnh: `shared.akamai.steamstatic.com/store_item_assets/…`. Trailer: `video.akamai.steamstatic.com/store_trailers/…`, có `microtrailer.mp4` (đoạn ngắn, dùng khi rê chuột) và `hls_264_master.m3u8` (cả trailer, phát bằng hls.js từ cdnjs). Máy chủ video trả `Access-Control-Allow-Origin: *`, nên phát được cả trên GitHub Pages.
- SteamSpy (`steamspy.com/api.php`) cũng gọi được (ước lượng số người sở hữu, thời gian chơi), chưa dùng.

## Tab phụ

- **Bán chạy, Mới & thịnh hành, Sắp ra mắt, Nhiều người chơi**: bảng theo ngày, so với lần lấy trước (lên / xuống hạng, mới vào), lọc theo tag, "chỉ game mới ra" (ra trong 30 ngày).
- **Game tiềm năng** (`lib/steam/potential.mjs`, cấu hình `POTENTIAL` trong `lib/steam/config.mjs`): game ra trong 90 ngày đang có trên các bảng; điểm 0–100 = 35% số đánh giá mỗi ngày kể từ khi phát hành (gần với tốc độ bán) + 20% % đánh giá tích cực (từ 20 đánh giá) + 15% số bảng chung có mặt (bán chạy, mới & thịnh hành, nhiều người chơi; bảng Puzzle là tập con của bảng chung lọc theo tag nên không tính, kẻo game puzzle được cộng điểm oan) + 15% mới vào / tăng hạng bán chạy tuần (Steam trả số tuần trên bảng và hạng tuần trước) + 15% độ mới. Chế độ "Sắp ra mắt" xếp game chưa ra theo hạng bảng "Sắp ra mắt được chú ý" (75%) và mức tăng hạng so với hôm trước (25%). Game chỉ có ở "Puzzle sắp ra mắt" (danh sách hẹp hơn nên hạng dễ cao) chấm theo hạng ở danh sách đó rồi nhân `puzzleOnlyFactor` (0,7). "Chỉ game puzzle" ở đây chặt hơn: tag Puzzle phải nằm trong 6 tag đầu. Bảng `app_stats` (12/2026) bắt đầu lưu số đánh giá theo ngày để sau này tính mức tăng thật. Bảng này chỉ ghi game lấy được chi tiết trong ngày (cột `updated`), để bước chi tiết lỗi không tạo ra một ngày tăng 0 giả.
- **Puzzle**: ba danh sách theo tag Puzzle.
- **Video gameplay**: trailer chính thức của game trên các bảng (puzzle trước), rê chuột để xem đoạn ngắn, bấm để xem cả trailer ngay trên trang.
- **Tìm game**: mọi game từng lên bảng.

Bấm một game để xem chi tiết: đánh giá, giá, ngày ra, nền tảng, trailer, ảnh, lịch sử thứ hạng 30 ngày và link Steam / SteamDB / YouTube / Bilibili. Trang Steam có thể cần VPN ở Việt Nam.
