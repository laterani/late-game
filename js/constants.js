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

  // Danh sách tên Bot dự phòng tự động thay thế nếu người chơi đặt tên trùng với 1 trong 3 Bot mặc định
  const BOT_BACKUP_NAMES = [
    'Cô Ba Trà Vinh',
    'Anh Sáu Bạc Liêu',
    'Chú Bảy Cần Thơ',
    'Út Nhỏ Mỹ Tho',
    'Ông Năm Gia Định'
  ];

  // Tiền tố tạo tên ngẫu nhiên cho người chơi mới chưa đặt tên riêng
  const AUTO_NICKNAME_PREFIXES = [
    'Đại Hiệp',
    'Cao Thủ',
    'Hào Kiệt',
    'Lãng Tử',
    'Kỳ Thủ',
    'Công Tử'
  ];

  function normalizeNameKey(name) {
    return String(name || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }

  /**
   * Đảm bảo tên không bao giờ bị trùng lặp trong cùng 1 bàn chơi.
   * Nếu `desiredName` đã tồn tại trong `usedKeysSet`, tự động gắn hậu tố (2), (3), (4)... và ghi nhận vào `usedKeysSet`.
   */
  function makeUniqueName(desiredName, usedKeysSet, maxLen) {
    const limit = maxLen || 18;
    const used = usedKeysSet || new Set();
    let base = String(desiredName || 'Người Chơi')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, limit);
    if (!base) base = 'Người Chơi';

    const baseKey = normalizeNameKey(base);
    if (!used.has(baseKey)) {
      used.add(baseKey);
      return base;
    }

    // Nếu tên đã có dạng "Tên (2)" sẵn thì tách gốc để đánh số tiếp gọn gàng
    const strippedBase = base.replace(/\s*\(\d+\)$/, '').trim() || base;

    for (let suffixNum = 2; suffixNum <= 99; suffixNum++) {
      const suffix = ` (${suffixNum})`;
      const trimmedRoot = strippedBase.slice(0, Math.max(1, limit - suffix.length)).trim();
      const candidate = `${trimmedRoot}${suffix}`;
      const key = normalizeNameKey(candidate);
      if (!used.has(key)) {
        used.add(key);
        return candidate;
      }
    }

    const fallback = `${strippedBase.slice(0, Math.max(1, limit - 4))}_${Math.floor(10 + Math.random() * 89)}`;
    used.add(normalizeNameKey(fallback));
    return fallback;
  }

  /**
   * Sinh tên tự động không trùng với các tên Bot mặc định hay danh sách loại trừ
   */
  function generateAutoPlayerName(excludeNames) {
    const used = new Set(
      DEFAULT_CHARACTERS.slice(1)
        .map((c) => normalizeNameKey(c.name))
        .concat((excludeNames || []).map(normalizeNameKey))
    );

    for (let attempt = 0; attempt < 12; attempt++) {
      const prefix = AUTO_NICKNAME_PREFIXES[Math.floor(Math.random() * AUTO_NICKNAME_PREFIXES.length)];
      const tag = 10 + Math.floor(Math.random() * 90);
      const candidate = `${prefix} ${tag}`;
      if (!used.has(normalizeNameKey(candidate))) {
        return candidate;
      }
    }
    return makeUniqueName('Đại Hiệp', used, 18);
  }

  // Câu chat nhanh kiểu cổng game bài Việt 2010–2016
  const QUICK_CHATS = [
    'Đánh lẹ bạn ơi!',
    'Xin con heo nhé!',
    'Bài xấu quá trời!',
    'Chặt đẹp luôn!',
    'Cẩn thận có hàng!',
    'Ván này mình tới chắc!'
  ];

  const TURN_TIMEOUT_OPTIONS = [15, 20, 30];

  const DEFAULT_SETTINGS = {
    playerName: '',
    isCustomName: false,
    voiceEnabled: true,
    sfxEnabled: true,
    bgmEnabled: false,
    autoNextRound: true,
    masterVolume: 0.85,
    playerVoiceGender: 'male', // 'male' | 'female'
    botSpeed: 'normal',        // 'fast' | 'normal' | 'slow'
    difficulty: 'medium',      // 'easy' | 'medium' | 'hard'
    ruleSet: 'nhat_an_tat',    // 'nhat_an_tat' | 'xep_hang'
    turnTimeoutSec: 20,        // 15 | 20 | 30 (giây tự đánh con nhỏ nhất hợp lệ)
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
    BOT_BACKUP_NAMES,
    AUTO_NICKNAME_PREFIXES,
    QUICK_CHATS,
    TURN_TIMEOUT_OPTIONS,
    DEFAULT_SETTINGS,
    BOT_DELAY_MS,
    normalizeNameKey,
    makeUniqueName,
    generateAutoPlayerName,
    RANK_2_INDEX: 12,
    RANK_A_INDEX: 11,
    RANK_3_INDEX: 0,
    THREE_SPADES_POWER: 0 // rank 0 (3) * 4 + suit 0 (Bích) = 0
  };
})(window);
