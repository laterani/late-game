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

  // Cấu hình ngữ điệu cảm xúc cho giọng đọc Tán gẫu nhanh & Icon động
  const EMOTION_PROSODY = {
    laugh: { malePitch: 1.18, femalePitch: 1.52, rate: 1.22, bubbleVariant: 'chop' },
    cry: { malePitch: 0.74, femalePitch: 1.04, rate: 0.85, bubbleVariant: 'pass' },
    hurry: { malePitch: 1.08, femalePitch: 1.38, rate: 1.34, bubbleVariant: 'warn' },
    cool: { malePitch: 0.82, femalePitch: 1.14, rate: 0.98, bubbleVariant: 'chop' },
    tease: { malePitch: 1.22, femalePitch: 1.56, rate: 1.18, bubbleVariant: 'chop' },
    angry: { malePitch: 0.78, femalePitch: 1.34, rate: 1.16, bubbleVariant: 'warn' },
    shock: { malePitch: 1.16, femalePitch: 1.50, rate: 1.26, bubbleVariant: '' },
    clap: { malePitch: 1.10, femalePitch: 1.42, rate: 1.20, bubbleVariant: 'chop' }
  };

  // 8 Icon động vui nhộn (SVG hoạt hình nhiều lớp, không dùng trùng ID)
  const QUICK_EMOTES = [
    {
      id: 'emote_laugh',
      emoteId: 'laugh',
      title: 'Cười khoái chí',
      bubbleText: 'Há há há!',
      spokenText: 'Há há há! Đỡ sao nổi!',
      emotion: 'laugh',
      svg:
        '<svg class="emote-svg emote-laugh" viewBox="0 0 64 64" aria-hidden="true">' +
        '<g class="em-head">' +
        '<circle cx="32" cy="33" r="23" fill="#ffd32a" stroke="#8c5400" stroke-width="2.6"/>' +
        '<ellipse cx="32" cy="24" rx="16" ry="7" fill="#fff3a6" opacity="0.45"/>' +
        '<path d="M18 27 Q23 20 28 27" fill="none" stroke="#4a2500" stroke-width="3.2" stroke-linecap="round"/>' +
        '<path d="M36 27 Q41 20 46 27" fill="none" stroke="#4a2500" stroke-width="3.2" stroke-linecap="round"/>' +
        '<g class="em-mouth">' +
        '<path d="M17 34 Q32 54 47 34 Z" fill="#7b1113" stroke="#4a2500" stroke-width="2.2"/>' +
        '<path d="M24 43 Q32 49 40 43 Q32 39 24 43 Z" fill="#ff7675"/>' +
        '</g>' +
        '</g>' +
        '<path class="em-tear-l" d="M15 29 C8 30 6 37 11 40 C15 41 17 35 15 29 Z" fill="#48dbfb" stroke="#0984e3" stroke-width="1.4"/>' +
        '<path class="em-tear-r" d="M49 29 C56 30 58 37 53 40 C49 41 47 35 49 29 Z" fill="#48dbfb" stroke="#0984e3" stroke-width="1.4"/>' +
        '</svg>'
    },
    {
      id: 'emote_cry',
      emoteId: 'cry',
      title: 'Khóc ròng',
      bubbleText: 'Hu hu đen quá...',
      spokenText: 'Hu hu hu... Bài đen quá trời ơi...',
      emotion: 'cry',
      svg:
        '<svg class="emote-svg emote-cry" viewBox="0 0 64 64" aria-hidden="true">' +
        '<g class="em-head">' +
        '<circle cx="32" cy="32" r="23" fill="#ffcf4b" stroke="#7f5200" stroke-width="2.6"/>' +
        '<path d="M17 22 L27 25" stroke="#4a2500" stroke-width="2.8" stroke-linecap="round"/>' +
        '<path d="M47 22 L37 25" stroke="#4a2500" stroke-width="2.8" stroke-linecap="round"/>' +
        '<ellipse cx="22" cy="29" rx="3.8" ry="4.2" fill="#2d1a06"/>' +
        '<ellipse cx="42" cy="29" rx="3.8" ry="4.2" fill="#2d1a06"/>' +
        '<circle cx="21" cy="27.5" r="1.4" fill="#fff"/>' +
        '<circle cx="41" cy="27.5" r="1.4" fill="#fff"/>' +
        '<rect class="em-stream-l" x="18.5" y="33" width="7" height="22" rx="3.5" fill="#48dbfb"/>' +
        '<rect class="em-stream-r" x="38.5" y="33" width="7" height="22" rx="3.5" fill="#48dbfb"/>' +
        '<path d="M23 45 Q32 37 41 45" fill="none" stroke="#5c2309" stroke-width="3.2" stroke-linecap="round"/>' +
        '</g>' +
        '<circle class="em-drop-l" cx="22" cy="54" r="3" fill="#74b9ff"/>' +
        '<circle class="em-drop-r" cx="42" cy="54" r="3" fill="#74b9ff"/>' +
        '</svg>'
    },
    {
      id: 'emote_hurry',
      emoteId: 'hurry',
      title: 'Hối đánh lẹ',
      bubbleText: 'Đánh lẹ đi! Ngủ gật hả?',
      spokenText: 'Đánh lẹ đi bạn ơi! Ngủ gật hả?',
      emotion: 'hurry',
      svg:
        '<svg class="emote-svg emote-hurry" viewBox="0 0 64 64" aria-hidden="true">' +
        '<path class="em-wave" d="M8 18 Q6 10 14 8 M56 18 Q58 10 50 8" fill="none" stroke="#ffeaa7" stroke-width="2.6" stroke-linecap="round"/>' +
        '<g class="em-bell">' +
        '<path d="M13 18 A8 8 0 0 1 25 11 Z" fill="#ff5252" stroke="#7b1113" stroke-width="2"/>' +
        '<path d="M51 18 A8 8 0 0 0 39 11 Z" fill="#ff5252" stroke="#7b1113" stroke-width="2"/>' +
        '<line x1="21" y1="51" x2="15" y2="58" stroke="#8c5400" stroke-width="3.4" stroke-linecap="round"/>' +
        '<line x1="43" y1="51" x2="49" y2="58" stroke="#8c5400" stroke-width="3.4" stroke-linecap="round"/>' +
        '<circle cx="32" cy="35" r="20" fill="#ffd32a" stroke="#8c5400" stroke-width="2.8"/>' +
        '<circle cx="32" cy="35" r="15.5" fill="#fff9e6" stroke="#d89b1c" stroke-width="1.5"/>' +
        '<g class="em-clock-hand">' +
        '<line x1="32" y1="35" x2="32" y2="23" stroke="#c0392b" stroke-width="3" stroke-linecap="round"/>' +
        '<line x1="32" y1="35" x2="41" y2="35" stroke="#2d1a06" stroke-width="2.6" stroke-linecap="round"/>' +
        '</g>' +
        '<circle cx="32" cy="35" r="2.6" fill="#c0392b"/>' +
        '</g>' +
        '</svg>'
    },
    {
      id: 'emote_cool',
      emoteId: 'cool',
      title: 'Ngầu lòi',
      bubbleText: 'Ái chà! Trình là đây!',
      spokenText: 'Ái chà! Trình là đây chứ đâu!',
      emotion: 'cool',
      svg:
        '<svg class="emote-svg emote-cool" viewBox="0 0 64 64" aria-hidden="true">' +
        '<g class="em-head">' +
        '<circle cx="32" cy="33" r="23" fill="#ffd32a" stroke="#8c5400" stroke-width="2.6"/>' +
        '<g class="em-glasses">' +
        '<rect x="11" y="23" width="19" height="12" rx="3.5" fill="#111827" stroke="#000" stroke-width="2"/>' +
        '<rect x="34" y="23" width="19" height="12" rx="3.5" fill="#111827" stroke="#000" stroke-width="2"/>' +
        '<line x1="30" y1="27" x2="34" y2="27" stroke="#000" stroke-width="2.6"/>' +
        '<line x1="9" y1="26" x2="11" y2="27" stroke="#000" stroke-width="2.6"/>' +
        '<line x1="53" y1="27" x2="55" y2="26" stroke="#000" stroke-width="2.6"/>' +
        '<path class="em-shine" d="M15 33 L22 25 M38 33 L45 25" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>' +
        '</g>' +
        '<path d="M22 43 Q33 49 44 40" fill="none" stroke="#4a2500" stroke-width="3.2" stroke-linecap="round"/>' +
        '</g>' +
        '<polygon class="em-star" points="53,10 55,15 60,17 55,19 53,24 51,19 46,17 51,15" fill="#fff9c4" stroke="#f39c12" stroke-width="1"/>' +
        '</svg>'
    },
    {
      id: 'emote_tease',
      emoteId: 'tease',
      title: 'Lêu lêu chọc quê',
      bubbleText: 'Lêu lêu! Ngon chặt đi!',
      spokenText: 'Lêu lêu! Có ngon thì chặt đi!',
      emotion: 'tease',
      svg:
        '<svg class="emote-svg emote-tease" viewBox="0 0 64 64" aria-hidden="true">' +
        '<g class="em-head">' +
        '<circle cx="32" cy="32" r="23" fill="#ffd32a" stroke="#8c5400" stroke-width="2.6"/>' +
        '<path d="M17 24 L26 28 L17 31" fill="none" stroke="#4a2500" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="42" cy="27" r="5.5" fill="#fff" stroke="#4a2500" stroke-width="2"/>' +
        '<circle cx="41" cy="27" r="2.7" fill="#2d1a06"/>' +
        '<path d="M20 39 Q32 46 44 39" fill="none" stroke="#4a2500" stroke-width="3" stroke-linecap="round"/>' +
        '<path class="em-tongue" d="M26 41 L38 41 L38 50 C38 55 26 55 26 50 Z" fill="#ff6b81" stroke="#831843" stroke-width="2"/>' +
        '</g>' +
        '</svg>'
    },
    {
      id: 'emote_angry',
      emoteId: 'angry',
      title: 'Cay cú bốc khói',
      bubbleText: 'Trời ơi! Cay thiệt chứ!',
      spokenText: 'Trời đất ơi! Cay thiệt chứ!',
      emotion: 'angry',
      svg:
        '<svg class="emote-svg emote-angry" viewBox="0 0 64 64" aria-hidden="true">' +
        '<g class="em-head">' +
        '<circle cx="32" cy="34" r="22.5" fill="#ff6b4a" stroke="#7b1113" stroke-width="2.6"/>' +
        '<path d="M16 22 L28 28" stroke="#3b0707" stroke-width="3.4" stroke-linecap="round"/>' +
        '<path d="M48 22 L36 28" stroke="#3b0707" stroke-width="3.4" stroke-linecap="round"/>' +
        '<circle cx="23" cy="31" r="3.4" fill="#2d0606"/>' +
        '<circle cx="41" cy="31" r="3.4" fill="#2d0606"/>' +
        '<rect x="20" y="41" width="24" height="8" rx="3.5" fill="#fff" stroke="#3b0707" stroke-width="2.2"/>' +
        '<line x1="26" y1="41" x2="26" y2="49" stroke="#3b0707" stroke-width="1.8"/>' +
        '<line x1="32" y1="41" x2="32" y2="49" stroke="#3b0707" stroke-width="1.8"/>' +
        '<line x1="38" y1="41" x2="38" y2="49" stroke="#3b0707" stroke-width="1.8"/>' +
        '</g>' +
        '<circle class="em-steam-1" cx="10" cy="20" r="5.5" fill="#fff" stroke="#cbd5e1" stroke-width="1.4"/>' +
        '<circle class="em-steam-2" cx="54" cy="20" r="5.5" fill="#fff" stroke="#cbd5e1" stroke-width="1.4"/>' +
        '</svg>'
    },
    {
      id: 'emote_shock',
      emoteId: 'shock',
      title: 'Toát mồ hôi / Hết hồn',
      bubbleText: 'Ối trời! Hàng đâu ra lắm vậy?',
      spokenText: 'Ối trời ơi! Hàng ở đâu ra lắm vậy?',
      emotion: 'shock',
      svg:
        '<svg class="emote-svg emote-shock" viewBox="0 0 64 64" aria-hidden="true">' +
        '<g class="em-head">' +
        '<circle cx="32" cy="33" r="23" fill="#ffe066" stroke="#7f5200" stroke-width="2.6"/>' +
        '<ellipse cx="22" cy="27" rx="6" ry="7.2" fill="#fff" stroke="#2d1a06" stroke-width="2.2"/>' +
        '<ellipse cx="42" cy="27" rx="6" ry="7.2" fill="#fff" stroke="#2d1a06" stroke-width="2.2"/>' +
        '<circle cx="22" cy="27" r="2.2" fill="#111"/>' +
        '<circle cx="42" cy="27" r="2.2" fill="#111"/>' +
        '<ellipse class="em-mouth" cx="32" cy="45" rx="6.5" ry="8" fill="#5c1111" stroke="#2d1a06" stroke-width="2.2"/>' +
        '</g>' +
        '<path class="em-sweat" d="M51 14 C46 22 46 27 51 28 C56 27 56 22 51 14 Z" fill="#48dbfb" stroke="#0984e3" stroke-width="1.5"/>' +
        '</svg>'
    },
    {
      id: 'emote_clap',
      emoteId: 'clap',
      title: 'Vỗ tay khen hay',
      bubbleText: 'Hay quá! Quá đỉnh luôn!',
      spokenText: 'Hay quá bạn ơi! Quá đỉnh luôn!',
      emotion: 'clap',
      svg:
        '<svg class="emote-svg emote-clap" viewBox="0 0 64 64" aria-hidden="true">' +
        '<polygon class="em-star" points="32,5 34.5,11 41,11.5 36,16 37.5,22 32,18.5 26.5,22 28,16 23,11.5 29.5,11" fill="#fff200" stroke="#e67e22" stroke-width="1.2"/>' +
        '<g class="em-hand-l">' +
        '<path d="M16 44 L23 25 C25 21 30 23 29 27 L27 35 L31 24 C33 21 37 23 35 27 L31 46 C28 53 18 52 16 44 Z" fill="#ffbe76" stroke="#8c4a08" stroke-width="2.2"/>' +
        '</g>' +
        '<g class="em-hand-r">' +
        '<path d="M48 44 L41 25 C39 21 34 23 35 27 L37 35 L33 24 C31 21 27 23 29 27 L33 46 C36 53 46 52 48 44 Z" fill="#ffcf91" stroke="#8c4a08" stroke-width="2.2"/>' +
        '</g>' +
        '</svg>'
    }
  ];

  // Câu tán gẫu nhanh kèm biểu cảm ngữ điệu & icon động đi kèm
  const QUICK_CHAT_ITEMS = [
    {
      id: 'chat_hurry',
      emoteId: 'hurry',
      icon: '⏰',
      text: 'Đánh lẹ bạn ơi!',
      spokenText: 'Đánh lẹ đi bạn ơi!',
      emotion: 'hurry'
    },
    {
      id: 'chat_pig',
      emoteId: 'tease',
      icon: '😜',
      text: 'Xin con heo nhé!',
      spokenText: 'Cho mình xin con heo nha!',
      emotion: 'tease'
    },
    {
      id: 'chat_bad',
      emoteId: 'cry',
      icon: '😭',
      text: 'Bài xấu quá trời!',
      spokenText: 'Trời ơi... bài xấu quá trời luôn...',
      emotion: 'cry'
    },
    {
      id: 'chat_chop',
      emoteId: 'cool',
      icon: '😎',
      text: 'Chặt đẹp luôn!',
      spokenText: 'Chặt đẹp luôn! Quá đã!',
      emotion: 'cool'
    },
    {
      id: 'chat_bomb',
      emoteId: 'shock',
      icon: '😱',
      text: 'Cẩn thận có hàng!',
      spokenText: 'Coi chừng nha, mình có hàng đó!',
      emotion: 'shock'
    },
    {
      id: 'chat_win',
      emoteId: 'laugh',
      icon: '😂',
      text: 'Ván này mình tới chắc!',
      spokenText: 'Há há, ván này mình tới chắc rồi!',
      emotion: 'laugh'
    }
  ];

  const QUICK_CHATS = QUICK_CHAT_ITEMS.map((item) => item.text);

  const TURN_TIMEOUT_OPTIONS = [15, 20, 30];

  const DEFAULT_SETTINGS = {
    playerName: '',
    isCustomName: false,
    voiceEnabled: true,
    sfxEnabled: true,
    bgmEnabled: false,
    autoNextRound: true,
    masterVolume: 0.85,
    playerVoiceGender: 'mixed', // 'mixed' | 'male' | 'female'
    botSpeed: 'normal',        // 'fast' | 'normal' | 'slow'
    difficulty: 'medium',      // 'easy' | 'medium' | 'hard'
    ruleSet: 'nhat_an_tat',    // 'nhat_an_tat' | 'xep_hang'
    noPigLast: false,          // Khi tích vào: Cấm đánh Heo (2) ở nước cuối cùng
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
    QUICK_EMOTES,
    QUICK_CHAT_ITEMS,
    EMOTION_PROSODY,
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
