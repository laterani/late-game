/**
 * Hằng số & Cấu hình Tiến Lên Miền Nam Cổ Điển (Phong cách BigMax 2010–2016)
 * Hoạt động trực tiếp qua file:// (index.html) và GitHub Pages (https://)
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});

  // Thứ tự hạng bài từ 3 (nhỏ nhất = 0) đến 2 / Heo (lớn nhất = 12)
  const RANKS = [
    { index: 0, code: '3', label: '3', spoken: 'ba' },
    { index: 1, code: '4', label: '4', spoken: 'bốn' },
    { index: 2, code: '5', label: '5', spoken: 'năm' },
    { index: 3, code: '6', label: '6', spoken: 'sáu' },
    { index: 4, code: '7', label: '7', spoken: 'bảy' },
    { index: 5, code: '8', label: '8', spoken: 'tám' },
    { index: 6, code: '9', label: '9', spoken: 'chín' },
    { index: 7, code: '10', label: '10', spoken: 'mười' },
    { index: 8, code: 'J', label: 'J', spoken: 'bồi' },
    { index: 9, code: 'Q', label: 'Q', spoken: 'đầm' },
    { index: 10, code: 'K', label: 'K', spoken: 'già' },
    { index: 11, code: 'A', label: 'A', spoken: 'át' },
    { index: 12, code: '2', label: '2', spoken: 'heo' }
  ];

  // Thứ tự chất bài chuẩn Tiến Lên Miền Nam: Bích < Chuồn < Rô < Cơ
  const SUITS = [
    { index: 0, code: 'S', symbol: '♠', name: 'Bích', spoken: 'bích', color: 'black' },
    { index: 1, code: 'C', symbol: '♣', name: 'Chuồn', spoken: 'chuồn', color: 'black' },
    { index: 2, code: 'D', symbol: '♦', name: 'Rô', spoken: 'rô', color: 'red' },
    { index: 3, code: 'H', symbol: '♥', name: 'Cơ', spoken: 'cơ', color: 'red' }
  ];

  const COMBO_TYPES = {
    INVALID: 'INVALID',
    SINGLE: 'SINGLE',
    PAIR: 'PAIR',
    TRIPLE: 'TRIPLE',
    STRAIGHT: 'STRAIGHT',
    QUAD: 'QUAD',
    CONSECUTIVE_PAIRS: 'CONSECUTIVE_PAIRS'
  };

  const COMBO_LABELS = {
    SINGLE: 'Bài lẻ',
    PAIR: 'Đôi',
    TRIPLE: 'Ba con',
    STRAIGHT: 'Sảnh',
    QUAD: 'Tứ quý',
    CONSECUTIVE_PAIRS: 'Đôi thông'
  };

  // Thông tin nhân vật mặc định trên bàn (Người chơi ở dưới, 3 bot ở Phải - Trên - Trái)
  const DEFAULT_CHARACTERS = [
    {
      seat: 0,
      id: 'player',
      name: 'Đại Hiệp',
      isBot: false,
      avatar: 'assets/avatars/player.svg',
      voiceProfile: { gender: 'male', pitch: 1.0, rate: 1.16, label: 'Nam chuẩn' }
    },
    {
      seat: 1,
      id: 'bot_right',
      name: 'Anh Hai Chợ Lớn',
      isBot: true,
      avatar: 'assets/avatars/anh-hai.svg',
      voiceProfile: { gender: 'male', pitch: 0.88, rate: 1.14, label: 'Nam trầm' }
    },
    {
      seat: 2,
      id: 'bot_top',
      name: 'Út Lan Miền Tây',
      isBot: true,
      avatar: 'assets/avatars/ut-lan.svg',
      voiceProfile: { gender: 'female', pitch: 1.18, rate: 1.18, label: 'Nữ miền Nam' }
    },
    {
      seat: 3,
      id: 'bot_left',
      name: 'Chú Tư Sài Gòn',
      isBot: true,
      avatar: 'assets/avatars/chu-tu.svg',
      voiceProfile: { gender: 'male', pitch: 1.08, rate: 1.24, label: 'Nam lanh lẹ' }
    }
  ];

  // Câu chat nhanh kiểu cổng game bài Việt 2010–2016
  const QUICK_CHATS = [
    'Đánh lẹ bạn ơi!',
    'Xin con heo nhé!',
    'Bài xấu quá trời!',
    'Chặt đẹp luôn!',
    'Cẩn thận có hàng!',
    'Ván này mình tới chắc!'
  ];

  const DEFAULT_SETTINGS = {
    playerName: 'Đại Hiệp',
    voiceEnabled: true,
    sfxEnabled: true,
    bgmEnabled: false,
    autoNextRound: true,
    masterVolume: 0.85,
    playerVoiceGender: 'male', // 'male' | 'female'
    botSpeed: 'normal',        // 'fast' | 'normal' | 'slow'
    difficulty: 'medium',      // 'easy' | 'medium' | 'hard'
    ruleSet: 'nhat_an_tat',    // 'nhat_an_tat' | 'xep_hang'
    caroBoardSize: 10,         // 3 | 5 | 10 | 15
    caroBotDifficulty: 'medium', // 'easy' | 'medium' | 'hard'
    caroFirstTurn: 'X',        // 'X' (Bạn) | 'O' (Máy) | 'alternate' (Luân phiên)
    caroHighlightLast: true
  };

  const BOT_DELAY_MS = {
    fast: { min: 480, max: 760 },
    normal: { min: 850, max: 1300 },
    slow: { min: 1450, max: 2100 }
  };

  TLMN.Constants = {
    RANKS,
    SUITS,
    COMBO_TYPES,
    COMBO_LABELS,
    DEFAULT_CHARACTERS,
    QUICK_CHATS,
    DEFAULT_SETTINGS,
    BOT_DELAY_MS,
    RANK_2_INDEX: 12,
    RANK_A_INDEX: 11,
    RANK_3_INDEX: 0,
    THREE_SPADES_POWER: 0 // rank 0 (3) * 4 + suit 0 (Bích) = 0
  };
})(window);
