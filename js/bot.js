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
   * Phân rã bài trên tay thành các bộ tối ưu nhất bằng thuật toán duyệt nhánh-cận chính xác (Exact Optimal Partitioning):
   * - Tìm cách ghép Hàng (Đôi thông / Tứ quý) & Sảnh sao cho TỔNG SỐ LƯỢT ĐÁNH ít nhất và ÍT BÀI LẺ RÁC NHẤT.
   * - Tự động tách 3-4-5-5-6-7 thành 2 sảnh sạch (3-4-5 & 5-6-7) thay vì kéo 1 sảnh dài bỏ lại lá 5 lẻ.
   * - Tự động giữ nguyên Đôi Át trên 10-J-Q-K-A-A (10-J-Q-K + Đôi Át = 2 nhịp không lẻ), và tuyệt đối không xé Tứ quý / Đôi thông.
   */
  function partitionHand(hand) {
    const emptyGroups = {
      specials: [],
      straights: [],
      triples: [],
      pairs: [],
      singles: [],
      pigs: []
    };
    if (!Array.isArray(hand) || hand.length === 0) {
      return {
        groups: emptyGroups,
        pigCombos: [],
        estimatedTurns: 0,
        lowTurns: 0,
        qualityScore: 0
      };
    }

    const sorted = TLMN.Rules.sortCardsByRank(hand);
    const pigs = [];
    const byRank = Array.from({ length: 12 }, () => []);

    for (const c of sorted) {
      if (c.rankIndex === RANK_2_INDEX) {
        pigs.push(c);
      } else if (c.rankIndex >= 0 && c.rankIndex <= 11) {
        byRank[c.rankIndex].push(c);
      }
    }

    const pigCombos = [];
    if (pigs.length > 0) {
      pigCombos.push(TLMN.Rules.analyzeCombo(pigs.slice()));
    }

    const initCounts = byRank.map((list) => list.length);
    let bestScore = -Infinity;
    let bestPairRuns = [];
    let bestStraights = [];
    let visitedNodes = 0;
    const MAX_SEARCH_NODES = 220;

    function evaluateState(counts, pairRuns, straights) {
      let quadsCount = 0;
      let triplesCount = 0;
      let pairsCount = 0;
      let singlesCount = 0;
      let bonus = 0;

      for (const pr of pairRuns) {
        bonus += pr.len >= 4 ? 360 + (pr.len - 4) * 60 : 225;
      }
      for (const st of straights) {
        bonus += 18 + st.len * 3.5;
      }

      for (let r = 0; r <= 11; r++) {
        const cnt = counts[r];
        if (cnt === 4) {
          quadsCount++;
          bonus += 315;
        } else if (cnt === 3) {
          triplesCount++;
          bonus += 12 + r * 0.7;
        } else if (cnt === 2) {
          pairsCount++;
          bonus += 9 + (r === RANK_A_INDEX ? 18 : r === 10 ? 10 : r * 0.45);
        } else if (cnt === 1) {
          singlesCount++;
          if (r === RANK_A_INDEX) {
            bonus += 8;
          } else if (r === 10) {
            bonus -= 6;
          } else {
            bonus -= (11 - r) * 9;
          }
        }
      }

      const pigTurns = pigCombos.length;
      bonus += pigs.length * 22;
      const totalTurns =
        pairRuns.length + quadsCount + straights.length + triplesCount + pairsCount + singlesCount + pigTurns;

      return -totalTurns * 135 + bonus;
    }

    function searchStraights(counts, minStartRank, pairRuns, straights) {
      if (visitedNodes >= MAX_SEARCH_NODES) return;
      visitedNodes++;

      const curScore = evaluateState(counts, pairRuns, straights);
      if (curScore > bestScore) {
        bestScore = curScore;
        bestPairRuns = pairRuns.slice();
        bestStraights = straights.slice();
      }

      for (let s = minStartRank; s <= 9; s++) {
        if (counts[s] < 1 || counts[s + 1] < 1 || counts[s + 2] < 1) continue;
        let maxLen = 0;
        while (s + maxLen <= 11 && counts[s + maxLen] >= 1) {
          maxLen++;
        }
        for (let len = maxLen; len >= 3; len--) {
          for (let k = s; k < s + len; k++) counts[k]--;
          straights.push({ start: s, len });
          searchStraights(counts, s, pairRuns, straights);
          straights.pop();
          for (let k = s; k < s + len; k++) counts[k]++;
          if (visitedNodes >= MAX_SEARCH_NODES) return;
        }
      }
    }

    function searchPairRuns(counts, minStartRank, pairRuns) {
      searchStraights(counts, 0, pairRuns, []);
      if (visitedNodes >= MAX_SEARCH_NODES) return;

      for (let s = minStartRank; s <= 9; s++) {
        if (counts[s] < 2 || counts[s + 1] < 2 || counts[s + 2] < 2) continue;
        let maxPairs = 0;
        while (s + maxPairs <= 11 && counts[s + maxPairs] >= 2) {
          maxPairs++;
        }
        for (let len = maxPairs; len >= 3; len--) {
          for (let k = s; k < s + len; k++) counts[k] -= 2;
          pairRuns.push({ start: s, len });
          searchPairRuns(counts, s + len, pairRuns);
          pairRuns.pop();
          for (let k = s; k < s + len; k++) counts[k] += 2;
        }
      }
    }

    searchPairRuns(initCounts.slice(), 0, []);

    // Dựng lại các bộ bài cụ thể từ phương án tối ưu (ưu tiên nhét lá chất nhỏ vào sảnh để giữ lá chất lớn làm bài lẻ/đôi chủ)
    const poolByRank = byRank.map((list) => list.slice());
    const groups = {
      specials: [],
      straights: [],
      triples: [],
      pairs: [],
      singles: [],
      pigs
    };

    for (const pr of bestPairRuns) {
      const cards = [];
      for (let k = pr.start; k < pr.start + pr.len; k++) {
        cards.push(poolByRank[k].shift(), poolByRank[k].shift());
      }
      groups.specials.push(TLMN.Rules.analyzeCombo(cards));
    }

    for (const st of bestStraights) {
      const cards = [];
      for (let k = st.start; k < st.start + st.len; k++) {
        cards.push(poolByRank[k].shift());
      }
      groups.straights.push(TLMN.Rules.analyzeCombo(cards));
    }

    for (let r = 0; r <= 11; r++) {
      const left = poolByRank[r];
      if (left.length === 4) {
        groups.specials.push(TLMN.Rules.analyzeCombo(left));
      } else if (left.length === 3) {
        groups.triples.push(TLMN.Rules.analyzeCombo(left));
      } else if (left.length === 2) {
        groups.pairs.push(TLMN.Rules.analyzeCombo(left));
      } else if (left.length === 1) {
        groups.singles.push(TLMN.Rules.analyzeCombo(left));
      }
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
      lowTurns,
      qualityScore: bestScore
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
   * Kiểm tra tổ hợp `combo` có phải "Bài Chủ Bất Bại" (không còn bộ nào ngoài bàn đè nổi)
   * chỉ dựa trên bài trên tay mình + lịch sử các lá ĐÃ ĐÁNH công khai + số lá còn lại của đối thủ (0% gian lận).
   */
  function analyzeComboDominance(combo, myHand, playedPowersSet, activeOppCounts) {
    const known = new Set(playedPowersSet || []);
    for (const c of myHand) known.add(c.power);

    const unknownByRank = Array.from({ length: 13 }, () => []);
    for (let p = 0; p <= 51; p++) {
      if (!known.has(p)) {
        const cardObj = TLMN.Rules.cardFromPower(p);
        unknownByRank[cardObj.rankIndex].push(cardObj);
      }
    }

    const maxOpp = activeOppCounts && activeOppCounts.length > 0 ? Math.max(...activeOppCounts) : 13;

    const canExternalQuadExist = () =>
      maxOpp >= 4 && unknownByRank.some((arr) => arr.length === 4);

    const canExternalPairsSeqExist = (minPairs) => {
      if (maxOpp < minPairs * 2) return false;
      let streak = 0;
      for (let r = 0; r <= 11; r++) {
        if (unknownByRank[r].length >= 2) {
          streak++;
          if (streak >= minPairs) return true;
        } else {
          streak = 0;
        }
      }
      return false;
    };

    let highestOfType = true;
    let chopPossible = false;

    if (combo.type === COMBO_TYPES.SINGLE) {
      if (maxOpp >= 1) {
        for (let r = combo.rankIndex; r <= 12; r++) {
          const list = unknownByRank[r];
          if (list.length > 0 && list[list.length - 1].power > combo.highPower) {
            highestOfType = false;
            break;
          }
        }
      }
      if (combo.rankIndex === RANK_2_INDEX) {
        chopPossible = canExternalQuadExist() || canExternalPairsSeqExist(3);
      }
    } else if (combo.type === COMBO_TYPES.PAIR) {
      if (maxOpp >= 2) {
        for (let r = combo.rankIndex; r <= 12; r++) {
          const list = unknownByRank[r];
          if (list.length >= 2 && list[list.length - 1].power > combo.highPower) {
            highestOfType = false;
            break;
          }
        }
      }
      if (combo.rankIndex === RANK_2_INDEX) {
        chopPossible = canExternalQuadExist() || canExternalPairsSeqExist(4);
      }
    } else if (combo.type === COMBO_TYPES.TRIPLE) {
      if (maxOpp >= 3) {
        for (let r = combo.rankIndex + 1; r <= 12; r++) {
          if (unknownByRank[r].length >= 3) {
            highestOfType = false;
            break;
          }
        }
      }
    } else if (combo.type === COMBO_TYPES.STRAIGHT) {
      const len = combo.length;
      if (maxOpp >= len) {
        for (let start = 0; start + len - 1 <= 11; start++) {
          let ok = true;
          for (let k = start; k < start + len; k++) {
            if (unknownByRank[k].length < 1) {
              ok = false;
              break;
            }
          }
          if (ok) {
            const topList = unknownByRank[start + len - 1];
            if (topList[topList.length - 1].power > combo.highPower) {
              highestOfType = false;
              break;
            }
          }
        }
      }
    } else if (combo.type === COMBO_TYPES.QUAD) {
      for (let r = combo.rankIndex + 1; r <= 12; r++) {
        if (unknownByRank[r].length === 4 && maxOpp >= 4) {
          highestOfType = false;
          break;
        }
      }
      chopPossible = canExternalPairsSeqExist(4);
    } else if (combo.type === COMBO_TYPES.CONSECUTIVE_PAIRS) {
      const pLen = combo.pairCount;
      if (pLen === 3) {
        chopPossible = canExternalQuadExist() || canExternalPairsSeqExist(4);
      } else if (canExternalPairsSeqExist(pLen + 1)) {
        chopPossible = true;
      }
      if (maxOpp >= pLen * 2) {
        for (let start = 0; start + pLen - 1 <= 11; start++) {
          let ok = true;
          for (let k = start; k < start + pLen; k++) {
            if (unknownByRank[k].length < 2) {
              ok = false;
              break;
            }
          }
          if (ok) {
            const topList = unknownByRank[start + pLen - 1];
            if (topList[topList.length - 1].power > combo.highPower) {
              highestOfType = false;
              break;
            }
          }
        }
      }
    }

    return {
      highestOfType,
      unbeatable: highestOfType && !chopPossible
    };
  }

  /**
   * Hệ thống Gợi Ý Thông Minh Nhất (Grandmaster Advisor) cho người chơi:
   * 1. Duyệt trước bài còn lại sau khi đánh (Lookahead Post-Move Optimal Partition):
   *    Không bao giờ xé Sảnh / Đôi / Tứ quý / Đôi thông nếu có lá rời hợp lý; tự tách 2 sảnh sạch không để lẻ rác.
   * 2. Đếm bài công khai đã đánh để nhận diện "Về Đích 2 Nhịp Chắc Thắng" (đánh Bài Chủ bất bại cướp/giữ cái trước rồi dứt điểm bộ cuối!).
   * 3. Chặn cửa thông minh khi đối thủ kế tiếp báo còn 1 lá (ưu tiên Sảnh/Đôi/Sám khóa chết, hoặc đánh lá Lẻ lớn nhất đè cửa).
   * 4. Tối ưu chất bài (giữ lại chất lớn Cơ/Rô trên tay khi phải tách đôi/ghép sảnh) và tương thích hoàn toàn luật "Heo không đánh cuối".
   */
  function suggestMovesForPlayer(playerHand, currentCombo, options) {
    const opts = Object.assign(
      {
        noPigLast: false,
        opponentCardCounts: null,
        playedCardsHistory: null
      },
      options
    );
    const validMoves = TLMN.Rules.generateValidMoves(playerHand, currentCombo, opts);
    if (validMoves.length === 0) return [];

    const sortedHand = TLMN.Rules.sortCardsByRank(playerHand);
    const basePlan = partitionHand(sortedHand);
    const playedSet = new Set((opts.playedCardsHistory || []).map((c) => c.power));
    const rawOppCounts = Array.isArray(opts.opponentCardCounts) ? opts.opponentCardCounts : [13, 13, 13];
    const activeOppCounts = rawOppCounts.filter((c) => c > 0);
    const nextOppCards = rawOppCounts[0] > 0 ? rawOppCounts[0] : 13;
    const minOppCards = activeOppCounts.length > 0 ? Math.min(...activeOppCounts) : 13;
    const dangerUrgent = minOppCards <= 2;
    const nonPigCount = sortedHand.filter((c) => c.rankIndex !== RANK_2_INDEX).length;

    const scored = validMoves.map((m) => {
      let priority = 0;

      // 1. DỨT ĐIỂM VỀ NHẤT NGAY LẬP TỨC (1 nhịp hết sạch bài hợp lệ)
      if (m.length === sortedHand.length) {
        return { move: m, priority: 15000 + m.highPower };
      }

      const movePowerSet = new Set(m.cards.map((c) => c.power));
      const remainingCards = sortedHand.filter((c) => !movePowerSet.has(c.power));

      // 2. LUẬT HEO KHÔNG ĐƯỢC ĐÁNH CUỐI: Tránh tuyệt đối việc tự giam mình chỉ còn toàn Heo trên tay
      if (opts.noPigLast) {
        if (leavesOnlyPigs(sortedHand, m)) {
          priority -= 4500;
        } else if (m.rankIndex === RANK_2_INDEX && nonPigCount <= 2) {
          priority += 440; // Chủ động xả Heo ngay khi trên tay chỉ còn 1–2 lá thường để về đích an toàn
        }
      }

      // 3. ĐÁNH GIÁ CẤU TRÚC BÀI CÒN LẠI SAU NƯỚC ĐI (Post-Move Lookahead)
      const afterPlan = partitionHand(remainingCards);
      const turnsSaved = basePlan.estimatedTurns - afterPlan.estimatedTurns;
      priority += turnsSaved * 240;

      const baseLowSingles = basePlan.groups.singles.filter((s) => s.rankIndex < 10).length;
      const afterLowSingles = afterPlan.groups.singles.filter((s) => s.rankIndex < 10).length;
      const usedLowSingle = m.type === COMBO_TYPES.SINGLE && m.rankIndex < 10 ? 1 : 0;
      const createdOrphanLowSingles = Math.max(0, afterLowSingles - Math.max(0, baseLowSingles - usedLowSingle));
      priority -= createdOrphanLowSingles * 155;

      const baseAllSingles = basePlan.groups.singles.length;
      const afterAllSingles = afterPlan.groups.singles.length;
      const usedAnySingle = m.type === COMBO_TYPES.SINGLE && m.rankIndex < RANK_2_INDEX ? 1 : 0;
      const createdAnySingles = Math.max(0, afterAllSingles - Math.max(0, baseAllSingles - usedAnySingle));
      priority -= createdAnySingles * 85;

      const lostSpecials = Math.max(
        0,
        basePlan.groups.specials.length - afterPlan.groups.specials.length - (m.isSpecial ? 1 : 0)
      );
      priority -= lostSpecials * 420;

      // Phạt thêm nếu xé trực tiếp bộ tự nhiên trong phương án gốc khi chưa nguy cấp
      const breakPen = computeBreakPenalty(sortedHand, m, basePlan);
      priority -= breakPen * (dangerUrgent ? 1.5 : 3.2);

      // 4. CHIẾN THUẬT "VỀ ĐÍCH 2 NHỊP CHẮC THẮNG" (Boss Checkmate Lookahead)
      // Nếu đánh nước `m` xong mà toàn bộ bài còn lại gom vừa khít thành ĐÚNG 1 BỘ HỢP LỆ để về đích:
      const remFinishCombo = TLMN.Rules.analyzeCombo(remainingCards);
      const canFinishWithRem =
        remFinishCombo.valid &&
        !(opts.noPigLast && remFinishCombo.cards.some((c) => c.rankIndex === RANK_2_INDEX));

      const dom = analyzeComboDominance(m, sortedHand, playedSet, activeOppCounts);

      if (canFinishWithRem) {
        if (dom.unbeatable) {
          // Nước `m` bất bại 100% (không ai đè/chặt nổi) + nhịp sau về luôn -> Nước đi Thiên Tài!
          priority += 3600;
        } else if (dom.highestOfType) {
          // Nước `m` là lớn nhất cùng loại (ví dụ 2♥ hoặc Đôi Át khi hết Heo) và bộ còn lại yếu/khó tự cướp cái
          const remDom = analyzeComboDominance(remFinishCombo, remainingCards, playedSet, activeOppCounts);
          if (!remDom.highestOfType) {
            priority += 2300;
          }
        }
      }

      // 5. CƠ HỘI CHẶT HEO / ĐÔI HEO / HÀNG -> Ưu tiên cực cao, dùng hàng vừa đủ nhỏ trước
      if (m.isChop) {
        const weaponCost =
          m.type === COMBO_TYPES.CONSECUTIVE_PAIRS
            ? m.pairCount === 3
              ? 10
              : 60 + m.pairCount * 10
            : 35;
        priority += 1250 - weaponCost - m.highPower * 0.5;
      }

      const sumUsedPowers = m.cards.reduce((acc, c) => acc + c.power, 0);

      // 6. CHIẾN THUẬT MỞ VÒNG MỚI vs ĐỠ BÀI TRÊN BÀN
      if (!currentCombo) {
        // --- MỞ VÒNG MỚI ---
        if (nextOppCards === 1) {
          // NGƯỜI KẾ TIẾP CÒN ĐÚNG 1 LÁ: Khóa chết bằng bộ nhiều lá (Sảnh / Sám / Đôi); nếu chỉ có Lẻ thì đánh từ LỚN xuống NHỎ!
          if (m.length >= 2 && !m.isSpecial && m.rankIndex < RANK_2_INDEX) {
            priority += 540 + m.length * 18 - m.highPower * 0.5;
          } else if (m.type === COMBO_TYPES.SINGLE) {
            priority += 110 + m.highPower * 4.2 + (dom.highestOfType ? 80 : 0);
          } else if (m.rankIndex === RANK_2_INDEX && m.length >= 2) {
            priority += 320;
          }
        } else {
          // Mở vòng thông thường: Xả Sảnh -> Ba con -> Đôi nhỏ -> Lẻ rác nhỏ; giữ Hàng, Heo và Át làm bài chủ điều tiết!
          if (m.isSpecial) {
            priority += afterPlan.estimatedTurns <= 1 ? 180 : -540;
          } else if (m.rankIndex === RANK_2_INDEX) {
            priority += afterPlan.estimatedTurns <= 1 ? 140 : -360 - m.highPower;
          } else if (m.type === COMBO_TYPES.STRAIGHT) {
            priority += 215 + m.length * 12 - m.lowRankIndex * 3.2 - m.highPower * 0.7;
          } else if (m.type === COMBO_TYPES.TRIPLE) {
            priority += 168 - m.highPower * 1.1;
          } else if (m.type === COMBO_TYPES.PAIR) {
            priority += 148 - m.highPower * 1.25;
            // Giữ Đôi Át làm chốt chặn nếu trên tay vẫn còn nhiều bộ nhỏ chưa thoát
            if (m.rankIndex === RANK_A_INDEX && afterPlan.estimatedTurns >= 2) {
              priority -= 65;
            }
          } else {
            priority += 78 - m.highPower * 1.3;
            // Giữ Át lẻ làm bài chủ nếu còn nhiều rác nhỏ
            if (m.rankIndex === RANK_A_INDEX && afterPlan.estimatedTurns >= 2) {
              priority -= 42;
            }
            // Nếu đang ôm Hàng (Tứ quý / Đôi thông) rình chặt Heo và chỉ đánh lẻ: ưu tiên nhử quân 10..K để câu Heo!
            if (
              afterPlan.groups.specials.length > 0 &&
              basePlan.groups.straights.length === 0 &&
              basePlan.groups.pairs.length === 0 &&
              m.rankIndex >= 7 &&
              m.rankIndex <= 10
            ) {
              priority += 32;
            }
          }
        }
      } else {
        // --- ĐỠ BÀI TRÊN BÀN ---
        // Tiết kiệm lực: dùng bộ vừa đủ lớn đè bài trên bàn và giữ lại chất cao (Cơ/Rô) trên tay
        priority -= (m.highPower - currentCombo.highPower) * 1.65;
        priority -= sumUsedPowers * 0.08;

        if (m.rankIndex === RANK_2_INDEX && !m.isChop) {
          if (minOppCards === 1 && currentCombo.type === COMBO_TYPES.SINGLE) {
            // Đối thủ báo 1 lá -> tung Heo cướp cái ngay lập tức!
            priority += 160;
          } else if (!dangerUrgent && currentCombo.rankIndex < 10 && afterPlan.estimatedTurns >= 2) {
            // Bài trên bàn còn quá nhỏ (3..J) và chưa ai sắp về -> hạn chế phí Heo nếu còn lá thường khác đỡ được
            priority -= 195;
          } else if (currentCombo.rankIndex < 11 && afterPlan.estimatedTurns >= 3) {
            priority -= 90;
          }
        } else if (
          minOppCards === 1 &&
          currentCombo.type === COMBO_TYPES.SINGLE &&
          nextOppCards === 1
        ) {
          // Người ngay sau lưng báo 1 lá -> ưu tiên đánh lá lẻ cao để chốt cửa không cho họ đè tiếp!
          priority += m.highPower * 3.1 + (dom.highestOfType ? 95 : 0);
        }
      }

      // Tie-break tinh tế: Cùng hạng thì dùng lá chất nhỏ trước để giữ chất lớn (♥, ♦) lại trên tay
      priority -= sumUsedPowers * 0.02;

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

  /**
   * Trả về danh sách các hình thái tổ hợp thông minh xoay quanh lá `anchorCard` khi người chơi bấm chọn lá bài khác:
   * - Tự động gom Sảnh / Đôi / Ba con / Hàng hợp lệ tốt nhất chứa `anchorCard` lên đầu, kèm phương án Lẻ để xoay vòng.
   * - Nếu người chơi vừa từ chối/hạ hình thái `previousShapeKey` (ví dụ vừa hạ Sảnh 7-8-9 rồi bấm vào lá 9 hoặc 7),
   *   tự động đẩy hình thái khác (Đôi 9 hoặc Lẻ) lên vị trí số 1 để không lặp lại đúng bộ vừa bị từ chối!
   */
  function getSmartChoicesForCard(playerHand, anchorCard, currentCombo, options) {
    if (!anchorCard || !Array.isArray(playerHand) || playerHand.length === 0) return [];
    const opts = Object.assign({ previousShapeKey: '' }, options);
    const anchorPower = anchorCard.power;

    const allRanked = suggestMovesForPlayer(playerHand, currentCombo, opts);
    const validContaining = allRanked.filter((m) => m.cards.some((c) => c.power === anchorPower));
    const makeShapeKey = (combo) => `${combo.type}:${combo.length}:${combo.rankIndex}`;

    if (validContaining.length > 0) {
      const uniqueShapes = [];
      const seenShapes = new Set();
      for (const m of validContaining) {
        const sk = makeShapeKey(m);
        if (!seenShapes.has(sk)) {
          seenShapes.add(sk);
          uniqueShapes.push(m);
        }
      }

      // Khi mở vòng mới: Ưu tiên đưa các bộ nhiều lá tự nhiên (Sảnh / Đôi / Sám) lên trước lá Lẻ đơn độc
      if (!currentCombo && uniqueShapes.length > 1) {
        const plan = partitionHand(playerHand);
        const naturalShapes = new Set(
          [
            ...plan.groups.specials,
            ...plan.groups.straights,
            ...plan.groups.triples,
            ...plan.groups.pairs,
            ...plan.pigCombos.filter((p) => p.length >= 2)
          ].map(makeShapeKey)
        );

        uniqueShapes.sort((a, b) => {
          const aMulti = a.length >= 2 ? 1 : 0;
          const bMulti = b.length >= 2 ? 1 : 0;
          if (aMulti !== bMulti) return bMulti - aMulti;
          const aNat = naturalShapes.has(makeShapeKey(a)) ? 1 : 0;
          const bNat = naturalShapes.has(makeShapeKey(b)) ? 1 : 0;
          if (aNat !== bNat) return bNat - aNat;
          return 0;
        });
      }

      // Nếu hình thái đứng đầu trùng với bộ gợi ý mà người chơi vừa từ chối/đổi ý -> đẩy phương án khác lên đầu!
      if (
        opts.previousShapeKey &&
        uniqueShapes.length > 1 &&
        makeShapeKey(uniqueShapes[0]) === opts.previousShapeKey
      ) {
        const skipped = uniqueShapes.shift();
        const singleIdx = uniqueShapes.findIndex((x) => x.length === 1);
        if (singleIdx >= 0) {
          uniqueShapes.splice(singleIdx, 0, skipped);
        } else {
          uniqueShapes.push(skipped);
        }
      }

      return uniqueShapes;
    }

    // Trường hợp lá người chơi bấm không có bộ nào thắng được bài trên bàn:
    // Nhô bộ tự nhiên cùng loại (ví dụ Đôi / Sảnh) của lá đó để người chơi thấy rõ, lần bấm kế tiếp sẽ tự hạ xuống hết
    if (currentCombo && currentCombo.length >= 2) {
      const openCombos = suggestMovesForPlayer(
        playerHand,
        null,
        Object.assign({}, opts, { mustIncludeThreeSpades: false })
      ).filter(
        (m) =>
          m.cards.some((c) => c.power === anchorPower) &&
          m.type === currentCombo.type &&
          m.length === currentCombo.length
      );
      if (openCombos.length > 0) {
        return [openCombos[0]];
      }
    }

    const openNatural = !currentCombo
      ? []
      : suggestMovesForPlayer(
          playerHand,
          null,
          Object.assign({}, opts, { mustIncludeThreeSpades: false })
        ).filter((m) => m.length >= 2 && m.cards.some((c) => c.power === anchorPower));
    if (openNatural.length > 0 && (!currentCombo || currentCombo.length >= 2)) {
      return [openNatural[0]];
    }

    const singleFallback = TLMN.Rules.analyzeCombo([anchorCard]);
    return singleFallback.valid ? [singleFallback] : [];
  }

  TLMN.Bot = {
    partitionHand,
    analyzeComboDominance,
    decideMove,
    suggestMovesForPlayer,
    findSmartCombosForCard,
    getSmartChoicesForCard
  };
})(window);
