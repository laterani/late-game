/**
 * Module AI Bot Tiến Lên Miền Nam (3 cấp độ: Dễ, Trung bình, Khó)
 * CAM KẾT CHỐNG GIAN LẬN:
 * - Bot CHỈ nhận bài của chính mình (`myHand`) và thông tin công khai trên bàn (`publicState`).
 * - Tuyệt đối không truy cập bài trên tay người chơi hay các bot khác.
 * - Có chiến thuật phân rã bộ bài (hand partitioning), giữ Heo, giữ Tứ quý / Đôi thông rình chặt,
 *   nhớ các lá lớn đã đánh ra bàn (cấp Khó), và đè cửa khi đối thủ báo còn 1–2 lá.
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});
  const { COMBO_TYPES, RANK_2_INDEX, RANK_A_INDEX } = TLMN.Constants;

  /**
   * Phân rã bài trên tay thành các bộ tự nhiên tối ưu (Hàng -> Sảnh -> Sám -> Đôi -> Lẻ)
   * để ước lượng số lượt thoát bài (turnsToWin) và tránh xé bộ mạnh vô ích.
   */
  function partitionHand(hand) {
    const remaining = TLMN.Rules.sortCardsByRank(hand);
    const groups = {
      specials: [],
      straights: [],
      triples: [],
      pairs: [],
      singles: [],
      pigs: []
    };

    const usedPowers = new Set();
    const availableByRank = () => {
      const map = Array.from({ length: 13 }, () => []);
      for (const c of remaining) {
        if (!usedPowers.has(c.power)) map[c.rankIndex].push(c);
      }
      return map;
    };

    // 1. Tách Heo riêng để quản lý bài chủ lực
    for (const c of remaining) {
      if (c.rankIndex === RANK_2_INDEX) {
        groups.pigs.push(c);
        usedPowers.add(c.power);
      }
    }

    // 2. Tách Bốn đôi thông / Tứ quý / Ba đôi thông
    let byRank = availableByRank();
    for (let r = 0; r <= 11; r++) {
      if (byRank[r].length === 4) {
        const quad = byRank[r].slice();
        quad.forEach((c) => usedPowers.add(c.power));
        groups.specials.push(TLMN.Rules.analyzeCombo(quad));
      }
    }

    byRank = availableByRank();
    let r = 0;
    while (r <= 9) {
      let len = 0;
      while (r + len <= 11 && byRank[r + len].length >= 2) {
        len++;
      }
      if (len >= 3) {
        const pairCards = [];
        for (let k = r; k < r + len; k++) {
          pairCards.push(byRank[k][0], byRank[k][1]);
          usedPowers.add(byRank[k][0].power);
          usedPowers.add(byRank[k][1].power);
        }
        groups.specials.push(TLMN.Rules.analyzeCombo(pairCards));
        byRank = availableByRank();
        r += len;
      } else {
        r++;
      }
    }

    // 3. Tách Sảnh tự nhiên (ưu tiên kéo sảnh giảm tối đa bài lẻ rác)
    let foundStraight = true;
    while (foundStraight) {
      foundStraight = false;
      byRank = availableByRank();
      let bestStart = -1;
      let bestLen = 0;
      let bestSingleSaved = -1;

      for (let start = 0; start <= 9; start++) {
        let len = 0;
        let singleSaved = 0;
        while (start + len <= 11 && byRank[start + len].length >= 1) {
          // Tránh xé đôi Át hoặc Sám lớn nếu không cứu được nhiều lá lẻ
          const cnt = byRank[start + len].length;
          if (cnt === 1) singleSaved += 2;
          else if (cnt === 2 && start + len >= 10) singleSaved -= 1;
          else singleSaved += 0.35;
          len++;

          if (len >= 3 && singleSaved > bestSingleSaved) {
            bestSingleSaved = singleSaved;
            bestStart = start;
            bestLen = len;
          }
        }
      }

      if (bestLen >= 3 && bestSingleSaved >= 1.5) {
        const stCards = [];
        for (let k = bestStart; k < bestStart + bestLen; k++) {
          const picked = byRank[k][0];
          stCards.push(picked);
          usedPowers.add(picked.power);
        }
        groups.straights.push(TLMN.Rules.analyzeCombo(stCards));
        foundStraight = true;
      }
    }

    // 4. Tách Ba con, Đôi và Lẻ còn lại
    byRank = availableByRank();
    for (let rank = 0; rank <= 11; rank++) {
      const list = byRank[rank];
      if (list.length === 3) {
        groups.triples.push(TLMN.Rules.analyzeCombo(list));
      } else if (list.length === 2) {
        groups.pairs.push(TLMN.Rules.analyzeCombo(list));
      } else if (list.length === 1) {
        groups.singles.push(TLMN.Rules.analyzeCombo(list));
      }
    }

    // Gom Heo thành Đôi Heo / Ba con Heo / Lẻ Heo để biết lực chủ công
    const pigCombos = [];
    if (groups.pigs.length >= 2) {
      pigCombos.push(TLMN.Rules.analyzeCombo(groups.pigs.slice(0, 2)));
      for (let i = 2; i < groups.pigs.length; i++) {
        pigCombos.push(TLMN.Rules.analyzeCombo([groups.pigs[i]]));
      }
    } else if (groups.pigs.length === 1) {
      pigCombos.push(TLMN.Rules.analyzeCombo([groups.pigs[0]]));
    }

    const lowTurns =
      groups.straights.length +
      groups.triples.length +
      groups.pairs.length +
      groups.singles.filter((s) => s.rankIndex < 10).length;

    return {
      groups,
      pigCombos,
      estimatedTurns:
        groups.specials.length +
        groups.straights.length +
        groups.triples.length +
        groups.pairs.length +
        groups.singles.length +
        pigCombos.length,
      lowTurns
    };
  }

  /**
   * Kiểm tra một nước đi có làm "xé bộ" (phá đôi, phá sảnh, phá tứ quý/đôi thông) hay không
   */
  function computeBreakPenalty(hand, moveCombo, plan) {
    const movePowers = new Set(moveCombo.cards.map((c) => c.power));
    let penalty = 0;

    // Kiểm tra có xé Tứ quý hoặc Đôi thông không
    for (const sp of plan.groups.specials) {
      const overlap = sp.cards.filter((c) => movePowers.has(c.power)).length;
      if (overlap > 0 && overlap < sp.cards.length) {
        penalty += 55; // Rất hạn chế xé Hàng!
      }
    }

    // Kiểm tra có xé Sảnh không
    for (const st of plan.groups.straights) {
      const overlap = st.cards.filter((c) => movePowers.has(c.power)).length;
      if (overlap > 0 && !(moveCombo.type === COMBO_TYPES.STRAIGHT && overlap === st.cards.length)) {
        penalty += 18;
      }
    }

    // Kiểm tra có xé Sám / Đôi không
    for (const tr of plan.groups.triples) {
      const overlap = tr.cards.filter((c) => movePowers.has(c.power)).length;
      if (overlap > 0 && overlap < 3) penalty += 14;
    }
    for (const pr of plan.groups.pairs) {
      const overlap = pr.cards.filter((c) => movePowers.has(c.power)).length;
      if (overlap > 0 && overlap < 2) penalty += 11;
    }

    return penalty;
  }

  /**
   * Kiểm tra lá bài hoặc tổ hợp có phải "bài chủ lớn nhất còn sót lại" dựa trên lịch sử bài đã đánh công khai
   */
  function isBossSingle(cardPower, myHand, playedPowersSet) {
    const myPowers = new Set(myHand.map((c) => c.power));
    for (let p = cardPower + 1; p <= 51; p++) {
      if (!playedPowersSet.has(p) && !myPowers.has(p)) {
        return false; // Vẫn còn lá lớn hơn nằm ở tay đối thủ
      }
    }
    return true;
  }

  /**
   * Kiểm tra xem sau khi đánh `moveCombo`, bài còn lại trên tay có bị rơi vào thế CHỈ CÒN TOÀN HEO hay không
   * (dùng khi bật luật "Heo không được đánh cuối" để ưu tiên xả Heo trước lá bài thường cuối cùng).
   */
  function leavesOnlyPigs(hand, moveCombo) {
    if (!Array.isArray(hand) || !moveCombo || moveCombo.length >= hand.length) return false;
    const movePowers = new Set(moveCombo.cards.map((c) => c.power));
    let remainingCount = 0;
    for (const c of hand) {
      if (!movePowers.has(c.power)) {
        remainingCount++;
        if (c.rankIndex !== RANK_2_INDEX) {
          return false;
        }
      }
    }
    return remainingCount > 0;
  }

  /**
   * Quyết định nước đi cho Bot
   * @param {Array} botHand - Chỉ bài của riêng bot này (bản sao độc lập)
   * @param {Object} publicState - Chỉ thông tin công khai trên bàn:
   *   {
   *     currentCombo,            // Tổ hợp hiện tại trên bàn (hoặc null nếu mở vòng)
   *     hasPassedInTrick,        // Bot đã bỏ lượt trong vòng này chưa
   *     mustIncludeThreeSpades,  // Ván đầu tiên lượt đầu bắt buộc kèm 3 Bích
   *     opponentCardCounts,      // Mảng số lá còn lại của các đối thủ theo thứ tự ngược kim đồng hồ [next, across, prev]
   *     playedCardsHistory,      // Danh sách các lá bài ĐÃ ĐÁNH RA BÀN công khai từ đầu ván
   *     difficulty               // 'easy' | 'medium' | 'hard'
   *   }
   * @returns {Object|null} Tổ hợp bài sẽ đánh, hoặc null nếu Bỏ lượt
   */
  function decideMove(botHand, publicState) {
    const hand = TLMN.Rules.sortCardsByRank(botHand);
    const difficulty = publicState.difficulty || 'medium';
    const target = publicState.currentCombo || null;
    const noPigLast = Boolean(publicState.noPigLast);

    const validMoves = TLMN.Rules.generateValidMoves(hand, target, {
      hasPassedInTrick: Boolean(publicState.hasPassedInTrick),
      mustIncludeThreeSpades: Boolean(publicState.mustIncludeThreeSpades),
      noPigLast,
      handSize: hand.length
    });

    if (validMoves.length === 0) {
      return null; // Không có bài đỡ (hoặc chỉ còn 1 lá Heo khi bật cấm Heo cuối) -> Bỏ lượt
    }

    // Nếu có thể đánh 1 phát HẾT SẠCH BÀI hợp lệ -> Luôn đánh ở mọi cấp độ!
    const winningMove = validMoves.find((m) => m.length === hand.length);
    if (winningMove) {
      return winningMove;
    }

    // --- CẤP ĐỘ DỄ (EASY) ---
    if (difficulty === 'easy') {
      return decideEasyMove(hand, target, validMoves, noPigLast);
    }

    const plan = partitionHand(hand);
    const oppCounts = publicState.opponentCardCounts || [13, 13, 13];
    const minOpponentCards = Math.min(...oppCounts.filter((c) => c > 0));
    const nextOpponentCards = oppCounts[0] || 13;
    const dangerUrgent = minOpponentCards <= 2;
    const nextPlayerAtOne = nextOpponentCards === 1;
    const playedSet = new Set((publicState.playedCardsHistory || []).map((c) => c.power));

    // --- TRƯỜNG HỢP MỞ VÒNG MỚI (target === null) ---
    if (!target) {
      return decideLeadMove(hand, validMoves, plan, {
        difficulty,
        dangerUrgent,
        nextPlayerAtOne,
        playedSet,
        noPigLast,
        mustIncludeThreeSpades: Boolean(publicState.mustIncludeThreeSpades)
      });
    }

    // --- TRƯỜNG HỢP ĐỠ BÀI / CHẶT BÀI TRÊN BÀN ---
    return decideResponseMove(hand, target, validMoves, plan, {
      difficulty,
      dangerUrgent,
      minOpponentCards,
      nextPlayerAtOne,
      playedSet,
      noPigLast
    });
  }

  /**
   * Chiến thuật Bot Dễ: Đánh đơn giản, tránh tự giam Heo cuối khi bật luật cấm Heo cuối
   */
  function decideEasyMove(hand, target, validMoves, noPigLast) {
    const safePool = noPigLast
      ? validMoves.filter((m) => !leavesOnlyPigs(hand, m))
      : validMoves;
    const pool = safePool.length > 0 ? safePool : validMoves;

    if (!target) {
      const multi = pool.filter((m) => m.length >= 2 && !m.isSpecial && m.rankIndex < RANK_2_INDEX);
      if (multi.length > 0 && Math.random() < 0.65) {
        return multi[0];
      }
      return pool[0];
    }

    const chopMove = pool.find((m) => m.isChop);
    if (chopMove && Math.random() < 0.75) {
      return chopMove;
    }

    const normalMoves = pool.filter((m) => !m.isSpecial);
    if (normalMoves.length === 0) return null;

    const chosen = normalMoves[0];
    if (
      !noPigLast &&
      chosen.rankIndex === RANK_2_INDEX &&
      target.rankIndex <= 5 &&
      hand.length > 5 &&
      Math.random() < 0.55
    ) {
      return null;
    }
    return chosen;
  }

  /**
   * Chiến thuật Mở Vòng cho Bot Trung Bình & Khó
   */
  function decideLeadMove(hand, validMoves, plan, ctx) {
    // Kiểm tra chiến thuật "Về đích 2 nhịp": Nếu còn đúng 2 bộ và có 1 bộ là bài Chủ (Boss) -> đánh bài Chủ trước rồi thoát bộ cuối!
    if (ctx.difficulty === 'hard' && plan.estimatedTurns === 2) {
      for (const m of validMoves) {
        if (ctx.noPigLast && leavesOnlyPigs(hand, m)) continue;
        if (m.type === COMBO_TYPES.SINGLE && isBossSingle(m.highPower, hand, ctx.playedSet)) {
          const rest = hand.filter((c) => c.power !== m.highPower);
          const restCombo = TLMN.Rules.analyzeCombo(rest);
          if (restCombo.valid) {
            return m;
          }
        }
      }
    }

    const hasChopWeapon = plan.groups.specials.length > 0;
    const nonPigCount = hand.filter((c) => c.rankIndex !== RANK_2_INDEX).length;

    let bestMove = validMoves[0];
    let bestScore = -Infinity;

    for (const move of validMoves) {
      let score = 0;
      const breakPenalty = computeBreakPenalty(hand, move, plan);
      score -= breakPenalty;

      // Khi bật luật "Heo không được đánh cuối": Tuyệt đối tránh đánh hết bài thường để bị kẹt mỗi Heo trên tay!
      if (ctx.noPigLast) {
        if (leavesOnlyPigs(hand, move)) {
          score -= 260;
        } else if (move.rankIndex === RANK_2_INDEX && nonPigCount <= 2) {
          score += 95; // Chủ động xả Heo ngay khi trên tay chỉ còn 1–2 lá bài thường để về đích!
        }
      }

      // Không tự khui Hàng (Tứ quý / Đôi thông) để mở vòng trừ khi chỉ còn 1-2 nhịp về đích hoặc tránh thối cuối ván!
      if (move.isSpecial) {
        if (plan.estimatedTurns <= 2 || ctx.dangerUrgent) {
          score += 28;
        } else {
          score -= 70;
        }
      }

      // Không tự đánh Heo mở vòng sớm
      if (move.rankIndex === RANK_2_INDEX) {
        if (plan.estimatedTurns <= 2) {
          score += 25;
        } else {
          score -= 60;
        }
      }

      // Ưu tiên đẩy Sảnh, Ba con, Đôi nhỏ để thoát nhiều lá cùng lúc
      if (move.type === COMBO_TYPES.STRAIGHT) {
        score += 24 + move.length * 3 - move.rankIndex * 1.4;
      } else if (move.type === COMBO_TYPES.TRIPLE) {
        score += 20 - move.rankIndex * 1.5;
      } else if (move.type === COMBO_TYPES.PAIR && move.rankIndex < RANK_2_INDEX) {
        score += 16 - move.rankIndex * 1.3;
      } else if (move.type === COMBO_TYPES.SINGLE && move.rankIndex < RANK_2_INDEX) {
        score += 12 - move.rankIndex * 1.2;

        // Bot Khó cầm Hàng rình chặt Heo: nhử lẻ J/Q/K/A
        if (ctx.difficulty === 'hard' && hasChopWeapon && move.rankIndex >= 8 && move.rankIndex <= 11) {
          score += 14;
        }
      }

      // CHẶN CỬA NGƯỜI KẾ TIẾP CÒN 1 LÁ!
      if (ctx.nextPlayerAtOne) {
        if (move.length >= 2) {
          // Người còn 1 lá hoàn toàn không thể đỡ Đôi / Sảnh / Ba con!
          score += 50;
        } else if (move.type === COMBO_TYPES.SINGLE) {
          // Bắt buộc phải đánh lẻ thì đánh từ LỚN xuống NHỎ để đè cửa không cho thoát!
          score += move.highPower * 1.6 - 30;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
      }
    }

    return bestMove;
  }

  /**
   * Chiến thuật Đỡ Bài & Chặt Heo cho Bot Trung Bình & Khó
   */
  function decideResponseMove(hand, target, validMoves, plan, ctx) {
    // 1. Có cơ hội CHẶT HEO / CHẶT ĐÔI HEO / CHẶT HÀNG -> Ưu tiên cực cao!
    const chopMoves = validMoves.filter((m) => m.isChop);
    if (chopMoves.length > 0) {
      // Chọn vũ khí chặt vừa đủ (ví dụ 3 đôi thông trước rồi mới Tứ quý / 4 đôi thông)
      return chopMoves[0];
    }

    let bestMove = null;
    let bestScore = -Infinity;
    const nonPigCount = hand.filter((c) => c.rankIndex !== RANK_2_INDEX).length;

    for (const move of validMoves) {
      let score = 30;
      const breakPenalty = computeBreakPenalty(hand, move, plan);
      score -= breakPenalty;

      if (ctx.noPigLast) {
        if (leavesOnlyPigs(hand, move)) {
          score -= 130;
        } else if (move.rankIndex === RANK_2_INDEX && nonPigCount <= 2) {
          score += 55; // Tranh thủ tống Heo đi trước khi hết lá thường
        }
      }

      // Ưu tiên dùng bài vừa đủ lớn để đỡ (tiết kiệm bài cao)
      score -= (move.highPower - target.highPower) * 0.65;

      // Quản lý giữ Heo (lá 2) & đôi Át
      if (move.rankIndex === RANK_2_INDEX) {
        if (move.type === COMBO_TYPES.PAIR) {
          // Đôi Heo rất quý, không đem đè đôi nhỏ trừ khi sắp về hoặc đối thủ sắp tới
          if (!ctx.dangerUrgent && target.rankIndex < 10 && plan.estimatedTurns > 2) {
            score -= 48;
          }
        } else if (move.type === COMBO_TYPES.SINGLE) {
          // Đánh lẻ Heo: Chỉ ra Heo khi:
          // - Đối thủ báo còn 1–2 lá (phải cướp cái ngay!)
          // - Bài trên bàn đã cao (K, A, hoặc Heo nhỏ hơn)
          // - Bản thân sắp hết bài (<= 3 nhịp)
          // - Cấp Khó: Biết lá Heo này là Heo chủ lớn nhất còn lại và cần cướp vòng để chạy sảnh/đôi
          const isBoss =
            ctx.difficulty === 'hard' && isBossSingle(move.highPower, hand, ctx.playedSet);

          if (ctx.dangerUrgent || plan.estimatedTurns <= 2) {
            score += 22;
          } else if (isBoss && plan.estimatedTurns <= 3) {
            score += 16;
          } else if (target.rankIndex >= 10) {
            // Trên bàn là K, A hoặc 2 nhỏ hơn -> hợp lý để cân nhắc ra Heo cướp cái
            score -= 8;
            // Bot Khó cẩn thận đề phòng bị chặt nếu chưa thấy nhiều quân J..A ra ngoài và bài mình còn nhiều rác
            if (ctx.difficulty === 'hard' && plan.estimatedTurns >= 5 && target.rankIndex < 12) {
              score -= 14;
            }
          } else {
            // Trên bàn mới là 3..Q mà đã đập Heo -> lãng phí lớn!
            score -= 45;
          }
        }
      }

      // Khi có đối thủ báo nguy hiểm (còn 1-2 lá), sẵn sàng xé bộ hoặc ra bài lớn để giành cái!
      if (ctx.dangerUrgent) {
        score += 22;
        if (ctx.difficulty === 'hard' && ctx.minOpponentCards === 1 && move.type === COMBO_TYPES.SINGLE) {
          // Nếu đối thủ còn 1 lá, ưu tiên đánh lá lớn để chốt chặn luôn
          score += move.rankIndex * 1.8;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
      }
    }

    // Ngưỡng bỏ lượt chiến thuật: Nếu phương án tốt nhất bị âm điểm nặng (phải xé tứ quý hoặc phung phí Heo vô lý khi chưa nguy cấp) -> Bỏ lượt giữ lực!
    const passThreshold = ctx.dangerUrgent ? -35 : 0;
    if (!bestMove || bestScore < passThreshold) {
      return null;
    }

    return bestMove;
  }

  /**
   * Đề xuất nước đi tự động tối ưu cho người chơi khi tới lượt:
   * - Mở vòng mới: Ưu tiên Sảnh tự nhiên -> Ba con / Đôi tự nhiên -> Con lẻ nhỏ không xé bộ (giữ Hàng & Heo lại cuối)
   * - Đỡ bài trên bàn: Ưu tiên Hàng chặt Heo -> Sảnh / Đôi / Con lẻ vừa đủ thắng mà không xé bộ mạnh
   */
  function suggestMovesForPlayer(playerHand, currentCombo, options) {
    const opts = Object.assign({ noPigLast: false }, options);
    const validMoves = TLMN.Rules.generateValidMoves(playerHand, currentCombo, opts);
    if (validMoves.length === 0) return [];

    const plan = partitionHand(playerHand);

    const scored = validMoves.map((m) => {
      let priority = 0;

      // 1. Nước đánh 1 phát hết sạch bài trên tay hợp lệ (Tới luôn!) -> ưu tiên tuyệt đối
      if (m.length === playerHand.length) {
        priority += 2500;
      }

      // Khi bật luật "Heo không được đánh cuối": Không gợi ý đánh lá thường cuối cùng khiến trên tay bị kẹt lại mỗi Heo!
      if (opts.noPigLast && leavesOnlyPigs(playerHand, m)) {
        priority -= 1500;
      }

      // 2. Cơ hội chặt Heo / Đôi Heo / Hàng -> ưu tiên rất cao (chọn hàng vừa đủ nhỏ trước)
      if (m.isChop) {
        priority += 700 - m.highPower;
      }

      // 3. Tránh xé Sảnh, Tứ quý, Đôi thông, Sám, Đôi có sẵn nếu còn phương án tự nhiên khác
      priority -= computeBreakPenalty(playerHand, m, plan) * 4;

      if (!currentCombo) {
        // MỞ VÒNG MỚI: Ưu tiên Sảnh -> Ba con / Đôi -> Bài lẻ (giữ Hàng & Heo lại sau cùng)
        if (m.isSpecial) {
          priority -= 450;
        } else if (m.rankIndex === RANK_2_INDEX) {
          priority -= 280 + m.highPower;
        } else if (m.type === COMBO_TYPES.STRAIGHT) {
          priority += 190 + m.length * 10 - m.highPower;
        } else if (m.type === COMBO_TYPES.TRIPLE) {
          priority += 130 - m.highPower;
        } else if (m.type === COMBO_TYPES.PAIR) {
          priority += 115 - m.highPower;
        } else {
          priority += 55 - m.highPower;
        }
      } else {
        // ĐỠ BÀI TRÊN BÀN: Chọn sảnh / đôi / con bài nhỏ nhất vừa đủ thắng, hạn chế tung Heo đè bài quá nhỏ
        priority -= m.highPower;
        if (m.rankIndex === RANK_2_INDEX && currentCombo.rankIndex < 11) {
          priority -= 85;
        }
      }

      return { move: m, priority };
    });

    scored.sort((a, b) => b.priority - a.priority);
    return scored.map((s) => s.move);
  }

  /**
   * Tìm các tổ hợp thông minh chứa lá bài `anchorCard` khi người chơi bấm đúp (double-click) vào 1 lá bài
   */
  function findSmartCombosForCard(playerHand, anchorCard, currentCombo, options) {
    if (!anchorCard || !Array.isArray(playerHand) || playerHand.length === 0) return [];
    const anchorPower = anchorCard.power;

    const allValid = suggestMovesForPlayer(playerHand, currentCombo, options);
    const containing = allValid.filter((m) => m.cards.some((c) => c.power === anchorPower));

    // Nếu trên bàn đang có bài cần đè: ưu tiên các bộ hợp lệ đè được bài trên bàn có chứa lá vừa đúp
    if (currentCombo) {
      return containing;
    }

    // Nếu mở vòng mới tự do: ưu tiên chọn cả bộ nhiều lá (Đôi, Ba con, Sảnh, Tứ quý, Đôi thông) chứa lá đó
    const multiCombos = containing.filter((m) => m.length >= 2);
    if (multiCombos.length === 0) return containing;

    const plan = partitionHand(playerHand);
    const naturalSets = [
      ...plan.groups.specials,
      ...plan.groups.straights,
      ...plan.groups.triples,
      ...plan.groups.pairs,
      ...plan.pigCombos.filter((p) => p.length >= 2)
    ];

    const naturalSigs = new Set(
      naturalSets.map((g) => g.cards.map((c) => c.power).join(','))
    );

    multiCombos.sort((a, b) => {
      const aNat = naturalSigs.has(a.cards.map((c) => c.power).join(',')) ? 1 : 0;
      const bNat = naturalSigs.has(b.cards.map((c) => c.power).join(',')) ? 1 : 0;
      if (aNat !== bNat) return bNat - aNat;
      return b.length - a.length;
    });

    return multiCombos;
  }

  TLMN.Bot = {
    partitionHand,
    decideMove,
    suggestMovesForPlayer,
    findSmartCombosForCard
  };
})(window);
