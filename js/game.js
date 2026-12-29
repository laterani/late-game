/**
 * Bộ Điều Phối Ván Bài Chính (Game Controller) — Tiến Lên Miền Nam Cổ Điển
 * Kết nối: Luật chơi (Rules), AI Bot 3 cấp độ (Bot), Giọng đọc tiếng Việt (Voice),
 * Hiệu ứng âm thanh (Audio), Hiệu ứng hình ảnh (Effects), Lưu trữ (Storage) và Phòng Bạn Bè (Multiplayer).
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});
  const {
    COMBO_TYPES,
    DEFAULT_CHARACTERS,
    BOT_BACKUP_NAMES,
    BOT_DELAY_MS,
    QUICK_CHATS,
    QUICK_EMOTES,
    QUICK_CHAT_ITEMS,
    EMOTION_PROSODY,
    RANK_2_INDEX,
    normalizeNameKey,
    makeUniqueName,
    generateAutoPlayerName
  } = TLMN.Constants;

  let settings = null;
  let stats = null;

  // Trạng thái bàn chơi (Authoritative ở chế độ Solo / Host; đồng bộ Snapshot ở chế độ Guest)
  const state = {
    phase: 'WAITING_START', // 'WAITING_START' | 'DEALING' | 'PLAYING' | 'FINISHED'
    hasStartedSession: false,
    resultModalDismissed: false,
    roundNumber: 0,
    isFirstRoundOfSession: true,
    lastWinnerSeat: -1,
    seats: [],
    waitingFriendsBySeat: {}, // Bạn mới vào giữa ván -> chờ hết ván hiện tại mới chia bài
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
    playedCardsHistory: [],
    chopHistory: [],
    selectedPowers: new Set(),
    isAutoSuggested: false,
    suggestAnchorPower: null,
    suggestCycleIdx: 0,
    lastDismissedShapeKey: '',
    sortMode: 'rank', // 'rank' | 'group'
    lastAutoSuggestTurnKey: '',
    lastTurnHadValidMove: true,
    botTimerId: null,
    turnDeadlineAt: 0,
    turnRemainingMsOnPause: 0,
    turnTimeoutId: null,
    turnTickIntervalId: null,
    roundEndReveal: null,
    autoNextIntervalId: null,
    autoNextRemainingSec: 0
  };

  // Bản sao hiển thị dành riêng cho Khách (Guest) khi chơi trong bàn của bạn bè
  let guestViewSnapshot = null;
  let pendingInviteTarget = null; // { game: 'tlmn' | 'caro', code: string }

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
      masterVolume: settings.masterVolume,
      voiceGenderMode: settings.playerVoiceGender
    });

    initSeatsRoster({});
    TLMN.UI.initDialogs();
    bindDOMEvents();
    setupMultiplayerHooks();
    populateSettingsForm();
    checkUrlInviteParam();

    // Hiển thị bàn chờ ở trạng thái sẵn sàng — chỉ khi bấm nút "Bắt đầu" mới chia ván đầu tiên
    enterWaitingStartState();
  }

  /**
   * Đưa bàn về trạng thái chờ người chơi (hoặc Chủ bàn) bấm nút "Bắt đầu"
   */
  function enterWaitingStartState() {
    clearBotTimer();
    clearTurnTimer();
    clearAutoNextCountdown();
    state.phase = 'WAITING_START';
    state.hasStartedSession = false;
    state.resultModalDismissed = false;
    state.roundNumber = 0;
    state.isFirstRoundOfSession = true;
    state.lastWinnerSeat = -1;
    state.hands = [[], [], [], []];
    state.cardsPlayedCount = [0, 0, 0, 0];
    state.passedInTrick = [false, false, false, false];
    state.declinedNoRoundChop.clear();
    state.finishOrder = [];
    state.currentCombo = null;
    state.previousCombo = null;
    state.lastActorSeat = -1;
    state.playedCardsHistory = [];
    state.chopHistory = [];
    state.roundEndReveal = null;
    clearSelectionState(true);
    state.lastAutoSuggestTurnKey = '';

    syncHostToGuests({ type: 'WAITING_START' });
    refreshAllUI();
  }

  function handleStartGameClick() {
    TLMN.Audio.unlock();
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest') {
      if (guestViewSnapshot && guestViewSnapshot.phase === 'FINISHED') {
        TLMN.Multiplayer.sendToHost({ type: 'PLAYER_ACTION', action: 'REQUEST_NEW_ROUND' });
      }
      return;
    }

    TLMN.UI.closeModal('result-dialog');
    TLMN.UI.closeModal('multiplayer-dialog');
    const isFirst = !state.hasStartedSession;
    state.hasStartedSession = true;
    startNewRound(isFirst);
  }

  function initSeatsRoster(onlineFriendsBySeat) {
    state.seats = DEFAULT_CHARACTERS.map((ch, idx) => {
      const friend = onlineFriendsBySeat && onlineFriendsBySeat[idx];
      const prevScore =
        (state.seats[idx] && typeof state.seats[idx].funScore === 'number'
          ? state.seats[idx].funScore
          : stats.funScores[idx]) || 1000;

      if (idx === 0) {
        return {
          seat: 0,
          clientId: 'host',
          name: settings.playerName || ch.name,
          isBot: false,
          avatar: ch.avatar,
          funScore: prevScore,
          voiceProfile: {
            gender: settings.playerVoiceGender,
            pitch: settings.playerVoiceGender === 'female' ? 1.22 : 0.98,
            rate: 1.18,
            label:
              settings.playerVoiceGender === 'female'
                ? 'Nữ'
                : settings.playerVoiceGender === 'mixed'
                  ? 'Nam Nữ lộn xộn'
                  : 'Nam'
          }
        };
      }
      if (friend) {
        return {
          seat: idx,
          clientId: friend.clientId || '',
          name: friend.name,
          isBot: false,
          avatar: ch.avatar,
          funScore: prevScore,
          voiceProfile: {
            gender: friend.gender,
            pitch: friend.gender === 'female' ? 1.22 : 0.96,
            rate: 1.18,
            label:
              friend.gender === 'female'
                ? 'Nữ'
                : friend.gender === 'mixed'
                  ? 'Nam Nữ lộn xộn'
                  : 'Nam'
          }
        };
      }
      return {
        seat: idx,
        clientId: '',
        name: ch.name,
        isBot: true,
        isTempDisconnectedBot: false,
        avatar: ch.avatar,
        funScore: prevScore,
        voiceProfile: Object.assign({}, ch.voiceProfile)
      };
    });

    ensureUniqueTableNames();
  }

  /**
   * Đảm bảo toàn bộ 4 ghế trên bàn (cả Người chơi thật, Bạn đang chờ ván sau & Bot) KHÔNG BAO GIỜ bị trùng tên.
   * Ưu tiên giữ tên của Người chơi thật trước, sau đó tự động đổi tên Bot (hoặc thêm hậu tố số) nếu bị đụng tên.
   */
  function ensureUniqueTableNames() {
    const usedKeys = new Set();

    // 1. Ưu tiên giữ & khử trùng tên của các Người chơi thật đang ngồi trên bàn
    for (let idx = 0; idx < state.seats.length; idx++) {
      const s = state.seats[idx];
      if (s && !s.isBot) {
        s.name = makeUniqueName(s.name || `Người Chơi ${idx + 1}`, usedKeys, 18);
      }
    }

    // 2. Khử trùng tên của các bạn bè mới vào giữa ván đang chờ chia ở ván sau
    for (const seatKey of Object.keys(state.waitingFriendsBySeat)) {
      const wf = state.waitingFriendsBySeat[seatKey];
      if (wf && wf.name) {
        wf.name = makeUniqueName(wf.name, usedKeys, 18);
      }
    }

    // 3. Khử trùng tên các ghế Bot: Nếu tên Bot mặc định trùng với tên Người chơi hoặc Bot khác, tự lấy tên dự phòng khác!
    for (let idx = 0; idx < state.seats.length; idx++) {
      const s = state.seats[idx];
      if (!s || !s.isBot) continue;

      if (s.isTempDisconnectedBot) {
        s.name = makeUniqueName(s.name, usedKeys, 24);
        continue;
      }

      const preferredCandidates = [DEFAULT_CHARACTERS[idx].name].concat(BOT_BACKUP_NAMES || []);
      let pickedBotName = '';
      for (const cand of preferredCandidates) {
        if (!usedKeys.has(normalizeNameKey(cand))) {
          pickedBotName = cand;
          usedKeys.add(normalizeNameKey(cand));
          break;
        }
      }
      s.name = pickedBotName || makeUniqueName(DEFAULT_CHARACTERS[idx].name, usedKeys, 18);
    }
  }

  function unlockMediaOnce() {
    TLMN.Audio.unlock();
  }

  function bindDOMEvents() {
    document.addEventListener('pointerdown', unlockMediaOnce, { once: true });

    // Nút Bắt đầu chính giữa bàn bài (Ván đầu bấm Bắt đầu, các ván sau tự động chia tiếp)
    const btnStartGame = document.getElementById('btn-start-game');
    if (btnStartGame) {
      btnStartGame.addEventListener('click', handleStartGameClick);
    }

    // 4 nút thao tác chính dưới bàn (tự động nhô bài gợi ý khi tới lượt, không cần nút Gợi ý)
    document.getElementById('btn-play').addEventListener('click', handleHumanPlayClick);
    document.getElementById('btn-pass').addEventListener('click', handleHumanPassClick);
    document.getElementById('btn-sort').addEventListener('click', handleSortClick);
    document.getElementById('btn-restart').addEventListener('click', () => {
      clearAutoNextCountdown();
      const mp = TLMN.Multiplayer.getState();
      if (mp.mode === 'guest') {
        TLMN.Multiplayer.sendToHost({ type: 'PLAYER_ACTION', action: 'REQUEST_NEW_ROUND' });
        return;
      }
      TLMN.UI.closeModal('result-dialog');
      const isFirst = !state.hasStartedSession;
      state.hasStartedSession = true;
      startNewRound(isFirst);
    });

    // Nút Ván Tiếp Theo trong bảng kết quả
    document.getElementById('btn-next-round-modal').addEventListener('click', () => {
      clearAutoNextCountdown();
      TLMN.UI.closeModal('result-dialog');
      const mp = TLMN.Multiplayer.getState();
      if (mp.mode === 'guest') {
        TLMN.Multiplayer.sendToHost({ type: 'PLAYER_ACTION', action: 'REQUEST_NEW_ROUND' });
        return;
      }
      startNewRound(false);
    });

    // Khi người chơi bấm "Xem Bàn" hoặc đóng hộp thoại Kết Quả -> hủy đếm ngược trên hộp thoại & cập nhật nút chia tiếp ngoài bàn
    const resultDialog = document.getElementById('result-dialog');
    if (resultDialog) {
      resultDialog.addEventListener('close', () => {
        clearAutoNextCountdown();
        if (state.phase === 'FINISHED') {
          state.resultModalDismissed = true;
        }
        refreshAllUI();
      });
    }

    // Phím tắt bàn phím cho Tiến Lên Miền Nam (Mục #4)
    document.addEventListener('keydown', handleTlmnKeydown);

    // Bỏ chọn / hạ toàn bộ gợi ý ngay khi click vào bất kỳ khoảng trống nào trên mặt bàn nỉ
    document.getElementById('poker-table').addEventListener('click', (e) => {
      const clickedInteractive =
        e.target &&
        e.target.closest &&
        e.target.closest('.playing-card, button, select, input, label, details, summary, .player-plaque');
      if (!clickedInteractive && state.selectedPowers.size > 0) {
        const myHand = getLocalPlayerHand();
        const dismissedShape = getCurrentSelectedShapeKey(myHand);
        clearSelectionState(false);
        state.lastDismissedShapeKey = dismissedShape;
        TLMN.Audio.play('click');
        refreshAllUI();
      }
    });

    // Các nút trên thanh Topbar
    document.getElementById('btn-open-settings').addEventListener('click', () => {
      settings = TLMN.Storage.loadSettings();
      populateSettingsForm();
      const caroView = document.getElementById('view-caro');
      const activeGame = caroView && !caroView.hidden ? 'caro' : 'tlmn';
      switchSettingsGamePane(activeGame);
      TLMN.UI.openModal('settings-dialog');
    });

    document.getElementById('set-tab-tlmn').addEventListener('click', () => {
      switchSettingsGamePane('tlmn');
    });

    document.getElementById('set-tab-caro').addEventListener('click', () => {
      switchSettingsGamePane('caro');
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

    // Nút copy nhanh link phòng trên thanh Live Room Bar ngoài bàn chơi (Mục #9)
    const liveCopyBtn = document.getElementById('btn-live-room-copy');
    if (liveCopyBtn) {
      liveCopyBtn.addEventListener('click', () => {
        copyInviteLinkWithFeedback();
      });
    }

    // Chọn nhanh thời gian mỗi lượt (15s / 20s / 30s) ngay trên mặt bàn
    const tableTimeoutSelect = document.getElementById('table-turn-timeout');
    if (tableTimeoutSelect) {
      tableTimeoutSelect.addEventListener('change', () => {
        if (TLMN.Multiplayer.getState().mode === 'guest') return;
        const val = Number(tableTimeoutSelect.value);
        const nextSec = [15, 20, 30].includes(val) ? val : 20;
        const changed = nextSec !== settings.turnTimeoutSec;
        settings.turnTimeoutSec = nextSec;
        TLMN.Storage.saveSettings(settings);
        const settingsSelect = document.getElementById('set-turn-timeout');
        if (settingsSelect) settingsSelect.value = String(nextSec);

        if (changed && state.phase === 'PLAYING') {
          startTurnTimer();
          if (TLMN.Multiplayer.getState().mode === 'host') {
            syncHostToGuests({ type: 'ROSTER_UPDATE' });
          }
        }
        refreshAllUI();
      });
    }

    // Tích chọn nhanh luật "Heo không được đánh cuối" ngay dưới bàn chơi
    const tableNoPigCheckbox = document.getElementById('table-no-pig-last');
    if (tableNoPigCheckbox) {
      tableNoPigCheckbox.addEventListener('change', () => {
        if (TLMN.Multiplayer.getState().mode === 'guest') return;
        settings.noPigLast = Boolean(tableNoPigCheckbox.checked);
        TLMN.Storage.saveSettings(settings);
        const setNoPigEl = document.getElementById('set-no-pig-last');
        if (setNoPigEl) setNoPigEl.checked = settings.noPigLast;

        state.lastAutoSuggestTurnKey = '';
        if (TLMN.Multiplayer.getState().mode === 'host') {
          syncHostToGuests({ type: 'ROSTER_UPDATE' });
        }
        refreshAllUI();
      });
    }

    // Tạo menu Tán Gẫu Nhanh: Lưới 8 Icon động vui nhộn + 6 câu thoại giàu ngữ điệu
    const chatMenu = document.getElementById('quick-chat-menu');
    const chatDetails = document.getElementById('quick-chat-details');
    if (chatMenu) {
      chatMenu.innerHTML = '';

      const emoteGrid = document.createElement('div');
      emoteGrid.className = 'quick-emote-grid';
      (QUICK_EMOTES || []).forEach((emote) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'quick-emote-btn';
        btn.title = emote.title;
        btn.setAttribute('aria-label', emote.title);
        btn.innerHTML = emote.svg;
        btn.addEventListener('click', () => {
          if (chatDetails) chatDetails.open = false;
          sendQuickChat({ itemId: emote.id, emoteId: emote.emoteId, text: emote.bubbleText });
        });
        emoteGrid.appendChild(btn);
      });
      chatMenu.appendChild(emoteGrid);

      const phraseList = document.createElement('div');
      phraseList.className = 'quick-phrase-list';
      (QUICK_CHAT_ITEMS || []).forEach((chatItem) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'quick-chat-item';
        item.innerHTML = `<span>${chatItem.icon}</span><span>${chatItem.text}</span>`;
        item.addEventListener('click', () => {
          if (chatDetails) chatDetails.open = false;
          sendQuickChat({ itemId: chatItem.id, emoteId: chatItem.emoteId, text: chatItem.text });
        });
        phraseList.appendChild(item);
      });
      chatMenu.appendChild(phraseList);
    }

    // Tự đóng khung Chat khi bấm ra ngoài
    document.addEventListener('pointerdown', (e) => {
      if (chatDetails && chatDetails.open && !chatDetails.contains(e.target)) {
        chatDetails.open = false;
      }
    });

    // Lưu cài đặt tự động
    const settingsForm = document.getElementById('settings-form');
    settingsForm.addEventListener('input', applySettingsFromForm);
    settingsForm.addEventListener('change', applySettingsFromForm);

    document.getElementById('btn-reset-scores').addEventListener('click', () => {
      stats = TLMN.Storage.resetStats();
      state.seats.forEach((s, idx) => {
        s.funScore = stats.funScores[idx];
      });
      refreshAllUI();
      TLMN.UI.showToast('Đã đặt lại điểm vui Tiến Lên về 1000!', 'info');
    });

    document.getElementById('btn-reset-caro-scores').addEventListener('click', () => {
      if (TLMN.Caro && typeof TLMN.Caro.resetScoresFromSettings === 'function') {
        TLMN.Caro.resetScoresFromSettings();
        TLMN.UI.showToast('Đã đặt lại tỷ số Cờ Caro về 0 - 0!', 'info');
      }
    });

    // Các nút trong hộp thoại Chơi Cùng Bạn
    document.getElementById('btn-mp-create').addEventListener('click', () => {
      saveNicknameFromMpInput();
      state.waitingFriendsBySeat = {};
      TLMN.Multiplayer.createRoom({
        name: settings.playerName,
        gender: settings.playerVoiceGender
      });
      refreshMultiplayerDialogUI();
      // Khi tạo phòng mới, giữ bàn ở trạng thái chờ Chủ bàn bấm Bắt đầu để bạn bè kịp vào đủ!
      enterWaitingStartState();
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
      copyInviteLinkWithFeedback();
    });

    document.getElementById('btn-mp-leave').addEventListener('click', () => {
      clearAutoNextCountdown();
      state.waitingFriendsBySeat = {};
      TLMN.Multiplayer.leaveRoom();
      clearRoomQueryParam();
      guestViewSnapshot = null;
      initSeatsRoster({});
      refreshMultiplayerDialogUI();
      enterWaitingStartState();
    });

    // Form vào nhanh chỉ cần nhập Nickname khi mở từ Link mời bạn bè
    const inviteForm = document.getElementById('invite-join-form');
    const inviteDialog = document.getElementById('invite-join-dialog');
    if (inviteForm) {
      inviteForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const nickInp = document.getElementById('invite-nickname-input');
        const nickname = (nickInp && nickInp.value.trim().slice(0, 18)) || '';
        if (!nickname) {
          if (nickInp) nickInp.focus();
          return;
        }

        settings.playerName = nickname;
        settings.isCustomName = true;
        TLMN.Storage.saveSettings(settings);
        if (state.seats[0]) state.seats[0].name = nickname;
        ensureUniqueTableNames();
        populateSettingsForm();

        const mpNick = document.getElementById('mp-nickname-input');
        if (mpNick) mpNick.value = nickname;

        const target = pendingInviteTarget;
        pendingInviteTarget = null;
        TLMN.UI.closeModal('invite-join-dialog');
        TLMN.Audio.unlock();

        if (!target) return;

        if (target.game === 'caro' && TLMN.Caro && typeof TLMN.Caro.joinRoomDirect === 'function') {
          TLMN.Caro.joinRoomDirect(nickname, target.code);
        } else {
          TLMN.Multiplayer.joinRoom(target.code, {
            name: nickname,
            gender: settings.playerVoiceGender
          });
          refreshMultiplayerDialogUI();
        }
      });
    }

    if (inviteDialog) {
      inviteDialog.addEventListener('close', () => {
        if (pendingInviteTarget) {
          pendingInviteTarget = null;
          refreshAllUI();
        }
      });
    }
  }

  function copyInviteLinkWithFeedback() {
    const link = TLMN.Multiplayer.getShareableInviteLink();
    if (!link) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(() => {
        updateMpLog('Đã sao chép đường link mời bạn bè vào bộ nhớ tạm!', false);
        TLMN.UI.showToast('Đã sao chép link mời phòng vào bộ nhớ tạm!', 'info');
      });
    }
  }

  /**
   * Xử lý phím tắt bàn phím Tiến Lên Miền Nam:
   * - Enter / Space: Đánh bài
   * - B: Bỏ lượt
   * - S: Sắp xếp
   * - Esc: Bỏ chọn toàn bộ lá bài đang chọn
   */
  function handleTlmnKeydown(e) {
    const tlmnView = document.getElementById('view-tlmn');
    if (tlmnView && tlmnView.hidden) return;
    if (document.querySelector('dialog[open]')) return;

    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;

    const btnPlay = document.getElementById('btn-play');
    const btnPass = document.getElementById('btn-pass');
    const btnSort = document.getElementById('btn-sort');

    if (e.key === 'Escape') {
      const chatDetails = document.getElementById('quick-chat-details');
      if (chatDetails && chatDetails.open) {
        chatDetails.open = false;
        return;
      }
      if (state.selectedPowers.size > 0) {
        e.preventDefault();
        const dismissedShape = getCurrentSelectedShapeKey(getLocalPlayerHand());
        clearSelectionState(false);
        state.lastDismissedShapeKey = dismissedShape;
        TLMN.Audio.play('click');
        refreshAllUI();
      }
      return;
    }

    if (e.key === 'Enter' || e.key === ' ') {
      if (tag !== 'BUTTON' && tag !== 'SUMMARY') {
        const startBtn = document.getElementById('btn-start-game');
        const startWrap = document.getElementById('table-start-overlay');
        if (startWrap && !startWrap.hidden && startBtn && !startBtn.hidden && !startBtn.disabled) {
          e.preventDefault();
          handleStartGameClick();
          return;
        }
        const mp = TLMN.Multiplayer.getState();
        const curPhase = mp.mode === 'guest' && guestViewSnapshot ? guestViewSnapshot.phase : state.phase;
        if (curPhase === 'FINISHED') {
          e.preventDefault();
          clearAutoNextCountdown();
          if (mp.mode === 'guest') {
            TLMN.Multiplayer.sendToHost({ type: 'PLAYER_ACTION', action: 'REQUEST_NEW_ROUND' });
          } else {
            startNewRound(false);
          }
          return;
        }
        if (btnPlay && !btnPlay.disabled) {
          e.preventDefault();
          handleHumanPlayClick();
        }
      }
      return;
    }

    const lower = e.key.toLowerCase();
    if (lower === 'b') {
      if (btnPass && !btnPass.disabled) {
        e.preventDefault();
        handleHumanPassClick();
      }
    } else if (lower === 's') {
      if (btnSort && !btnSort.disabled) {
        e.preventDefault();
        handleSortClick();
      }
    }
  }

  function saveNicknameFromMpInput() {
    const inp = document.getElementById('mp-nickname-input');
    if (inp && inp.value.trim()) {
      const entered = inp.value.trim().slice(0, 18);
      if (entered !== settings.playerName) {
        settings.isCustomName = true;
      }
      settings.playerName = entered;
      TLMN.Storage.saveSettings(settings);
      if (state.seats[0]) state.seats[0].name = settings.playerName;
      ensureUniqueTableNames();
    }
  }

  function clearRoomQueryParam() {
    try {
      if (!global.history || !global.history.replaceState) return;
      const url = new URL(global.location.href);
      if (url.searchParams.has('room')) {
        url.searchParams.delete('room');
        global.history.replaceState({}, '', url.toString());
      }
    } catch (_) {}
  }

  function checkUrlInviteParam() {
    try {
      const params = new URLSearchParams(global.location.search);
      const invitedTlmnRoom = (params.get('room') || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const invitedCaroRoom = (params.get('caroRoom') || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

      if (!invitedTlmnRoom && !invitedCaroRoom) {
        return false;
      }

      const isCaro = Boolean(invitedCaroRoom);
      const code = isCaro ? invitedCaroRoom : invitedTlmnRoom;
      pendingInviteTarget = {
        game: isCaro ? 'caro' : 'tlmn',
        code
      };

      if (!isCaro) {
        const codeInp = document.getElementById('mp-join-code-input');
        if (codeInp) codeInp.value = code;
      }

      const titleEl = document.getElementById('invite-dialog-title');
      const descEl = document.getElementById('invite-room-desc');
      const nickInp = document.getElementById('invite-nickname-input');

      if (titleEl) {
        titleEl.textContent = `Phòng #${code}`;
      }
      if (descEl) {
        descEl.textContent = '';
        descEl.hidden = true;
      }
      if (nickInp) {
        // Nếu người chơi đã chủ động đặt tên riêng trước đó thì điền sẵn và bôi đen để nhấn Enter vào ngay
        if (settings.isCustomName && settings.playerName) {
          nickInp.value = settings.playerName;
        } else {
          nickInp.value = '';
        }
      }

      TLMN.UI.openModal('invite-join-dialog');
      if (nickInp) {
        global.setTimeout(() => {
          nickInp.focus();
          if (nickInp.value) nickInp.select();
        }, 30);
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * Kiểm tra xem ván bài hiện tại có đang đánh dở hay không (để KHÔNG chia lại giữa chừng khi có người vào/ra)
   */
  function isRoundActivelyMidPlay() {
    if (state.phase === 'DEALING') return true;
    if (state.phase !== 'PLAYING') return false;
    // Nếu bất kỳ người chơi thật nào đã đánh ít nhất 1 lá, hoặc bàn đã qua từ 2 lượt đánh trở lên -> giữ nguyên ván!
    for (let s = 0; s < 4; s++) {
      if (state.seats[s] && !state.seats[s].isBot && state.cardsPlayedCount[s] > 0) {
        return true;
      }
    }
    return state.playedCardsHistory.length >= 2;
  }

  // ================= KẾT NỐI MULTIPLAYER P2P (KHÔNG CHIA LẠI GIỮA VÁN) =================
  function setupMultiplayerHooks() {
    TLMN.Multiplayer.setHandlers({
      onRosterChanged: (friendsBySeat, changeDetail) => {
        refreshMultiplayerDialogUI();
        const mp = TLMN.Multiplayer.getState();
        if (mp.mode !== 'host') {
          refreshAllUI();
          return;
        }

        const type = changeDetail && changeDetail.changeType;
        const seat = changeDetail && changeDetail.seat;
        const profile = changeDetail && changeDetail.profile;

        // 1. Khi khởi tạo phòng mới
        if (type === 'init') {
          state.waitingFriendsBySeat = {};
          initSeatsRoster(friendsBySeat);
          refreshAllUI();
          return;
        }

        // 2. Khi bạn rời phòng hoặc rớt mạng giữa ván -> Bot tiếp quản ngay lập tức, TUYỆT ĐỐI KHÔNG chia lại ván đang đánh!
        if ((type === 'leave' || type === 'disconnect') && seat >= 1 && seat <= 3) {
          delete state.waitingFriendsBySeat[seat];
          if (state.seats[seat]) {
            state.seats[seat].isBot = true;
            if (type === 'leave') {
              state.seats[seat].isTempDisconnectedBot = false;
              state.seats[seat].name = DEFAULT_CHARACTERS[seat].name;
              state.seats[seat].clientId = '';
            } else {
              state.seats[seat].isTempDisconnectedBot = true;
              state.seats[seat].name = `${profile.name} (Bot tạm thay)`;
            }
          }
          ensureUniqueTableNames();
          syncHostToGuests({ type: 'ROSTER_UPDATE' });
          refreshAllUI();
          scheduleBotIfNeeded();
          return;
        }

        // 3. Khi bạn vừa rớt mạng kết nối lại đúng ghế cũ của mình -> trao lại bài đang đánh ngay mà không reset ván!
        if (
          seat >= 1 &&
          seat <= 3 &&
          profile &&
          (type === 'reconnect' || (state.seats[seat] && state.seats[seat].clientId === profile.clientId)) &&
          !state.waitingFriendsBySeat[seat]
        ) {
          state.seats[seat].isBot = false;
          state.seats[seat].isTempDisconnectedBot = false;
          state.seats[seat].clientId = profile.clientId || '';
          state.seats[seat].name = profile.name;
          state.seats[seat].voiceProfile = {
            gender: profile.gender,
            pitch: profile.gender === 'female' ? 1.22 : 0.96,
            rate: 1.18,
            label:
              profile.gender === 'female'
                ? 'Nữ'
                : profile.gender === 'mixed'
                  ? 'Nam Nữ lộn xộn'
                  : 'Nam'
          };
          ensureUniqueTableNames();
          if (state.currentTurnSeat === seat) {
            clearBotTimer(); // Dừng Bot nếu đang định đánh thay ghế này
          }
          syncHostToGuests({ type: 'ROSTER_UPDATE' });
          refreshAllUI();
          return;
        }

        // 4. Khi có người bạn MỚI vào phòng
        if (seat >= 1 && seat <= 3 && profile) {
          if (state.phase === 'WAITING_START') {
            // Chưa bấm Bắt đầu -> xếp bạn ngồi vào ghế luôn, chờ Chủ bàn bấm Bắt đầu!
            state.waitingFriendsBySeat = {};
            initSeatsRoster(friendsBySeat);
            syncHostToGuests({ type: 'WAITING_START' });
            refreshAllUI();
          } else if (isRoundActivelyMidPlay()) {
            // Đang đánh dở ván -> xếp vào hàng chờ ván kế tiếp, Bot hiện tại đánh nốt ván này!
            state.waitingFriendsBySeat[seat] = profile;
            ensureUniqueTableNames();
            TLMN.UI.showToast(
              `${state.waitingFriendsBySeat[seat].name} đã vào phòng — Sẽ được chia bài ngay khi hết ván hiện tại!`,
              'info'
            );
            syncHostToGuests({ type: 'ROSTER_UPDATE' });
            refreshAllUI();
          } else {
            // Giữa hai ván (FINISHED) -> tự động chia ván mới để bạn vào chơi ngay
            clearAutoNextCountdown();
            TLMN.UI.closeModal('result-dialog');
            state.waitingFriendsBySeat = {};
            initSeatsRoster(friendsBySeat);
            startNewRound(state.roundNumber <= 1);
          }
        }
      },
      onGuestAction: (guestSeat, msg) => {
        if (TLMN.Multiplayer.getState().mode !== 'host') return;
        if (state.waitingFriendsBySeat[guestSeat]) {
          // Người đang chờ ván sau vẫn có thể gửi icon động & chat nhanh!
          if (msg.action === 'CHAT' && (msg.text || msg.itemId || msg.emoteId)) {
            const chatPayload = sanitizeIncomingChatPayload(msg);
            showChatBubbleOnSeat(guestSeat, chatPayload);
            TLMN.Multiplayer.broadcastChatFromHost(guestSeat, chatPayload);
          }
          return;
        }
        if (msg.action === 'PLAY' && Array.isArray(msg.cardPowers)) {
          executeGuestPlayOnHost(guestSeat, msg.cardPowers);
        } else if (msg.action === 'PASS') {
          const guestHasNoValidOpenMove =
            !state.currentCombo &&
            TLMN.Rules.generateValidMoves(state.hands[guestSeat], null, {
              noPigLast: Boolean(settings.noPigLast)
            }).length === 0;
          if (
            state.phase === 'PLAYING' &&
            state.currentTurnSeat === guestSeat &&
            (state.currentCombo || guestHasNoValidOpenMove)
          ) {
            executePassTurn(guestSeat);
          }
        } else if (msg.action === 'REQUEST_NEW_ROUND' && state.phase === 'FINISHED') {
          clearAutoNextCountdown();
          startNewRound(false);
        } else if (msg.action === 'CHAT' && (msg.text || msg.itemId || msg.emoteId)) {
          const chatPayload = sanitizeIncomingChatPayload(msg);
          showChatBubbleOnSeat(guestSeat, chatPayload);
          TLMN.Multiplayer.broadcastChatFromHost(guestSeat, chatPayload);
        }
      },
      onSnapshotReceived: (snapshot) => {
        applyGuestSnapshot(snapshot);
      },
      onStatusMessage: (text, isErr) => {
        updateMpLog(text, isErr);
      },
      onToastMessage: (text, tone) => {
        TLMN.UI.showToast(text, tone);
      },
      onModeChanged: () => {
        refreshMultiplayerDialogUI();
        refreshAllUI();
      },
      onChatReceived: (seat, chatPayload) => {
        const mp = TLMN.Multiplayer.getState();
        // Tránh phát lặp lại lần 2 cho chính người khách vừa bấm gửi
        if (mp.mode === 'guest' && seat === mp.mySeat) return;
        showChatBubbleOnSeat(seat, chatPayload);
      }
    });
  }

  function sanitizeIncomingChatPayload(raw) {
    if (typeof raw === 'string') {
      return { itemId: '', emoteId: '', text: raw.slice(0, 48) };
    }
    return {
      itemId: String((raw && raw.itemId) || '').slice(0, 32),
      emoteId: String((raw && raw.emoteId) || '').slice(0, 24),
      text: String((raw && raw.text) || '').slice(0, 48)
    };
  }

  function resolveExpressiveChatSpec(payload) {
    const clean = sanitizeIncomingChatPayload(payload);
    const byEmoteId = (QUICK_EMOTES || []).find((e) => e.id === clean.itemId);
    if (byEmoteId) {
      return {
        voiceKey: byEmoteId.id,
        emoteId: byEmoteId.emoteId,
        svg: byEmoteId.svg,
        bubbleText: byEmoteId.bubbleText,
        spokenText: byEmoteId.spokenText,
        emotion: byEmoteId.emotion
      };
    }

    const byChatId = (QUICK_CHAT_ITEMS || []).find(
      (c) => c.id === clean.itemId || (clean.text && c.text === clean.text)
    );
    if (byChatId) {
      const linkedEmote = (QUICK_EMOTES || []).find((e) => e.emoteId === byChatId.emoteId);
      return {
        voiceKey: byChatId.id,
        emoteId: byChatId.emoteId,
        svg: linkedEmote ? linkedEmote.svg : '',
        bubbleText: byChatId.text,
        spokenText: byChatId.spokenText,
        emotion: byChatId.emotion
      };
    }

    const fallbackEmote = (QUICK_EMOTES || []).find((e) => e.emoteId === clean.emoteId);
    return {
      voiceKey: fallbackEmote ? fallbackEmote.id : '',
      emoteId: fallbackEmote ? fallbackEmote.emoteId : 'clap',
      svg: fallbackEmote ? fallbackEmote.svg : '',
      bubbleText: clean.text || (fallbackEmote ? fallbackEmote.bubbleText : ''),
      spokenText: clean.text || (fallbackEmote ? fallbackEmote.spokenText : ''),
      emotion: fallbackEmote ? fallbackEmote.emotion : 'clap'
    };
  }

  function getSeatVoiceProfile(seat) {
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest' && guestViewSnapshot && guestViewSnapshot.seats && guestViewSnapshot.seats[seat]) {
      return guestViewSnapshot.seats[seat].voiceProfile || { gender: 'mixed' };
    }
    if (state.waitingFriendsBySeat && state.waitingFriendsBySeat[seat]) {
      const wg = state.waitingFriendsBySeat[seat].gender;
      return { gender: ['mixed', 'male', 'female'].includes(wg) ? wg : 'mixed' };
    }
    if (state.seats && state.seats[seat] && state.seats[seat].voiceProfile) {
      return state.seats[seat].voiceProfile;
    }
    return {
      gender:
        settings && ['mixed', 'male', 'female'].includes(settings.playerVoiceGender)
          ? settings.playerVoiceGender
          : 'mixed'
    };
  }

  function sendQuickChat(payload) {
    const clean = sanitizeIncomingChatPayload(payload);
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest') {
      TLMN.Multiplayer.sendToHost({
        type: 'PLAYER_ACTION',
        action: 'CHAT',
        itemId: clean.itemId,
        emoteId: clean.emoteId,
        text: clean.text
      });
      showChatBubbleOnSeat(mp.mySeat, clean);
    } else {
      showChatBubbleOnSeat(0, clean);
      if (mp.mode === 'host') {
        TLMN.Multiplayer.broadcastChatFromHost(0, clean);
      }
    }
  }

  function showChatBubbleOnSeat(seat, payload) {
    const mySeat = getMySeatIndex();
    const vPos = TLMN.UI.seatToVisualPos(seat, mySeat);
    const spec = resolveExpressiveChatSpec(payload);
    const prosodyCfg = (EMOTION_PROSODY && EMOTION_PROSODY[spec.emotion]) || {};

    if (spec.svg && TLMN.Effects.showEmoteSticker) {
      TLMN.Effects.showEmoteSticker(vPos, spec.svg);
    }
    if (spec.bubbleText) {
      TLMN.Effects.showSpeechBubble(vPos, spec.bubbleText, prosodyCfg.bubbleVariant || '', 2250);
    }
    if (TLMN.Audio && typeof TLMN.Audio.playEmoteSfx === 'function') {
      TLMN.Audio.playEmoteSfx(spec.emoteId);
    }
    if ((spec.voiceKey || spec.spokenText) && TLMN.Voice && typeof TLMN.Voice.speakExpressive === 'function') {
      TLMN.Voice.speakExpressive(spec.voiceKey, spec.spokenText, getSeatVoiceProfile(seat), spec.emotion, 75);
    }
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

  function clearTurnTimer(keepPausedRemaining) {
    if (state.turnTimeoutId) {
      global.clearTimeout(state.turnTimeoutId);
      state.turnTimeoutId = null;
    }
    if (state.turnTickIntervalId) {
      global.clearInterval(state.turnTickIntervalId);
      state.turnTickIntervalId = null;
    }
    state.turnDeadlineAt = 0;
    if (!keepPausedRemaining) {
      state.turnRemainingMsOnPause = 0;
    }
  }

  function getCurrentTurnRemainingSec() {
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest') {
      if (!guestViewSnapshot || guestViewSnapshot.phase !== 'PLAYING' || !guestViewSnapshot.turnDeadlineAt) {
        return 0;
      }
      return Math.max(0, Math.ceil((guestViewSnapshot.turnDeadlineAt - Date.now()) / 1000));
    }
    if (state.phase !== 'PLAYING') return 0;
    if (state.turnDeadlineAt > 0) {
      return Math.max(0, Math.ceil((state.turnDeadlineAt - Date.now()) / 1000));
    }
    if (state.turnRemainingMsOnPause > 0) {
      return Math.max(0, Math.ceil(state.turnRemainingMsOnPause / 1000));
    }
    return Number(settings && settings.turnTimeoutSec) || 20;
  }

  function updateTurnCountdownDisplay() {
    const mp = TLMN.Multiplayer.getState();
    const isGuest = mp.mode === 'guest' && guestViewSnapshot;
    const phase = isGuest ? guestViewSnapshot.phase : state.phase;
    if (phase !== 'PLAYING') return;

    const mySeat = isGuest ? guestViewSnapshot.yourSeat : 0;
    const activeSeat = isGuest ? guestViewSnapshot.currentTurnSeat : state.currentTurnSeat;
    const activeVisualPos = TLMN.UI.seatToVisualPos(activeSeat, mySeat);
    const remainingSec = getCurrentTurnRemainingSec();
    TLMN.UI.updateTurnCountdown(activeVisualPos, activeSeat === mySeat, remainingSec);
  }

  function startTurnTimer(customDurationMs) {
    clearTurnTimer();
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest') return;
    if (state.phase !== 'PLAYING') return;

    const timeoutSec = [15, 20, 30].includes(Number(settings.turnTimeoutSec))
      ? Number(settings.turnTimeoutSec)
      : 20;
    const durationMs =
      typeof customDurationMs === 'number' && customDurationMs > 0
        ? customDurationMs
        : timeoutSec * 1000;

    // Nếu đang ở chế độ Bàn Đơn và người chơi đang chuyển sang tab Cờ Caro -> tạm giữ thời gian
    const tlmnView = document.getElementById('view-tlmn');
    if (mp.mode === 'solo' && tlmnView && tlmnView.hidden) {
      state.turnRemainingMsOnPause = durationMs;
      return;
    }

    state.turnDeadlineAt = Date.now() + durationMs;
    updateTurnCountdownDisplay();

    state.turnTickIntervalId = global.setInterval(updateTurnCountdownDisplay, 250);
    state.turnTimeoutId = global.setTimeout(handleTurnTimeoutExpired, durationMs);
  }

  function syncGuestTurnTicker() {
    if (state.turnTickIntervalId) {
      global.clearInterval(state.turnTickIntervalId);
      state.turnTickIntervalId = null;
    }
    if (
      TLMN.Multiplayer.getState().mode === 'guest' &&
      guestViewSnapshot &&
      guestViewSnapshot.phase === 'PLAYING' &&
      guestViewSnapshot.turnDeadlineAt > Date.now()
    ) {
      updateTurnCountdownDisplay();
      state.turnTickIntervalId = global.setInterval(updateTurnCountdownDisplay, 250);
    }
  }

  /**
   * Hết thời gian lượt (15s / 20s / 30s) mà chưa đánh -> Tự động đánh con nhỏ nhất hợp lệ (hoặc Bỏ lượt nếu không có bài đỡ)
   */
  function handleTurnTimeoutExpired() {
    clearTurnTimer();
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest') return;
    if (state.phase !== 'PLAYING') return;

    const seat = state.currentTurnSeat;
    const hand = state.hands[seat];
    if (!Array.isArray(hand) || hand.length === 0) return;

    const smallestMove = TLMN.Rules.findSmallestValidMove(hand, state.currentCombo, {
      hasPassedInTrick: state.passedInTrick[seat],
      mustIncludeThreeSpades: state.mustIncludeThreeSpades,
      noPigLast: Boolean(settings.noPigLast),
      handSize: hand.length
    });

    if (seat === 0) {
      clearSelectionState(true);
    }

    if (smallestMove) {
      let rects = null;
      if (seat === 0) {
        const movePowerSet = new Set(smallestMove.cards.map((c) => c.power));
        const domNodes = Array.from(
          document.querySelectorAll('#player-hand .playing-card[data-power]')
        ).filter((n) => movePowerSet.has(Number(n.dataset.power)));
        if (domNodes.length > 0) {
          rects = domNodes.map((n) => n.getBoundingClientRect());
        }
      }
      executePlayCards(seat, smallestMove, rects);
    } else {
      executePassTurn(seat);
    }
  }

  function clearAutoNextCountdown() {
    if (state.autoNextIntervalId) {
      global.clearInterval(state.autoNextIntervalId);
      state.autoNextIntervalId = null;
    }
    state.autoNextRemainingSec = 0;
  }

  /**
   * Hiện lật bài & điểm tổng kết ngay trên mặt bàn trong đúng 5 giây rồi tự động chia ván mới
   */
  function startOnTableNextRoundCountdown(durationSec) {
    clearAutoNextCountdown();
    const mp = TLMN.Multiplayer.getState();
    const totalSec = typeof durationSec === 'number' && durationSec > 0 ? durationSec : 5;

    if (mp.mode === 'guest') {
      if (!guestViewSnapshot || guestViewSnapshot.phase !== 'FINISHED') return;
      state.autoNextRemainingSec = totalSec;
      const headline =
        (guestViewSnapshot.roundEndReveal && guestViewSnapshot.roundEndReveal.headline) || '';
      TLMN.UI.updateNextRoundCountdown(headline, state.autoNextRemainingSec);

      state.autoNextIntervalId = global.setInterval(() => {
        if (!guestViewSnapshot || guestViewSnapshot.phase !== 'FINISHED') {
          clearAutoNextCountdown();
          return;
        }
        state.autoNextRemainingSec = Math.max(1, state.autoNextRemainingSec - 1);
        TLMN.UI.updateNextRoundCountdown(headline, state.autoNextRemainingSec);
      }, 1000);
      return;
    }

    const tlmnView = document.getElementById('view-tlmn');
    state.autoNextRemainingSec = totalSec;
    if (mp.mode === 'solo' && tlmnView && tlmnView.hidden) {
      return; // Tạm giữ khi đang ở tab Cờ Caro (sẽ chạy tiếp khi quay về tab Tiến Lên)
    }

    const headline = (state.roundEndReveal && state.roundEndReveal.headline) || '';
    TLMN.UI.updateNextRoundCountdown(headline, state.autoNextRemainingSec);

    state.autoNextIntervalId = global.setInterval(() => {
      if (state.phase !== 'FINISHED') {
        clearAutoNextCountdown();
        return;
      }
      state.autoNextRemainingSec -= 1;
      if (state.autoNextRemainingSec <= 0) {
        clearAutoNextCountdown();
        startNewRound(false);
      } else {
        TLMN.UI.updateNextRoundCountdown(headline, state.autoNextRemainingSec);
      }
    }, 1000);
  }

  function startNewRound(forceFirstGameRule) {
    clearBotTimer();
    clearTurnTimer();
    clearAutoNextCountdown();
    state.hasStartedSession = true;
    state.resultModalDismissed = false;

    // Đưa tất cả bạn bè đang chờ ở ván trước vào ghế chơi chính thức!
    if (TLMN.Multiplayer.getState().mode === 'host') {
      const allConnected = TLMN.Multiplayer.getConnectedFriendsBySeat();
      state.waitingFriendsBySeat = {};
      initSeatsRoster(allConnected);
    }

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
    state.roundEndReveal = null;
    clearSelectionState(true);
    state.lastAutoSuggestTurnKey = '';

    if (state.isFirstRoundOfSession || state.lastWinnerSeat < 0 || state.lastWinnerSeat > 3) {
      state.currentTurnSeat = TLMN.Rules.findThreeSpadesHolder(state.hands);
      state.mustIncludeThreeSpades = true;
    } else {
      state.currentTurnSeat = state.lastWinnerSeat;
      state.mustIncludeThreeSpades = false;
    }

    TLMN.Audio.play('shuffle');
    refreshAllUI();

    syncHostToGuests({ type: 'DEAL' });

    TLMN.Effects.animateDeal(() => {
      state.phase = 'PLAYING';
      refreshAllUI();

      const instantWinner = findInstantWinnerSeat();
      if (instantWinner) {
        handleInstantWin(instantWinner.seat, instantWinner.info);
        return;
      }

      startTurnTimer();
      refreshAllUI();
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
    clearTurnTimer();
    state.phase = 'FINISHED';
    state.resultModalDismissed = false;
    state.isFirstRoundOfSession = false;
    state.lastWinnerSeat = winnerSeat;
    clearSelectionState(true);

    const winner = state.seats[winnerSeat];
    TLMN.Audio.play(winnerSeat === 0 ? 'win' : 'lose');
    TLMN.Audio.play('flip');
    TLMN.Voice.speakSequence({ key: 'instant_win', text: 'Tới trắng!' }, winner.voiceProfile);
    TLMN.Effects.showCenterBanner('TỚI TRẮNG!', `${winner.name}: ${winInfo.title}`, 'instant-win');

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

    state.roundEndReveal = {
      winnerSeat,
      isInstantWin: true,
      headline: `Tới Trắng: ${winner.name} (${winInfo.title})`,
      seats: state.seats.map((_, s) => ({
        remainingCards: TLMN.Rules.sortCardsByRank(state.hands[s]),
        deltaScore: deltas[s],
        stampText: s === winnerSeat ? 'TỚI TRẮNG!' : '',
        stampIsPenalty: false,
        shortTag: s === winnerSeat ? winInfo.title : ''
      }))
    };

    startOnTableNextRoundCountdown(5);
    refreshAllUI();
    syncHostToGuests({ type: 'INSTANT_WIN', winnerSeat, winInfo });
  }

  // ================= XỬ LÝ ĐÁNH BÀI & BỎ LƯỢT =================

  function handleHumanPlayClick() {
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest') {
      if (guestViewSnapshot && guestViewSnapshot.isWaitingNextRound) return;
      const powers = Array.from(state.selectedPowers);
      if (powers.length === 0) return;
      TLMN.Multiplayer.sendToHost({
        type: 'PLAYER_ACTION',
        action: 'PLAY',
        cardPowers: powers
      });
      clearSelectionState(true);
      return;
    }

    if (state.phase !== 'PLAYING' || state.currentTurnSeat !== 0) return;
    const chosenCards = state.hands[0].filter((c) => state.selectedPowers.has(c.power));
    const combo = TLMN.Rules.analyzeCombo(chosenCards);
    const check = TLMN.Rules.canBeatCombo(combo, state.currentCombo, {
      hasPassedInTrick: state.passedInTrick[0],
      mustIncludeThreeSpades: state.mustIncludeThreeSpades,
      noPigLast: Boolean(settings.noPigLast),
      handSize: state.hands[0].length
    });

    if (!check.ok) return;

    const selectedDomNodes = Array.from(
      document.querySelectorAll('#player-hand .playing-card.is-selected')
    );
    const rects = selectedDomNodes.map((n) => n.getBoundingClientRect());

    clearSelectionState(true);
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
      mustIncludeThreeSpades: state.mustIncludeThreeSpades,
      noPigLast: Boolean(settings.noPigLast),
      handSize: state.hands[seat].length
    });
    if (!check.ok) return;

    executePlayCards(seat, Object.assign({}, combo, { isChop: check.isChop, chopType: check.chopType }), null);
  }

  function handleHumanPassClick() {
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest') {
      if (guestViewSnapshot && guestViewSnapshot.isWaitingNextRound) return;
      TLMN.Multiplayer.sendToHost({ type: 'PLAYER_ACTION', action: 'PASS' });
      clearSelectionState(true);
      return;
    }

    const stuckOnOpenTrick =
      !state.currentCombo &&
      TLMN.Rules.generateValidMoves(state.hands[0], null, {
        noPigLast: Boolean(settings.noPigLast)
      }).length === 0;
    if (state.phase !== 'PLAYING' || state.currentTurnSeat !== 0 || (!state.currentCombo && !stuckOnOpenTrick)) {
      return;
    }
    clearSelectionState(true);
    executePassTurn(0);
  }

  function executePlayCards(seat, combo, sourceRects) {
    clearBotTimer();
    clearTurnTimer();

    const actor = state.seats[seat];
    const victimSeat = state.lastActorSeat;
    const prevTarget = state.currentCombo;

    const playedPowers = new Set(combo.cards.map((c) => c.power));
    state.hands[seat] = state.hands[seat].filter((c) => !playedPowers.has(c.power));
    state.cardsPlayedCount[seat] += combo.length;
    state.playedCardsHistory.push(...combo.cards);

    state.previousCombo = state.currentCombo;
    state.currentCombo = combo;
    state.lastActorSeat = seat;
    state.mustIncludeThreeSpades = false;
    state.declinedNoRoundChop.clear();

    state.passedInTrick[seat] = false;

    const remainingCount = state.hands[seat].length;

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

    refreshAllUI();
    const mySeat = getMySeatIndex();
    const visualPos = TLMN.UI.seatToVisualPos(seat, mySeat);
    TLMN.Effects.animatePlayToCenter(visualPos, seat === mySeat ? sourceRects : null);

    triggerPlayFeedback(visualPos, actor, combo, remainingCount);

    if (remainingCount === 0) {
      state.finishOrder.push(seat);
      const shouldEndImmediately =
        settings.ruleSet === 'nhat_an_tat' || state.finishOrder.length >= 3;

      if (shouldEndImmediately) {
        finishRound();
        return;
      }
    }

    advanceToNextTurn(seat);
    startTurnTimer();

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

  function triggerPlayFeedback(visualPos, actor, combo, remainingCount) {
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

  function executePassTurn(seat) {
    clearBotTimer();
    clearTurnTimer();
    const actor = state.seats[seat];

    const possibleMoves = TLMN.Rules.generateValidMoves(state.hands[seat], state.currentCombo, {
      hasPassedInTrick: state.passedInTrick[seat],
      mustIncludeThreeSpades: false,
      noPigLast: Boolean(settings.noPigLast)
    });
    const hadNoValidCard = possibleMoves.length === 0;

    if (state.passedInTrick[seat]) {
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
    if (state.phase !== 'PLAYING') {
      return;
    }
    startTurnTimer();

    syncHostToGuests({
      type: 'PASS',
      actorSeat: seat,
      passKey,
      passText
    });

    refreshAllUI();
    scheduleBotIfNeeded();
  }

  function advanceToNextTurn(fromSeat) {
    if (!state.currentCombo) {
      startFreshTrickFromOwner((fromSeat + 1) % 4);
      return;
    }

    const ownerSeat = state.lastActorSeat;

    for (let step = 1; step <= 4; step++) {
      const candidateSeat = (fromSeat + step) % 4;

      if (candidateSeat === ownerSeat) {
        startFreshTrickFromOwner(ownerSeat);
        return;
      }

      if (state.hands[candidateSeat].length === 0) {
        continue;
      }

      if (!state.passedInTrick[candidateSeat]) {
        state.currentTurnSeat = candidateSeat;
        return;
      }

      if (
        !state.declinedNoRoundChop.has(candidateSeat) &&
        TLMN.Rules.canChopOutOfTurnOrder(state.hands[candidateSeat], state.currentCombo)
      ) {
        state.currentTurnSeat = candidateSeat;
        return;
      }
    }

    startFreshTrickFromOwner(ownerSeat);
  }

  function seatCanOpenFreshTrick(seatIdx) {
    if (!state.hands[seatIdx] || state.hands[seatIdx].length === 0) return false;
    if (!settings.noPigLast) return true;
    const moves = TLMN.Rules.generateValidMoves(state.hands[seatIdx], null, {
      hasPassedInTrick: false,
      mustIncludeThreeSpades: false,
      noPigLast: true,
      handSize: state.hands[seatIdx].length
    });
    return moves.length > 0;
  }

  function startFreshTrickFromOwner(ownerSeat) {
    state.currentCombo = null;
    state.previousCombo = null;
    state.passedInTrick = [false, false, false, false];
    state.declinedNoRoundChop.clear();

    for (let offset = 0; offset < 4; offset++) {
      const candidate = (ownerSeat + offset) % 4;
      if (state.hands[candidate].length === 0) continue;

      if (seatCanOpenFreshTrick(candidate)) {
        if (offset > 0 && state.hands[ownerSeat].length > 0) {
          const trappedPos = TLMN.UI.seatToVisualPos(ownerSeat, getMySeatIndex());
          TLMN.Effects.showSpeechBubble(trappedPos, 'Kẹt Heo cuối!', 'warn');
        }
        state.currentTurnSeat = candidate;
        state.lastActorSeat = candidate;
        return;
      }
    }

    // Trường hợp cực hiếm: Tất cả người chơi còn lại trên bàn đều chỉ còn đúng 1 lá Heo cuối bị khóa -> kết thúc ván
    const remainingSeats = [0, 1, 2, 3].filter((s) => state.hands[s].length > 0 && !state.finishOrder.includes(s));
    if (remainingSeats.length > 0) {
      remainingSeats.sort((a, b) => state.hands[b][0].power - state.hands[a][0].power);
      state.finishOrder.push(remainingSeats[0]);
      finishRound();
    }
  }

  // ================= KẾT THÚC VÁN & TÍNH THỐI HEO / CÓNG =================

  function finishRound() {
    clearBotTimer();
    clearTurnTimer();
    state.phase = 'FINISHED';
    state.resultModalDismissed = false;
    state.isFirstRoundOfSession = false;
    clearSelectionState(true);

    const firstWinnerSeat = state.finishOrder[0];
    state.lastWinnerSeat = firstWinnerSeat;

    if (settings.ruleSet === 'xep_hang') {
      for (let s = 0; s < 4; s++) {
        if (!state.finishOrder.includes(s)) {
          state.finishOrder.push(s);
        }
      }
    }

    const deltas = [0, 0, 0, 0];
    const seatRevealMeta = [
      { stampText: '', stampIsPenalty: false, shortTag: '' },
      { stampText: '', stampIsPenalty: false, shortTag: '' },
      { stampText: '', stampIsPenalty: false, shortTag: '' },
      { stampText: '', stampIsPenalty: false, shortTag: '' }
    ];
    let anyBurnedPig = false;
    let anyCong = false;

    if (settings.ruleSet === 'nhat_an_tat') {
      let winnerGain = 0;
      for (let s = 0; s < 4; s++) {
        if (s === firstWinnerSeat) {
          seatRevealMeta[s] = {
            stampText: 'TỚI NHẤT!',
            stampIsPenalty: false,
            shortTag: ''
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

          seatRevealMeta[s] = {
            stampText: pen.isCong ? 'CÓNG!' : '',
            stampIsPenalty: Boolean(pen.isCong),
            shortTag: pen.isCong ? 'Cóng' : pen.isBurned ? 'Thối heo' : ''
          };
        }
      }
      deltas[firstWinnerSeat] += winnerGain;
    } else {
      const rankScores = [15, 5, -5, -15];
      const rankStamps = ['TỚI NHẤT!', 'VỀ NHÌ', 'VỀ BA', 'VỀ BÉT'];
      state.finishOrder.forEach((seatIdx, orderIdx) => {
        deltas[seatIdx] += rankScores[orderIdx];
        seatRevealMeta[seatIdx] = {
          stampText: rankStamps[orderIdx],
          stampIsPenalty: false,
          shortTag: ''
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
          seatRevealMeta[lastSeat].shortTag = 'Thối heo';
        }
      }
    }

    const mySeat = getMySeatIndex();
    const didLocalWin = firstWinnerSeat === mySeat;
    applyScoreDeltas(deltas, firstWinnerSeat === 0, false);

    const winnerName = state.seats[firstWinnerSeat].name;
    TLMN.Audio.play(didLocalWin ? 'win' : 'lose');
    TLMN.Audio.play('flip');
    TLMN.Effects.showCenterBanner(
      didLocalWin ? 'TỚI NHẤT!' : `${winnerName.toUpperCase()} TỚI!`,
      anyCong ? 'Cóng 13 lá!' : anyBurnedPig ? 'Thối heo!' : '',
      'win'
    );

    state.roundEndReveal = {
      winnerSeat: firstWinnerSeat,
      isInstantWin: false,
      headline: didLocalWin ? 'Bạn Thắng!' : `${winnerName} Thắng!`,
      seats: state.seats.map((_, s) => ({
        remainingCards: TLMN.Rules.sortCardsByRank(state.hands[s]),
        deltaScore: deltas[s],
        stampText: seatRevealMeta[s].stampText,
        stampIsPenalty: seatRevealMeta[s].stampIsPenalty,
        shortTag: seatRevealMeta[s].shortTag
      }))
    };

    startOnTableNextRoundCountdown(5);
    refreshAllUI();
    syncHostToGuests({ type: 'END_ROUND', winnerSeat: firstWinnerSeat });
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
    if (tlmnView && tlmnView.hidden) return;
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
      noPigLast: Boolean(settings.noPigLast),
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

  // ================= GỢI Ý ĐỘNG THEO LÁ BÀI & SẮP XẾP =================

  function clearSelectionState(resetDismissedMemory) {
    state.selectedPowers.clear();
    state.isAutoSuggested = false;
    state.suggestAnchorPower = null;
    state.suggestCycleIdx = 0;
    if (resetDismissedMemory) {
      state.lastDismissedShapeKey = '';
    }
  }

  function getCurrentSelectedShapeKey(hand) {
    if (!state.selectedPowers || state.selectedPowers.size === 0 || !Array.isArray(hand)) return '';
    const cards = hand.filter((c) => state.selectedPowers.has(c.power));
    if (cards.length === 0) return '';
    const combo = TLMN.Rules.analyzeCombo(cards);
    return combo.valid ? `${combo.type}:${combo.length}:${combo.rankIndex}` : '';
  }

  function buildSmartChoicesForAnchor(hand, anchorCard, previousShapeKey) {
    return TLMN.Bot.getSmartChoicesForCard(hand, anchorCard, getLocalCurrentCombo(), {
      hasPassedInTrick: getLocalHasPassed(),
      mustIncludeThreeSpades: getLocalMustInclude3Spades(),
      noPigLast: getLocalNoPigLast(),
      handSize: hand.length,
      opponentCardCounts: getLocalOpponentCardCounts(),
      playedCardsHistory: getLocalPlayedCardsHistory(),
      previousShapeKey: previousShapeKey || ''
    });
  }

  function applySmartSuggestionForAnchor(hand, anchorCard, previousShapeKey) {
    const choices = buildSmartChoicesForAnchor(hand, anchorCard, previousShapeKey);
    if (choices.length === 0) {
      clearSelectionState(false);
      return;
    }
    state.selectedPowers = new Set(choices[0].cards.map((c) => c.power));
    state.isAutoSuggested = true;
    state.suggestAnchorPower = anchorCard.power;
    state.suggestCycleIdx = 0;
    state.lastDismissedShapeKey = previousShapeKey || '';
  }

  /**
   * Xử lý thông minh khi người chơi click vào 1 lá bài trên tay:
   * - Nếu đang có bộ gợi ý mà bấm vào con đang nhô để hủy -> Tự động hạ xuống hết toàn bộ!
   * - Nếu bấm sang con khác -> Tự động hạ toàn bộ bộ gợi ý cũ xuống hết và gợi ý ngay Đôi / Sảnh / Bộ mới của con vừa chọn!
   * - Nếu bấm tiếp vào chính con vừa chọn -> Xoay vòng qua các bộ khác (Sảnh -> Đôi -> Lẻ -> Hạ xuống hết).
   */
  function handleSmartCardClick(card) {
    const myHand = getLocalPlayerHand();
    if (!card || myHand.length === 0) return;

    TLMN.Audio.play('click');

    if (state.isAutoSuggested) {
      // 1. Bấm lại chính lá neo (anchor) vừa chọn -> xoay vòng qua các kiểu bộ khác của lá này rồi hạ hết
      if (state.suggestAnchorPower === card.power) {
        const choices = buildSmartChoicesForAnchor(myHand, card, state.lastDismissedShapeKey);
        const nextIdx = state.suggestCycleIdx + 1;
        if (nextIdx < choices.length) {
          state.suggestCycleIdx = nextIdx;
          state.selectedPowers = new Set(choices[nextIdx].cards.map((c) => c.power));
        } else {
          const dismissedShape = getCurrentSelectedShapeKey(myHand);
          clearSelectionState(false);
          state.lastDismissedShapeKey = dismissedShape;
        }
        refreshAllUI();
        return;
      }

      // 2. Không muốn đánh bộ hệ thống tự gợi ý, bấm vào lá trong bộ gợi ý -> Hạ toàn bộ bộ gợi ý xuống hết!
      if (state.selectedPowers.has(card.power)) {
        const dismissedShape = getCurrentSelectedShapeKey(myHand);
        clearSelectionState(false);
        state.lastDismissedShapeKey = dismissedShape;
        refreshAllUI();
        return;
      }

      // 3. Bấm chọn sang CON KHÁC -> Hạ sạch bộ gợi ý cũ xuống hết và tự động gợi ý theo Đôi / Sảnh khác của con vừa chọn!
      const rejectedShape = getCurrentSelectedShapeKey(myHand);
      clearSelectionState(false);
      applySmartSuggestionForAnchor(myHand, card, rejectedShape);
      refreshAllUI();
      return;
    }

    // 4. Chưa có lá nào nhô -> Tự động gợi ý Đôi / Sảnh / Bộ tối ưu nhất chứa lá vừa chọn
    if (state.selectedPowers.size === 0) {
      applySmartSuggestionForAnchor(myHand, card, state.lastDismissedShapeKey);
      refreshAllUI();
      return;
    }

    // 5. Trường hợp đang tự quét chọn nhiều lá bằng tay (drag-sweep):
    if (state.selectedPowers.has(card.power)) {
      state.selectedPowers.delete(card.power);
      if (state.selectedPowers.size === 0) {
        clearSelectionState(false);
      }
      refreshAllUI();
      return;
    }

    const candidateCards = myHand.filter((c) => state.selectedPowers.has(c.power) || c.power === card.power);
    const candCombo = TLMN.Rules.analyzeCombo(candidateCards);
    const candCheck = candCombo.valid
      ? TLMN.Rules.canBeatCombo(candCombo, getLocalCurrentCombo(), {
          hasPassedInTrick: getLocalHasPassed(),
          mustIncludeThreeSpades: getLocalMustInclude3Spades(),
          noPigLast: getLocalNoPigLast(),
          handSize: myHand.length
        })
      : { ok: false };

    if (candCombo.valid && candCheck.ok) {
      state.selectedPowers.add(card.power);
    } else {
      const rejectedShape = getCurrentSelectedShapeKey(myHand);
      clearSelectionState(false);
      applySmartSuggestionForAnchor(myHand, card, rejectedShape);
    }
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

    TLMN.Multiplayer.syncStateFromHost((guestSeat) => {
      const isWaiting = Boolean(state.waitingFriendsBySeat[guestSeat]);
      return {
        yourSeat: guestSeat,
        isWaitingNextRound: isWaiting,
        yourHandPowers: isWaiting ? [] : state.hands[guestSeat].map((c) => c.power),
        phase: state.phase,
        roundNumber: state.roundNumber,
        currentTurnSeat: state.currentTurnSeat,
        mustIncludeThreeSpades: state.mustIncludeThreeSpades,
        currentComboPowers: state.currentCombo ? state.currentCombo.cards.map((c) => c.power) : null,
        previousComboPowers: state.previousCombo ? state.previousCombo.cards.map((c) => c.power) : null,
        playedCardPowers: state.playedCardsHistory.map((c) => c.power),
        lastActorSeat: state.lastActorSeat,
        difficulty: settings.difficulty,
        ruleSet: settings.ruleSet,
        noPigLast: Boolean(settings.noPigLast),
        turnTimeoutSec: Number(settings.turnTimeoutSec) || 20,
        turnRemainingMs:
          state.phase === 'PLAYING' && state.turnDeadlineAt > Date.now()
            ? state.turnDeadlineAt - Date.now()
            : 0,
        roundEndReveal:
          state.phase === 'FINISHED' && state.roundEndReveal
            ? {
                winnerSeat: state.roundEndReveal.winnerSeat,
                isInstantWin: Boolean(state.roundEndReveal.isInstantWin),
                headline: state.roundEndReveal.headline,
                autoNextSec: state.autoNextRemainingSec || 5,
                seats: state.roundEndReveal.seats.map((r) => ({
                  remainingCardPowers: (r.remainingCards || []).map((c) => c.power),
                  deltaScore: r.deltaScore,
                  stampText: r.stampText,
                  stampIsPenalty: Boolean(r.stampIsPenalty),
                  shortTag: r.shortTag
                }))
              }
            : null,
        seats: state.seats.map((s, idx) => ({
          seat: idx,
          name: s.name,
          avatar: s.avatar,
          isBot: s.isBot,
          waitingHumanName: state.waitingFriendsBySeat[idx] ? state.waitingFriendsBySeat[idx].name : '',
          funScore: s.funScore,
          voiceProfile: s.voiceProfile,
          cardCount: state.hands[idx].length,
          hasPassed: state.passedInTrick[idx],
          finishRank: state.finishOrder.indexOf(idx) + 1
        })),
        event: eventPayload || null
      };
    });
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

    let hydratedReveal = null;
    if (snap.phase === 'FINISHED' && snap.roundEndReveal) {
      const rev = snap.roundEndReveal;
      const winnerObj = snap.seats && snap.seats[rev.winnerSeat];
      const winnerName = winnerObj ? winnerObj.name : '';
      const guestHeadline = rev.isInstantWin
        ? rev.headline
        : rev.winnerSeat === snap.yourSeat
        ? 'Bạn Thắng!'
        : `${winnerName} Thắng!`;
      hydratedReveal = {
        winnerSeat: rev.winnerSeat,
        isInstantWin: Boolean(rev.isInstantWin),
        headline: guestHeadline,
        autoNextSec: Number(rev.autoNextSec) || 5,
        seats: (rev.seats || []).map((r) => ({
          remainingCards: TLMN.Rules.sortCardsByRank(
            (r.remainingCardPowers || []).map((p) => TLMN.Rules.cardFromPower(p))
          ),
          deltaScore: r.deltaScore,
          stampText: r.stampText,
          stampIsPenalty: Boolean(r.stampIsPenalty),
          shortTag: r.shortTag
        }))
      };
    }

    guestViewSnapshot = {
      yourSeat: snap.yourSeat,
      isWaitingNextRound: Boolean(snap.isWaitingNextRound),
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
      playedCardsHistory: (snap.playedCardPowers || []).map((p) => TLMN.Rules.cardFromPower(p)),
      lastActorSeat: snap.lastActorSeat,
      difficulty: snap.difficulty,
      ruleSet: snap.ruleSet,
      noPigLast: Boolean(snap.noPigLast),
      turnTimeoutSec: Number(snap.turnTimeoutSec) || 20,
      turnDeadlineAt:
        snap.phase === 'PLAYING' && Number(snap.turnRemainingMs) > 0
          ? Date.now() + Number(snap.turnRemainingMs)
          : 0,
      roundEndReveal: hydratedReveal,
      seats: snap.seats
    };

    syncGuestTurnTicker();
    if (snap.phase !== 'FINISHED') {
      clearAutoNextCountdown();
    }

    const handPowerSet = new Set(snap.yourHandPowers || []);
    for (const p of Array.from(state.selectedPowers)) {
      if (!handPowerSet.has(p)) state.selectedPowers.delete(p);
    }
    if (snap.phase === 'FINISHED') {
      state.selectedPowers.clear();
    }

    refreshAllUI();

    const ev = snap.event;
    if (!ev) {
      if (snap.phase === 'FINISHED' && hydratedReveal && !state.autoNextIntervalId) {
        startOnTableNextRoundCountdown(hydratedReveal.autoNextSec);
      }
      return;
    }

    if (ev.type === 'DEAL') {
      clearAutoNextCountdown();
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
    } else if (ev.type === 'END_ROUND') {
      const didWin = ev.winnerSeat === snap.yourSeat;
      TLMN.Audio.play(didWin ? 'win' : 'lose');
      TLMN.Audio.play('flip');
      TLMN.Effects.showCenterBanner(
        didWin ? 'TỚI NHẤT!' : `${snap.seats[ev.winnerSeat].name.toUpperCase()} TỚI!`,
        '',
        'win'
      );
      startOnTableNextRoundCountdown((hydratedReveal && hydratedReveal.autoNextSec) || 5);
    } else if (ev.type === 'INSTANT_WIN') {
      const actor = snap.seats[ev.winnerSeat];
      TLMN.Audio.play(ev.winnerSeat === snap.yourSeat ? 'win' : 'lose');
      TLMN.Audio.play('flip');
      TLMN.Voice.speakSequence({ key: 'instant_win', text: 'Tới trắng!' }, actor.voiceProfile);
      TLMN.Effects.showCenterBanner('TỚI TRẮNG!', `${actor.name}: ${ev.winInfo.title}`, 'instant-win');
      startOnTableNextRoundCountdown((hydratedReveal && hydratedReveal.autoNextSec) || 5);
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

  function getLocalNoPigLast() {
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest' && guestViewSnapshot) return Boolean(guestViewSnapshot.noPigLast);
    return Boolean(settings && settings.noPigLast);
  }

  function getLocalOpponentCardCounts() {
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest' && guestViewSnapshot && Array.isArray(guestViewSnapshot.seats)) {
      const ms = guestViewSnapshot.yourSeat;
      return [1, 2, 3].map((off) => {
        const s = guestViewSnapshot.seats[(ms + off) % 4];
        return s ? s.cardCount : 0;
      });
    }
    return [1, 2, 3].map((off) => (state.hands[off] ? state.hands[off].length : 0));
  }

  function getLocalPlayedCardsHistory() {
    const mp = TLMN.Multiplayer.getState();
    if (mp.mode === 'guest' && guestViewSnapshot && Array.isArray(guestViewSnapshot.playedCardsHistory)) {
      return guestViewSnapshot.playedCardsHistory;
    }
    return state.playedCardsHistory || [];
  }

  /**
   * Dựng danh sách người đang ở trong phòng để hiển thị trực tiếp trên bàn chơi (Mục #9)
   */
  function buildLiveRoomBarData(mp, seatsForView, mySeat) {
    if (mp.mode === 'solo') return { mode: 'solo' };

    const members = [];
    let botCount = 0;

    for (let idx = 0; idx < 4; idx++) {
      const s = seatsForView[idx];
      if (!s) continue;

      if (idx === 0) {
        members.push({
          name: s.name,
          isHost: true,
          isMe: mySeat === 0,
          isWaiting: false,
          isBot: false
        });
      } else if (s.waitingHumanName) {
        members.push({
          name: s.waitingHumanName,
          isHost: false,
          isMe: mySeat === idx,
          isWaiting: true,
          isBot: false
        });
        botCount++;
      } else if (!s.isBot) {
        members.push({
          name: s.name,
          isHost: false,
          isMe: mySeat === idx,
          isWaiting: false,
          isBot: false
        });
      } else {
        botCount++;
      }
    }

    if (botCount > 0) {
      members.push({
        name: `${botCount} Bot`,
        isHost: false,
        isMe: false,
        isWaiting: false,
        isBot: true
      });
    }

    return {
      mode: mp.mode,
      connectionState: mp.connectionState,
      roomCode: mp.roomCode,
      members
    };
  }

  function refreshAllUI(overrideFeedbackText, overrideTone) {
    const mp = TLMN.Multiplayer.getState();
    const isGuest = mp.mode === 'guest' && guestViewSnapshot;

    const mySeat = isGuest ? guestViewSnapshot.yourSeat : 0;
    const isWaitingGuest = Boolean(isGuest && guestViewSnapshot.isWaitingNextRound);
    const phase = isGuest ? guestViewSnapshot.phase : state.phase;
    const currentTurnSeat = isGuest ? guestViewSnapshot.currentTurnSeat : state.currentTurnSeat;
    const roundNumber = isGuest ? guestViewSnapshot.roundNumber : state.roundNumber;
    const curCombo = isGuest ? guestViewSnapshot.currentCombo : state.currentCombo;
    const prevCombo = isGuest ? guestViewSnapshot.previousCombo : state.previousCombo;
    const lastActorSeat = isGuest ? guestViewSnapshot.lastActorSeat : state.lastActorSeat;
    const diffCode = isGuest ? guestViewSnapshot.difficulty : settings.difficulty;
    const ruleCode = isGuest ? guestViewSnapshot.ruleSet : settings.ruleSet;

    const activeReveal = isGuest ? guestViewSnapshot.roundEndReveal : state.roundEndReveal;
    const diffNames = { easy: 'Dễ', medium: 'Trung bình', hard: 'Khó' };
    const seatsForView = isGuest
      ? guestViewSnapshot.seats.map((s, idx) => {
          const revSeat =
            phase === 'FINISHED' && activeReveal && activeReveal.seats ? activeReveal.seats[idx] : null;
          return Object.assign({}, s, {
            waitingNextRound: idx === mySeat && isWaitingGuest,
            revealedCards: revSeat ? revSeat.remainingCards : null,
            roundDelta: revSeat ? revSeat.deltaScore : null,
            roundStamp: revSeat ? revSeat.stampText : '',
            roundStampIsPenalty: Boolean(revSeat && revSeat.stampIsPenalty),
            roundTag: revSeat ? revSeat.shortTag : ''
          });
        })
      : state.seats.map((s, idx) => {
          const revSeat =
            phase === 'FINISHED' && activeReveal && activeReveal.seats ? activeReveal.seats[idx] : null;
          return {
            seat: idx,
            name: s.name,
            avatar: s.avatar,
            isBot: s.isBot,
            waitingHumanName: state.waitingFriendsBySeat[idx] ? state.waitingFriendsBySeat[idx].name : '',
            funScore: s.funScore,
            voiceProfile: s.voiceProfile,
            cardCount: state.hands[idx].length,
            hasPassed: state.passedInTrick[idx],
            finishRank: state.finishOrder.indexOf(idx) + 1,
            revealedCards: revSeat ? revSeat.remainingCards : null,
            roundDelta: revSeat ? revSeat.deltaScore : null,
            roundStamp: revSeat ? revSeat.stampText : '',
            roundStampIsPenalty: Boolean(revSeat && revSeat.stampIsPenalty),
            roundTag: revSeat ? revSeat.shortTag : ''
          };
        });

    const noPigLast = getLocalNoPigLast();
    TLMN.UI.renderSeats({
      seats: seatsForView,
      currentTurnSeat,
      mySeat,
      phase,
      roundNumber,
      noPigLast,
      turnTimeoutSec: isGuest ? guestViewSnapshot.turnTimeoutSec : settings.turnTimeoutSec,
      turnRemainingSec: getCurrentTurnRemainingSec(),
      difficultyLabel: diffNames[diffCode] || 'Trung bình',
      ruleSetLabel: ruleCode === 'xep_hang' ? 'Luật Xếp Hạng' : 'Luật Nhất Ăn Tất',
      roomMode: mp.mode,
      roomCode: mp.roomCode
    });

    TLMN.UI.renderLiveRoomBar(buildLiveRoomBarData(mp, seatsForView, mySeat));

    const myHand = getLocalPlayerHand();
    const isMyTurn = !isWaitingGuest && phase === 'PLAYING' && currentTurnSeat === mySeat;
    const hasPassed = getLocalHasPassed();
    const must3S = getLocalMustInclude3Spades();

    // Tự động nhô Sảnh / Đôi / Con bài tối ưu ngay khi tới lượt người chơi!
    if (!isMyTurn) {
      state.lastAutoSuggestTurnKey = '';
      state.lastTurnHadValidMove = true;
    } else {
      const oppCounts = getLocalOpponentCardCounts();
      const comboSig = curCombo ? curCombo.cards.map((c) => c.power).join(',') : 'LEAD';
      const turnKey = `${roundNumber}:${mySeat}:${comboSig}:${myHand.length}:${hasPassed ? 1 : 0}:${must3S ? 1 : 0}:${noPigLast ? 1 : 0}:${oppCounts.join(',')}`;
      if (state.lastAutoSuggestTurnKey !== turnKey) {
        state.lastAutoSuggestTurnKey = turnKey;

        const suggestions = TLMN.Bot.suggestMovesForPlayer(myHand, curCombo, {
          hasPassedInTrick: hasPassed,
          mustIncludeThreeSpades: must3S,
          noPigLast,
          handSize: myHand.length,
          opponentCardCounts: oppCounts,
          playedCardsHistory: getLocalPlayedCardsHistory()
        });
        state.lastTurnHadValidMove = suggestions.length > 0;

        // Nếu người chơi đã tự chọn sẵn một bộ bài HỢP LỆ từ trước thì giữ nguyên, ngược lại tự chọn ngay bộ gợi ý tốt nhất
        const preSelectedCards = myHand.filter((c) => state.selectedPowers.has(c.power));
        let keepPreSelected = false;
        if (preSelectedCards.length > 0) {
          const preAnalyzed = TLMN.Rules.analyzeCombo(preSelectedCards);
          if (preAnalyzed.valid) {
            const preCheck = TLMN.Rules.canBeatCombo(preAnalyzed, curCombo, {
              hasPassedInTrick: hasPassed,
              mustIncludeThreeSpades: must3S,
              noPigLast,
              handSize: myHand.length
            });
            keepPreSelected = preCheck.ok;
          }
        }

        if (!keepPreSelected) {
          clearSelectionState(true);
          if (suggestions.length > 0) {
            state.selectedPowers = new Set(suggestions[0].cards.map((c) => c.power));
            state.isAutoSuggested = true;
            state.suggestAnchorPower = null;
            state.suggestCycleIdx = 0;
          }
        }
      }
    }

    TLMN.UI.renderPlayerHand(myHand, state.selectedPowers, {
      onToggleCard: (card) => {
        handleSmartCardClick(card);
      },
      onSetCardSelected: (power, shouldSelect, isFirstOfSweep) => {
        if (isFirstOfSweep && state.isAutoSuggested && shouldSelect) {
          // Khi người chơi bắt đầu lướt chọn dải bài mới -> hạ bộ gợi ý cũ xuống trước!
          clearSelectionState(true);
        } else {
          state.isAutoSuggested = false;
          state.suggestAnchorPower = null;
        }
        const changed = shouldSelect
          ? !state.selectedPowers.has(power)
          : state.selectedPowers.has(power);
        if (!changed) return;
        if (shouldSelect) state.selectedPowers.add(power);
        else state.selectedPowers.delete(power);
        TLMN.Audio.play('click');
        refreshAllUI();
      }
    });

    const lastActorName =
      lastActorSeat >= 0 && seatsForView[lastActorSeat] ? seatsForView[lastActorSeat].name : '';
    TLMN.UI.renderCenterTable(
      curCombo,
      prevCombo,
      lastActorName,
      phase === 'FINISHED' && activeReveal
        ? {
            active: true,
            headline: activeReveal.headline,
            remainingSec: state.autoNextRemainingSec || 5
          }
        : null
    );

    const selectedCards = myHand.filter((c) => state.selectedPowers.has(c.power));

    let canPlay = false;
    let feedbackText = '';
    let feedbackTone = 'neutral';

    if (isWaitingGuest) {
      feedbackText = 'Đang chờ ván sau...';
    } else if (phase === 'WAITING_START' || phase === 'IDLE' || phase === 'DEALING' || phase === 'FINISHED') {
      feedbackText = '';
    } else if (selectedCards.length === 0) {
      if (isMyTurn) {
        if (!state.lastTurnHadValidMove) {
          feedbackText =
            noPigLast && myHand.length > 0 && myHand.every((c) => c.rankIndex === RANK_2_INDEX)
              ? 'Heo không được đánh cuối — Bấm Bỏ lượt'
              : curCombo
              ? 'Không có bài đỡ'
              : '';
          feedbackTone = 'invalid';
        } else if (must3S) {
          feedbackText = 'Đánh bài có 3♠';
        }
      }
    } else {
      const analyzed = TLMN.Rules.analyzeCombo(selectedCards);
      if (!analyzed.valid) {
        feedbackText = analyzed.reason;
        feedbackTone = 'invalid';
      } else if (isMyTurn) {
        const beatCheck = TLMN.Rules.canBeatCombo(analyzed, curCombo, {
          hasPassedInTrick: hasPassed,
          mustIncludeThreeSpades: must3S,
          noPigLast,
          handSize: myHand.length
        });
        if (beatCheck.ok) {
          canPlay = true;
          feedbackTone = 'valid';
          feedbackText = beatCheck.isChop ? `Chặt: ${analyzed.spokenText.replace('!', '')}` : '';
        } else {
          feedbackTone = 'invalid';
          feedbackText = beatCheck.reason;
        }
      }
    }

    if (overrideFeedbackText) {
      feedbackText = overrideFeedbackText;
      feedbackTone = overrideTone || 'neutral';
    }

    // Cập nhật nút BẮT ĐẦU ở chính giữa bàn (chỉ hiện trước ván đầu tiên, các ván sau lật bài 5s rồi tự chia tiếp)
    if (phase === 'WAITING_START' || phase === 'IDLE') {
      const humanCount = seatsForView.filter((s) => !s.isBot).length;
      if (mp.mode === 'guest') {
        TLMN.UI.updateStartOverlay({
          visible: true,
          hideButton: true,
          canStart: false,
          hintText: '⏳ Chờ chủ bàn bắt đầu...'
        });
      } else if (mp.mode === 'host') {
        TLMN.UI.updateStartOverlay({
          visible: true,
          hideButton: false,
          canStart: true,
          buttonLabel: '▶ BẮT ĐẦU',
          hintText: humanCount > 1 ? `${humanCount} người trong bàn` : ''
        });
      } else {
        TLMN.UI.updateStartOverlay({
          visible: true,
          hideButton: false,
          canStart: true,
          buttonLabel: '▶ BẮT ĐẦU',
          hintText: ''
        });
      }
    } else {
      TLMN.UI.updateStartOverlay({ visible: false });
    }

    TLMN.UI.updateActionControls({
      feedbackText,
      feedbackTone,
      canPlay,
      canPass: isMyTurn && (Boolean(curCombo) || !state.lastTurnHadValidMove),
      canSort: myHand.length > 1,
      canRestart:
        !isWaitingGuest &&
        phase !== 'WAITING_START' &&
        phase !== 'DEALING' &&
        (mp.mode !== 'guest' || phase === 'FINISHED')
    });
  }

  // ================= HỘP THOẠI CÀI ĐẶT & PHÒNG BẠN BÈ =================

  function switchSettingsGamePane(gameKey) {
    const isCaro = gameKey === 'caro';
    const paneTlmn = document.getElementById('settings-pane-tlmn');
    const paneCaro = document.getElementById('settings-pane-caro');
    const tabTlmn = document.getElementById('set-tab-tlmn');
    const tabCaro = document.getElementById('set-tab-caro');

    if (paneTlmn) paneTlmn.hidden = isCaro;
    if (paneCaro) paneCaro.hidden = !isCaro;
    if (tabTlmn) {
      tabTlmn.classList.toggle('is-active', !isCaro);
      tabTlmn.setAttribute('aria-selected', isCaro ? 'false' : 'true');
    }
    if (tabCaro) {
      tabCaro.classList.toggle('is-active', isCaro);
      tabCaro.setAttribute('aria-selected', isCaro ? 'true' : 'false');
    }
  }

  function populateSettingsForm() {
    document.getElementById('set-player-name').value = settings.playerName;
    document.getElementById('set-voice').checked = Boolean(settings.voiceEnabled);
    document.getElementById('set-sfx').checked = Boolean(settings.sfxEnabled);
    document.getElementById('set-bgm').checked = Boolean(settings.bgmEnabled);
    document.getElementById('set-auto-next').checked = Boolean(settings.autoNextRound);
    document.getElementById('set-volume').value = String(Math.round(settings.masterVolume * 100));
    document.getElementById('set-volume-label').textContent = `${Math.round(settings.masterVolume * 100)}%`;
    document.getElementById('set-voice-gender').value = settings.playerVoiceGender;
    document.getElementById('set-bot-speed').value = settings.botSpeed;
    document.getElementById('set-turn-timeout').value = String(settings.turnTimeoutSec || 20);
    document.getElementById('set-difficulty').value = settings.difficulty;
    document.getElementById('set-ruleset').value = settings.ruleSet;
    document.getElementById('set-no-pig-last').checked = Boolean(settings.noPigLast);
    const tableTimeoutEl = document.getElementById('table-turn-timeout');
    if (tableTimeoutEl && TLMN.Multiplayer.getState().mode !== 'guest') {
      tableTimeoutEl.value = String(settings.turnTimeoutSec || 20);
    }
    const tableNoPigEl = document.getElementById('table-no-pig-last');
    if (tableNoPigEl && TLMN.Multiplayer.getState().mode !== 'guest') {
      tableNoPigEl.checked = Boolean(settings.noPigLast);
    }

    // Phần riêng Cờ Caro
    document.getElementById('set-caro-size').value = String(settings.caroBoardSize || 10);
    document.getElementById('set-caro-difficulty').value = settings.caroBotDifficulty || 'medium';
    document.getElementById('set-caro-first').value = settings.caroFirstTurn || 'X';
    document.getElementById('set-caro-highlight-last').checked = settings.caroHighlightLast !== false;
  }

  function applySettingsFromForm() {
    const rawTypedName = document.getElementById('set-player-name').value.trim().slice(0, 18);
    if (rawTypedName && rawTypedName !== settings.playerName) {
      settings.isCustomName = true;
    }
    settings.playerName = rawTypedName || settings.playerName || generateAutoPlayerName();
    settings.voiceEnabled = document.getElementById('set-voice').checked;
    settings.sfxEnabled = document.getElementById('set-sfx').checked;
    settings.bgmEnabled = document.getElementById('set-bgm').checked;
    settings.autoNextRound = document.getElementById('set-auto-next').checked;
    const volPct = Number(document.getElementById('set-volume').value) || 0;
    settings.masterVolume = Math.max(0, Math.min(1, volPct / 100));
    document.getElementById('set-volume-label').textContent = `${volPct}%`;
    settings.playerVoiceGender = document.getElementById('set-voice-gender').value;

    // Riêng Tiến Lên
    const prevTimeoutSec = settings.turnTimeoutSec;
    const prevNoPigLast = Boolean(settings.noPigLast);
    const parsedTimeout = Number(document.getElementById('set-turn-timeout').value);
    settings.turnTimeoutSec = [15, 20, 30].includes(parsedTimeout) ? parsedTimeout : 20;
    settings.botSpeed = document.getElementById('set-bot-speed').value;
    settings.difficulty = document.getElementById('set-difficulty').value;
    settings.ruleSet = document.getElementById('set-ruleset').value;
    settings.noPigLast = Boolean(document.getElementById('set-no-pig-last').checked);

    const tableTimeoutEl = document.getElementById('table-turn-timeout');
    if (tableTimeoutEl && TLMN.Multiplayer.getState().mode !== 'guest') {
      tableTimeoutEl.value = String(settings.turnTimeoutSec);
    }
    const tableNoPigEl = document.getElementById('table-no-pig-last');
    if (tableNoPigEl && TLMN.Multiplayer.getState().mode !== 'guest') {
      tableNoPigEl.checked = settings.noPigLast;
    }
    if (settings.noPigLast !== prevNoPigLast) {
      state.lastAutoSuggestTurnKey = '';
    }

    if (
      settings.turnTimeoutSec !== prevTimeoutSec &&
      state.phase === 'PLAYING' &&
      TLMN.Multiplayer.getState().mode !== 'guest'
    ) {
      startTurnTimer();
    }

    // Riêng Cờ Caro
    settings.caroBoardSize = Number(document.getElementById('set-caro-size').value) || 10;
    settings.caroBotDifficulty = document.getElementById('set-caro-difficulty').value;
    settings.caroFirstTurn = document.getElementById('set-caro-first').value;
    settings.caroHighlightLast = document.getElementById('set-caro-highlight-last').checked;

    TLMN.Storage.saveSettings(settings);

    TLMN.Audio.configure({
      sfxEnabled: settings.sfxEnabled,
      bgmEnabled: settings.bgmEnabled,
      masterVolume: settings.masterVolume
    });
    TLMN.Voice.configure({
      voiceEnabled: settings.voiceEnabled,
      masterVolume: settings.masterVolume,
      voiceGenderMode: settings.playerVoiceGender
    });

    if (TLMN.Caro && typeof TLMN.Caro.applySettings === 'function') {
      TLMN.Caro.applySettings(settings);
    }

    if (state.seats[0]) {
      state.seats[0].name = settings.playerName;
      state.seats[0].voiceProfile.gender = settings.playerVoiceGender;
      state.seats[0].voiceProfile.pitch = settings.playerVoiceGender === 'female' ? 1.22 : 0.98;
      state.seats[0].voiceProfile.label =
        settings.playerVoiceGender === 'female'
          ? 'Nữ'
          : settings.playerVoiceGender === 'mixed'
            ? 'Nam Nữ lộn xộn'
            : 'Nam';
      ensureUniqueTableNames();
      // Đồng bộ lại tên hiển thị nếu Chủ bàn bị thêm hậu tố hoặc đổi tên
      TLMN.Multiplayer.updateHostName(state.seats[0].name);
      if (TLMN.Multiplayer.getState().mode === 'host') {
        syncHostToGuests({ type: 'ROSTER_UPDATE' });
      }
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
      codeBox.textContent = mp.roomCode ? mp.roomCode : '---';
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  TLMN.Game = {
    startNewRound,
    pauseForPortalSwitch: () => {
      clearBotTimer();
      clearAutoNextCountdown();
      if (
        TLMN.Multiplayer.getState().mode === 'solo' &&
        state.phase === 'PLAYING' &&
        state.turnDeadlineAt > Date.now()
      ) {
        state.turnRemainingMsOnPause = Math.max(1000, state.turnDeadlineAt - Date.now());
        clearTurnTimer(true);
      }
    },
    resumeFromPortalSwitch: () => {
      if (TLMN.Multiplayer.getState().mode === 'solo') {
        if (state.phase === 'PLAYING' && !state.turnTimeoutId) {
          startTurnTimer(state.turnRemainingMsOnPause || undefined);
        } else if (state.phase === 'FINISHED' && !state.autoNextIntervalId) {
          startOnTableNextRoundCountdown(3);
        }
      }
      refreshAllUI();
      scheduleBotIfNeeded();
    },
    getState: () => state
  };
})(window);
