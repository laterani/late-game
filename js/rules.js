/**
 * Module Luật Chơi Tiến Lên Miền Nam (Chuẩn Truyền Thống Việt Nam)
 * - Bộ bài 52 lá, 3 -> 2, chất Bích < Chuồn < Rô < Cơ
 * - Nhận diện: Lẻ, Đôi, Ba con, Sảnh (không chứa 2), Tứ quý, 3/4/5/6 Đôi thông (không chứa 2)
 * - Luật chặt:
 *   + 3 đôi thông chặt 1 Heo hoặc 3 đôi thông nhỏ hơn (cần vòng)
 *   + Tứ quý chặt 1 Heo, Đôi Heo, 3 đôi thông, Tứ quý nhỏ hơn (cần vòng)
 *   + 4+ đôi thông chặt 1 Heo, Đôi Heo, 3 đôi thông, Tứ quý, Đôi thông nhỏ hơn (KHÔNG cần vòng)
 * - Tới trắng: Sảnh rồng (3->A), Tứ quý Heo, 6 đôi thông, 5 đôi thông, 6 đôi, 4 sám cô,
 *   và (ván đầu tiên có 3 Bích) Tứ quý 3.
 * - Thối heo, thối hàng (tứ quý, đôi thông), cóng (cháy 13 lá).
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});
  const { RANKS, SUITS, COMBO_TYPES, RANK_2_INDEX, THREE_SPADES_POWER } = TLMN.Constants;

  /**
   * Tạo lá bài từ rankIndex (0..12) và suitIndex (0..3)
   */
  function createCard(rankIndex, suitIndex) {
    const rank = RANKS[rankIndex];
    const suit = SUITS[suitIndex];
    const power = rankIndex * 4 + suitIndex;
    return {
      id: `${rank.code}${suit.code}`,
      power,
      rankIndex,
      suitIndex,
      rankCode: rank.code,
      rankLabel: rank.label,
      rankSpoken: rank.spoken,
      suitCode: suit.code,
      suitSymbol: suit.symbol,
      suitName: suit.name,
      suitSpoken: suit.spoken,
      color: suit.color
    };
  }

  /**
   * Khôi phục đối tượng lá bài từ mã power (0..51)
   */
  function cardFromPower(power) {
    const rankIndex = Math.floor(power / 4);
    const suitIndex = power % 4;
    return createCard(rankIndex, suitIndex);
  }

  /**
   * Tạo bộ bài 52 lá mới
   */
  function createDeck() {
    const deck = [];
    for (let r = 0; r < 13; r++) {
      for (let s = 0; s < 4; s++) {
        deck.push(createCard(r, s));
      }
    }
    return deck;
  }

  /**
   * Xào bài bằng thuật toán Fisher-Yates (kèm crypto.getRandomValues nếu có)
   */
  function shuffleDeck(deck) {
    const arr = deck.slice();
    const randUint32 = new Uint32Array(1);
    const getRand = (max) => {
      if (global.crypto && global.crypto.getRandomValues) {
        global.crypto.getRandomValues(randUint32);
        return randUint32[0] % max;
      }
      return Math.floor(Math.random() * max);
    };
    for (let i = arr.length - 1; i > 0; i--) {
      const j = getRand(i + 1);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /**
   * Sắp xếp bài tăng dần theo sức mạnh (3 Bích -> 2 Cơ)
   */
  function sortCardsByRank(cards) {
    return cards.slice().sort((a, b) => a.power - b.power);
  }

  /**
   * Sắp xếp bài thông minh theo nhóm bộ (Đôi/Sám/Tứ quý/Sảnh đứng cạnh nhau, lẻ bên phải)
   */
  function sortCardsByGroup(cards) {
    const sorted = sortCardsByRank(cards);
    const byRank = new Map();
    for (const c of sorted) {
      if (!byRank.has(c.rankIndex)) byRank.set(c.rankIndex, []);
      byRank.get(c.rankIndex).push(c);
    }

    const multiGroup = [];
    const singles = [];
    for (const [, list] of byRank.entries()) {
      if (list.length >= 2) {
        multiGroup.push(...list);
      } else {
        singles.push(list[0]);
      }
    }
    return [...multiGroup, ...singles];
  }

  /**
   * Chia bài cho 4 người chơi (mỗi người 13 lá)
   */
  function dealHands() {
    const deck = shuffleDeck(createDeck());
    const hands = [[], [], [], []];
    for (let i = 0; i < 52; i++) {
      hands[i % 4].push(deck[i]);
    }
    for (let s = 0; s < 4; s++) {
      hands[s] = sortCardsByRank(hands[s]);
    }
    return hands;
  }

  /**
   * Tìm ghế nào đang giữ lá 3 Bích
   */
  function findThreeSpadesHolder(hands) {
    for (let s = 0; s < hands.length; s++) {
      if (hands[s].some((c) => c.power === THREE_SPADES_POWER)) {
        return s;
      }
    }
    return 0;
  }

  /**
   * Phân tích một tập lá bài và xác định tổ hợp Tiến Lên Miền Nam
   */
  function analyzeCombo(cards) {
    if (!Array.isArray(cards) || cards.length === 0) {
      return { type: COMBO_TYPES.INVALID, valid: false, reason: 'Chưa chọn lá bài nào.' };
    }

    const sorted = sortCardsByRank(cards);
    const n = sorted.length;
    const highCard = sorted[n - 1];
    const lowCard = sorted[0];

    // Kiểm tra trùng lá
    for (let i = 1; i < n; i++) {
      if (sorted[i].power === sorted[i - 1].power) {
        return { type: COMBO_TYPES.INVALID, valid: false, reason: 'Lá bài bị trùng lặp.' };
      }
    }

    // 1. Bài lẻ (1 lá)
    if (n === 1) {
      return {
        type: COMBO_TYPES.SINGLE,
        valid: true,
        cards: sorted,
        length: 1,
        rankIndex: highCard.rankIndex,
        highCard,
        highPower: highCard.power,
        isPig: highCard.rankIndex === RANK_2_INDEX,
        voiceKey: `single_${highCard.rankCode}`,
        spokenText: `${capitalize(highCard.rankSpoken)}!`
      };
    }

    // 2. Đôi (2 lá cùng hạng)
    if (n === 2) {
      if (sorted[0].rankIndex === sorted[1].rankIndex) {
        return {
          type: COMBO_TYPES.PAIR,
          valid: true,
          cards: sorted,
          length: 2,
          rankIndex: highCard.rankIndex,
          highCard,
          highPower: highCard.power,
          isPairPig: highCard.rankIndex === RANK_2_INDEX,
          voiceKey: `pair_${highCard.rankCode}`,
          spokenText: `Đôi ${highCard.rankSpoken}!`
        };
      }
      return { type: COMBO_TYPES.INVALID, valid: false, reason: 'Hai lá bài không cùng số để tạo thành Đôi.' };
    }

    // 3. Ba con / Sám cô (3 lá cùng hạng)
    if (n === 3 && sorted[0].rankIndex === sorted[1].rankIndex && sorted[1].rankIndex === sorted[2].rankIndex) {
      return {
        type: COMBO_TYPES.TRIPLE,
        valid: true,
        cards: sorted,
        length: 3,
        rankIndex: highCard.rankIndex,
        highCard,
        highPower: highCard.power,
        voiceKey: `triple_${highCard.rankCode}`,
        spokenText: `Ba con ${highCard.rankSpoken}!`
      };
    }

    // 4. Tứ quý (4 lá cùng hạng)
    if (
      n === 4 &&
      sorted[0].rankIndex === sorted[1].rankIndex &&
      sorted[1].rankIndex === sorted[2].rankIndex &&
      sorted[2].rankIndex === sorted[3].rankIndex
    ) {
      return {
        type: COMBO_TYPES.QUAD,
        valid: true,
        cards: sorted,
        length: 4,
        rankIndex: highCard.rankIndex,
        highCard,
        highPower: highCard.power,
        isSpecial: true,
        voiceKey: `quad_${highCard.rankCode}`,
        spokenText: `Tứ quý ${highCard.rankSpoken}!`
      };
    }

    // 5. Sảnh (từ 3 lá liên tiếp trở lên, KHÔNG được chứa lá 2/Heo)
    if (n >= 3) {
      const hasTwo = sorted.some((c) => c.rankIndex === RANK_2_INDEX);
      let isStraight = !hasTwo;
      if (isStraight) {
        for (let i = 1; i < n; i++) {
          if (sorted[i].rankIndex !== sorted[i - 1].rankIndex + 1) {
            isStraight = false;
            break;
          }
        }
      }
      if (isStraight) {
        const isDragon = n === 12 && lowCard.rankIndex === 0 && highCard.rankIndex === 11;
        return {
          type: COMBO_TYPES.STRAIGHT,
          valid: true,
          cards: sorted,
          length: n,
          lowRankIndex: lowCard.rankIndex,
          rankIndex: highCard.rankIndex,
          highCard,
          highPower: highCard.power,
          voiceKey: isDragon ? 'straight_dragon' : `straight_to_${highCard.rankCode}`,
          spokenText: isDragon ? 'Sảnh rồng!' : `Sảnh tới ${highCard.rankSpoken}!`
        };
      }
    }

    // 6. Đôi thông (3, 4, 5, 6 đôi liên tiếp, KHÔNG được chứa lá 2/Heo)
    if (n >= 6 && n % 2 === 0) {
      const pairCount = n / 2;
      const hasTwo = sorted.some((c) => c.rankIndex === RANK_2_INDEX);
      if (!hasTwo) {
        let isConsecutivePairs = true;
        for (let p = 0; p < pairCount; p++) {
          const c1 = sorted[p * 2];
          const c2 = sorted[p * 2 + 1];
          if (c1.rankIndex !== c2.rankIndex) {
            isConsecutivePairs = false;
            break;
          }
          if (p > 0) {
            const prevPairRank = sorted[(p - 1) * 2].rankIndex;
            if (c1.rankIndex !== prevPairRank + 1) {
              isConsecutivePairs = false;
              break;
            }
          }
        }
        if (isConsecutivePairs) {
          const countWords = { 3: 'Ba', 4: 'Bốn', 5: 'Năm', 6: 'Sáu' };
          const word = countWords[pairCount] || String(pairCount);
          const keyMap = { 3: 'three_pairs', 4: 'four_pairs', 5: 'five_pairs', 6: 'six_pairs' };
          return {
            type: COMBO_TYPES.CONSECUTIVE_PAIRS,
            valid: true,
            cards: sorted,
            length: n,
            pairCount,
            rankIndex: highCard.rankIndex,
            highCard,
            highPower: highCard.power,
            isSpecial: true,
            noRoundNeeded: pairCount >= 4,
            voiceKey: keyMap[pairCount] || 'four_pairs',
            spokenText: `${word} đôi thông!`
          };
        }
      }
    }

    // Thông báo lỗi ngắn gọn
    if (sorted.some((c) => c.rankIndex === RANK_2_INDEX) && n >= 3) {
      return {
        type: COMBO_TYPES.INVALID,
        valid: false,
        reason: 'Heo không được ghép vào Sảnh hoặc Đôi thông'
      };
    }

    return {
      type: COMBO_TYPES.INVALID,
      valid: false,
      reason: 'Bài chọn không hợp lệ'
    };
  }

  /**
   * Kiểm tra tổ hợp mới (candidate) có chặt/đè được tổ hợp đang nằm trên bàn (target) hay không.
   * Trả về { ok, isChop, chopType, reason }
   * - chopType: null | 'CHOP_PIG' | 'CHOP_PAIR_PIG' | 'CHOP_OVERLAP'
   */
  function canBeatCombo(candidate, target, options) {
    const opts = Object.assign(
      {
        hasPassedInTrick: false,
        mustIncludeThreeSpades: false,
        noPigLast: false,
        handSize: 0
      },
      options
    );

    if (!candidate || !candidate.valid) {
      return { ok: false, isChop: false, chopType: null, reason: candidate ? candidate.reason : 'Bài không hợp lệ' };
    }

    // Kiểm tra bắt buộc có 3 Bích ở lượt mở màn ván đầu tiên
    if (opts.mustIncludeThreeSpades) {
      const has3Spades = candidate.cards.some((c) => c.power === THREE_SPADES_POWER);
      if (!has3Spades) {
        return {
          ok: false,
          isChop: false,
          chopType: null,
          reason: 'Ván đầu phải đánh bài có 3♠'
        };
      }
    }

    // Luật tùy chọn: Heo (lá 2) không được đánh cuối để Tới
    if (
      opts.noPigLast &&
      opts.handSize > 0 &&
      candidate.length >= opts.handSize &&
      candidate.cards.some((c) => c.rankIndex === RANK_2_INDEX)
    ) {
      return {
        ok: false,
        isChop: false,
        chopType: null,
        reason: 'Heo không được đánh cuối'
      };
    }

    // Mở vòng mới (bàn đang trống)
    if (!target) {
      if (opts.hasPassedInTrick) {
        return { ok: false, isChop: false, chopType: null, reason: 'Đã bỏ lượt vòng này' };
      }
      return { ok: true, isChop: false, chopType: null, reason: '' };
    }

    // Nếu người chơi đã bỏ lượt trong vòng này: CHỈ 4+ đôi thông mới có đặc quyền chặt không cần vòng
    if (opts.hasPassedInTrick) {
      const isFourPlusPairs =
        candidate.type === COMBO_TYPES.CONSECUTIVE_PAIRS && candidate.pairCount >= 4;
      if (!isFourPlusPairs) {
        return {
          ok: false,
          isChop: false,
          chopType: null,
          reason: 'Đã bỏ lượt vòng này'
        };
      }
    }

    // --- XÉT CÁC TRƯỜNG HỢP CHẶT HEO & CHẶT HÀNG ---

    // 1. Target là 1 con Heo (SINGLE 2)
    if (target.type === COMBO_TYPES.SINGLE && target.rankIndex === RANK_2_INDEX) {
      // Đè bằng 1 con Heo chất cao hơn (không tính là chặt hàng, chỉ là đè heo lớn hơn)
      if (candidate.type === COMBO_TYPES.SINGLE && candidate.highPower > target.highPower) {
        return { ok: true, isChop: false, chopType: null, reason: '' };
      }
      // Ba đôi thông chặt 1 Heo
      if (candidate.type === COMBO_TYPES.CONSECUTIVE_PAIRS && candidate.pairCount >= 3) {
        return { ok: true, isChop: true, chopType: 'CHOP_PIG', reason: '' };
      }
      // Tứ quý chặt 1 Heo
      if (candidate.type === COMBO_TYPES.QUAD) {
        return { ok: true, isChop: true, chopType: 'CHOP_PIG', reason: '' };
      }
      return {
        ok: false,
        isChop: false,
        chopType: null,
        reason: 'Chưa đủ lớn để đè / chặt Heo'
      };
    }

    // 2. Target là Đôi Heo (PAIR 2)
    if (target.type === COMBO_TYPES.PAIR && target.rankIndex === RANK_2_INDEX) {
      // Đôi Heo chất cao hơn (ví dụ 2♠+2♥ đè 2♣+2♦ vì 2♥ > 2♦)
      if (candidate.type === COMBO_TYPES.PAIR && candidate.highPower > target.highPower) {
        return { ok: true, isChop: false, chopType: null, reason: '' };
      }
      // Tứ quý chặt Đôi Heo
      if (candidate.type === COMBO_TYPES.QUAD) {
        return { ok: true, isChop: true, chopType: 'CHOP_PAIR_PIG', reason: '' };
      }
      // Bốn đôi thông (hoặc hơn) chặt Đôi Heo (Ba đôi thông KHÔNG chặt được Đôi Heo)
      if (candidate.type === COMBO_TYPES.CONSECUTIVE_PAIRS && candidate.pairCount >= 4) {
        return { ok: true, isChop: true, chopType: 'CHOP_PAIR_PIG', reason: '' };
      }
      return {
        ok: false,
        isChop: false,
        chopType: null,
        reason: 'Chưa đủ lớn để chặt Đôi Heo'
      };
    }

    // 3. Target là Ba đôi thông
    if (target.type === COMBO_TYPES.CONSECUTIVE_PAIRS && target.pairCount === 3) {
      if (
        candidate.type === COMBO_TYPES.CONSECUTIVE_PAIRS &&
        candidate.pairCount === 3 &&
        candidate.highPower > target.highPower
      ) {
        return { ok: true, isChop: true, chopType: 'CHOP_OVERLAP', reason: '' };
      }
      if (candidate.type === COMBO_TYPES.QUAD) {
        return { ok: true, isChop: true, chopType: 'CHOP_OVERLAP', reason: '' };
      }
      if (candidate.type === COMBO_TYPES.CONSECUTIVE_PAIRS && candidate.pairCount >= 4) {
        return { ok: true, isChop: true, chopType: 'CHOP_OVERLAP', reason: '' };
      }
      return {
        ok: false,
        isChop: false,
        chopType: null,
        reason: 'Chưa đủ lớn để chặt Ba đôi thông'
      };
    }

    // 4. Target là Tứ quý
    if (target.type === COMBO_TYPES.QUAD) {
      if (candidate.type === COMBO_TYPES.QUAD && candidate.highPower > target.highPower) {
        return { ok: true, isChop: true, chopType: 'CHOP_OVERLAP', reason: '' };
      }
      if (candidate.type === COMBO_TYPES.CONSECUTIVE_PAIRS && candidate.pairCount >= 4) {
        return { ok: true, isChop: true, chopType: 'CHOP_OVERLAP', reason: '' };
      }
      return {
        ok: false,
        isChop: false,
        chopType: null,
        reason: 'Chưa đủ lớn để chặt Tứ quý'
      };
    }

    // 5. Target là Bốn đôi thông (hoặc 5 đôi thông)
    if (target.type === COMBO_TYPES.CONSECUTIVE_PAIRS && target.pairCount >= 4) {
      if (
        candidate.type === COMBO_TYPES.CONSECUTIVE_PAIRS &&
        (candidate.pairCount > target.pairCount ||
          (candidate.pairCount === target.pairCount && candidate.highPower > target.highPower))
      ) {
        return { ok: true, isChop: true, chopType: 'CHOP_OVERLAP', reason: '' };
      }
      return {
        ok: false,
        isChop: false,
        chopType: null,
        reason: 'Chưa đủ lớn để chặt chồng'
      };
    }

    // Nếu người chơi đã bỏ lượt mà bàn không phải Heo/Hàng thì không được dùng 4 đôi thông đè bài thường
    if (opts.hasPassedInTrick) {
      return {
        ok: false,
        isChop: false,
        chopType: null,
        reason: 'Chỉ chặt không cần vòng khi bàn có Heo / Hàng'
      };
    }

    // --- XÉT ĐÈ BÀI THÔNG THƯỜNG (CÙNG LOẠI, CÙNG SỐ LƯỢNG LÁ) ---
    if (candidate.type !== target.type) {
      return {
        ok: false,
        isChop: false,
        chopType: null,
        reason: 'Khác loại bài trên bàn'
      };
    }

    if (candidate.length !== target.length) {
      return {
        ok: false,
        isChop: false,
        chopType: null,
        reason: `Cần đánh đúng ${target.length} lá`
      };
    }

    if (candidate.highPower > target.highPower) {
      return { ok: true, isChop: false, chopType: null, reason: '' };
    }

    return {
      ok: false,
      isChop: false,
      chopType: null,
      reason: 'Nhỏ hơn bài trên bàn'
    };
  }

  /**
   * Kiểm tra Tới Trắng ngay sau khi chia 13 lá
   * Trả về null hoặc { priority, title, detail }
   */
  function checkInstantWin(hand, isFirstGameWith3Spades) {
    if (!Array.isArray(hand) || hand.length !== 13) return null;
    const sorted = sortCardsByRank(hand);
    const rankCounts = new Array(13).fill(0);
    for (const c of sorted) {
      rankCounts[c.rankIndex]++;
    }

    // 1. Sảnh Rồng (có đủ ít nhất 1 lá từ 3 đến A: 0..11)
    let hasAll3ToA = true;
    for (let r = 0; r <= 11; r++) {
      if (rankCounts[r] < 1) {
        hasAll3ToA = false;
        break;
      }
    }
    if (hasAll3ToA) {
      return { priority: 100, title: 'SẢNH RỒNG', detail: '12 lá liên tiếp từ 3 đến Át' };
    }

    // 2. Sáu đôi thông (6 hạng liên tiếp từ 3..A có ít nhất 2 lá)
    let maxConsecutivePairs = 0;
    let curConsecutivePairs = 0;
    for (let r = 0; r <= 11; r++) {
      if (rankCounts[r] >= 2) {
        curConsecutivePairs++;
        if (curConsecutivePairs > maxConsecutivePairs) {
          maxConsecutivePairs = curConsecutivePairs;
        }
      } else {
        curConsecutivePairs = 0;
      }
    }
    if (maxConsecutivePairs >= 6) {
      return { priority: 95, title: 'SÁU ĐÔI THÔNG', detail: '6 đôi liên tiếp nhau' };
    }

    // 3. Tứ quý Heo (4 con 2)
    if (rankCounts[RANK_2_INDEX] === 4) {
      return { priority: 90, title: 'TỨ QUÝ HEO', detail: 'Sở hữu cả 4 lá Heo (2♠ 2♣ 2♦ 2♥)' };
    }

    // 4. Năm đôi thông
    if (maxConsecutivePairs >= 5) {
      return { priority: 85, title: 'NĂM ĐÔI THÔNG', detail: '5 đôi liên tiếp nhau' };
    }

    // 5. Bốn Sám Cô (4 bộ ba con)
    let tripleCount = 0;
    for (let r = 0; r < 13; r++) {
      if (rankCounts[r] >= 3) tripleCount++;
    }
    if (tripleCount >= 4) {
      return { priority: 80, title: 'BỐN SÁM CÔ', detail: '4 bộ ba con trong 13 lá' };
    }

    // 6. Sáu Đôi bất kỳ (tứ quý tính là 2 đôi)
    let totalPairs = 0;
    for (let r = 0; r < 13; r++) {
      totalPairs += Math.floor(rankCounts[r] / 2);
    }
    if (totalPairs >= 6) {
      return { priority: 75, title: 'SÁU ĐÔI', detail: '6 đôi bất kỳ trong 13 lá' };
    }

    // 7. Ván đầu tiên: Tứ quý 3
    if (isFirstGameWith3Spades && rankCounts[0] === 4) {
      return { priority: 70, title: 'TỨ QUÝ BA', detail: 'Tứ quý 3 ngay ở ván mở màn' };
    }

    return null;
  }

  /**
   * Sinh tất cả các tổ hợp hợp lệ có thể đánh được từ bộ bài trên tay để thắng `targetCombo`
   */
  function generateValidMoves(hand, targetCombo, options) {
    const opts = Object.assign(
      {
        hasPassedInTrick: false,
        mustIncludeThreeSpades: false,
        noPigLast: false,
        handSize: Array.isArray(hand) ? hand.length : 0
      },
      options
    );
    if (!opts.handSize && Array.isArray(hand)) {
      opts.handSize = hand.length;
    }
    const sorted = sortCardsByRank(hand);
    const byRank = Array.from({ length: 13 }, () => []);
    for (const c of sorted) {
      byRank[c.rankIndex].push(c);
    }

    const candidates = [];

    // Nếu bàn đang có bài và không phải Heo/Hàng, ta chỉ cần sinh đúng loại cần thiết để tối ưu tốc độ
    const needSingles = !targetCombo || targetCombo.type === COMBO_TYPES.SINGLE;
    const needPairs = !targetCombo || targetCombo.type === COMBO_TYPES.PAIR;
    const needTriples = !targetCombo || targetCombo.type === COMBO_TYPES.TRIPLE;
    const needStraights = !targetCombo || targetCombo.type === COMBO_TYPES.STRAIGHT;

    // 1. Bài lẻ
    if (needSingles && !opts.hasPassedInTrick) {
      for (const c of sorted) {
        candidates.push([c]);
      }
    }

    // 2. Đôi
    if (needPairs && !opts.hasPassedInTrick) {
      for (let r = 0; r < 13; r++) {
        const list = byRank[r];
        if (list.length >= 2) {
          for (let i = 0; i < list.length; i++) {
            for (let j = i + 1; j < list.length; j++) {
              candidates.push([list[i], list[j]]);
            }
          }
        }
      }
    }

    // 3. Ba con
    if (needTriples && !opts.hasPassedInTrick) {
      for (let r = 0; r < 13; r++) {
        const list = byRank[r];
        if (list.length === 3) {
          candidates.push(list.slice());
        } else if (list.length === 4) {
          for (let skip = 0; skip < 4; skip++) {
            candidates.push(list.filter((_, idx) => idx !== skip));
          }
        }
      }
    }

    // 4. Sảnh (chỉ từ hạng 3..A -> r = 0..11)
    if (needStraights && !opts.hasPassedInTrick) {
      const minLen = targetCombo && targetCombo.type === COMBO_TYPES.STRAIGHT ? targetCombo.length : 3;
      const maxLen = targetCombo && targetCombo.type === COMBO_TYPES.STRAIGHT ? targetCombo.length : 12;

      for (let start = 0; start <= 11; start++) {
        if (byRank[start].length === 0) continue;
        for (let len = minLen; len <= maxLen && start + len - 1 <= 11; len++) {
          let allExist = true;
          for (let r = start; r < start + len; r++) {
            if (byRank[r].length === 0) {
              allExist = false;
              break;
            }
          }
          if (!allExist) break;

          // Lấy tổ hợp sảnh ưu tiên giữ lá chất nhỏ ở các hạng trung gian, nhưng xét đủ chất ở hạng cao nhất (để đè đồng hạng khác chất)
          const highRank = start + len - 1;
          for (const topCard of byRank[highRank]) {
            const straightCards = [];
            for (let r = start; r < highRank; r++) {
              // Nếu bắt buộc có 3 Bích và r === 0, lấy 3 Bích
              if (r === 0 && opts.mustIncludeThreeSpades) {
                const threeSpade = byRank[0].find((c) => c.power === THREE_SPADES_POWER);
                straightCards.push(threeSpade || byRank[r][0]);
              } else {
                straightCards.push(byRank[r][0]);
              }
            }
            straightCards.push(topCard);
            candidates.push(straightCards);
          }
        }
      }
    }

    // 5. Tứ quý (luôn xét để mở vòng hoặc chặt Heo / Đôi Heo / 3 đôi thông / Tứ quý)
    if (!opts.hasPassedInTrick) {
      for (let r = 0; r < 13; r++) {
        if (byRank[r].length === 4) {
          candidates.push(byRank[r].slice());
        }
      }
    }

    // 6. Đôi thông (3, 4, 5 đôi thông từ 0..11)
    for (let pairLen = 3; pairLen <= 5; pairLen++) {
      if (opts.hasPassedInTrick && pairLen < 4) continue;
      for (let start = 0; start + pairLen - 1 <= 11; start++) {
        let ok = true;
        for (let r = start; r < start + pairLen; r++) {
          if (byRank[r].length < 2) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;

        const highRank = start + pairLen - 1;
        const seqCards = [];
        for (let r = start; r < highRank; r++) {
          seqCards.push(byRank[r][0], byRank[r][1]);
        }
        // Ở đôi cao nhất, lấy lá cao nhất có thể để đảm bảo sức mạnh đè đôi thông đồng hạng
        const topList = byRank[highRank];
        seqCards.push(topList[0], topList[topList.length - 1]);
        candidates.push(seqCards);
      }
    }

    // Lọc các phương án hợp lệ đánh bại được targetCombo
    const validMoves = [];
    const seenKeys = new Set();

    for (const cardGroup of candidates) {
      const combo = analyzeCombo(cardGroup);
      if (!combo.valid) continue;
      const check = canBeatCombo(combo, targetCombo, opts);
      if (check.ok) {
        const sig = combo.cards.map((c) => c.power).join(',');
        if (!seenKeys.has(sig)) {
          seenKeys.add(sig);
          validMoves.push(
            Object.assign({}, combo, {
              isChop: check.isChop,
              chopType: check.chopType
            })
          );
        }
      }
    }

    // Sắp xếp phương án từ nhẹ đến mạnh để dễ gợi ý
    validMoves.sort((a, b) => {
      if (a.isChop !== b.isChop) return a.isChop ? 1 : -1;
      if (a.isSpecial !== b.isSpecial) return a.isSpecial ? 1 : -1;
      if (a.highPower !== b.highPower) return a.highPower - b.highPower;
      return b.length - a.length;
    });

    return validMoves;
  }

  /**
   * Tìm con / tổ hợp bài NHỎ NHẤT HỢP LỆ để tự động đánh khi hết thời gian lượt (15s / 20s / 30s).
   * - Mở vòng mới (targetCombo = null): đánh đúng 1 con lẻ nhỏ nhất hợp lệ (3♠ ở ván đầu, hoặc lá lẻ nhỏ nhất trên tay).
   * - Đỡ bài trên bàn (targetCombo != null): đánh con / bộ hợp lệ nhỏ nhất đè được bài trên bàn.
   * - Nếu đã bỏ lượt trước đó trong vòng hoặc không có bài hợp lệ: trả về null (để tự động Bỏ lượt).
   */
  function findSmallestValidMove(hand, targetCombo, options) {
    const opts = Object.assign({ hasPassedInTrick: false, mustIncludeThreeSpades: false }, options);
    if (!Array.isArray(hand) || hand.length === 0) return null;
    if (opts.hasPassedInTrick) return null;

    const validMoves = generateValidMoves(hand, targetCombo, opts);
    if (validMoves.length === 0) return null;

    const sumPowers = (combo) => combo.cards.reduce((acc, c) => acc + c.power, 0);

    const sortedBySmallest = validMoves.slice().sort((a, b) => {
      if (Boolean(a.isChop) !== Boolean(b.isChop)) return a.isChop ? 1 : -1;
      if (Boolean(a.isSpecial) !== Boolean(b.isSpecial)) return a.isSpecial ? 1 : -1;
      if (a.length !== b.length) return a.length - b.length;
      if (a.highPower !== b.highPower) return a.highPower - b.highPower;
      return sumPowers(a) - sumPowers(b);
    });

    return sortedBySmallest[0] || null;
  }

  /**
   * Kiểm tra xem một bàn tay còn cầm Hàng (4 đôi thông) có quyền chặt không cần vòng đối với bài trên bàn không
   */
  function canChopOutOfTurnOrder(hand, targetCombo) {
    if (!targetCombo) return false;
    const isChoppableTarget =
      (targetCombo.type === COMBO_TYPES.SINGLE && targetCombo.rankIndex === RANK_2_INDEX) ||
      (targetCombo.type === COMBO_TYPES.PAIR && targetCombo.rankIndex === RANK_2_INDEX) ||
      targetCombo.type === COMBO_TYPES.QUAD ||
      targetCombo.type === COMBO_TYPES.CONSECUTIVE_PAIRS;

    if (!isChoppableTarget) return false;
    const moves = generateValidMoves(hand, targetCombo, {
      hasPassedInTrick: true,
      mustIncludeThreeSpades: false
    });
    return moves.length > 0;
  }

  /**
   * Tính phạt Thối Heo, Thối Hàng & Cóng của một người chơi thua cuộc khi ván kết thúc
   * Trả về { totalPenaltyPoints, items: [{ label, points }], isBurned, isCong }
   */
  function evaluateRemainingHandPenalty(hand, cardsPlayedBySeat) {
    const remaining = sortCardsByRank(hand);
    const count = remaining.length;
    if (count === 0) {
      return { totalPenaltyPoints: 0, items: [], isBurned: false, isCong: false };
    }

    const items = [];
    const isCong = cardsPlayedBySeat === 0 && count === 13;

    // 1. Đếm lá cơ bản (hoặc phạt Cóng x2)
    if (isCong) {
      items.push({ label: 'Cóng nguyên 13 lá (x2)', points: 26 });
    } else {
      items.push({ label: `Còn ${count} lá bài`, points: count });
    }

    // 2. Kiểm tra Thối Heo (Đen: Bích/Chuồn = +3 điểm/lá, Đỏ: Rô/Cơ = +6 điểm/lá)
    let isBurned = false;
    const byRank = Array.from({ length: 13 }, () => []);
    for (const c of remaining) {
      byRank[c.rankIndex].push(c);
    }

    for (const pig of byRank[RANK_2_INDEX]) {
      isBurned = true;
      if (pig.color === 'red') {
        items.push({ label: `Thối Heo Đỏ (${pig.rankLabel}${pig.suitSymbol})`, points: 6 });
      } else {
        items.push({ label: `Thối Heo Đen (${pig.rankLabel}${pig.suitSymbol})`, points: 3 });
      }
    }

    // 3. Kiểm tra Thối Tứ Quý (không tính Heo vì Tứ quý Heo đã tới trắng từ đầu)
    const usedForQuad = new Set();
    for (let r = 0; r <= 11; r++) {
      if (byRank[r].length === 4) {
        isBurned = true;
        usedForQuad.add(r);
        items.push({ label: `Thối Tứ Quý ${RANKS[r].label}`, points: 10 });
      }
    }

    // 4. Kiểm tra Thối Đôi Thông (từ các hạng chưa tính Tứ quý)
    let runLen = 0;
    for (let r = 0; r <= 12; r++) {
      if (r <= 11 && !usedForQuad.has(r) && byRank[r].length >= 2) {
        runLen++;
      } else {
        if (runLen >= 4) {
          isBurned = true;
          items.push({ label: `Thối ${runLen} Đôi Thông`, points: 12 });
        } else if (runLen === 3) {
          isBurned = true;
          items.push({ label: 'Thối Ba Đôi Thông', points: 8 });
        }
        runLen = 0;
      }
    }

    const totalPenaltyPoints = items.reduce((sum, it) => sum + it.points, 0);
    return {
      totalPenaltyPoints,
      items,
      isBurned,
      isCong
    };
  }

  function capitalize(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  TLMN.Rules = {
    createCard,
    cardFromPower,
    createDeck,
    shuffleDeck,
    sortCardsByRank,
    sortCardsByGroup,
    dealHands,
    findThreeSpadesHolder,
    analyzeCombo,
    canBeatCombo,
    checkInstantWin,
    generateValidMoves,
    findSmallestValidMove,
    canChopOutOfTurnOrder,
    evaluateRemainingHandPenalty
  };
})(window);
