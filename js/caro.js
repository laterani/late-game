/**
 * Module Trò Chơi Cờ Caro (Tích hợp & mở rộng từ simieeeee/caro-multiplayer-game - MIT License)
 * Tính năng:
 * - 4 kích thước bàn cờ gốc: 3×3 (thắng 3), 5×5 (thắng 4), 10×10 (thắng 5), 15×15 (thắng 5)
 * - Thuật toán kiểm tra thắng 4 hướng tối ưu quanh nước vừa đánh & highlight chuỗi ô chiến thắng
 * - Phím tắt bàn phím: Phím 1–9 cho bàn 3×3, phím R để Chơi lại
 * - 3 chế độ chơi:
 *   1. Đấu với Máy (AI Bot 3 mức độ: Dễ, Trung bình, Khó)
 *   2. 2 Người cùng máy (Local X & O gốc)
 *   3. Chơi Online cùng bạn bè: Tự động dùng Socket.io (nếu chạy qua node server.js)
 *      hoặc P2P WebRTC PeerJS + BroadcastChannel (chạy trực tiếp từ index.html / GitHub Pages!)
 * - Kết nối chung hệ thống Âm thanh (TLMN.Audio), Giọng đọc tiếng Việt (TLMN.Voice) & Pháo giấy (TLMN.Effects)
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});

  const BOARD_CONFIGS = {
    3: { size: 3, winCondition: 3 },
    5: { size: 5, winCondition: 4 },
    10: { size: 10, winCondition: 5 },
    15: { size: 15, winCondition: 5 }
  };

  const PEER_CARO_PREFIX = 'tlmn-caroclassic-2012-';

  const state = {
    activeView: 'tlmn', // 'tlmn' | 'caro'
    playMode: 'bot',    // 'bot' | 'local' | 'online'
    boardSize: 10,
    winCondition: 5,
    board: [],
    currentPlayer: 'X',
    gameActive: true,
    lastMoveIndex: -1,
    winningCells: [],
    scores: { X: 0, O: 0 },
    botDifficulty: 'medium', // 'easy' | 'medium' | 'hard'
    firstTurnPolicy: 'X',    // 'X' | 'O' | 'alternate'
    nextAlternatingStarter: 'X',
    highlightLastMove: true,
    botTimer: null,

    // Trạng thái Online (Hỗ trợ cả Socket.io của caro-multiplayer-game và P2P serverless)
    online: {
      connected: false,
      transport: null, // 'socketio' | 'p2p'
      isHost: false,
      roomId: '',
      mySymbol: 'X',
      players: { X: 'Chờ người chơi...', O: 'Chờ người chơi...' },
      socket: null,
      peer: null,
      conn: null,
      bc: null,
      clientId: 'caro_' + Math.random().toString(36).slice(2, 9)
    }
  };

  let initialized = false;

  function init() {
    if (initialized) return;
    initialized = true;

    loadSavedCaroPreferences();
    tryAutoLoadSocketIo();
    bindPortalTabs();
    bindCaroControls();
    resetLocalOrBotBoard(true);
    checkUrlCaroParams();
  }

  function loadSavedCaroPreferences() {
    if (!TLMN.Storage) return;
    const saved = TLMN.Storage.loadSettings();
    if (BOARD_CONFIGS[saved.caroBoardSize]) {
      state.boardSize = saved.caroBoardSize;
      state.winCondition = BOARD_CONFIGS[saved.caroBoardSize].winCondition;
    }
    if (['easy', 'medium', 'hard'].includes(saved.caroBotDifficulty)) {
      state.botDifficulty = saved.caroBotDifficulty;
    }
    if (['X', 'O', 'alternate'].includes(saved.caroFirstTurn)) {
      state.firstTurnPolicy = saved.caroFirstTurn;
    }
    state.highlightLastMove = saved.caroHighlightLast !== false;
  }

  function persistCaroSettingPatch(patch) {
    if (!TLMN.Storage) return;
    const cur = TLMN.Storage.loadSettings();
    Object.assign(cur, patch);
    TLMN.Storage.saveSettings(cur);
  }

  /**
   * Tự động nạp client Socket.io nếu đang chạy qua máy chủ Node.js (server.js) mà không gây lỗi 404 trên file:// hay GitHub Pages
   */
  function tryAutoLoadSocketIo() {
    const proto = global.location && global.location.protocol;
    const host = (global.location && global.location.hostname) || '';
    if (!proto || !proto.startsWith('http') || host.endsWith('github.io')) return;
    global
      .fetch('/ping', { method: 'GET' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((txt) => {
        if (txt === 'pong' && typeof global.io === 'undefined') {
          const s = document.createElement('script');
          s.src = '/socket.io/socket.io.js';
          document.head.appendChild(s);
        }
      })
      .catch(() => {});
  }

  // ================= CHUYỂN ĐỔI SẢNH TRÒ CHƠI (TIẾN LÊN <-> CỜ CARO) =================

  function bindPortalTabs() {
    const btnTlmn = document.getElementById('tab-game-tlmn');
    const btnCaro = document.getElementById('tab-game-caro');
    if (btnTlmn) {
      btnTlmn.addEventListener('click', () => switchGameView('tlmn'));
    }
    if (btnCaro) {
      btnCaro.addEventListener('click', () => switchGameView('caro'));
    }
  }

  function switchGameView(targetView) {
    if (targetView !== 'tlmn' && targetView !== 'caro') return;
    state.activeView = targetView;

    const tlmnView = document.getElementById('view-tlmn');
    const caroView = document.getElementById('view-caro');
    const btnTlmn = document.getElementById('tab-game-tlmn');
    const btnCaro = document.getElementById('tab-game-caro');
    const tlmnToolbar = document.getElementById('tlmn-specific-toolbar');

    if (TLMN.Voice) TLMN.Voice.stopAll();
    if (TLMN.Audio) TLMN.Audio.play('click');

    if (targetView === 'caro') {
      if (TLMN.Game && typeof TLMN.Game.pauseForPortalSwitch === 'function') {
        TLMN.Game.pauseForPortalSwitch();
      }
      if (tlmnView) tlmnView.hidden = true;
      if (caroView) caroView.hidden = false;
      if (tlmnToolbar) tlmnToolbar.hidden = true;
      if (btnTlmn) {
        btnTlmn.classList.remove('is-active');
        btnTlmn.setAttribute('aria-selected', 'false');
      }
      if (btnCaro) {
        btnCaro.classList.add('is-active');
        btnCaro.setAttribute('aria-selected', 'true');
      }
      renderBoardGrid();
      updateSidebarUI();
      // Nếu sang sảnh Caro ở chế độ Đấu Máy mà Máy đi trước (O) và bàn đang trống -> Máy đánh nước mở màn
      if (
        state.playMode === 'bot' &&
        state.gameActive &&
        state.currentPlayer === 'O' &&
        state.board.every((c) => c === '')
      ) {
        clearBotTimer();
        state.botTimer = global.setTimeout(() => {
          const botIdx = chooseBotMove(state.board, state.boardSize, state.winCondition, state.botDifficulty);
          if (botIdx >= 0) applyLocalMove(botIdx);
        }, 260);
      }
    } else {
      if (caroView) caroView.hidden = true;
      if (tlmnView) tlmnView.hidden = false;
      if (tlmnToolbar) tlmnToolbar.hidden = false;
      if (btnCaro) {
        btnCaro.classList.remove('is-active');
        btnCaro.setAttribute('aria-selected', 'false');
      }
      if (btnTlmn) {
        btnTlmn.classList.add('is-active');
        btnTlmn.setAttribute('aria-selected', 'true');
      }
      if (TLMN.Game && typeof TLMN.Game.resumeFromPortalSwitch === 'function') {
        TLMN.Game.resumeFromPortalSwitch();
      }
    }
  }

  // ================= SỰ KIỆN & ĐIỀU KHIỂN CỜ CARO =================

  function bindCaroControls() {
    // Chọn 3 chế độ chơi
    document.querySelectorAll('[data-caro-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const newMode = btn.getAttribute('data-caro-mode');
        setPlayMode(newMode);
      });
    });

    // Đổi kích thước bàn cờ (3x3, 5x5, 10x10, 15x15)
    const sizeSelect = document.getElementById('caro-board-size');
    if (sizeSelect) {
      sizeSelect.addEventListener('change', () => {
        const newSize = parseInt(sizeSelect.value, 10);
        if (!BOARD_CONFIGS[newSize]) return;
        persistCaroSettingPatch({ caroBoardSize: newSize });
        if (state.playMode === 'online') {
          requestOnlineBoardSizeChange(newSize);
        } else {
          state.boardSize = newSize;
          state.winCondition = BOARD_CONFIGS[newSize].winCondition;
          resetLocalOrBotBoard(false);
        }
      });
    }

    // Đổi độ khó AI Caro
    const diffSelect = document.getElementById('caro-bot-difficulty');
    if (diffSelect) {
      diffSelect.addEventListener('change', () => {
        state.botDifficulty = diffSelect.value;
        persistCaroSettingPatch({ caroBotDifficulty: state.botDifficulty });
        if (state.playMode === 'bot') {
          resetLocalOrBotBoard(false);
        }
      });
    }

    // Nút Chơi lại & Đặt lại tỷ số
    document.getElementById('btn-caro-reset').addEventListener('click', () => {
      if (state.playMode === 'online') {
        requestOnlineReset();
      } else {
        resetLocalOrBotBoard(false);
      }
    });

    document.getElementById('btn-caro-reset-scores').addEventListener('click', () => {
      if (state.playMode === 'online') return;
      state.scores = { X: 0, O: 0 };
      resetLocalOrBotBoard(false);
    });

    // Kết nối phòng Online Caro
    document.getElementById('btn-caro-join-room').addEventListener('click', () => {
      joinOrCreateOnlineRoom();
    });
    document.getElementById('btn-caro-copy-room').addEventListener('click', () => {
      copyCaroInvite();
    });
    document.getElementById('btn-caro-leave-room').addEventListener('click', () => {
      leaveOnlineRoom();
    });

    // Phím tắt bàn phím từ simieeeee/caro-multiplayer-game (1-9 cho 3x3, R để Chơi lại)
    document.addEventListener('keydown', (e) => {
      if (state.activeView !== 'caro') return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (document.querySelector('dialog[open]')) return;

      if (e.key === 'r' || e.key === 'R') {
        if (state.playMode === 'online') requestOnlineReset();
        else resetLocalOrBotBoard(false);
      } else if (e.key >= '1' && e.key <= '9' && state.boardSize === 3) {
        const idx = parseInt(e.key, 10) - 1;
        handleCellClick(idx);
      }
    });
  }

  function checkUrlCaroParams() {
    try {
      const params = new URLSearchParams(global.location.search);
      const requestedGame = params.get('game');
      const caroRoom = params.get('caroRoom');

      if (caroRoom) {
        const cleanCode = caroRoom.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        switchGameView('caro');
        setPlayMode('online');
        const roomInp = document.getElementById('caro-room-input');
        if (roomInp) roomInp.value = cleanCode;
      } else if (requestedGame === 'caro' || global.location.hash === '#caro') {
        switchGameView('caro');
      }
    } catch (_) {}
  }

  function joinRoomDirect(playerName, roomCode) {
    switchGameView('caro');
    if (state.playMode !== 'online') {
      setPlayMode('online');
    }
    const nameInput = document.getElementById('caro-player-name');
    const roomInput = document.getElementById('caro-room-input');
    if (nameInput) nameInput.value = playerName;
    if (roomInput) roomInput.value = roomCode;
    joinOrCreateOnlineRoom();
  }

  function setPlayMode(newMode) {
    if (!['bot', 'local', 'online'].includes(newMode)) return;
    if (state.playMode === 'online' && newMode !== 'online') {
      leaveOnlineRoom();
    }
    clearBotTimer();
    state.playMode = newMode;
    state.scores = { X: 0, O: 0 };

    if (newMode === 'online') {
      state.gameActive = false;
      state.board = new Array(state.boardSize * state.boardSize).fill('');
      state.lastMoveIndex = -1;
      state.winningCells = [];
      renderBoardGrid();
      updateSidebarUI('Nhập tên và bấm Tạo / Vào phòng để đấu Caro trực tuyến!');
    } else {
      resetLocalOrBotBoard(true);
    }
  }

  function clearBotTimer() {
    if (state.botTimer) {
      global.clearTimeout(state.botTimer);
      state.botTimer = null;
    }
  }

  function resetLocalOrBotBoard(resetScores) {
    clearBotTimer();
    const cfg = BOARD_CONFIGS[state.boardSize] || BOARD_CONFIGS[10];
    state.boardSize = cfg.size;
    state.winCondition = cfg.winCondition;
    state.board = new Array(cfg.size * cfg.size).fill('');

    let starter = 'X';
    if (state.playMode === 'bot') {
      if (state.firstTurnPolicy === 'O') {
        starter = 'O';
      } else if (state.firstTurnPolicy === 'alternate') {
        if (resetScores) state.nextAlternatingStarter = 'X';
        starter = state.nextAlternatingStarter;
        state.nextAlternatingStarter = starter === 'X' ? 'O' : 'X';
      }
    }

    state.currentPlayer = starter;
    state.gameActive = true;
    state.lastMoveIndex = -1;
    state.winningCells = [];
    if (resetScores) {
      state.scores = { X: 0, O: 0 };
    }

    if (TLMN.Audio && state.activeView === 'caro') {
      TLMN.Audio.play('flip');
    }
    renderBoardGrid();
    updateSidebarUI();

    if (state.activeView === 'caro' && state.playMode === 'bot' && state.currentPlayer === 'O') {
      state.botTimer = global.setTimeout(() => {
        const botIdx = chooseBotMove(state.board, state.boardSize, state.winCondition, state.botDifficulty);
        if (botIdx >= 0) {
          applyLocalMove(botIdx);
        }
      }, 260);
    }
  }

  // ================= LOGIC ĐÁNH CỜ & KIỂM TRA THẮNG 4 HƯỚNG =================

  /**
   * Thuật toán kiểm tra thắng 4 hướng quanh nước vừa đi (tối ưu cho bàn lớn 10×10, 15×15)
   */
  function checkWinAt(board, size, winCond, lastMoveIndex) {
    if (lastMoveIndex < 0 || lastMoveIndex >= board.length) {
      return { isWin: false, winningCells: [] };
    }
    const player = board[lastMoveIndex];
    if (!player) return { isWin: false, winningCells: [] };

    const row = Math.floor(lastMoveIndex / size);
    const col = lastMoveIndex % size;
    const directions = [
      [0, 1],  // Ngang
      [1, 0],  // Dọc
      [1, 1],  // Chéo xuôi \
      [1, -1]  // Chéo ngược /
    ];

    for (const [dx, dy] of directions) {
      const line = [lastMoveIndex];

      // Quét chiều dương
      for (let i = 1; i < winCond; i++) {
        const nr = row + dx * i;
        const nc = col + dy * i;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) break;
        const idx = nr * size + nc;
        if (board[idx] === player) line.push(idx);
        else break;
      }

      // Quét chiều âm
      for (let i = 1; i < winCond; i++) {
        const nr = row - dx * i;
        const nc = col - dy * i;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) break;
        const idx = nr * size + nc;
        if (board[idx] === player) line.unshift(idx);
        else break;
      }

      if (line.length >= winCond) {
        return {
          isWin: true,
          winningCells: line.slice(0, winCond)
        };
      }
    }

    return { isWin: false, winningCells: [] };
  }

  function checkDraw(board) {
    return board.length > 0 && board.every((cell) => cell !== '');
  }

  function handleCellClick(index) {
    if (!state.gameActive || state.board[index] !== '') return;

    if (state.playMode === 'online') {
      makeOnlineMove(index);
      return;
    }

    if (state.playMode === 'bot' && state.currentPlayer !== 'X') {
      return; // Đang chờ máy đánh O
    }

    applyLocalMove(index);

    // Nếu đang đấu với Bot và ván chưa kết thúc -> đến lượt Bot (O)
    if (state.playMode === 'bot' && state.gameActive && state.currentPlayer === 'O') {
      clearBotTimer();
      state.botTimer = global.setTimeout(() => {
        const botIdx = chooseBotMove(state.board, state.boardSize, state.winCondition, state.botDifficulty);
        if (botIdx >= 0) {
          applyLocalMove(botIdx);
        }
      }, 260);
    }
  }

  function applyLocalMove(index) {
    if (!state.gameActive || state.board[index] !== '') return;

    const symbol = state.currentPlayer;
    state.board[index] = symbol;
    state.lastMoveIndex = index;
    if (TLMN.Audio) TLMN.Audio.play('click');

    const winRes = checkWinAt(state.board, state.boardSize, state.winCondition, index);
    if (winRes.isWin) {
      state.gameActive = false;
      state.winningCells = winRes.winningCells;
      state.scores[symbol]++;
      renderBoardGrid();

      const winnerName = getDisplayNameForSymbol(symbol);
      const isBotWin = state.playMode === 'bot' && symbol === 'O';
      if (TLMN.Audio) TLMN.Audio.play(isBotWin ? 'lose' : 'win');
      if (!isBotWin && TLMN.Effects) TLMN.Effects.spawnVictoryConfetti(28);
      if (TLMN.Voice) {
        TLMN.Voice.speakSequence(
          { key: '', text: `${winnerName} thắng!` },
          { gender: symbol === 'O' ? 'female' : 'male', pitch: 1.05, rate: 1.18 }
        );
      }

      updateSidebarUI(`🎉 ${winnerName} (${symbol}) thắng! (${state.winCondition} ô liên tiếp)`, `win-${symbol.toLowerCase()}`);
      return;
    }

    if (checkDraw(state.board)) {
      state.gameActive = false;
      renderBoardGrid();
      if (TLMN.Audio) TLMN.Audio.play('pass');
      if (TLMN.Voice) {
        TLMN.Voice.speakSequence({ key: '', text: 'Hòa cờ!' }, { gender: 'male', pitch: 1.0, rate: 1.15 });
      }
      updateSidebarUI('🤝 Ván cờ Hòa!', 'draw');
      return;
    }

    state.currentPlayer = symbol === 'X' ? 'O' : 'X';
    renderBoardGrid();
    updateSidebarUI();
  }

  // ================= AI BOT CỜ CARO 3 MỨC ĐỘ (DỄ / TRUNG BÌNH / KHÓ) =================

  function chooseBotMove(board, size, winCond, difficulty) {
    const emptyIndices = [];
    let stoneCount = 0;
    for (let i = 0; i < board.length; i++) {
      if (board[i] === '') emptyIndices.push(i);
      else stoneCount++;
    }
    if (emptyIndices.length === 0) return -1;

    // Nước đầu tiên: đánh gần tâm bàn cờ
    if (stoneCount === 0) {
      const mid = Math.floor(size / 2);
      return mid * size + mid;
    }

    // Lọc các ô trống nằm trong bán kính 2 ô quanh các quân cờ đã đánh để tính cực nhanh trên bàn 15×15
    const candidateIndices = [];
    const radius = size <= 5 ? 2 : 2;
    for (const idx of emptyIndices) {
      const r = Math.floor(idx / size);
      const c = idx % size;
      let hasNeighbor = false;
      for (let dr = -radius; dr <= radius && !hasNeighbor; dr++) {
        for (let dc = -radius; dc <= radius; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr * size + nc] !== '') {
            hasNeighbor = true;
            break;
          }
        }
      }
      if (hasNeighbor) candidateIndices.push(idx);
    }

    const pool = candidateIndices.length > 0 ? candidateIndices : emptyIndices;
    const midCoord = (size - 1) / 2;

    const scored = pool.map((idx) => {
      const attackScore = evaluatePointPotential(board, size, winCond, idx, 'O');
      const defendScore = evaluatePointPotential(board, size, winCond, idx, 'X');

      const r = Math.floor(idx / size);
      const c = idx % size;
      const centerBonus = Math.max(0, size - (Math.abs(r - midCoord) + Math.abs(c - midCoord)));

      let total = attackScore * 1.08 + defendScore + centerBonus * 2;

      if (difficulty === 'easy') {
        // Cấp Dễ: Đôi khi bỏ lỡ nước chặn không quá rõ ràng và cộng nhiễu ngẫu nhiên lớn
        total = attackScore * 0.65 + defendScore * 0.55 + Math.random() * 4500;
      } else if (difficulty === 'medium') {
        // Cấp Trung Bình: Chặn thắng trực tiếp tốt, có biến thiên nhẹ ở thế trận mở
        total += (Math.random() - 0.5) * 950;
      }

      return { idx, total, attackScore, defendScore };
    });

    scored.sort((a, b) => b.total - a.total);

    // Ở cấp Trung bình & Khó: Nếu có nước thắng ngay lập tức -> đánh luôn; nếu đối thủ sắp thắng ngay -> chặn luôn!
    if (difficulty !== 'easy') {
      const instantWin = scored.find((s) => s.attackScore >= 1000000);
      if (instantWin) return instantWin.idx;
      const mustBlock = scored.find((s) => s.defendScore >= 1000000);
      if (mustBlock) return mustBlock.idx;
    }

    return scored[0].idx;
  }

  /**
   * Chấm điểm tiềm năng tấn công / phòng thủ khi đặt quân `symbol` vào ô `idx`
   */
  function evaluatePointPotential(board, size, winCond, idx, symbol) {
    const row = Math.floor(idx / size);
    const col = idx % size;
    const dirs = [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, -1]
    ];

    let sumScore = 0;
    let highThreats = 0;

    for (const [dx, dy] of dirs) {
      let count = 1;
      let openEnds = 0;

      // Chiều dương
      let step = 1;
      while (step < winCond) {
        const nr = row + dx * step;
        const nc = col + dy * step;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) break;
        const val = board[nr * size + nc];
        if (val === symbol) {
          count++;
          step++;
        } else {
          if (val === '') openEnds++;
          break;
        }
      }
      if (step === winCond) {
        const nr = row + dx * step;
        const nc = col + dy * step;
        if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr * size + nc] === '') {
          openEnds++;
        }
      }

      // Chiều âm
      step = 1;
      while (step < winCond) {
        const nr = row - dx * step;
        const nc = col - dy * step;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) break;
        const val = board[nr * size + nc];
        if (val === symbol) {
          count++;
          step++;
        } else {
          if (val === '') openEnds++;
          break;
        }
      }
      if (step === winCond) {
        const nr = row - dx * step;
        const nc = col - dy * step;
        if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr * size + nc] === '') {
          openEnds++;
        }
      }

      // Đủ chuỗi chiến thắng!
      if (count >= winCond) {
        sumScore += 1200000;
        continue;
      }

      if (openEnds === 0) continue; // Bị bịt kín cả 2 đầu

      if (count === winCond - 1) {
        if (openEnds === 2) {
          sumScore += 95000; // Nước 4 hai đầu thoáng (chắc chắn thắng)
          highThreats++;
        } else {
          sumScore += 14000; // Nước 4 một đầu thoáng
          highThreats++;
        }
      } else if (count === winCond - 2 && winCond >= 4) {
        if (openEnds === 2) {
          sumScore += 6500; // Nước 3 thoáng hai đầu
          highThreats++;
        } else {
          sumScore += 750;
        }
      } else if (count === winCond - 3 && winCond >= 5) {
        sumScore += openEnds === 2 ? 360 : 75;
      } else {
        sumScore += openEnds * 25;
      }
    }

    // Thưởng lớn cho nước tạo Kép (Đôi công 2 đường nguy hiểm cùng lúc)
    if (highThreats >= 2) {
      sumScore += 45000;
    }

    return sumScore;
  }

  // ================= MULTIPLAYER ONLINE (SOCKET.IO HOẶC P2P WEBRTC / BROADCASTCHANNEL) =================

  function generateCaroRoomId() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = 'CR';
    for (let i = 0; i < 4; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  function joinOrCreateOnlineRoom() {
    const nameInput = document.getElementById('caro-player-name');
    const roomInput = document.getElementById('caro-room-input');
    const savedSettings = TLMN.Storage ? TLMN.Storage.loadSettings() : { playerName: 'Kỳ Thủ' };

    const playerName =
      (nameInput && nameInput.value.trim()) || savedSettings.playerName || 'Kỳ Thủ';
    if (nameInput) nameInput.value = playerName;

    const rawRoom = roomInput ? roomInput.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    const isCreatingNew = rawRoom.length === 0;
    const targetRoomId = isCreatingNew ? generateCaroRoomId() : rawRoom;

    cleanupOnlineConnections();

    // Nếu trang đang chạy trên Node server.js của caro-multiplayer-game (có sẵn window.io)
    if (typeof global.io === 'function' && global.location.protocol.startsWith('http')) {
      connectViaSocketIo(playerName, targetRoomId);
      return;
    }

    // Mặc định (Mở trực tiếp index.html qua file:// hoặc chạy trên GitHub Pages): Dùng P2P WebRTC + BroadcastChannel
    if (isCreatingNew) {
      startP2pHostRoom(playerName, targetRoomId);
    } else {
      joinP2pGuestRoom(playerName, targetRoomId);
    }
  }

  function cleanupOnlineConnections() {
    const onl = state.online;
    if (onl.socket) {
      try { onl.socket.disconnect(); } catch (_) {}
      onl.socket = null;
    }
    if (onl.conn) {
      try { onl.conn.close(); } catch (_) {}
      onl.conn = null;
    }
    if (onl.peer) {
      try { onl.peer.destroy(); } catch (_) {}
      onl.peer = null;
    }
    if (onl.bc) {
      try { onl.bc.close(); } catch (_) {}
      onl.bc = null;
    }
    onl.connected = false;
    onl.transport = null;
    onl.roomId = '';
    onl.players = { X: 'Chờ người chơi...', O: 'Chờ người chơi...' };
  }

  function leaveOnlineRoom() {
    const onl = state.online;
    onl.intentionalLeave = true;
    if (onl.transport === 'p2p') {
      sendP2pPacket({ type: 'PEER_LEFT' });
    }
    cleanupOnlineConnections();
    clearInviteQueryParams('caroRoom');
    state.gameActive = false;
    state.winningCells = [];
    state.lastMoveIndex = -1;
    renderBoardGrid();
    updateSidebarUI('Đã rời phòng Caro trực tuyến.');
  }

  function clearInviteQueryParams(paramName) {
    try {
      if (!global.history || !global.history.replaceState) return;
      const url = new URL(global.location.href);
      if (url.searchParams.has(paramName)) {
        url.searchParams.delete(paramName);
        global.history.replaceState({}, '', url.toString());
      }
    } catch (_) {}
  }

  // --- Nhánh 1: Kết nối qua Socket.io (tương thích 100% với server.js của simieeeee/caro-multiplayer-game) ---
  function connectViaSocketIo(playerName, roomId) {
    const onl = state.online;
    try {
      const socket = global.io();
      onl.socket = socket;
      onl.transport = 'socketio';

      socket.on('connect', () => {
        socket.emit('joinRoom', { roomId, playerName });
      });

      socket.on('joinedRoom', (data) => {
        if (!data || !data.success) {
          updateSidebarUI((data && data.message) || 'Không thể vào phòng.', 'win-x');
          cleanupOnlineConnections();
          return;
        }
        onl.connected = true;
        onl.roomId = data.roomId;
        onl.mySymbol = data.player.symbol;
        onl.players[data.player.symbol] = data.player.name;
        state.scores = { X: 0, O: 0 };
        updateSidebarUI(
          data.playersCount === 1
            ? `Đã mở phòng #${data.roomId} (${onl.mySymbol}). Đang chờ bạn bè vào...`
            : `Đã vào phòng #${data.roomId} với quân ${onl.mySymbol}!`
        );
      });

      socket.on('playerJoined', (data) => {
        if (data && data.player) {
          onl.players[data.player.symbol] = data.player.name;
          updateSidebarUI(`${data.player.name} đã vào phòng!`);
        }
      });

      socket.on('gameStarted', (data) => {
        if (Array.isArray(data.players)) {
          data.players.forEach((p) => {
            onl.players[p.symbol] = p.name;
          });
        }
        state.boardSize = data.boardSize;
        state.winCondition = data.winCondition;
        state.board = new Array(data.boardSize * data.boardSize).fill('');
        state.currentPlayer = data.currentPlayer;
        state.gameActive = true;
        state.lastMoveIndex = -1;
        state.winningCells = [];
        renderBoardGrid();
        updateSidebarUI();
      });

      socket.on('moveMade', (data) => {
        state.board = data.gameBoard;
        state.currentPlayer = data.currentPlayer;
        state.lastMoveIndex = data.moveIndex;
        if (TLMN.Audio) TLMN.Audio.play('click');
        renderBoardGrid();
        updateSidebarUI();
      });

      socket.on('gameWon', (data) => {
        state.gameActive = false;
        state.board = data.gameBoard;
        state.lastMoveIndex = data.moveIndex;
        state.winningCells = data.winningCells || [];
        state.scores = data.scores || state.scores;
        const didIWin = data.winnerSymbol === onl.mySymbol;
        if (TLMN.Audio) TLMN.Audio.play(didIWin ? 'win' : 'lose');
        if (didIWin && TLMN.Effects) TLMN.Effects.spawnVictoryConfetti(28);
        renderBoardGrid();
        updateSidebarUI(`🎉 ${data.winner} (${data.winnerSymbol}) thắng!`, `win-${data.winnerSymbol.toLowerCase()}`);
      });

      socket.on('gameDraw', (data) => {
        state.gameActive = false;
        state.board = data.gameBoard;
        state.lastMoveIndex = data.moveIndex;
        renderBoardGrid();
        updateSidebarUI('🤝 Ván cờ Hòa!', 'draw');
      });

      socket.on('gameReset', (data) => {
        state.board = data.gameBoard;
        state.currentPlayer = data.currentPlayer;
        state.gameActive = true;
        state.lastMoveIndex = -1;
        state.winningCells = [];
        if (TLMN.Audio) TLMN.Audio.play('flip');
        renderBoardGrid();
        updateSidebarUI('Ván mới đã bắt đầu!');
      });

      socket.on('boardSizeChanged', (data) => {
        state.boardSize = data.boardSize;
        state.winCondition = data.winCondition;
        state.board = new Array(data.boardSize * data.boardSize).fill('');
        state.currentPlayer = 'X';
        state.gameActive = true;
        state.lastMoveIndex = -1;
        state.winningCells = [];
        renderBoardGrid();
        updateSidebarUI(`Đã đổi sang bàn cờ ${data.boardSize}×${data.boardSize}`);
      });

      socket.on('playerDisconnected', (data) => {
        state.gameActive = false;
        const otherSym = onl.mySymbol === 'X' ? 'O' : 'X';
        onl.players[otherSym] = 'Đã rời phòng...';
        updateSidebarUI((data && data.message) || 'Đối thủ đã rời phòng.');
      });
    } catch (_) {
      startP2pHostRoom(playerName, roomId);
    }
  }

  // --- Nhánh 2: Kết nối P2P Serverless (PeerJS WebRTC + BroadcastChannel cho GitHub Pages & file://) ---
  function startP2pHostRoom(hostName, roomId) {
    const onl = state.online;
    onl.transport = 'p2p';
    onl.isHost = true;
    onl.connected = true;
    onl.intentionalLeave = false;
    onl.reconnectAttempts = 0;
    onl.roomId = roomId;
    onl.mySymbol = 'X';
    onl.players = { X: hostName, O: 'Đang chờ bạn...' };
    state.scores = { X: 0, O: 0 };
    state.gameActive = false;
    state.board = new Array(state.boardSize * state.boardSize).fill('');
    state.lastMoveIndex = -1;
    state.winningCells = [];

    renderBoardGrid();
    updateSidebarUI(`Đã tạo phòng #${roomId}! Gửi mã phòng cho bạn bè để bắt đầu.`);
    if (TLMN.UI && TLMN.UI.showToast) {
      TLMN.UI.showToast(`Đã mở phòng Caro #${roomId}!`, 'info');
    }

    if (typeof global.BroadcastChannel === 'function') {
      onl.bc = new global.BroadcastChannel('caro_p2p_' + roomId);
      onl.bc.onmessage = (ev) => {
        if (ev.data && ev.data.sender !== onl.clientId) {
          handleP2pMessage(ev.data);
        }
      };
    }

    if (typeof global.Peer === 'function') {
      try {
        onl.peer = new global.Peer(PEER_CARO_PREFIX + roomId, { debug: 0 });
        onl.peer.on('connection', (conn) => {
          onl.conn = conn;
          conn.on('data', (msg) => handleP2pMessage(msg));
          conn.on('close', () => handleRemotePeerLeft(true));
          conn.on('error', () => handleRemotePeerLeft(true));
        });
        onl.peer.on('disconnected', () => {
          if (!onl.intentionalLeave && onl.peer && !onl.peer.destroyed) {
            if (TLMN.UI && TLMN.UI.showToast) {
              TLMN.UI.showToast('Đang tự khôi phục kết nối máy chủ phòng Caro...', 'info');
            }
            global.setTimeout(() => {
              if (onl.peer && !onl.peer.destroyed && onl.peer.disconnected) {
                try { onl.peer.reconnect(); } catch (_) {}
              }
            }, 1500);
          }
        });
      } catch (_) {}
    }
  }

  function joinP2pGuestRoom(guestName, roomId, isRetry) {
    const onl = state.online;
    onl.transport = 'p2p';
    onl.isHost = false;
    onl.intentionalLeave = false;
    if (!isRetry) onl.reconnectAttempts = 0;
    onl.lastGuestName = guestName;
    onl.roomId = roomId;
    onl.mySymbol = 'O';
    if (!isRetry) {
      onl.players = { X: 'Chủ phòng', O: guestName };
    }
    let handshakeDone = false;

    updateSidebarUI(
      isRetry
        ? `Mất kết nối — Đang tự kết nối lại phòng #${roomId} (lần ${onl.reconnectAttempts}/4)...`
        : `Đang kết nối vào phòng #${roomId}...`
    );

    if (!isRetry && typeof global.BroadcastChannel === 'function') {
      onl.bc = new global.BroadcastChannel('caro_p2p_' + roomId);
      onl.bc.onmessage = (ev) => {
        if (ev.data && ev.data.sender !== onl.clientId) {
          if (ev.data.type === 'START_SYNC') handshakeDone = true;
          handleP2pMessage(ev.data);
        }
      };
      sendP2pPacket({ type: 'GUEST_HELLO', guestName });
    }

    global.setTimeout(() => {
      if (handshakeDone || onl.intentionalLeave || onl.transport !== 'p2p' || onl.isHost) return;
      if (typeof global.Peer !== 'function') {
        updateSidebarUI('Không tìm thấy phòng nội bộ cùng máy.', 'win-x');
        return;
      }
      if (onl.peer) {
        try { onl.peer.destroy(); } catch (_) {}
        onl.peer = null;
      }
      try {
        onl.peer = new global.Peer({ debug: 0 });
        onl.peer.on('open', () => {
          if (handshakeDone || onl.intentionalLeave) return;
          const conn = onl.peer.connect(PEER_CARO_PREFIX + roomId, { reliable: true });
          onl.conn = conn;
          conn.on('open', () => {
            sendP2pPacket({ type: 'GUEST_HELLO', guestName });
          });
          conn.on('data', (msg) => {
            if (msg && msg.type === 'START_SYNC') {
              handshakeDone = true;
              onl.reconnectAttempts = 0;
              if (isRetry && TLMN.UI && TLMN.UI.showToast) {
                TLMN.UI.showToast(`Đã kết nối lại phòng Caro #${roomId}!`, 'info');
              }
            }
            handleP2pMessage(msg);
          });
          conn.on('close', () => scheduleCaroGuestReconnect());
          conn.on('error', () => scheduleCaroGuestReconnect());
        });
        onl.peer.on('error', () => {
          if (!handshakeDone) {
            scheduleCaroGuestReconnect();
          }
        });
      } catch (_) {}
    }, isRetry ? 60 : 240);
  }

  function scheduleCaroGuestReconnect() {
    const onl = state.online;
    if (onl.intentionalLeave || onl.transport !== 'p2p' || onl.isHost) return;
    if ((onl.reconnectAttempts || 0) >= 4) {
      onl.connected = false;
      updateSidebarUI(`Mất kết nối tới phòng #${onl.roomId}. Bấm Tạo / Vào Phòng để thử lại.`, 'win-x');
      if (TLMN.UI && TLMN.UI.showToast) {
        TLMN.UI.showToast(`Mất kết nối phòng Caro #${onl.roomId}.`, 'error');
      }
      return;
    }
    onl.reconnectAttempts = (onl.reconnectAttempts || 0) + 1;
    if (TLMN.UI && TLMN.UI.showToast) {
      TLMN.UI.showToast(
        `Mất kết nối Caro — Đang tự nối lại (lần ${onl.reconnectAttempts}/4)...`,
        'error'
      );
    }
    global.setTimeout(() => {
      if (!onl.intentionalLeave && onl.transport === 'p2p' && !onl.isHost) {
        joinP2pGuestRoom(onl.lastGuestName || 'Bạn Bè', onl.roomId, true);
      }
    }, 1800 * onl.reconnectAttempts);
  }

  function sendP2pPacket(payload) {
    const onl = state.online;
    const pkt = Object.assign({ sender: onl.clientId }, payload);
    if (onl.conn && onl.conn.open) {
      try { onl.conn.send(pkt); } catch (_) {}
    }
    if (onl.bc) {
      try { onl.bc.postMessage(pkt); } catch (_) {}
    }
  }

  function handleP2pMessage(msg) {
    const onl = state.online;
    if (!msg) return;

    if (msg.type === 'GUEST_HELLO' && onl.isHost) {
      onl.connected = true;
      const rawGuest = String(msg.guestName || 'Bạn Bè').trim().slice(0, 18) || 'Bạn Bè';
      const usedCaroNames = new Set([TLMN.Constants.normalizeNameKey(onl.players.X)]);
      onl.players.O = TLMN.Constants.makeUniqueName(rawGuest, usedCaroNames, 18);
      if (TLMN.UI && TLMN.UI.showToast) {
        TLMN.UI.showToast(`${onl.players.O} đã kết nối vào phòng Caro!`, 'info');
      }
      // Nếu đang có ván đánh dở khi bạn rớt mạng nối lại -> đồng bộ tiếp tục ván hiện tại!
      const hasStonesOnBoard = state.board.some((c) => c !== '');
      if (hasStonesOnBoard && state.winningCells.length === 0) {
        state.gameActive = true;
        sendP2pPacket({
          type: 'START_SYNC',
          players: onl.players,
          boardSize: state.boardSize,
          winCondition: state.winCondition,
          board: state.board,
          currentPlayer: state.currentPlayer,
          lastMoveIndex: state.lastMoveIndex,
          scores: state.scores
        });
        renderBoardGrid();
        updateSidebarUI();
      } else {
        startNewP2pMatchOnHost();
      }
      return;
    }

    if (msg.type === 'START_SYNC') {
      onl.connected = true;
      onl.players = msg.players;
      state.boardSize = msg.boardSize;
      state.winCondition = msg.winCondition;
      state.board = msg.board;
      state.currentPlayer = msg.currentPlayer;
      state.scores = msg.scores;
      state.gameActive = true;
      state.lastMoveIndex = typeof msg.lastMoveIndex === 'number' ? msg.lastMoveIndex : -1;
      state.winningCells = [];
      if (TLMN.Audio) TLMN.Audio.play('flip');
      renderBoardGrid();
      updateSidebarUI();
      return;
    }

    if (msg.type === 'MOVE' && state.gameActive) {
      if (msg.symbol !== state.currentPlayer || state.board[msg.index] !== '') return;
      state.board[msg.index] = msg.symbol;
      state.lastMoveIndex = msg.index;
      if (TLMN.Audio) TLMN.Audio.play('click');

      const winRes = checkWinAt(state.board, state.boardSize, state.winCondition, msg.index);
      if (winRes.isWin) {
        state.gameActive = false;
        state.winningCells = winRes.winningCells;
        state.scores[msg.symbol]++;
        const didIWin = msg.symbol === onl.mySymbol;
        if (TLMN.Audio) TLMN.Audio.play(didIWin ? 'win' : 'lose');
        if (didIWin && TLMN.Effects) TLMN.Effects.spawnVictoryConfetti(28);
        renderBoardGrid();
        updateSidebarUI(
          `🎉 ${onl.players[msg.symbol]} (${msg.symbol}) thắng!`,
          `win-${msg.symbol.toLowerCase()}`
        );
      } else if (checkDraw(state.board)) {
        state.gameActive = false;
        renderBoardGrid();
        updateSidebarUI('🤝 Ván cờ Hòa!', 'draw');
      } else {
        state.currentPlayer = msg.symbol === 'X' ? 'O' : 'X';
        renderBoardGrid();
        updateSidebarUI();
      }
      return;
    }

    if (msg.type === 'REQUEST_RESET' && onl.isHost) {
      startNewP2pMatchOnHost();
      return;
    }

    if (msg.type === 'REQUEST_SIZE' && onl.isHost && BOARD_CONFIGS[msg.boardSize]) {
      state.boardSize = msg.boardSize;
      state.winCondition = BOARD_CONFIGS[msg.boardSize].winCondition;
      startNewP2pMatchOnHost();
      return;
    }

    if (msg.type === 'PEER_LEFT') {
      handleRemotePeerLeft();
    }
  }

  function startNewP2pMatchOnHost() {
    const cfg = BOARD_CONFIGS[state.boardSize] || BOARD_CONFIGS[10];
    state.boardSize = cfg.size;
    state.winCondition = cfg.winCondition;
    state.board = new Array(cfg.size * cfg.size).fill('');
    state.currentPlayer = 'X';
    state.gameActive = true;
    state.lastMoveIndex = -1;
    state.winningCells = [];

    sendP2pPacket({
      type: 'START_SYNC',
      players: state.online.players,
      boardSize: state.boardSize,
      winCondition: state.winCondition,
      board: state.board,
      currentPlayer: state.currentPlayer,
      scores: state.scores
    });

    if (TLMN.Audio) TLMN.Audio.play('flip');
    renderBoardGrid();
    updateSidebarUI();
  }

  function handleRemotePeerLeft(unexpectedDrop) {
    state.gameActive = false;
    const other = state.online.mySymbol === 'X' ? 'O' : 'X';
    state.online.players[other] = unexpectedDrop ? 'Mất kết nối (chờ vào lại)...' : 'Đã rời phòng...';
    const msg = unexpectedDrop
      ? 'Đối thủ bị gián đoạn kết nối — Đang chờ đối thủ tự nối lại...'
      : 'Người chơi cùng phòng đã rời phòng.';
    updateSidebarUI(msg);
    if (TLMN.UI && TLMN.UI.showToast) {
      TLMN.UI.showToast(msg, unexpectedDrop ? 'error' : 'info');
    }
  }

  function makeOnlineMove(index) {
    const onl = state.online;
    if (!onl.connected || !state.gameActive) return;
    if (state.currentPlayer !== onl.mySymbol) return;
    if (state.board[index] !== '') return;

    if (onl.transport === 'socketio' && onl.socket) {
      onl.socket.emit('makeMove', { index });
      return;
    }

    if (onl.transport === 'p2p') {
      // Xử lý nước đi cục bộ và phát gói đồng bộ sang đối phương
      const packet = { type: 'MOVE', index, symbol: onl.mySymbol };
      sendP2pPacket(packet);
      handleP2pMessage(packet);
    }
  }

  function requestOnlineReset() {
    const onl = state.online;
    if (!onl.connected) return;
    if (onl.transport === 'socketio' && onl.socket) {
      onl.socket.emit('resetGame');
    } else if (onl.transport === 'p2p') {
      if (onl.isHost) startNewP2pMatchOnHost();
      else sendP2pPacket({ type: 'REQUEST_RESET' });
    }
  }

  function requestOnlineBoardSizeChange(newSize) {
    const onl = state.online;
    if (!onl.connected) {
      state.boardSize = newSize;
      state.winCondition = BOARD_CONFIGS[newSize].winCondition;
      renderBoardGrid();
      updateSidebarUI();
      return;
    }
    if (onl.transport === 'socketio' && onl.socket) {
      onl.socket.emit('changeBoardSize', { boardSize: newSize });
    } else if (onl.transport === 'p2p') {
      if (onl.isHost) {
        state.boardSize = newSize;
        state.winCondition = BOARD_CONFIGS[newSize].winCondition;
        startNewP2pMatchOnHost();
      } else {
        sendP2pPacket({ type: 'REQUEST_SIZE', boardSize: newSize });
      }
    }
  }

  function copyCaroInvite() {
    const roomId = state.online.roomId;
    if (!roomId) return;
    let inviteUrl = roomId;
    try {
      const u = new URL(global.location.href);
      u.searchParams.set('game', 'caro');
      u.searchParams.set('caroRoom', roomId);
      inviteUrl = u.toString();
    } catch (_) {}

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(inviteUrl).then(() => {
        updateSidebarUI(`Đã sao chép link mời phòng #${roomId}!`);
      });
    }
  }

  // ================= HIỂN THỊ GIAO DIỆN BÀN CỜ & CỘT THÔNG TIN =================

  function getDisplayNameForSymbol(sym) {
    if (state.playMode === 'online') {
      return state.online.players[sym] || `Người chơi ${sym}`;
    }
    const saved = TLMN.Storage ? TLMN.Storage.loadSettings() : { playerName: 'Kỳ Thủ' };
    if (state.playMode === 'bot') {
      const humanName = saved.playerName || 'Bạn';
      if (sym === 'X') return humanName;
      return TLMN.Constants.normalizeNameKey(humanName) === TLMN.Constants.normalizeNameKey('Máy (Kỳ Thủ)')
        ? 'Máy Caro'
        : 'Máy (Kỳ Thủ)';
    }
    return sym === 'X' ? 'Người chơi X' : 'Người chơi O';
  }

  function renderBoardGrid() {
    const grid = document.getElementById('caro-board-grid');
    if (!grid) return;

    grid.className = `caro-board-grid size-${state.boardSize}`;
    const total = state.boardSize * state.boardSize;

    // Tái sử dụng DOM cells nếu cùng số ô để mượt và không giật trên bàn 15x15 (225 ô)
    if (grid.children.length !== total) {
      grid.innerHTML = '';
      for (let i = 0; i < total; i++) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'caro-cell';
        cell.dataset.index = String(i);
        const r = Math.floor(i / state.boardSize) + 1;
        const c = (i % state.boardSize) + 1;
        cell.setAttribute('aria-label', `Ô hàng ${r} cột ${c}`);
        cell.addEventListener('click', () => handleCellClick(i));
        grid.appendChild(cell);
      }
    }

    const winSet = new Set(state.winningCells);
    for (let i = 0; i < total; i++) {
      const cell = grid.children[i];
      const val = state.board[i] || '';
      cell.textContent = val;

      const cls = ['caro-cell'];
      if (val === 'X') cls.push('x');
      else if (val === 'O') cls.push('o');
      if (state.highlightLastMove && i === state.lastMoveIndex && val) cls.push('last-move');
      if (winSet.has(i)) cls.push('winning');
      cell.className = cls.join(' ');
    }
  }

  function updateSidebarUI(customStatusText, statusTone) {
    // Nút tab chế độ
    document.querySelectorAll('[data-caro-mode]').forEach((btn) => {
      const m = btn.getAttribute('data-caro-mode');
      btn.classList.toggle('is-active', m === state.playMode);
    });

    // Ẩn/hiện khu vực độ khó Bot và khu vực Online
    const botDiffRow = document.getElementById('caro-bot-diff-row');
    const onlineBox = document.getElementById('caro-online-box');
    const resetScoresBtn = document.getElementById('btn-caro-reset-scores');
    if (botDiffRow) botDiffRow.style.display = state.playMode === 'bot' ? 'flex' : 'none';
    if (onlineBox) onlineBox.hidden = state.playMode !== 'online';
    if (resetScoresBtn) resetScoresBtn.disabled = state.playMode === 'online';

    const sizeSelect = document.getElementById('caro-board-size');
    if (sizeSelect) sizeSelect.value = String(state.boardSize);
    const diffSelect = document.getElementById('caro-bot-difficulty');
    if (diffSelect) diffSelect.value = state.botDifficulty;

    // Thẻ X và O
    const cardX = document.getElementById('caro-card-x');
    const cardO = document.getElementById('caro-card-o');
    const nameX = document.getElementById('caro-name-x');
    const nameO = document.getElementById('caro-name-o');
    const scoreX = document.getElementById('caro-score-x');
    const scoreO = document.getElementById('caro-score-o');

    if (nameX) nameX.textContent = getDisplayNameForSymbol('X');
    if (nameO) nameO.textContent = getDisplayNameForSymbol('O');
    if (scoreX) scoreX.textContent = String(state.scores.X);
    if (scoreO) scoreO.textContent = String(state.scores.O);

    if (cardX) cardX.classList.toggle('active', state.gameActive && state.currentPlayer === 'X');
    if (cardO) cardO.classList.toggle('active', state.gameActive && state.currentPlayer === 'O');

    // Khu thông tin phòng Online
    const roomLabel = document.getElementById('caro-active-room-code');
    const copyBtn = document.getElementById('btn-caro-copy-room');
    const leaveBtn = document.getElementById('btn-caro-leave-room');
    if (roomLabel) {
      roomLabel.textContent = state.online.roomId || 'CHƯA VÀO';
    }
    if (copyBtn) copyBtn.disabled = !state.online.roomId;
    if (leaveBtn) leaveBtn.disabled = !state.online.roomId;

    // Thanh trạng thái
    const statusEl = document.getElementById('caro-status-banner');
    if (!statusEl) return;

    statusEl.className = 'caro-status-banner';
    if (statusTone) {
      statusEl.classList.add(`status-${statusTone}`);
    }

    if (customStatusText) {
      statusEl.textContent = customStatusText;
      return;
    }

    if (state.playMode === 'online' && !state.online.connected) {
      statusEl.textContent = 'Chưa kết nối phòng trực tuyến.';
    } else if (state.gameActive) {
      if (state.playMode === 'online') {
        statusEl.textContent =
          state.currentPlayer === state.online.mySymbol
            ? `Lượt của bạn (${state.online.mySymbol})`
            : `Đang chờ ${getDisplayNameForSymbol(state.currentPlayer)} (${state.currentPlayer}) đánh...`;
      } else {
        statusEl.textContent = `Lượt của: ${getDisplayNameForSymbol(state.currentPlayer)} (${state.currentPlayer})`;
      }
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  /**
   * Đồng bộ cài đặt Cờ Caro khi người chơi chỉnh trong hộp thoại Cài Đặt Trò Chơi
   */
  function applySettings(newSettings) {
    if (!newSettings) return;
    let needBoardReset = false;

    const nextSize = Number(newSettings.caroBoardSize);
    if (BOARD_CONFIGS[nextSize] && nextSize !== state.boardSize) {
      if (state.playMode === 'online') {
        requestOnlineBoardSizeChange(nextSize);
      } else {
        state.boardSize = nextSize;
        state.winCondition = BOARD_CONFIGS[nextSize].winCondition;
        needBoardReset = true;
      }
    }

    if (
      ['easy', 'medium', 'hard'].includes(newSettings.caroBotDifficulty) &&
      newSettings.caroBotDifficulty !== state.botDifficulty
    ) {
      state.botDifficulty = newSettings.caroBotDifficulty;
    }

    if (
      ['X', 'O', 'alternate'].includes(newSettings.caroFirstTurn) &&
      newSettings.caroFirstTurn !== state.firstTurnPolicy
    ) {
      state.firstTurnPolicy = newSettings.caroFirstTurn;
      const hasMovesPlayed = state.board.some((c) => c !== '');
      if (state.playMode === 'bot' && !hasMovesPlayed) {
        needBoardReset = true;
      }
    }

    const nextHighlight = newSettings.caroHighlightLast !== false;
    if (nextHighlight !== state.highlightLastMove) {
      state.highlightLastMove = nextHighlight;
    }

    if (needBoardReset && state.playMode !== 'online') {
      resetLocalOrBotBoard(false);
    } else {
      renderBoardGrid();
      updateSidebarUI();
    }
  }

  function resetScoresFromSettings() {
    if (state.playMode === 'online') return;
    state.scores = { X: 0, O: 0 };
    resetLocalOrBotBoard(false);
  }

  TLMN.Caro = {
    BOARD_CONFIGS,
    switchGameView,
    joinRoomDirect,
    applySettings,
    resetScoresFromSettings,
    checkWinAt,
    checkDraw,
    chooseBotMove,
    getState: () => state
  };
})(window);
