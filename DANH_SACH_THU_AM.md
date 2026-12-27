# Danh Sách Đầy Đủ Các Câu Cần Thu Âm Giọng Đọc Tiến Lên Miền Nam

Hệ thống giọng đọc (`js/voice.js`) được thiết kế **ưu tiên phát file MP3 thu sẵn** đặt trong:

- Giọng Nam: `assets/voices/male/<mã_file>.mp3`
- Giọng Nữ: `assets/voices/female/<mã_file>.mp3`

> **Lưu ý bật MP3:** Mặc định trong `assets/voices/voice-manifest.js`, cờ `HAS_PREBUILT_MP3` được đặt `false` để trình duyệt đọc ngay lập tức bằng Web Speech API mà không tốn thời gian chờ phản hồi 404 trên GitHub Pages. Sau khi bạn chép các file `.mp3` vào `male/` hoặc `female/`, hãy đổi `HAS_PREBUILT_MP3.male = true` (hoặc liệt kê tên mã vào `AVAILABLE_MP3_KEYS`).

Nếu một file MP3 chưa có trong thư mục, trò chơi sẽ **tự động chuyển ngay sang Web Speech API tiếng Việt (`vi-VN`)** làm phương án dự phòng mà không cần chỉnh sửa mã nguồn. Bạn cũng có thể bấm nút **"Giọng Đọc"** ngay trên thanh công cụ trong bàn chơi để nghe thử hoặc thu âm trực tiếp từng câu bằng Micro.

## Hướng dẫn kỹ thuật khi thu âm MP3

- **Phong cách đọc**: Ngắn gọn, nhanh, dứt khoát, mang âm hưởng cách gọi bài quen thuộc của người miền Nam (J = *Bồi*, Q = *Đầm*, K = *Già*, A = *Át*, 2 = *Heo*).
- **Thời lượng mỗi file**: `0.35s – 0.95s`, cắt sát khoảng lặng đầu và cuối (`trim silence < 25ms`) để giọng phát ngay khi lá bài chạm bàn.
- **Định dạng khuyến nghị**: MP3 Mono, `44.1 kHz`, `96–128 kbps`, chuẩn hóa âm lượng `-14 LUFS` (Peak `-1 dBFS`).

---

## 1. Nhóm Bài Lẻ (13 file × 2 giọng Nam/Nữ)

| STT | Tên file MP3 | Câu đọc tiếng Việt | Tình huống phát |
|---:|---|---|---|
| 1 | `single_3.mp3` | **“Ba!”** | Đánh lẻ lá 3 |
| 2 | `single_4.mp3` | **“Bốn!”** | Đánh lẻ lá 4 |
| 3 | `single_5.mp3` | **“Năm!”** | Đánh lẻ lá 5 |
| 4 | `single_6.mp3` | **“Sáu!”** | Đánh lẻ lá 6 |
| 5 | `single_7.mp3` | **“Bảy!”** | Đánh lẻ lá 7 |
| 6 | `single_8.mp3` | **“Tám!”** | Đánh lẻ lá 8 |
| 7 | `single_9.mp3` | **“Chín!”** | Đánh lẻ lá 9 |
| 8 | `single_10.mp3` | **“Mười!”** | Đánh lẻ lá 10 |
| 9 | `single_J.mp3` | **“Bồi!”** | Đánh lẻ lá J |
| 10 | `single_Q.mp3` | **“Đầm!”** | Đánh lẻ lá Q |
| 11 | `single_K.mp3` | **“Già!”** | Đánh lẻ lá K |
| 12 | `single_A.mp3` | **“Át!”** | Đánh lẻ lá A |
| 13 | `single_2.mp3` | **“Heo!”** | Đánh lẻ lá 2 |

## 2. Nhóm Đôi (13 file × 2 giọng Nam/Nữ)

| STT | Tên file MP3 | Câu đọc tiếng Việt | Tình huống phát |
|---:|---|---|---|
| 14 | `pair_3.mp3` | **“Đôi ba!”** | Đánh đôi 3 |
| 15 | `pair_4.mp3` | **“Đôi bốn!”** | Đánh đôi 4 |
| 16 | `pair_5.mp3` | **“Đôi năm!”** | Đánh đôi 5 |
| 17 | `pair_6.mp3` | **“Đôi sáu!”** | Đánh đôi 6 |
| 18 | `pair_7.mp3` | **“Đôi bảy!”** | Đánh đôi 7 |
| 19 | `pair_8.mp3` | **“Đôi tám!”** | Đánh đôi 8 |
| 20 | `pair_9.mp3` | **“Đôi chín!”** | Đánh đôi 9 |
| 21 | `pair_10.mp3` | **“Đôi mười!”** | Đánh đôi 10 |
| 22 | `pair_J.mp3` | **“Đôi bồi!”** | Đánh đôi J |
| 23 | `pair_Q.mp3` | **“Đôi đầm!”** | Đánh đôi Q |
| 24 | `pair_K.mp3` | **“Đôi già!”** | Đánh đôi K |
| 25 | `pair_A.mp3` | **“Đôi át!”** | Đánh đôi A |
| 26 | `pair_2.mp3` | **“Đôi heo!”** | Đánh đôi 2 |

## 3. Nhóm Ba Con / Sám Cô (13 file × 2 giọng Nam/Nữ)

| STT | Tên file MP3 | Câu đọc tiếng Việt | Tình huống phát |
|---:|---|---|---|
| 27 | `triple_3.mp3` | **“Ba con ba!”** | Đánh 3 lá 3 |
| 28 | `triple_4.mp3` | **“Ba con bốn!”** | Đánh 3 lá 4 |
| 29 | `triple_5.mp3` | **“Ba con năm!”** | Đánh 3 lá 5 |
| 30 | `triple_6.mp3` | **“Ba con sáu!”** | Đánh 3 lá 6 |
| 31 | `triple_7.mp3` | **“Ba con bảy!”** | Đánh 3 lá 7 |
| 32 | `triple_8.mp3` | **“Ba con tám!”** | Đánh 3 lá 8 |
| 33 | `triple_9.mp3` | **“Ba con chín!”** | Đánh 3 lá 9 |
| 34 | `triple_10.mp3` | **“Ba con mười!”** | Đánh 3 lá 10 |
| 35 | `triple_J.mp3` | **“Ba con bồi!”** | Đánh 3 lá J |
| 36 | `triple_Q.mp3` | **“Ba con đầm!”** | Đánh 3 lá Q |
| 37 | `triple_K.mp3` | **“Ba con già!”** | Đánh 3 lá K |
| 38 | `triple_A.mp3` | **“Ba con át!”** | Đánh 3 lá A |
| 39 | `triple_2.mp3` | **“Ba con heo!”** | Đánh 3 lá 2 |

## 4. Nhóm Tứ Quý (13 file × 2 giọng Nam/Nữ)

| STT | Tên file MP3 | Câu đọc tiếng Việt | Tình huống phát |
|---:|---|---|---|
| 40 | `quad_3.mp3` | **“Tứ quý ba!”** | Đánh 4 lá 3 |
| 41 | `quad_4.mp3` | **“Tứ quý bốn!”** | Đánh 4 lá 4 |
| 42 | `quad_5.mp3` | **“Tứ quý năm!”** | Đánh 4 lá 5 |
| 43 | `quad_6.mp3` | **“Tứ quý sáu!”** | Đánh 4 lá 6 |
| 44 | `quad_7.mp3` | **“Tứ quý bảy!”** | Đánh 4 lá 7 |
| 45 | `quad_8.mp3` | **“Tứ quý tám!”** | Đánh 4 lá 8 |
| 46 | `quad_9.mp3` | **“Tứ quý chín!”** | Đánh 4 lá 9 |
| 47 | `quad_10.mp3` | **“Tứ quý mười!”** | Đánh 4 lá 10 |
| 48 | `quad_J.mp3` | **“Tứ quý bồi!”** | Đánh 4 lá J |
| 49 | `quad_Q.mp3` | **“Tứ quý đầm!”** | Đánh 4 lá Q |
| 50 | `quad_K.mp3` | **“Tứ quý già!”** | Đánh 4 lá K |
| 51 | `quad_A.mp3` | **“Tứ quý át!”** | Đánh 4 lá A |
| 52 | `quad_2.mp3` | **“Tứ quý heo!”** | Tứ quý 2 (Tới trắng) |

## 5. Nhóm Sảnh (11 file × 2 giọng Nam/Nữ)

| STT | Tên file MP3 | Câu đọc tiếng Việt | Tình huống phát |
|---:|---|---|---|
| 53 | `straight_to_5.mp3` | **“Sảnh tới năm!”** | Sảnh kết thúc ở lá 5 (3-4-5) |
| 54 | `straight_to_6.mp3` | **“Sảnh tới sáu!”** | Sảnh kết thúc ở lá 6 |
| 55 | `straight_to_7.mp3` | **“Sảnh tới bảy!”** | Sảnh kết thúc ở lá 7 |
| 56 | `straight_to_8.mp3` | **“Sảnh tới tám!”** | Sảnh kết thúc ở lá 8 |
| 57 | `straight_to_9.mp3` | **“Sảnh tới chín!”** | Sảnh kết thúc ở lá 9 |
| 58 | `straight_to_10.mp3` | **“Sảnh tới mười!”** | Sảnh kết thúc ở lá 10 |
| 59 | `straight_to_J.mp3` | **“Sảnh tới bồi!”** | Sảnh kết thúc ở lá J |
| 60 | `straight_to_Q.mp3` | **“Sảnh tới đầm!”** | Sảnh kết thúc ở lá Q |
| 61 | `straight_to_K.mp3` | **“Sảnh tới già!”** | Sảnh kết thúc ở lá K |
| 62 | `straight_to_A.mp3` | **“Sảnh tới át!”** | Sảnh kết thúc ở lá Át |
| 63 | `straight_dragon.mp3` | **“Sảnh rồng!”** | Sảnh 12 lá từ 3 tới Át |

## 6. Nhóm Đôi Thông & Chặt Hàng (7 file × 2 giọng Nam/Nữ)

| STT | Tên file MP3 | Câu đọc tiếng Việt | Tình huống phát |
|---:|---|---|---|
| 64 | `three_pairs.mp3` | **“Ba đôi thông!”** | Đánh 3 đôi liên tiếp |
| 65 | `four_pairs.mp3` | **“Bốn đôi thông!”** | Đánh 4 đôi liên tiếp |
| 66 | `five_pairs.mp3` | **“Năm đôi thông!”** | Đánh 5 đôi liên tiếp |
| 67 | `six_pairs.mp3` | **“Sáu đôi thông!”** | 6 đôi liên tiếp (Tới trắng) |
| 68 | `chop_pig.mp3` | **“Chặt heo!”** | Dùng 3/4 đôi thông hoặc Tứ quý chặt 1 Heo |
| 69 | `chop_pair_pig.mp3` | **“Chặt đôi heo!”** | Dùng Tứ quý hoặc 4 đôi thông chặt Đôi Heo |
| 70 | `chop_overlap.mp3` | **“Chặt chồng!”** | Chặt đè lên Tứ quý hoặc Đôi thông của đối phương |

## 7. Nhóm Hành Động & Trạng Thái Ván Chơi (9 file × 2 giọng Nam/Nữ)

| STT | Tên file MP3 | Câu đọc tiếng Việt | Tình huống phát |
|---:|---|---|---|
| 71 | `pass.mp3` | **“Bỏ!”** | Chủ động bỏ lượt giữ bài |
| 72 | `no_card.mp3` | **“Không có!”** | Bỏ lượt do không có bài nào đỡ nổi |
| 73 | `one_card_left.mp3` | **“Còn một lá!”** | Báo nguy khi đánh xong chỉ còn 1 lá trên tay |
| 74 | `two_cards_left.mp3` | **“Còn hai lá!”** | Báo khi còn 2 lá trên tay |
| 75 | `win.mp3` | **“Tới!”** | Đánh hết bài, chiến thắng ván |
| 76 | `instant_win.mp3` | **“Tới trắng!”** | Thắng trắng ngay khi chia bài |
| 77 | `burn_pig.mp3` | **“Thối heo!”** | Khi có người thua bị thối Heo / Hàng |
| 78 | `cong.mp3` | **“Cóng luôn!”** | Khi có người thua còn nguyên 13 lá |
| 79 | `new_round.mp3` | **“Chia bài!”** | Khởi động ván bài mới |
