# Chart Tracker

Web theo dõi bảng xếp hạng game trên Google Play và App Store, dùng để phát hiện game đang lên.
Dữ liệu lấy bằng [google-play-scraper](https://github.com/facundoolano/google-play-scraper),
[app-store-scraper](https://github.com/facundoolano/app-store-scraper) và iTunes Lookup API của Apple, không cần API key.

## Chạy

```bash
npm start
```

Mở http://localhost:4317. Hoặc nhấp đúp `start.bat`.

## Cập nhật dữ liệu

Quy trình hằng ngày (`npm run daily`): lấy bảng xếp hạng → lấy game của nhà phát hành đang theo dõi → lấy tin ngành → quét game mới (5 nước) → lấy dữ liệu thị trường Trung Quốc → lấy dữ liệu Steam → tạo bản tóm tắt → đăng bản công khai.

- **Task Scheduler**: tác vụ `ChartTracker Daily` chạy lúc 08:30 mỗi ngày (chạy bù khi máy vừa bật nếu lỡ giờ). Log ở `data/daily.log`.
- **Server dự phòng**: khi server đang chạy, sau 08:30 nếu hôm nay chưa có bản tóm tắt thì tự chạy quy trình. Khoá `data/daily.lock` ngăn hai tiến trình chạy chồng nhau.
- Nút **Cập nhật ngay** chạy toàn bộ quy trình (ghi đè dữ liệu cùng ngày).
- Tin ngành còn tự làm mới mỗi 3 giờ khi server chạy.

Gỡ tác vụ: `Unregister-ScheduledTask -TaskName "ChartTracker Daily"` (PowerShell).

## Các trang

Tab chính: **Tổng quan** (tab phụ Tổng quan · Nhà phát hành · Tin ngành), **Tóm tắt**, **Android**, **iOS**, **Trung Quốc**, **Steam**. Android và iOS cùng dùng bảng xếp hạng (Google Play / App Store), mỗi tab có 4 tab phụ theo đường dẫn `#/android/<tab phụ>`: Bảng xếp hạng, Game mới, Game tiềm năng, Puzzle; quốc gia chọn ở ô "Quốc gia" (mặc định Mỹ). Tab Quảng cáo và Playable đã bỏ hẳn (12/2026), cả bước quét hằng ngày.

- **Tiến trình cập nhật** (dòng trạng thái trên cùng, bấm vào để mở): bước nào của quy trình hằng ngày đã xong, đang chạy (kèm chi tiết như số bảng đã lấy, nước đang quét, dòng log mới nhất của bước Trung Quốc/Steam), chưa chạy, lỗi; thời gian lần trước của mỗi bước và giờ xong dự kiến. Quy trình chạy ở server, Task Scheduler hay `npm run daily` đều hiện được: `lib/daily.mjs` ghi `data/daily-status.json` (3 giây một lần), server đọc ở `GET /api/daily-run`; lần chạy không có file thì dựng lại từ `data/daily.log`. Tiến trình đã chết (máy ngủ / tắt) thì báo "bị dừng giữa chừng". Trong lúc chạy, quy trình giữ máy không tự ngủ (`keepAwake()`: PowerShell ẩn gọi `SetThreadExecutionState`, tự thôi khi quy trình kết thúc); gập máy hay bấm Sleep thì máy vẫn ngủ. Chỉ có trên server, không có ở bản công khai.
- **Ô tìm kiếm** (trên cùng): tìm game hoặc nhà phát hành trong toàn bộ dữ liệu đã theo dõi, không phân biệt dấu. Hiện hạng tốt nhất hiện tại, hoặc lần cuối thấy nếu game đã rơi khỏi chart. Enter mở kết quả đầu.
- **Tổng quan › Tổng quan**: theo quốc gia (cả hai store), game tăng từ 10 bậc, game mới vào top 50, game nổi bật trên nhiều bảng.
- **Tổng quan › Nhà phát hành**: 16 studio theo dõi sẵn (`PUBLISHER_SEEDS`) và các studio bạn thêm. Báo game mới phát hiện; lần lấy đầu của mỗi tài khoản chỉ ghi nhận danh sách gốc.
- **Tổng quan › Tin ngành**: tin từ mobilegamer.biz, GameDev Reports, Sensor Tower, Naavik, Deconstructor of Fun, Lancaric, Business of Games, Pocket Gamer, Game Developer, GamesIndustry.biz; gắn thẻ game đang có trong chart.
- **Tóm tắt**: bản tóm tắt mỗi sáng cho các quốc gia trong `DIGEST_COUNTRIES` (mặc định Mỹ, Việt Nam): tín hiệu mạnh, tăng hạng, mới vào top, game mới của nhà phát hành, tin đáng đọc. Xem lại được các ngày trước.
- **Android / iOS › Bảng xếp hạng**: top 200 (Google Play) / 100 (App Store) theo quốc gia, thể loại, bảng, ngày; lọc theo tên và theo diễn biến (tăng/giảm/mới).
- **Android / iOS › Game mới**: game mới phát hành (60 ngày) chưa cần vào top, quét riêng từng store và từng nước (`NEW_GAMES.countries`: Mỹ, Việt Nam, Ấn Độ, Brazil, Anh) mỗi ngày theo từ khoá thể loại (`NEW_GAMES.terms`): App Store qua iTunes Search API (ngày phát hành, số đánh giá của nước đó); Google Play qua tìm kiếm rồi lan theo "game tương tự", tra chi tiết từng app một lần cho mọi nước (lượt cài là số toàn cầu; app đã tra nhớ trong `ng_checked`). Bảng `new_games` (thông tin chung), `new_games_c` (tìm thấy ở nước nào), `new_game_stats_c` (số liệu theo ngày và nước). "Đà tăng" là phân vị tốc độ trong cùng store; "Kiểu game đang bị clone" gom tên game có từ 3 studio cùng ra. Quét 5 nước mất khoảng 25–30 phút.
  - Không phải toàn bộ game mới trên store: chỉ game lọt kết quả tìm kiếm của các từ khoá. Thêm từ khoá để mở rộng.
- **Android / iOS › Game tiềm năng** (`lib/potential.mjs`, cấu hình `POTENTIAL`): game mới phát hành (≤ 90 ngày), mới lên bảng của nước đó (≤ 30 ngày) hoặc tăng từ 30 bậc, đang có trên các bảng; bỏ game ra hơn 1 năm. Điểm 0–100 = 35% mức tăng hạng so với 7 ngày trước + 20% hạng hiện tại + 15% số bảng có mặt + 15% độ mới + 15% đà tăng lượt cài / đánh giá (tab Game mới). Mỗi game ghi rõ vì sao (tăng bao nhiêu bậc ở bảng nào, mới lên bảng mấy ngày…). Mục "Chưa vào bảng nhưng đang tăng nhanh": game mới có đà tăng từ 85. Ngày phát hành Google Play của app trên bảng tra dần bằng `fillChartReleaseDates()` (cuối bước game mới).
- **Android / iOS › Puzzle**: thẻ theo kiểu puzzle (`public/puzzle.js`: Screw, Sort, Jam, Tile, Block, Match-3…; mỗi thẻ ghi số game, số game mới, số đang tăng, game dẫn đầu), hai chế độ: puzzle đang trên bảng xếp hạng và puzzle mới phát hành.
- **Trang game** (bấm vào bất kỳ game nào): hạng tốt nhất, số bảng đang có mặt, số ngày trong chart, cú tăng lớn nhất; biểu đồ nhiều bảng; bảng thứ hạng từng ngày (xuất CSV); nút theo dõi nhà phát hành.
- **Thanh "Puzzle"** (Tổng quan, Tóm tắt, Bảng xếp hạng, Game tiềm năng, trang nhà phát hành): lọc theo kiểu puzzle, đếm số game mỗi kiểu.
- **Trung Quốc**: game thị trường Trung Quốc (mini game WeChat/Douyin, TapTap, App Store Trung Quốc, Tencent 应用宝, Xiaomi), tin ngành tiếng Trung, video gameplay, game tiềm năng, game Trung Quốc mới nổi chưa có ở Mỹ (tab phụ "Chưa có ở Mỹ"); tên, thể loại và tin dịch sang tiếng Việt. Mã ở `lib/china/` (database riêng `data/china.db`), lấy dữ liệu bằng `npm run china`. Nguồn và giới hạn: `lib/china/README.md`.
- **Steam**: game trên Steam toàn cầu (cửa hàng Mỹ): bán chạy trong tuần, mới & thịnh hành (ra trong 90 ngày), game tiềm năng, sắp ra mắt, nhiều người chơi nhất, ba danh sách Puzzle (theo tag Puzzle), trailer xem ngay trên trang, tìm game. Mỗi game có đánh giá, giá, ngày ra, tag, lịch sử thứ hạng 30 ngày. Lấy qua `api.steampowered.com` (không cần key; `store.steampowered.com` bị chặn trên máy này). Mã ở `lib/steam/` (database riêng `data/steam.db`), lấy dữ liệu bằng `npm run steam` (khoảng 30 giây) hoặc nút "Cập nhật Steam". Nguồn và cách xếp hạng: `lib/steam/README.md`.

## Bản công khai (GitHub Pages)

Web chỉ xem tại **https://linhkubin.github.io/ResearchGame/**, cập nhật từ máy này:

- Cuối quy trình hằng ngày, `lib/export.mjs` xuất mọi dữ liệu thành file JSON + icon (WebP 96px) vào `data/site`, rồi force-push lên nhánh `gh-pages` (mỗi lần một commit duy nhất để nhánh không phình).
- Trên bản công khai, `public/static-api.js` đọc các file JSON thay cho server; các nút cập nhật, theo dõi/bỏ theo dõi bị ẩn. Game mới xuất một file mỗi nước (`data/newgames/<nước>.json`), Game tiềm năng + Puzzle một file mỗi store × nước (`data/platform/<store>-<nước>.json`). Bảng xếp hạng chỉ có ngày mới nhất; trang game chỉ xuất cho game có trong chart 60 ngày gần nhất (`PUBLISH.gameDays`).
- Đăng tay: `npm run publish`. Chỉ xuất để xem thử: `npm run export` rồi mở `data/site` bằng một web server tĩnh.
- Tab Trung Quốc và Steam tự xuất dữ liệu vào `data/site/china`, `data/site/steam` ở bước riêng của chúng (`npm run china-export`, `npm run steam-export` để xuất lại). `exportSite()` chỉ xoá `data/` và `icons/` trong `data/site` nên giữ được hai thư mục này.
- Tắt đăng tự động: `PUBLISH.enabled = false` trong `lib/config.mjs`.
- Dữ liệu trên bản công khai ai có link cũng xem được.

Mục tăng hạng cần ít nhất 2 ngày dữ liệu.

## Tuỳ chỉnh

Sửa `lib/config.mjs` rồi khởi động lại server: quốc gia, thể loại, bảng, số app mỗi bảng, nguồn tin (`NEWS_SOURCES`), nhà phát hành (`PUBLISHER_SEEDS`), giờ chạy (`DAILY_TIME`, nhớ sửa cả giờ trong Task Scheduler), quốc gia tóm tắt (`DIGEST_COUNTRIES`), quét game mới (`NEW_GAMES`), cách tính game tiềm năng (`POTENTIAL`).

## Lưu ý

- Đây là scraper, không phải API chính thức: có thể hỏng khi store đổi giao diện. Khi đó chạy `npm update`.
- Độ sâu tối đa: Google Play 200 mỗi bảng, App Store 100. Danh sách game của nhà phát hành: Google Play tối đa ~100, App Store tối đa 200.
- Chỉ có thứ hạng, band lượt cài, số đánh giá và điểm; không có số lượt tải/doanh thu chính xác.
- Dữ liệu lưu ở `data/charts.db` (SQLite), icon ở `data/icons/`; tab Trung Quốc ở `data/china.db`, tab Steam ở `data/steam.db`.
