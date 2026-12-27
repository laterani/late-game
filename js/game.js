/**
 * Bộ Điều Phối Ván Bài Chính (Game Controller) — Tiến Lên Miền Nam Cổ Điển
 * Kết nối: Luật chơi (Rules), AI Bot 3 cấp độ (Bot), Giọng đọc tiếng Việt (Voice),
 * Hiệu ứng âm thanh (Audio), Hiệu ứng hình ảnh (Effects), Lưu trữ (Storage) và Phòng Bạn Bè (Multiplayer).
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});
  const { COMBO_TYPES, DEFAULT_CHARACTERS, BOT_DELAY_MS, QUICK_CHATS, RANK_2_INDEX } = TLMN.Constants;

  let settings = null;
  let stats = null;

  // Trạng thái bàn chơi (Authoritative ở chế độ Solo / Host; đồng bộ Snapshot ở chế độ Guest)
  const state = {
    phase: 'IDLE', // 'IDLE' | 'DEALING' | 'PLAYING' | 'FINISHED'
    roundNumber: 0,
    isFirstRoundOfSession: true,
    lastWinnerSeat: -1,
    seats: [],
    hands: [[], [], [], []],
    cardsPlayedCount: [0, 0, 0, 0],
    passedInTrick: [false, false, false, false],
    declinedNoRoundChop: new Set(),
    finishOrder: [],
    currentTurnSeat: 0,
    mustIncludeThreeSpades: false,
    currentCombo: null,
    previousCombo: null,
    lastActorSeat: -1,
    playedCardsHistory: [], // Chỉ các lá ĐÃ ĐÁNH công khai ra giữa bàn
    chopHistory: [],
    selectedPowers: new Set(),
    sortMode: 'rank', // 'rank' | 'group'
    hintIndex: 0,
    botTimerId: null
  };

  // Bản sao hiển thị dành riêng cho Khách (Guest) khi chơi trong bàn của bạn bè
  let guestViewSnapshot = null;

  function init() {
    settings = TLMN.Storage.loadSettings();
    stats = TLMN.Storage.loadStats();

    TLMN.Audio.configure({
      sfxEnabled: settings.sfxEnabled,
      bgmEnabled: settings.bgmEnabled,
      masterVolume: settings.masterVolume
    });

    TLMN.Voice.init();
    TLMN.Voice.configure({
      voiceEnabled: settings.voiceEnabled,
      masterVolume: settings.masterVolume
    });

    initSeatsRoster({});
    TLMN.UI.initDialogs();
    bindDOMEvents();
    setupMultiplayerHooks();
    populateSettingsForm();
    checkUrlInviteParam();

    // Khởi động ván đầu tiên ngay khi vào trang
    startNewRound(true);
  }

  function initSeatsRoster(onlineFriendsBySeat) {
    state.seats = DEFAULT_CHARACTERS.map((ch, idx) => {
      const friend = onlineFriendsBySeat && onlineFriendsBySeat[idx];
      if (idx === 0) {
        return {
          seat: 0,
          name: settings.playerName || ch.name,
          isBot: false,
          avatar: ch.avatar,
          funScore: stats.funScores[0] || 1000,
          voiceProfile: {
            gender: settings.playerVoiceGender,
            pitch: settings.playerVoiceGender === 'female' ? 1.22 : 0.98,
            rate: 1.18,
            label: settings.playerVoiceGender === 'female' ? 'Nữ' : 'Nam'
          }
        };
      }
      if (friend) {
        return {
          seat: idx,
          name: friend.name,
          isBot: false,
          avatar: ch.avatar,
          funScore: (state.seats[idx] && state.seats[idx].funScore) || 1000,
          voiceProfile: {
            gender: friend.gender,
            pitch: friend.gender === 'female' ? 1.22 : 0.96,
            rate: 1.18,
            label: friend.gender === 'female' ? 'Nữ' : 'Nam'
          }
        };
      }
      return {
        seat: idx,
        name: ch.name,
        isBot: true,
        avatar: ch.avatar,
        funScore: stats.funScores[idx] || 1000,
        voiceProfile: Object.assign({}, ch.voiceProfile)
      };
    });
  }

  /**
   * Mở khóa Web Audio & SpeechSynthesis ở thao tác click đầu tiên của người chơi
   */
  function unlockMediaOnce() {
    TLMN.Audio.unlock();
  }

  function bindDOMEvents() {
    document.addEventListener('pointerdown', unlockMediaOnce, { once: true });

    // 5 nút thao tác chính dưới bàn
    document.getElementById('btn-play').addEventListener('click', handleHumanPlayClick);
    document.getElementById('btn-pass').addEventListener('click', handleHumanPassClick);
    document.getElementById('btn-hint').addEventListener('click', handleHintClick);
    document.getElementById('btn-sort').addEventListener('click', handleSortClick);
    document.getElementById('btn-restart').addEventListener('click', () => {
      const mp = TLMN.Multiplayer.getState();
      if (mp.mode === 'guest') {
        TLMN.Multiplayer.sendToHost({ type: 'PLAYER_ACTION', action: 'REQUEST_NEW_ROUND' });
        return;
      }
      TLMN.UI.closeModal('result-dialog');
      startNewRound(false);
    });

    // Nút Ván Tiếp Theo trong bảng kết quả
    document.getElementById('btn-next-round-modal').addEventListener('click', () => {
      TLMN.UI.closeModal('result-dialog');
      const mp = TLMN.Multiplayer.getState();
      if (mp.mode === 'guest') {
        TLMN.Multiplayer.sendToHost({ type: 'PLAYER_ACTION', action: 'REQUEST_NEW_ROUND' });
        return;
      }
      startNewRound(false);
    });

    // Bỏ chọn nhanh khi click vào khoảng trống mặt bàn nỉ
    document.getElementById('poker-table').addEventListener('click', (e) => {
      if (e.target.id === 'poker-table' || e.target.id === 'center-play-zone') {
        if (state.selectedPowers.size > 0) {
          state.selectedPowers.clear();
          refreshAllUI();
        }
      }
    });

    // Các nút trên thanh Topbar
    document.getElementById('btn-open-settings').addEventListener('click', () => {
      populateSettingsForm();
      TLMN.UI.openModal('settings-dialog');
    });

    document.getElementById('btn-open-rules').addEventListener('click', () => {
      TLMN.UI.openModal('rules-dialog');
    });

    document.getElementById('btn-open-voices').addEventListener('click', () => {
      const catSelect = document.getElementById('voice-category-filter');
      TLMN.UI.renderVoiceStudioTable(catSelect ? catSelect.value : 'ALL');
      TLMN.UI.openModal('voices-dialog');
    });

    document.getElementById('voice-category-filter').addEventListener('change', (e) => {
      TLMN.UI.renderVoiceStudioTable(e.target.value);
    });

    document.getElementById('btn-open-multiplayer').addEventListener('click', () => {
      refreshMultiplayerDialogUI();
      TLMN.UI.openModal('multiplayer-dialog');
    });

    // Tạo menu Chat Nhanh
    const chatMenu = document.getElementById('quick-chat-menu');
    const chatDetails = document.getElementById('quick-chat-details');
    if (chatMenu) {
      chatMenu.innerHTML = '';
      QUICK_CHATS.forEach((phrase) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'quick-chat-item';
        item.textContent = phrase;
        item.addEventListener('click', () => {
          if (chatDetails) chatDetails.open = false;
          sendQuickChat(phrase);
        });
        chatMenu.appendChild(item);
      });
    }

    // Lưu cài đặt tự động khi thay đổi trong hộp thoại Cài đặt
    const settingsForm = document.getElementById('settings-form');
    settingsForm.addEventListener('input', applySettingsFromForm);
    settingsForm.addEventListener('change', applySettingsFromForm);

    document.getElementById('btn-reset-scores').addEventListener('click', () => {
      stats = TLMN.Storage.resetStats();
      state.seats.forEach((s, idx) => {
        s.funScore = stats.funScores[idx];
      });
      refreshAllUI();
    });

    // Các nút trong hộp thoại Chơi Cùng Bạn
    document.getElementById('btn-mp-create').addEventListener('click', () => {
      saveNicknameFromMpInput();
      TLMN.Multiplayer.createRoom({
        name: settings.playerName,
        gender: settings.playerVoiceGender
      });
      refreshMultiplayerDialogUI();
      startNewRound(true);
    });

    document.getElementById('btn-mp-join').addEventListener('click', () => {
      saveNicknameFromMpInput();
      const code = document.getElementById('mp-join-code-input').value;
      TLMN.Multiplayer.joinRoom(code, {
        name: settings.playerName,
        gender: settings.playerVoiceGender
      });
      refreshMultiplayerDialogUI();
    });

    document.getElementById('btn-mp-copy-link').addEventListener('click', () => {
      const link = TLMN.Multiplayer.getShareableInviteLink();
      if (!link) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(() => {
          updateMpLog('Đã sao chép đường link mời bạn bè vào bộ nhớ tạm!', false);
        });
      }
    });

    document.getElementById('btn-mp-leave').addEventListener('click', () => {
      TLMN.Multiplayer.leaveRoom();
      guestViewSnapshot = null;
      initSeatsRoster({});
      refreshMultiplayerDialogUI();
      startNewRound(true);
    });
  }

  function saveNicknameFromMpInput() {
    const inp = document.getElementById('mp-nickname-input');
    if (inp && inp.value.trim()) {
      settings.playerName = inp.value.trim().slice(0, 18);
      TLMN.Storage.saveSettings(settings);
      state.seats[0].name = settings.playerName;
    }
  }

  function checkUrlInviteParam() {
    try {
      const params = new URLSearchParams(global.location.search);
      const invitedRoom = params.get('room');
      if (invitedRoom) {
        const codeInp = document.getElementById('mp-join-code-input');
        if (codeInp) codeInp.value = invitedRoom.toUpperCase();
        refreshMultiplayerDialogUI();
        TLMN.UI.openModal('multiplayer-dialog');
      }
    } catch (_) {}
  }

  // ================= KẾT NỐI MULTIPLAYER P2P =================
  function setupMultiplayerHooks() {
    TLMN.Multiplayer.setHandlers({
      onRosterChanged: (friendsBySeat) => {
        initSeatsRoster(friendsBySeat);
        refreshMultiplayerDialogUI();
        // Nếu đang ở giữa ván mà có bạn mới vào bàn, bắt đầu chia ván mới để bạn cùng chơi luôn
        if (TLMN.Multiplayer.getState().mode === 'host') {
          startNewRound(true);
        } else {
          refreshAllUI();
        }
      },
      onGuestAction: (guestSeat, msg) => {
        if (TLMN.Multiplayer.getState().mode !== 'host') return;
        if (msg.action === 'PLAY' && Array.isArray(msg.cardPowers)) {
          executeGuestPlayOnHost(guestSeat, msg.cardPowers);
        } else if (msg.action === 'PASS') {
          if (state.phase === 'PLAYING' && state.currentTurnSeat === guestSeat && state.currentCombo) {
            executePassTurn(guestSeat);
          }
        } else if (msg.action === 'REQUEST_NEW_ROUND' && state.phase === 'FINISHED') {
          startNewRound(false);
        } else if (msg.action === 'CHAT' && msg.text) {
          const cleanText = String(msg.text).slice(0, 48);
          showChatBubbleOnSeat(guestSeat, cleanText);
          TLMN.Multiplayer.broadcastChatFromHost(guestSeat, cleanText);
        }
      },
      onSnapshotReceived: (snapshot) => {
        applyGuestSnapshot(snapshot);
      },
      onStatusMessage: (text, isErr) => {
        updateMpLog(text, isErr);
      },
      onModeChanged: () => {
        refreshMultiplayerDialogUI();
        refreshAllUI();
      },
      onChatReceived: (seat, text) => {
        showChatBubbleOnSeat(seat, text);
      }
    });
  }

  function sendQuickChat(phrase) {
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest') {
      TLMN.Multiplayer.sendToHost({ type: 'PLAYER_ACTION', action: 'CHAT', text: phrase });
      showChatBubbleOnSeat(mp.mySeat, phrase);
    } else {
      showChatBubbleOnSeat(0, phrase);
      if (mp.mode === 'host') {
        TLMN.Multiplayer.broadcastChatFromHost(0, phrase);
      }
    }
  }

  function showChatBubbleOnSeat(seat, text) {
    const mySeat = getMySeatIndex();
    const vPos = TLMN.UI.seatToVisualPos(seat, mySeat);
    TLMN.Effects.showSpeechBubble(vPos, text, '');
  }

  function getMySeatIndex() {
    const mp = TLMN.Multiplayer.getState();
    return mp.mode === 'guest' ? mp.mySeat : 0;
  }

  // ================= VÒNG ĐỜI VÁN BÀI (CHIA BÀI -> ĐÁNH -> KẾT THÚC) =================

  function clearBotTimer() {
    if (state.botTimerId) {
      global.clearTimeout(state.botTimerId);
      state.botTimerId = null;
    }
  }

  function startNewRound(forceFirstGameRule) {
    clearBotTimer();

    if (forceFirstGameRule) {
      state.isFirstRoundOfSession = true;
      state.lastWinnerSeat = -1;
      state.roundNumber = 1;
    } else {
      state.roundNumber += 1;
    }

    state.phase = 'DEALING';
    state.hands = TLMN.Rules.dealHands();
    state.cardsPlayedCount = [0, 0, 0, 0];
    state.passedInTrick = [false, false, false, false];
    state.declinedNoRoundChop.clear();
    state.finishOrder = [];
    state.currentCombo = null;
    state.previousCombo = null;
    state.lastActorSeat = -1;
    state.playedCardsHistory = [];
    state.chopHistory = [];
    state.selectedPowers.clear();
    state.hintIndex = 0;

    // Xác định ai đi trước: Ván đầu tiên (hoặc chưa có người thắng trước) -> Người giữ 3 Bích đánh trước và phải đánh kèm 3 Bích
    if (state.isFirstRoundOfSession || state.lastWinnerSeat < 0 || state.lastWinnerSeat > 3) {
      state.currentTurnSeat = TLMN.Rules.findThreeSpadesHolder(state.hands);
      state.mustIncludeThreeSpades = true;
    } else {
      state.currentTurnSeat = state.lastWinnerSeat;
      state.mustIncludeThreeSpades = false;
    }

    TLMN.Audio.play('shuffle');
    refreshAllUI();

    // Đồng bộ chia bài cho bạn bè
    syncHostToGuests({ type: 'DEAL' });

    TLMN.Effects.animateDeal(() => {
      state.phase = 'PLAYING';
      refreshAllUI();

      // Kiểm tra Tới Trắng ngay sau khi chia bài!
      const instantWinner = findInstantWinnerSeat();
      if (instantWinner) {
        handleInstantWin(instantWinner.seat, instantWinner.info);
        return;
      }

      syncHostToGuests({ type: 'READY' });
      scheduleBotIfNeeded();
    });
  }

  function findInstantWinnerSeat() {
    let best = null;
    for (let offset = 0; offset < 4; offset++) {
      const seat = (state.currentTurnSeat + offset) % 4;
      const res = TLMN.Rules.checkInstantWin(state.hands[seat], state.mustIncludeThreeSpades);
      if (res) {
        if (!best || res.priority > best.info.priority) {
          best = { seat, info: res };
        }
      }
    }
    return best;
  }

  function handleInstantWin(winnerSeat, winInfo) {
    state.phase = 'FINISHED';
    state.isFirstRoundOfSession = false;
    state.lastWinnerSeat = winnerSeat;

    const winner = state.seats[winnerSeat];
    TLMN.Audio.play(winnerSeat === 0 ? 'win' : 'lose');
    TLMN.Voice.speakSequence({ key: 'instant_win', text: 'Tới trắng!' }, winner.voiceProfile);
    TLMN.Effects.showCenterBanner('TỚI TRẮNG!', `${winner.name}: ${winInfo.title} (${winInfo.detail})`, 'instant-win');

    // Tính điểm vui Tới Trắng (+26 điểm mỗi nhà thua)
    const deltas = [0, 0, 0, 0];
    let totalGain = 0;
    for (let s = 0; s < 4; s++) {
      if (s !== winnerSeat) {
        deltas[s] = -26;
        totalGain += 26;
      }
    }
    deltas[winnerSeat] = totalGain;
    applyScoreDeltas(deltas, winnerSeat === 0, true);

    const summary = {
      headline: `TỚI TRẮNG — ${winner.name.toUpperCase()}!`,
      subline: `${winInfo.title}: ${winInfo.detail}`,
      chopEvents: [],
      rows: state.seats.map((p, s) => ({
        name: p.name,
        statusLabel: s === winnerSeat ? `TỚI TRẮNG (${winInfo.title})` : 'Thua tới trắng',
        remainingCards: state.hands[s],
        notesText: s === winnerSeat ? winInfo.detail : 'Phạt tới trắng (-26 đ)',
        deltaScore: deltas[s]
      }))
    };

    syncHostToGuests({ type: 'INSTANT_WIN', winnerSeat, winInfo, summary });

    global.setTimeout(() => {
      TLMN.UI.showRoundResultDialog(summary);
    }, 1150);
  }

  // ================= XỬ LÝ ĐÁNH BÀI & BỎ LƯỢT =================

  function handleHumanPlayClick() {
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest') {
      const powers = Array.from(state.selectedPowers);
      if (powers.length === 0) return;
      TLMN.Multiplayer.sendToHost({
        type: 'PLAYER_ACTION',
        action: 'PLAY',
        cardPowers: powers
      });
      state.selectedPowers.clear();
      return;
    }

    if (state.phase !== 'PLAYING' || state.currentTurnSeat !== 0) return;
    const chosenCards = state.hands[0].filter((c) => state.selectedPowers.has(c.power));
    const combo = TLMN.Rules.analyzeCombo(chosenCards);
    const check = TLMN.Rules.canBeatCombo(combo, state.currentCombo, {
      hasPassedInTrick: state.passedInTrick[0],
      mustIncludeThreeSpades: state.mustIncludeThreeSpades
    });

    if (!check.ok) return;

    // Đo vị trí thực của các lá bài đang nhô lên để bay mượt vào giữa bàn
    const selectedDomNodes = Array.from(
      document.querySelectorAll('#player-hand .playing-card.is-selected')
    );
    const rects = selectedDomNodes.map((n) => n.getBoundingClientRect());

    state.selectedPowers.clear();
    executePlayCards(0, Object.assign({}, combo, { isChop: check.isChop, chopType: check.chopType }), rects);
  }

  function executeGuestPlayOnHost(seat, cardPowers) {
    if (state.phase !== 'PLAYING' || state.currentTurnSeat !== seat) return;
    const powerSet = new Set(cardPowers);
    const chosenCards = state.hands[seat].filter((c) => powerSet.has(c.power));
    if (chosenCards.length !== cardPowers.length) return;

    const combo = TLMN.Rules.analyzeCombo(chosenCards);
    const check = TLMN.Rules.canBeatCombo(combo, state.currentCombo, {
      hasPassedInTrick: state.passedInTrick[seat],
      mustIncludeThreeSpades: state.mustIncludeThreeSpades
    });
    if (!check.ok) return;

    executePlayCards(seat, Object.assign({}, combo, { isChop: check.isChop, chopType: check.chopType }), null);
  }

  function handleHumanPassClick() {
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest') {
      TLMN.Multiplayer.sendToHost({ type: 'PLAYER_ACTION', action: 'PASS' });
      state.selectedPowers.clear();
      return;
    }

    if (state.phase !== 'PLAYING' || state.currentTurnSeat !== 0 || !state.currentCombo) return;
    state.selectedPowers.clear();
    executePassTurn(0);
  }

  /**
   * Thực thi một nước đánh hợp lệ từ ghế `seat`
   */
  function executePlayCards(seat, combo, sourceRects) {
    clearBotTimer();

    const actor = state.seats[seat];
    const victimSeat = state.lastActorSeat;
    const prevTarget = state.currentCombo;

    // 1. Trừ bài khỏi tay người đánh & ghi vào lịch sử bài đã ra công khai
    const playedPowers = new Set(combo.cards.map((c) => c.power));
    state.hands[seat] = state.hands[seat].filter((c) => !playedPowers.has(c.power));
    state.cardsPlayedCount[seat] += combo.length;
    state.playedCardsHistory.push(...combo.cards);

    state.previousCombo = state.currentCombo;
    state.currentCombo = combo;
    state.lastActorSeat = seat;
    state.mustIncludeThreeSpades = false;
    state.declinedNoRoundChop.clear();
    state.hintIndex = 0;

    // Nếu người này dùng Bốn đôi thông nhảy vào chặt không cần vòng -> phục hồi quyền trong vòng cho họ
    state.passedInTrick[seat] = false;

    const remainingCount = state.hands[seat].length;

    // 2. Xử lý sự kiện CHẶT HEO / CHẶT ĐÔI HEO / CHẶT CHỒNG
    let chopPoints = 0;
    if (combo.isChop && victimSeat >= 0 && victimSeat !== seat && prevTarget) {
      if (combo.chopType === 'CHOP_PIG') {
        const pigCard = prevTarget.cards[0];
        chopPoints = pigCard && pigCard.color === 'red' ? 12 : 6;
        state.chopHistory.push(
          `${actor.name} chặt Heo (${pigCard.rankLabel}${pigCard.suitSymbol}) của ${state.seats[victimSeat].name} bằng ${combo.spokenText.replace('!', '')} (+${chopPoints} đ)`
        );
        if (seat === 0) {
          stats.pigsChopped = (stats.pigsChopped || 0) + 1;
        }
      } else if (combo.chopType === 'CHOP_PAIR_PIG') {
        chopPoints = 20;
        state.chopHistory.push(
          `${actor.name} chặt Đôi Heo của ${state.seats[victimSeat].name} bằng ${combo.spokenText.replace('!', '')} (+${chopPoints} đ)`
        );
        if (seat === 0) {
          stats.pigsChopped = (stats.pigsChopped || 0) + 2;
        }
      } else {
        chopPoints = 24;
        state.chopHistory.push(
          `${actor.name} chặt chồng ${prevTarget.spokenText.replace('!', '')} của ${state.seats[victimSeat].name} bằng ${combo.spokenText.replace('!', '')} (+${chopPoints} đ)`
        );
      }
      state.seats[seat].funScore += chopPoints;
      state.seats[victimSeat].funScore -= chopPoints;
    }

    // 3. Cập nhật giao diện bàn & chạy hiệu ứng bay bài + âm thanh + giọng đọc!
    refreshAllUI();
    const mySeat = getMySeatIndex();
    const visualPos = TLMN.UI.seatToVisualPos(seat, mySeat);
    TLMN.Effects.animatePlayToCenter(visualPos, seat === mySeat ? sourceRects : null);

    triggerPlayFeedback(visualPos, actor, combo, remainingCount);

    // 4. Kiểm tra người đánh vừa HẾT BÀI (TỚI!)
    if (remainingCount === 0) {
      state.finishOrder.push(seat);
      const shouldEndImmediately =
        settings.ruleSet === 'nhat_an_tat' || state.finishOrder.length >= 3;

      if (shouldEndImmediately) {
        finishRound();
        return;
      }
    }

    // 5. Chuyển lượt sang người tiếp theo (ngược chiều kim đồng hồ: 0 -> 1 -> 2 -> 3 -> 0)
    advanceToNextTurn(seat);

    syncHostToGuests({
      type: 'PLAY',
      actorSeat: seat,
      comboPowers: combo.cards.map((c) => c.power),
      isChop: Boolean(combo.isChop),
      chopType: combo.chopType || null,
      remainingCount
    });

    refreshAllUI();
    scheduleBotIfNeeded();
  }

  /**
   * Phát Âm Thanh + Giọng Đọc Bài + Hiệu Ứng Chữ Nổi đồng bộ cho nước đánh
   */
  function triggerPlayFeedback(visualPos, actor, combo, remainingCount) {
    // 1. Hiệu ứng âm thanh & banner chữ nổi
    if (combo.isChop) {
      TLMN.Audio.play('chop');
      const subLabel =
        combo.chopType === 'CHOP_PAIR_PIG'
          ? `CHẶT ĐÔI HEO • ${combo.spokenText}`
          : combo.chopType === 'CHOP_PIG'
          ? `CHẶT HEO • ${combo.spokenText}`
          : `CHẶT CHỒNG • ${combo.spokenText}`;
      TLMN.Effects.showCenterBanner('CHẶT!', subLabel, 'chop');
      TLMN.Effects.showSpeechBubble(visualPos, 'Chặt!', 'chop');
    } else if (combo.type === COMBO_TYPES.QUAD) {
      TLMN.Audio.play('quad');
      TLMN.Effects.showCenterBanner('TỨ QUÝ!', combo.spokenText, 'quad');
      TLMN.Effects.showSpeechBubble(visualPos, combo.spokenText, 'chop');
    } else if (combo.type === COMBO_TYPES.PAIR && combo.rankIndex === RANK_2_INDEX) {
      TLMN.Audio.play('play');
      TLMN.Effects.showCenterBanner('ĐÔI HEO!', `${actor.name} ra Đôi Heo`, 'pair-pig');
      TLMN.Effects.showSpeechBubble(visualPos, 'Đôi heo!', 'chop');
    } else if (combo.type === COMBO_TYPES.CONSECUTIVE_PAIRS) {
      TLMN.Audio.play('quad');
      TLMN.Effects.showCenterBanner(combo.spokenText.toUpperCase(), `${actor.name}`, 'pairs-seq');
      TLMN.Effects.showSpeechBubble(visualPos, combo.spokenText, 'chop');
    } else {
      TLMN.Audio.play('play');
      TLMN.Effects.showSpeechBubble(visualPos, combo.spokenText, '');
    }

    // 2. Chuỗi giọng đọc tiếng Việt (KHÔNG chồng chéo: nối câu chính -> câu trạng thái nếu hết bài / còn 1 lá)
    const speechChain = [];
    if (combo.isChop) {
      if (combo.chopType === 'CHOP_PAIR_PIG') {
        speechChain.push({ key: 'chop_pair_pig', text: 'Chặt đôi heo!' });
      } else if (combo.chopType === 'CHOP_PIG') {
        speechChain.push({ key: 'chop_pig', text: 'Chặt heo!' });
      } else {
        speechChain.push({ key: 'chop_overlap', text: 'Chặt chồng!' });
      }
    } else {
      speechChain.push({ key: combo.voiceKey, text: combo.spokenText });
    }

    if (remainingCount === 0) {
      speechChain.push({ key: 'win', text: 'Tới!' });
    } else if (remainingCount === 1) {
      speechChain.push({ key: 'one_card_left', text: 'Còn một lá!' });
    }

    TLMN.Voice.speakSequence(speechChain, actor.voiceProfile);
  }

  /**
   * Thực thi Bỏ Lượt cho ghế `seat`
   */
  function executePassTurn(seat) {
    clearBotTimer();
    const actor = state.seats[seat];

    // Phân biệt "Không có!" (không có bài nào đỡ nổi) và "Bỏ!" (có bài đỡ nhưng chủ động nhịn giữ bài)
    const possibleMoves = TLMN.Rules.generateValidMoves(state.hands[seat], state.currentCombo, {
      hasPassedInTrick: state.passedInTrick[seat],
      mustIncludeThreeSpades: false
    });
    const hadNoValidCard = possibleMoves.length === 0;

    if (state.passedInTrick[seat]) {
      // Người này đã bỏ lượt trước đó, được hỏi quyền chặt Bốn đôi thông không cần vòng nhưng từ chối chặt
      state.declinedNoRoundChop.add(seat);
    } else {
      state.passedInTrick[seat] = true;
    }

    const passKey = hadNoValidCard ? 'no_card' : 'pass';
    const passText = hadNoValidCard ? 'Không có!' : 'Bỏ!';

    const visualPos = TLMN.UI.seatToVisualPos(seat, getMySeatIndex());
    TLMN.Audio.play('pass');
    TLMN.Effects.showSpeechBubble(visualPos, passText, 'pass');
    TLMN.Voice.speakSequence({ key: passKey, text: passText }, actor.voiceProfile);

    advanceToNextTurn(seat);

    syncHostToGuests({
      type: 'PASS',
      actorSeat: seat,
      passKey,
      passText
    });

    refreshAllUI();
    scheduleBotIfNeeded();
  }

  /**
   * Tìm người kế tiếp hợp lệ trong vòng, hoặc kết thúc vòng (dọn bàn, mở vòng mới)
   */
  function advanceToNextTurn(fromSeat) {
    const ownerSeat = state.lastActorSeat;

    for (let step = 1; step <= 4; step++) {
      const candidateSeat = (fromSeat + step) % 4;

      // Nếu đã quay trọn một vòng về lại chính người đánh bộ bài cuối cùng trên bàn -> Kết thúc vòng!
      if (candidateSeat === ownerSeat) {
        startFreshTrickFromOwner(ownerSeat);
        return;
      }

      // Bỏ qua ghế đã đánh hết sạch bài
      if (state.hands[candidateSeat].length === 0) {
        continue;
      }

      // Ghế chưa bỏ lượt trong vòng này -> Tới lượt bình thường
      if (!state.passedInTrick[candidateSeat]) {
        state.currentTurnSeat = candidateSeat;
        return;
      }

      // Đặc quyền Tiến Lên Miền Nam: Đã bỏ lượt nhưng cầm BỐN ĐÔI THÔNG và trên bàn là Heo/Hàng!
      if (
        !state.declinedNoRoundChop.has(candidateSeat) &&
        TLMN.Rules.canChopOutOfTurnOrder(state.hands[candidateSeat], state.currentCombo)
      ) {
        state.currentTurnSeat = candidateSeat;
        return;
      }
    }

    // Phòng hờ trường hợp người đánh cuối đã Tới hết bài và tất cả người còn lại đều bỏ lượt (Luật Hưởng Sái)
    startFreshTrickFromOwner(ownerSeat);
  }

  function startFreshTrickFromOwner(ownerSeat) {
    state.currentCombo = null;
    state.previousCombo = null;
    state.passedInTrick = [false, false, false, false];
    state.declinedNoRoundChop.clear();

    if (state.hands[ownerSeat].length > 0) {
      state.currentTurnSeat = ownerSeat;
      return;
    }

    // Luật Hưởng Sái: Người đánh lá cuối đã Tới hết bài -> người còn bài kế tiếp ngược kim đồng hồ được mở vòng mới
    for (let step = 1; step <= 4; step++) {
      const next = (ownerSeat + step) % 4;
      if (state.hands[next].length > 0) {
        state.currentTurnSeat = next;
        return;
      }
    }
  }

  // ================= KẾT THÚC VÁN & TÍNH THỐI HEO / CÓNG =================

  function finishRound() {
    clearBotTimer();
    state.phase = 'FINISHED';
    state.isFirstRoundOfSession = false;

    const firstWinnerSeat = state.finishOrder[0];
    state.lastWinnerSeat = firstWinnerSeat;

    // Gán thứ hạng cho các người chơi còn lại nếu chơi Xếp Hạng
    if (settings.ruleSet === 'xep_hang') {
      for (let s = 0; s < 4; s++) {
        if (!state.finishOrder.includes(s)) {
          state.finishOrder.push(s);
        }
      }
    }

    const deltas = [0, 0, 0, 0];
    const rowDetails = [];
    let anyBurnedPig = false;
    let anyCong = false;

    if (settings.ruleSet === 'nhat_an_tat') {
      // Đếm lá + Thối heo / Thối hàng / Cóng chuẩn kiểu BigMax
      let winnerGain = 0;
      for (let s = 0; s < 4; s++) {
        if (s === firstWinnerSeat) {
          rowDetails[s] = {
            statusLabel: 'TỚI NHẤT (Chiến thắng)',
            notesText: 'Thắng đếm lá & phạt thối bài'
          };
        } else {
          const pen = TLMN.Rules.evaluateRemainingHandPenalty(
            state.hands[s],
            state.cardsPlayedCount[s]
          );
          if (pen.isBurned) anyBurnedPig = true;
          if (pen.isCong) anyCong = true;

          deltas[s] -= pen.totalPenaltyPoints;
          winnerGain += pen.totalPenaltyPoints;

          rowDetails[s] = {
            statusLabel: pen.isCong ? 'BỊ CÓNG 13 LÁ!' : `Còn ${state.hands[s].length} lá`,
            notesText: pen.items.map((i) => `${i.label} (-${i.points})`).join(', ')
          };
        }
      }
      deltas[firstWinnerSeat] += winnerGain;
    } else {
      // Chế độ Xếp Hạng Truyền Thống: Nhất +15, Nhì +5, Ba -5, Bét -15 (kèm xét thối bài của người Về Bét)
      const rankScores = [15, 5, -5, -15];
      const rankNames = ['TỚI NHẤT', 'VỀ NHÌ', 'VỀ BA', 'VỀ BÉT'];
      state.finishOrder.forEach((seatIdx, orderIdx) => {
        deltas[seatIdx] += rankScores[orderIdx];
        rowDetails[seatIdx] = {
          statusLabel: rankNames[orderIdx],
          notesText: `Thưởng/phạt hạng ${orderIdx + 1}`
        };
      });

      const lastSeat = state.finishOrder[3];
      const pen = TLMN.Rules.evaluateRemainingHandPenalty(
        state.hands[lastSeat],
        state.cardsPlayedCount[lastSeat]
      );
      if (pen.isBurned) {
        anyBurnedPig = true;
        const extra = pen.totalPenaltyPoints - state.hands[lastSeat].length;
        if (extra > 0) {
          deltas[lastSeat] -= extra;
          deltas[firstWinnerSeat] += extra;
          rowDetails[lastSeat].notesText +=
            ' • ' +
            pen.items
              .slice(1)
              .map((i) => `${i.label} (-${i.points})`)
              .join(', ');
        }
      }
    }

    const mySeat = getMySeatIndex();
    const didLocalWin = firstWinnerSeat === mySeat;
    applyScoreDeltas(deltas, firstWinnerSeat === 0, false);

    const winnerName = state.seats[firstWinnerSeat].name;
    TLMN.Audio.play(didLocalWin ? 'win' : 'lose');
    TLMN.Effects.showCenterBanner(
      didLocalWin ? 'TỚI! CHIẾN THẮNG!' : `${winnerName.toUpperCase()} TỚI!`,
      anyCong ? 'Có nhà bị Cóng nguyên 13 lá!' : anyBurnedPig ? 'Có nhà bị Thối Heo / Thối Hàng!' : 'Kết thúc ván bài',
      'win'
    );

    const summary = {
      headline: didLocalWin ? 'CHÚC MỪNG — BẠN ĐÃ TỚI NHẤT!' : `${winnerName.toUpperCase()} ĐÃ TỚI NHẤT!`,
      subline:
        settings.ruleSet === 'nhat_an_tat'
          ? 'Luật Nhất Ăn Tất (Đếm lá & Phạt thối heo, thối hàng, cóng)'
          : 'Luật Xếp Hạng Truyền Thống (Nhất - Nhì - Ba - Bét)',
      chopEvents: state.chopHistory.slice(),
      rows: state.seats.map((p, s) => ({
        name: p.name,
        statusLabel: rowDetails[s] ? rowDetails[s].statusLabel : '',
        remainingCards: state.hands[s],
        notesText: rowDetails[s] ? rowDetails[s].notesText : '',
        deltaScore: deltas[s]
      }))
    };

    syncHostToGuests({ type: 'END_ROUND', winnerSeat: firstWinnerSeat, summary });
    refreshAllUI();

    global.setTimeout(() => {
      TLMN.UI.showRoundResultDialog(summary);
    }, 1150);
  }

  function applyScoreDeltas(deltas, playerZeroWon, isInstant) {
    for (let s = 0; s < 4; s++) {
      state.seats[s].funScore += deltas[s];
      stats.funScores[s] = state.seats[s].funScore;
    }
    stats.gamesPlayed = (stats.gamesPlayed || 0) + 1;
    if (playerZeroWon) stats.gamesWon = (stats.gamesWon || 0) + 1;
    if (playerZeroWon && isInstant) stats.instantWins = (stats.instantWins || 0) + 1;
    TLMN.Storage.saveStats(stats);
  }

  // ================= LƯỢT SUY NGHĨ CỦA BOT =================

  function scheduleBotIfNeeded() {
    clearBotTimer();
    const tlmnView = document.getElementById('view-tlmn');
    if (tlmnView && tlmnView.hidden) return; // Đang mở sảnh Cờ Caro -> tạm dừng Bot đánh bài
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest') return;
    if (state.phase !== 'PLAYING') return;

    const turnSeat = state.currentTurnSeat;
    const seatInfo = state.seats[turnSeat];
    if (!seatInfo || !seatInfo.isBot) return;

    const range = BOT_DELAY_MS[settings.botSpeed] || BOT_DELAY_MS.normal;
    const delay = range.min + Math.floor(Math.random() * (range.max - range.min));

    state.botTimerId = global.setTimeout(() => {
      runBotTurn(turnSeat);
    }, delay);
  }

  function runBotTurn(botSeat) {
    if (state.phase !== 'PLAYING' || state.currentTurnSeat !== botSeat) return;

    // CHỈ truyền bản sao lá bài riêng của Bot này và thông tin công khai trên bàn (chống nhìn trộm bài 100%)
    const isolatedBotHand = state.hands[botSeat].map((c) => Object.assign({}, c));
    const opponentCardCounts = [
      state.hands[(botSeat + 1) % 4].length,
      state.hands[(botSeat + 2) % 4].length,
      state.hands[(botSeat + 3) % 4].length
    ];

    const publicContext = {
      currentCombo: state.currentCombo,
      hasPassedInTrick: state.passedInTrick[botSeat],
      mustIncludeThreeSpades: state.mustIncludeThreeSpades,
      opponentCardCounts,
      playedCardsHistory: state.playedCardsHistory.slice(),
      difficulty: settings.difficulty
    };

    const chosenMove = TLMN.Bot.decideMove(isolatedBotHand, publicContext);
    if (chosenMove) {
      executePlayCards(botSeat, chosenMove, null);
    } else {
      executePassTurn(botSeat);
    }
  }

  // ================= NÚT GỢI Ý & SẮP XẾP =================

  function handleHintClick() {
    const myHand = getLocalPlayerHand();
    const targetCombo = getLocalCurrentCombo();
    const hasPassed = getLocalHasPassed();
    const must3S = getLocalMustInclude3Spades();

    const suggestions = TLMN.Bot.suggestMovesForPlayer(myHand, targetCombo, {
      hasPassedInTrick: hasPassed,
      mustIncludeThreeSpades: must3S
    });

    TLMN.Audio.play('click');

    if (suggestions.length === 0) {
      state.selectedPowers.clear();
      refreshAllUI('Bạn không có tổ hợp nào lớn hơn bài trên bàn. Hãy bấm Bỏ lượt!', 'invalid');
      return;
    }

    const pick = suggestions[state.hintIndex % suggestions.length];
    state.hintIndex = (state.hintIndex + 1) % suggestions.length;
    state.selectedPowers = new Set(pick.cards.map((c) => c.power));
    refreshAllUI();
  }

  function handleSortClick() {
    TLMN.Audio.play('flip');
    state.sortMode = state.sortMode === 'rank' ? 'group' : 'rank';

    if (TLMN.Multiplayer.getState().mode !== 'guest') {
      state.hands[0] =
        state.sortMode === 'group'
          ? TLMN.Rules.sortCardsByGroup(state.hands[0])
          : TLMN.Rules.sortCardsByRank(state.hands[0]);
    } else if (guestViewSnapshot && Array.isArray(guestViewSnapshot.yourHand)) {
      guestViewSnapshot.yourHand =
        state.sortMode === 'group'
          ? TLMN.Rules.sortCardsByGroup(guestViewSnapshot.yourHand)
          : TLMN.Rules.sortCardsByRank(guestViewSnapshot.yourHand);
    }

    refreshAllUI();
  }

  // ================= ĐỒNG BỘ MẠNG P2P (HOST <-> GUEST) =================

  function syncHostToGuests(eventPayload) {
    if (TLMN.Multiplayer.getState().mode !== 'host') return;

    TLMN.Multiplayer.syncStateFromHost((guestSeat) => ({
      yourSeat: guestSeat,
      yourHandPowers: state.hands[guestSeat].map((c) => c.power),
      phase: state.phase,
      roundNumber: state.roundNumber,
      currentTurnSeat: state.currentTurnSeat,
      mustIncludeThreeSpades: state.mustIncludeThreeSpades,
      currentComboPowers: state.currentCombo ? state.currentCombo.cards.map((c) => c.power) : null,
      previousComboPowers: state.previousCombo ? state.previousCombo.cards.map((c) => c.power) : null,
      lastActorSeat: state.lastActorSeat,
      difficulty: settings.difficulty,
      ruleSet: settings.ruleSet,
      seats: state.seats.map((s, idx) => ({
        seat: idx,
        name: s.name,
        avatar: s.avatar,
        isBot: s.isBot,
        funScore: s.funScore,
        voiceProfile: s.voiceProfile,
        cardCount: state.hands[idx].length,
        hasPassed: state.passedInTrick[idx],
        finishRank: state.finishOrder.indexOf(idx) + 1
      })),
      event: eventPayload || null
    }));
  }

  function applyGuestSnapshot(snap) {
    if (!snap) return;

    const myHandCards = (snap.yourHandPowers || []).map((p) => TLMN.Rules.cardFromPower(p));
    const curCombo = snap.currentComboPowers
      ? TLMN.Rules.analyzeCombo(snap.currentComboPowers.map((p) => TLMN.Rules.cardFromPower(p)))
      : null;
    const prevCombo = snap.previousComboPowers
      ? TLMN.Rules.analyzeCombo(snap.previousComboPowers.map((p) => TLMN.Rules.cardFromPower(p)))
      : null;

    guestViewSnapshot = {
      yourSeat: snap.yourSeat,
      yourHand:
        state.sortMode === 'group'
          ? TLMN.Rules.sortCardsByGroup(myHandCards)
          : TLMN.Rules.sortCardsByRank(myHandCards),
      phase: snap.phase,
      roundNumber: snap.roundNumber,
      currentTurnSeat: snap.currentTurnSeat,
      mustIncludeThreeSpades: snap.mustIncludeThreeSpades,
      currentCombo: curCombo,
      previousCombo: prevCombo,
      lastActorSeat: snap.lastActorSeat,
      difficulty: snap.difficulty,
      ruleSet: snap.ruleSet,
      seats: snap.seats
    };

    // Loại bỏ lá đã không còn trên tay khỏi selectedPowers
    const handPowerSet = new Set(snap.yourHandPowers || []);
    for (const p of Array.from(state.selectedPowers)) {
      if (!handPowerSet.has(p)) state.selectedPowers.delete(p);
    }

    refreshAllUI();

    // Tái hiện âm thanh, giọng đọc và hiệu ứng cho máy Khách
    const ev = snap.event;
    if (!ev) return;

    if (ev.type === 'DEAL') {
      TLMN.UI.closeModal('result-dialog');
      TLMN.Audio.play('shuffle');
      TLMN.Effects.animateDeal();
    } else if (ev.type === 'PLAY' && curCombo) {
      const actor = snap.seats[ev.actorSeat];
      const vPos = TLMN.UI.seatToVisualPos(ev.actorSeat, snap.yourSeat);
      curCombo.isChop = ev.isChop;
      curCombo.chopType = ev.chopType;
      TLMN.Effects.animatePlayToCenter(vPos, null);
      triggerPlayFeedback(vPos, actor, curCombo, ev.remainingCount);
    } else if (ev.type === 'PASS') {
      const actor = snap.seats[ev.actorSeat];
      const vPos = TLMN.UI.seatToVisualPos(ev.actorSeat, snap.yourSeat);
      TLMN.Audio.play('pass');
      TLMN.Effects.showSpeechBubble(vPos, ev.passText, 'pass');
      TLMN.Voice.speakSequence({ key: ev.passKey, text: ev.passText }, actor.voiceProfile);
    } else if (ev.type === 'END_ROUND' && ev.summary) {
      const didWin = ev.winnerSeat === snap.yourSeat;
      TLMN.Audio.play(didWin ? 'win' : 'lose');
      const hydratedRows = ev.summary.rows.map((r) => ({
        name: r.name,
        statusLabel: r.statusLabel,
        remainingCards: (r.remainingCards || []).map((c) => TLMN.Rules.cardFromPower(c.power)),
        notesText: r.notesText,
        deltaScore: r.deltaScore
      }));
      const guestSummary = Object.assign({}, ev.summary, {
        headline: didWin
          ? 'CHÚC MỪNG — BẠN ĐÃ TỚI NHẤT!'
          : `${snap.seats[ev.winnerSeat].name.toUpperCase()} ĐÃ TỚI NHẤT!`,
        rows: hydratedRows
      });
      TLMN.Effects.showCenterBanner(
        didWin ? 'TỚI! CHIẾN THẮNG!' : `${snap.seats[ev.winnerSeat].name.toUpperCase()} TỚI!`,
        'Kết thúc ván bài',
        'win'
      );
      global.setTimeout(() => TLMN.UI.showRoundResultDialog(guestSummary), 1000);
    } else if (ev.type === 'INSTANT_WIN' && ev.summary) {
      const actor = snap.seats[ev.winnerSeat];
      TLMN.Audio.play(ev.winnerSeat === snap.yourSeat ? 'win' : 'lose');
      TLMN.Voice.speakSequence({ key: 'instant_win', text: 'Tới trắng!' }, actor.voiceProfile);
      TLMN.Effects.showCenterBanner('TỚI TRẮNG!', `${actor.name}: ${ev.winInfo.title}`, 'instant-win');
      const hydratedRows = ev.summary.rows.map((r) => ({
        name: r.name,
        statusLabel: r.statusLabel,
        remainingCards: (r.remainingCards || []).map((c) => TLMN.Rules.cardFromPower(c.power)),
        notesText: r.notesText,
        deltaScore: r.deltaScore
      }));
      global.setTimeout(
        () => TLMN.UI.showRoundResultDialog(Object.assign({}, ev.summary, { rows: hydratedRows })),
        1000
      );
    }
  }

  // ================= CẬP NHẬT GIAO DIỆN TỔNG HỢP =================

  function getLocalPlayerHand() {
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest' && guestViewSnapshot) return guestViewSnapshot.yourHand || [];
    return state.hands[0] || [];
  }

  function getLocalCurrentCombo() {
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest' && guestViewSnapshot) return guestViewSnapshot.currentCombo;
    return state.currentCombo;
  }

  function getLocalHasPassed() {
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest' && guestViewSnapshot) {
      const myInfo = guestViewSnapshot.seats[guestViewSnapshot.yourSeat];
      return Boolean(myInfo && myInfo.hasPassed);
    }
    return state.passedInTrick[0];
  }

  function getLocalMustInclude3Spades() {
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest' && guestViewSnapshot) return Boolean(guestViewSnapshot.mustIncludeThreeSpades);
    return state.mustIncludeThreeSpades;
  }

  function refreshAllUI(overrideFeedbackText, overrideTone) {
    const mp = TLMN.Multiplayer.getState();
    const isGuest = mp.mode === 'guest' && guestViewSnapshot;

    const mySeat = isGuest ? guestViewSnapshot.yourSeat : 0;
    const phase = isGuest ? guestViewSnapshot.phase : state.phase;
    const currentTurnSeat = isGuest ? guestViewSnapshot.currentTurnSeat : state.currentTurnSeat;
    const roundNumber = isGuest ? guestViewSnapshot.roundNumber : state.roundNumber;
    const curCombo = isGuest ? guestViewSnapshot.currentCombo : state.currentCombo;
    const prevCombo = isGuest ? guestViewSnapshot.previousCombo : state.previousCombo;
    const lastActorSeat = isGuest ? guestViewSnapshot.lastActorSeat : state.lastActorSeat;
    const diffCode = isGuest ? guestViewSnapshot.difficulty : settings.difficulty;
    const ruleCode = isGuest ? guestViewSnapshot.ruleSet : settings.ruleSet;

    const diffNames = { easy: 'Dễ', medium: 'Trung bình', hard: 'Khó' };
    const seatsForView = isGuest
      ? guestViewSnapshot.seats
      : state.seats.map((s, idx) => ({
          seat: idx,
          name: s.name,
          avatar: s.avatar,
          isBot: s.isBot,
          funScore: s.funScore,
          voiceProfile: s.voiceProfile,
          cardCount: state.hands[idx].length,
          hasPassed: state.passedInTrick[idx],
          finishRank: state.finishOrder.indexOf(idx) + 1
        }));

    TLMN.UI.renderSeats({
      seats: seatsForView,
      currentTurnSeat,
      mySeat,
      phase,
      roundNumber,
      difficultyLabel: diffNames[diffCode] || 'Trung bình',
      ruleSetLabel: ruleCode === 'xep_hang' ? 'Luật Xếp Hạng' : 'Luật Nhất Ăn Tất',
      roomMode: mp.mode,
      roomCode: mp.roomCode
    });

    const myHand = getLocalPlayerHand();
    TLMN.UI.renderPlayerHand(myHand, state.selectedPowers, (card) => {
      TLMN.Audio.play('click');
      if (state.selectedPowers.has(card.power)) {
        state.selectedPowers.delete(card.power);
      } else {
        state.selectedPowers.add(card.power);
      }
      refreshAllUI();
    });

    const lastActorName =
      lastActorSeat >= 0 && seatsForView[lastActorSeat] ? seatsForView[lastActorSeat].name : '';
    TLMN.UI.renderCenterTable(curCombo, prevCombo, lastActorName);

    // Tính toán trạng thái nút bấm & thanh gợi ý hợp lệ
    const isMyTurn = phase === 'PLAYING' && currentTurnSeat === mySeat;
    const selectedCards = myHand.filter((c) => state.selectedPowers.has(c.power));
    const hasPassed = getLocalHasPassed();
    const must3S = getLocalMustInclude3Spades();

    let canPlay = false;
    let feedbackText = '';
    let feedbackTone = 'neutral';

    if (phase === 'DEALING') {
      feedbackText = 'Đang xào và chia bài 52 lá...';
    } else if (phase === 'FINISHED') {
      feedbackText = 'Ván bài đã kết thúc — Bấm Chơi lại để chia ván mới!';
    } else if (selectedCards.length === 0) {
      if (isMyTurn) {
        if (must3S) {
          feedbackText = 'Lượt của bạn: Mở ván đầu tiên (bắt buộc chọn bộ có lá 3♠)';
        } else if (!curCombo) {
          feedbackText = 'Lượt của bạn: Mở vòng mới tự do!';
        } else if (hasPassed) {
          feedbackText = 'Đặc quyền Bốn đôi thông: Bạn có thể chặt không cần vòng hoặc Bỏ lượt!';
        } else {
          feedbackText = 'Lượt của bạn: Chọn tổ hợp lớn hơn để đánh hoặc bấm Bỏ lượt';
        }
      } else {
        const activeName = seatsForView[currentTurnSeat] ? seatsForView[currentTurnSeat].name : '';
        feedbackText = `Đang tới lượt của ${activeName}... (Bạn có thể xếp hoặc chọn bài trước)`;
      }
    } else {
      const analyzed = TLMN.Rules.analyzeCombo(selectedCards);
      if (!analyzed.valid) {
        feedbackText = analyzed.reason;
        feedbackTone = 'invalid';
      } else if (isMyTurn) {
        const beatCheck = TLMN.Rules.canBeatCombo(analyzed, curCombo, {
          hasPassedInTrick: hasPassed,
          mustIncludeThreeSpades: must3S
        });
        if (beatCheck.ok) {
          canPlay = true;
          feedbackTone = 'valid';
          feedbackText = beatCheck.isChop
            ? `Sẵn sàng CHẶT HÀNG: ${analyzed.spokenText}`
            : `Hợp lệ để đánh: ${analyzed.spokenText}`;
        } else {
          feedbackTone = 'invalid';
          feedbackText = `${analyzed.spokenText} — ${beatCheck.reason}`;
        }
      } else {
        feedbackText = `Đã chọn sẵn: ${analyzed.spokenText} (chờ tới lượt để đánh)`;
      }
    }

    if (overrideFeedbackText) {
      feedbackText = overrideFeedbackText;
      feedbackTone = overrideTone || 'neutral';
    }

    TLMN.UI.updateActionControls({
      feedbackText,
      feedbackTone,
      canPlay,
      canPass: isMyTurn && Boolean(curCombo),
      canHint: isMyTurn && myHand.length > 0,
      canSort: myHand.length > 1,
      canRestart: phase !== 'DEALING' && (mp.mode !== 'guest' || phase === 'FINISHED')
    });
  }

  // ================= HỘP THOẠI CÀI ĐẶT & PHÒNG BẠN BÈ =================

  function populateSettingsForm() {
    document.getElementById('set-player-name').value = settings.playerName;
    document.getElementById('set-voice').checked = Boolean(settings.voiceEnabled);
    document.getElementById('set-sfx').checked = Boolean(settings.sfxEnabled);
    document.getElementById('set-bgm').checked = Boolean(settings.bgmEnabled);
    document.getElementById('set-volume').value = String(Math.round(settings.masterVolume * 100));
    document.getElementById('set-volume-label').textContent = `${Math.round(settings.masterVolume * 100)}%`;
    document.getElementById('set-voice-gender').value = settings.playerVoiceGender;
    document.getElementById('set-bot-speed').value = settings.botSpeed;
    document.getElementById('set-difficulty').value = settings.difficulty;
    document.getElementById('set-ruleset').value = settings.ruleSet;
  }

  function applySettingsFromForm() {
    settings.playerName =
      document.getElementById('set-player-name').value.trim().slice(0, 18) || 'Đại Hiệp';
    settings.voiceEnabled = document.getElementById('set-voice').checked;
    settings.sfxEnabled = document.getElementById('set-sfx').checked;
    settings.bgmEnabled = document.getElementById('set-bgm').checked;
    const volPct = Number(document.getElementById('set-volume').value) || 0;
    settings.masterVolume = Math.max(0, Math.min(1, volPct / 100));
    document.getElementById('set-volume-label').textContent = `${volPct}%`;
    settings.playerVoiceGender = document.getElementById('set-voice-gender').value;
    settings.botSpeed = document.getElementById('set-bot-speed').value;
    settings.difficulty = document.getElementById('set-difficulty').value;
    settings.ruleSet = document.getElementById('set-ruleset').value;

    TLMN.Storage.saveSettings(settings);

    TLMN.Audio.configure({
      sfxEnabled: settings.sfxEnabled,
      bgmEnabled: settings.bgmEnabled,
      masterVolume: settings.masterVolume
    });
    TLMN.Voice.configure({
      voiceEnabled: settings.voiceEnabled,
      masterVolume: settings.masterVolume
    });

    if (state.seats[0]) {
      state.seats[0].name = settings.playerName;
      state.seats[0].voiceProfile.gender = settings.playerVoiceGender;
      state.seats[0].voiceProfile.pitch = settings.playerVoiceGender === 'female' ? 1.22 : 0.98;
      state.seats[0].voiceProfile.label = settings.playerVoiceGender === 'female' ? 'Nữ' : 'Nam';
    }

    refreshAllUI();
  }

  function refreshMultiplayerDialogUI() {
    const mp = TLMN.Multiplayer.getState();
    const nickInp = document.getElementById('mp-nickname-input');
    if (nickInp && !nickInp.value) nickInp.value = settings.playerName;

    const codeBox = document.getElementById('mp-current-code');
    const copyBtn = document.getElementById('btn-mp-copy-link');
    const leaveBtn = document.getElementById('btn-mp-leave');

    if (codeBox) {
      codeBox.textContent = mp.roomCode ? mp.roomCode : 'CHƯA MỞ BÀN';
    }
    if (copyBtn) copyBtn.disabled = !mp.roomCode;
    if (leaveBtn) leaveBtn.disabled = mp.mode === 'solo';
  }

  function updateMpLog(text, isError) {
    const logEl = document.getElementById('mp-status-log');
    if (!logEl) return;
    logEl.textContent = text;
    logEl.classList.toggle('is-error', Boolean(isError));
  }

  // Khởi động khi DOM sẵn sàng
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  TLMN.Game = {
    startNewRound,
    pauseForPortalSwitch: clearBotTimer,
    resumeFromPortalSwitch: () => {
      refreshAllUI();
      scheduleBotIfNeeded();
    },
    getState: () => state
  };
})(window);
