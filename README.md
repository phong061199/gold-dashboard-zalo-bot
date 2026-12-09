# Bảng Giá Thị Trường Vàng — SJC, PNJ, Mi Hồng, Ngọc Của, DOJI, Bảo Tín Minh Châu

Web app theo dõi giá thị trường vàng trong nước và thế giới theo thời gian thực:
- **SJC**: Vàng miếng SJC 1L-10L-1KG, 5 chỉ, nhẫn trơn 99.99%, nữ trang 24K, 18K, 14K, 10K.
- **PNJ**: PNJ HCM, SJC tại PNJ, Nhẫn Trơn PNJ 999.9, Kim Bảo, Phúc Lộc Tài, nữ trang 24K, 22K, 18K (750), 16.3K (680), 14.6K (610), 14K (585), 10K (416), 9K, 8K.
- **Mi Hồng**: Gọi trực tiếp qua REST API nội bộ `api.mihong.com` (siêu nhẹ, <0.3s, không cần Playwright / Chromium).
- **Ngọc Của Nhà Bè**: Nhẫn Trơn 9999, Vàng Y 980, Vàng Tây 18K (QP 610), Vàng Trắng 10K.
- **DOJI**: Vàng miếng DOJI TP.HCM, Hà Nội và Nhẫn tròn ép vỉ Hưng Thịnh Vượng 999.9.
- **Bảo Tín Minh Châu**: Vàng miếng SJC và Nhẫn tròn trơn Vàng Rồng Thăng Long 999.9.
- **Thế Giới (XAU/USD)**: Cập nhật giá vàng giao ngay quốc tế từ `vang.today`.

---

## Tính Năng Nổi Bật

1. **Biểu Đồ Xu Hướng Linh Hoạt Theo Khung Thời Gian**:
   - 📅 **1 Ngày (24h)**: Xem diễn biến từng giờ trong ngày (`HH:mm`).
   - 📆 **1 Tuần (7 Ngày)**: Xem biến động trong tuần (`DD/MM HH:mm`).
   - 🗓️ **1 Tháng (30 Ngày)**: Xem xu hướng theo các ngày trong tháng (`DD/MM`).
   - 📈 **3 Tháng (90 Ngày)**: Tự động cào và đồng bộ liên tục 90 ngày gần nhất của tất cả các thương hiệu, không bị ngắt quãng.
   - Hỗ trợ xem so sánh **Tất cả thương hiệu** hoặc xem riêng **SJC**, **PNJ**, **Mi Hồng**, **Ngọc Của**, **DOJI**, **Bảo Tín Minh Châu**, **Nhẫn SJC**, **Thế Giới**.
2. **Phân Loại Từng Mục Riêng (Category View)**:
   - 🏆 **Vàng miếng & Nhẫn tròn trơn 24K (999.9)**
   - 💍 **Nữ trang 24K & Vàng 980 - 99%**
   - ✨ **Vàng Tây 18K (750) & 22K (916)**
   - 🔸 **Vàng Tây 14K (585) & Vàng 610 (14.6K)**
   - ⚪ **Vàng Tây 10K (416) & Vàng Trắng**
   - Tự động đánh dấu giá **Mua vào tốt nhất** và **Bán ra rẻ nhất** trong từng phân khúc.
3. **Xem Theo Từng Tiệm Vàng (Brand View)**:
   - Thẻ riêng biệt cho từng tiệm: SJC, PNJ, Mi Hồng, Ngọc Của Nhà Bè với đầy đủ các loại vàng niêm yết.
4. **Quy Đổi Đơn Vị Linh Hoạt**:
   - Chuyển đổi tức thì giữa **Triệu đồng / Lượng** (chuẩn quốc gia) và **Triệu đồng / Chỉ** (dễ đối chiếu khi mua nhẫn, mua lẻ).
5. **Tìm Kiếm & Lọc Nhanh**:
   - Gõ tức thì tên mặt hàng ("nhẫn", "sjc", "610", "18k", "1 chỉ"...).
6. **Siêu Nhẹ & Tiết Kiệm Tài Nguyên**:
   - Không còn Playwright/Chromium nặng nề (giảm dung lượng Docker từ >2GB xuống ~120MB với `node:20-alpine`).
   - Tích hợp sẵn `Chart.js` cục bộ (offline) trong thư mục `public/`.

---

## Cấu Trúc Thư Mục

```
gold-dashboard/
├── docker-compose.yml
└── backend/
    ├── server.js              # Entrypoint Express server
    ├── package.json           # express, cheerio, node-cron
    ├── Dockerfile             # node:20-alpine (~120MB)
    ├── src/
    │   ├── store.js           # Lưu current.json + history.json (không cần DB ngoài)
    │   ├── aggregator.js      # Bộ tổng hợp dữ liệu từ các nguồn + thế giới
    │   ├── scheduler.js       # Cron cào giá định kỳ & tự động đồng bộ lịch sử 3 tháng
    │   ├── routes/api.js      # GET /api/current, GET /api/history, POST /api/refresh, /api/sync-history
    │   └── scrapers/
    │       ├── historyCrawler.js # Tự động cào và hợp nhất lịch sử 3 tháng (90 ngày)
    │       ├── vangToday.js   # Thế giới (XAU/USD), DOJI & Bảo Tín Minh Châu
    │       ├── baomoi.js      # SJC & PNJ (HTML tĩnh từ baomoi.com)
    │       ├── mihong.js      # Mi Hồng (REST API trực tiếp api.mihong.com)
    │       ├── ngocdu.js      # Ngọc Của Nhà Bè (HTML tĩnh ngoccuanhabe.com)
    │       └── common/parseGoldTable.js # Phân tích bảng & phân loại danh mục
    ├── public/
    │   ├── chart.umd.min.js   # Thư viện vẽ biểu đồ local
    │   └── index.html         # Giao diện responsive (phân loại từng mục riêng)
    └── data/                  # Nơi lưu current.json & history.json
```

---

## Cách Chạy Ứng Dụng

### Cách 1: Chạy trực tiếp với Node.js (Không cần Docker)

```bash
cd backend
npm install
node server.js
```
Mở trình duyệt truy cập: `http://localhost:3000`

### Cách 2: Chạy bằng Docker (Khuyến nghị cho Server / TV Box / Armbian)

```bash
docker compose up -d --build
```
Mở trình duyệt truy cập: `http://<ip-máy-chủ>:3000`

---

## API Endpoints

- `GET /api/current`: Lấy snapshot giá vàng mới nhất của tất cả tiệm vàng, phân loại theo danh mục.
- `GET /api/history?days=1|7|30|90`: Lấy dữ liệu lịch sử theo ngày, tuần, tháng, 3 tháng (90 ngày liên tục) để vẽ biểu đồ.
- `POST /api/refresh`: Ép server cào lại snapshot hiện tại ngay lập tức từ tất cả các nguồn.
- `POST /api/sync-history`: Ép cào và đồng bộ lại 3 tháng lịch sử (90 ngày) từ vang.today.
