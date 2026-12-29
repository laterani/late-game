/**
 * Danh mục đầy đủ 79 câu giọng đọc bài Tiến Lên Miền Nam (Chuẩn cách gọi miền Nam)
 * Đặt file MP3 thu sẵn tại:
 *   - assets/voices/male/<key>.mp3
 *   - assets/voices/female/<key>.mp3
 * Nếu file MP3 chưa tồn tại, hệ thống tự động chuyển sang Web Speech API tiếng Việt.
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});

  const VOICE_LINES = [
    // 1. Bài lẻ (13 câu)
    { key: 'single_3', category: 'Bài lẻ', text: 'Ba!', note: 'Đánh lẻ lá 3' },
    { key: 'single_4', category: 'Bài lẻ', text: 'Bốn!', note: 'Đánh lẻ lá 4' },
    { key: 'single_5', category: 'Bài lẻ', text: 'Năm!', note: 'Đánh lẻ lá 5' },
    { key: 'single_6', category: 'Bài lẻ', text: 'Sáu!', note: 'Đánh lẻ lá 6' },
    { key: 'single_7', category: 'Bài lẻ', text: 'Bảy!', note: 'Đánh lẻ lá 7' },
    { key: 'single_8', category: 'Bài lẻ', text: 'Tám!', note: 'Đánh lẻ lá 8' },
    { key: 'single_9', category: 'Bài lẻ', text: 'Chín!', note: 'Đánh lẻ lá 9' },
    { key: 'single_10', category: 'Bài lẻ', text: 'Mười!', note: 'Đánh lẻ lá 10' },
    { key: 'single_J', category: 'Bài lẻ', text: 'Bồi!', note: 'Đánh lẻ lá J (Bồi)' },
    { key: 'single_Q', category: 'Bài lẻ', text: 'Đầm!', note: 'Đánh lẻ lá Q (Đầm)' },
    { key: 'single_K', category: 'Bài lẻ', text: 'Già!', note: 'Đánh lẻ lá K (Già)' },
    { key: 'single_A', category: 'Bài lẻ', text: 'Át!', note: 'Đánh lẻ lá A (Át)' },
    { key: 'single_2', category: 'Bài lẻ', text: 'Heo!', note: 'Đánh lẻ lá 2 (Heo)' },

    // 2. Đôi (13 câu)
    { key: 'pair_3', category: 'Đôi', text: 'Đôi ba!', note: 'Đôi 3' },
    { key: 'pair_4', category: 'Đôi', text: 'Đôi bốn!', note: 'Đôi 4' },
    { key: 'pair_5', category: 'Đôi', text: 'Đôi năm!', note: 'Đôi 5' },
    { key: 'pair_6', category: 'Đôi', text: 'Đôi sáu!', note: 'Đôi 6' },
    { key: 'pair_7', category: 'Đôi', text: 'Đôi bảy!', note: 'Đôi 7' },
    { key: 'pair_8', category: 'Đôi', text: 'Đôi tám!', note: 'Đôi 8' },
    { key: 'pair_9', category: 'Đôi', text: 'Đôi chín!', note: 'Đôi 9' },
    { key: 'pair_10', category: 'Đôi', text: 'Đôi mười!', note: 'Đôi 10' },
    { key: 'pair_J', category: 'Đôi', text: 'Đôi bồi!', note: 'Đôi J' },
    { key: 'pair_Q', category: 'Đôi', text: 'Đôi đầm!', note: 'Đôi Q' },
    { key: 'pair_K', category: 'Đôi', text: 'Đôi già!', note: 'Đôi K' },
    { key: 'pair_A', category: 'Đôi', text: 'Đôi át!', note: 'Đôi A' },
    { key: 'pair_2', category: 'Đôi', text: 'Đôi heo!', note: 'Đôi 2 (Đôi Heo)' },

    // 3. Ba con / Sám cô (13 câu)
    { key: 'triple_3', category: 'Ba con', text: 'Ba con ba!', note: '3 lá 3' },
    { key: 'triple_4', category: 'Ba con', text: 'Ba con bốn!', note: '3 lá 4' },
    { key: 'triple_5', category: 'Ba con', text: 'Ba con năm!', note: '3 lá 5' },
    { key: 'triple_6', category: 'Ba con', text: 'Ba con sáu!', note: '3 lá 6' },
    { key: 'triple_7', category: 'Ba con', text: 'Ba con bảy!', note: '3 lá 7' },
    { key: 'triple_8', category: 'Ba con', text: 'Ba con tám!', note: '3 lá 8' },
    { key: 'triple_9', category: 'Ba con', text: 'Ba con chín!', note: '3 lá 9' },
    { key: 'triple_10', category: 'Ba con', text: 'Ba con mười!', note: '3 lá 10' },
    { key: 'triple_J', category: 'Ba con', text: 'Ba con bồi!', note: '3 lá J' },
    { key: 'triple_Q', category: 'Ba con', text: 'Ba con đầm!', note: '3 lá Q' },
    { key: 'triple_K', category: 'Ba con', text: 'Ba con già!', note: '3 lá K' },
    { key: 'triple_A', category: 'Ba con', text: 'Ba con át!', note: '3 lá A' },
    { key: 'triple_2', category: 'Ba con', text: 'Ba con heo!', note: '3 lá 2' },

    // 4. Tứ quý (13 câu)
    { key: 'quad_3', category: 'Tứ quý', text: 'Tứ quý ba!', note: '4 lá 3' },
    { key: 'quad_4', category: 'Tứ quý', text: 'Tứ quý bốn!', note: '4 lá 4' },
    { key: 'quad_5', category: 'Tứ quý', text: 'Tứ quý năm!', note: '4 lá 5' },
    { key: 'quad_6', category: 'Tứ quý', text: 'Tứ quý sáu!', note: '4 lá 6' },
    { key: 'quad_7', category: 'Tứ quý', text: 'Tứ quý bảy!', note: '4 lá 7' },
    { key: 'quad_8', category: 'Tứ quý', text: 'Tứ quý tám!', note: '4 lá 8' },
    { key: 'quad_9', category: 'Tứ quý', text: 'Tứ quý chín!', note: '4 lá 9' },
    { key: 'quad_10', category: 'Tứ quý', text: 'Tứ quý mười!', note: '4 lá 10' },
    { key: 'quad_J', category: 'Tứ quý', text: 'Tứ quý bồi!', note: '4 lá J' },
    { key: 'quad_Q', category: 'Tứ quý', text: 'Tứ quý đầm!', note: '4 lá Q' },
    { key: 'quad_K', category: 'Tứ quý', text: 'Tứ quý già!', note: '4 lá K' },
    { key: 'quad_A', category: 'Tứ quý', text: 'Tứ quý át!', note: '4 lá A' },
    { key: 'quad_2', category: 'Tứ quý', text: 'Tứ quý heo!', note: '4 lá 2 (Tới trắng)' },

    // 5. Sảnh (11 câu)
    { key: 'straight_to_5', category: 'Sảnh', text: 'Sảnh tới năm!', note: 'Sảnh 3-4-5' },
    { key: 'straight_to_6', category: 'Sảnh', text: 'Sảnh tới sáu!', note: 'Sảnh kết thúc ở 6' },
    { key: 'straight_to_7', category: 'Sảnh', text: 'Sảnh tới bảy!', note: 'Sảnh kết thúc ở 7' },
    { key: 'straight_to_8', category: 'Sảnh', text: 'Sảnh tới tám!', note: 'Sảnh kết thúc ở 8' },
    { key: 'straight_to_9', category: 'Sảnh', text: 'Sảnh tới chín!', note: 'Sảnh kết thúc ở 9' },
    { key: 'straight_to_10', category: 'Sảnh', text: 'Sảnh tới mười!', note: 'Sảnh kết thúc ở 10' },
    { key: 'straight_to_J', category: 'Sảnh', text: 'Sảnh tới bồi!', note: 'Sảnh kết thúc ở J' },
    { key: 'straight_to_Q', category: 'Sảnh', text: 'Sảnh tới đầm!', note: 'Sảnh kết thúc ở Q' },
    { key: 'straight_to_K', category: 'Sảnh', text: 'Sảnh tới già!', note: 'Sảnh kết thúc ở K' },
    { key: 'straight_to_A', category: 'Sảnh', text: 'Sảnh tới át!', note: 'Sảnh kết thúc ở Át' },
    { key: 'straight_dragon', category: 'Sảnh', text: 'Sảnh rồng!', note: 'Sảnh 12 lá từ 3 tới Át' },

    // 6. Đôi thông & Chặt hàng (7 câu)
    { key: 'three_pairs', category: 'Hàng & Chặt', text: 'Ba đôi thông!', note: '3 đôi liên tiếp' },
    { key: 'four_pairs', category: 'Hàng & Chặt', text: 'Bốn đôi thông!', note: '4 đôi liên tiếp' },
    { key: 'five_pairs', category: 'Hàng & Chặt', text: 'Năm đôi thông!', note: '5 đôi liên tiếp' },
    { key: 'six_pairs', category: 'Hàng & Chặt', text: 'Sáu đôi thông!', note: '6 đôi liên tiếp' },
    { key: 'chop_pig', category: 'Hàng & Chặt', text: 'Chặt heo!', note: 'Chặt 1 con Heo' },
    { key: 'chop_pair_pig', category: 'Hàng & Chặt', text: 'Chặt đôi heo!', note: 'Chặt Đôi Heo' },
    { key: 'chop_overlap', category: 'Hàng & Chặt', text: 'Chặt chồng!', note: 'Chặt đè Tứ quý / Đôi thông' },

    // 7. Trạng thái & Lượt chơi (9 câu)
    { key: 'pass', category: 'Trạng thái', text: 'Bỏ!', note: 'Chủ động bỏ lượt' },
    { key: 'no_card', category: 'Trạng thái', text: 'Không có!', note: 'Không có bài đỡ trên bàn' },
    { key: 'one_card_left', category: 'Trạng thái', text: 'Còn một lá!', note: 'Báo khi trên tay chỉ còn 1 lá' },
    { key: 'two_cards_left', category: 'Trạng thái', text: 'Còn hai lá!', note: 'Báo khi còn 2 lá' },
    { key: 'win', category: 'Trạng thái', text: 'Tới!', note: 'Đánh hết bài chiến thắng' },
    { key: 'instant_win', category: 'Trạng thái', text: 'Tới trắng!', note: 'Thắng trắng ngay khi chia bài' },
    { key: 'burn_pig', category: 'Trạng thái', text: 'Thối heo!', note: 'Có người bị úng/thối heo cuối ván' },
    { key: 'cong', category: 'Trạng thái', text: 'Cóng luôn!', note: 'Có người cháy bài 13 lá' },
    { key: 'new_round', category: 'Trạng thái', text: 'Chia bài!', note: 'Bắt đầu chia ván mới' }
  ];

  // Các câu Tán gẫu nhanh, Icon động biểu cảm & Cờ Caro (đã thu sẵn MP3 Neural tiếng Việt bản xứ)
  const EXTRA_VOICE_LINES = [
    { key: 'caro_win', category: 'Cờ Caro', text: 'Thắng cờ rồi!' },
    { key: 'caro_draw', category: 'Cờ Caro', text: 'Hòa cờ!' },
    { key: 'emote_laugh', category: 'Biểu cảm', text: 'Há há há! Đỡ sao nổi!' },
    { key: 'emote_cry', category: 'Biểu cảm', text: 'Hu hu hu... Bài đen quá trời ơi...' },
    { key: 'emote_hurry', category: 'Biểu cảm', text: 'Đánh lẹ đi bạn ơi! Ngủ gật hả?' },
    { key: 'emote_cool', category: 'Biểu cảm', text: 'Ái chà! Trình là đây chứ đâu!' },
    { key: 'emote_tease', category: 'Biểu cảm', text: 'Lêu lêu! Có ngon thì chặt đi!' },
    { key: 'emote_angry', category: 'Biểu cảm', text: 'Trời đất ơi! Cay thiệt chứ!' },
    { key: 'emote_shock', category: 'Biểu cảm', text: 'Ối trời ơi! Hàng ở đâu ra lắm vậy?' },
    { key: 'emote_clap', category: 'Biểu cảm', text: 'Hay quá bạn ơi! Quá đỉnh luôn!' },
    { key: 'chat_hurry', category: 'Tán gẫu', text: 'Đánh lẹ đi bạn ơi!' },
    { key: 'chat_pig', category: 'Tán gẫu', text: 'Cho mình xin con heo nha!' },
    { key: 'chat_bad', category: 'Tán gẫu', text: 'Trời ơi... bài xấu quá trời luôn...' },
    { key: 'chat_chop', category: 'Tán gẫu', text: 'Chặt đẹp luôn! Quá đã!' },
    { key: 'chat_bomb', category: 'Tán gẫu', text: 'Coi chừng nha, mình có hàng đó!' },
    { key: 'chat_win', category: 'Tán gẫu', text: 'Há há, ván này mình tới chắc rồi!' }
  ];

  const VOICE_MAP = {};
  for (const item of VOICE_LINES) {
    VOICE_MAP[item.key] = item;
  }
  for (const item of EXTRA_VOICE_LINES) {
    VOICE_MAP[item.key] = item;
  }

  // Toàn bộ 95 file MP3 giọng Nam (NamMinhNeural) & Nữ (HoaiMyNeural) bản xứ đã được đóng gói sẵn trong assets/voices/
  const HAS_PREBUILT_MP3 = {
    male: true,
    female: true
  };

  const AVAILABLE_MP3_KEYS = {
    male: [],
    female: []
  };

  TLMN.VoiceManifest = {
    VOICE_LINES,
    EXTRA_VOICE_LINES,
    VOICE_MAP,
    HAS_PREBUILT_MP3,
    AVAILABLE_MP3_KEYS
  };
})(window);
