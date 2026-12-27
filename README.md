# Late Game — Cổng Game Dân Gian Cổ Điển (Tiến Lên Miền Nam & Cờ Caro)

**Late Game** là cổng trò chơi dân gian Việt Nam phong cách cổ điển 2010–2016 tích hợp chung **2 tựa game trong cùng một dự án**:

1. **♠ Tiến Lên Miền Nam Cổ Điển** — Lấy cảm hứng từ trải nghiệm bàn bài Việt Nam xưa (kiểu BigMax `com.bma34.v140`), bàn nỉ xanh viền gỗ, tốc độ đánh dứt khoát, âm thanh sống động và **giọng đọc từng tổ hợp bài tiếng Việt miền Nam**.
2. **✕○ Cờ Caro Truyền Thống** — Tích hợp và mở rộng từ mã nguồn mở [simieeeee/caro-multiplayer-game](https://github.com/simieeeee/caro-multiplayer-game) (MIT License) với 4 kích thước bàn cờ (`3×3`, `5×5`, `10×10`, `15×15`), đấu với Máy (3 mức độ), đấu 2 người cùng máy và chơi Online với bạn bè.

---

## 1. Hướng dẫn mở trực tiếp `index.html` để chơi ngay (Không cần cài đặt)

Toàn bộ giao diện và logic của cả **Tiến Lên Miền Nam** và **Cờ Caro** đều hoạt động 100% bằng **HTML5, CSS3 và JavaScript thuần**:

1. Mở thư mục `late-game`.
2. Nhấp đúp trực tiếp vào file **`index.html`** trên trình duyệt máy tính (**Microsoft Edge**, **Google Chrome**, **Firefox**, **Safari**).
3. Chuyển đổi qua lại tức thì giữa hai trò chơi ngay trên thanh đỉnh của cổng game:
   - **`♠ Tiến Lên Miền Nam`**
   - **`✕○ Cờ Caro`**
   *(Hoặc mở trực tiếp vào sảnh Caro qua đường dẫn `index.html?game=caro` / `index.html#caro`).*

---

## 2. Chơi Online Cùng Bạn Bè & Triển Khai

### Cách A: Chơi trực tiếp hoặc đẩy lên GitHub Pages (Không cần máy chủ Backend)
Cả **Tiến Lên Miền Nam** (tối đa 4 người + Bot lấp ghế trống) và **Cờ Caro** (2 kỳ thủ `X` vs `O`) đều tích hợp kết nối ngang hàng **WebRTC (PeerJS)** kết hợp **`BroadcastChannel`** (test nhiều tab trên cùng máy kể cả khi ngoại tuyến):
- Đẩy thư mục lên **GitHub Pages** (`Settings → Pages → main / root`).
- Tạo mã phòng (ví dụ `BM6824` cho Tiến Lên hoặc `CR4829` cho Cờ Caro), sao chép link mời gửi cho bạn bè là vào chơi chung ngay mà không cần đăng ký tài khoản.

### Cách B: Chạy máy chủ Node.js + Socket.io tùy chọn (Từ nguồn `caro-multiplayer-game`)
Dự án đi kèm sẵn `server.js` và `package.json` tương thích với kiến trúc Express + Socket.io của `caro-multiplayer-game` (có sẵn endpoint `/health` và `/ping` cho Render / Railway):
```bash
npm install
npm start
```
Sau đó truy cập `http://localhost:3000` (sảnh Cờ Caro sẽ tự động nhận diện và kết nối qua Socket.io của `server.js`).

---

## 3. Tính năng Cờ Caro đã tích hợp & nâng cấp

- **4 kích thước bàn cờ & điều kiện thắng linh hoạt**:
  - `3×3`: 3 ô liên tiếp để thắng (hỗ trợ bấm phím số `1–9` đánh nhanh)
  - `5×5`: 4 ô liên tiếp để thắng
  - `10×10`: 5 ô liên tiếp để thắng (Caro chuẩn)
  - `15×15`: 5 ô liên tiếp để thắng (Caro bàn lớn)
- **3 chế độ chơi**:
  - **🤖 Đấu Máy**: Bổ sung AI Kỳ Thủ 3 mức độ (*Dễ*, *Trung bình*, *Khó* — biết chặn chuỗi 3/4 thoáng hai đầu và tạo nước đôi công).
  - **👥 2 Người**: Hai người chơi `X` và `O` đánh luân phiên trên cùng máy.
  - **🌐 Online**: Tạo phòng / Nhập mã phòng đấu thời gian thực với bạn bè, đồng bộ đổi cỡ bàn cờ và nút **Chơi lại (`R`)**.
- **Kết nối chung Âm thanh & Giọng đọc của Cổng Game**: Tự động phát âm thanh đặt quân, hiệu ứng pháo giấy và giọng đọc tiếng Việt công bố người thắng / hòa cờ theo đúng thiết lập âm lượng trong mục **Cài Đặt**.

---

## 4. Thêm file MP3 giọng đọc Tiến Lên Miền Nam

Xem danh sách đầy đủ **79 câu thoại chuẩn miền Nam** tại [`DANH_SACH_THU_AM.md`](./DANH_SACH_THU_AM.md):
- Đặt file MP3 giọng Nam tại `assets/voices/male/<ten_file>.mp3`
- Đặt file MP3 giọng Nữ tại `assets/voices/female/<ten_file>.mp3`
- Khi chưa có file MP3, trò chơi tự động dùng **Web Speech API tiếng Việt (`vi-VN`)** làm dự phòng.

---

## 5. Cấu trúc thư mục dự án chung

```text
late-game/
├── index.html                      # Cổng chính tích hợp Tiến Lên Miền Nam & Cờ Caro
├── server.js                       # Máy chủ Express + Socket.io tùy chọn cho Caro Online
├── package.json                    # Khai báo script chạy server & kiểm thử tự động
├── README.md                       # Hướng dẫn sử dụng & triển khai
├── DANH_SACH_THU_AM.md             # Danh sách 79 câu cần thu âm MP3 cho Tiến Lên
├── css/
│   ├── main.css                    # Khung cổng game cổ điển 2010–2016 & bàn Tiến Lên
│   ├── cards.css                   # Thiết kế bộ bài Tây 52 lá truyền thống
│   ├── effects.css                 # Hoạt ảnh chia bài, ĐÔI HEO!, TỨ QUÝ!, CHẶT!, TỚI!
│   └── caro.css                    # Giao diện bàn Cờ Caro giấy kẻ ô (3×3 đến 15×15)
├── js/
│   ├── constants.js                # Hằng số bộ bài, nhân vật Bot & cấu hình mặc định
│   ├── storage.js                  # Lưu trữ cài đặt chung bằng localStorage
│   ├── rules.js                    # Luật chơi Tiến Lên Miền Nam đầy đủ
│   ├── bot.js                      # AI Bot Tiến Lên 3 cấp độ (không nhìn bài người chơi)
│   ├── audio.js                    # Hiệu ứng âm thanh (.wav + Web Audio API) & nhạc nền
│   ├── voice.js                    # Giọng đọc tiếng Việt (ưu tiên MP3 -> Web Speech API)
│   ├── effects.js                  # Hiệu ứng hình ảnh trên bàn chơi & pháo giấy
│   ├── multiplayer.js              # Phòng P2P bạn bè cho Tiến Lên Miền Nam
│   ├── ui.js                       # Hiển thị bàn bài, hộp thoại cài đặt & phòng thu thử giọng
│   ├── game.js                     # Bộ điều phối ván bài Tiến Lên Miền Nam
│   └── caro.js                     # Bộ xử lý Cờ Caro (4 cỡ bàn, AI 3 mức, Local & Online P2P/Socket.io)
├── assets/
│   ├── avatars/                    # 4 avatar nhân vật SVG gốc
│   ├── sfx/                        # 10 file âm thanh hiệu ứng .wav gốc không bản quyền
│   └── voices/                     # Danh mục voice-manifest.js & thư mục MP3 male/female
└── tools/
    ├── generate-sfx.js             # Tạo bộ file WAV hiệu ứng âm thanh
    └── verify-engine.js            # Kiểm thử tự động cả Tiến Lên Miền Nam & Cờ Caro
```
