/**
 * Module Giao Diện Người Dùng (UI) — Tiến Lên Miền Nam Phong Cách BigMax 2010–2016
 * - Vẽ lá bài Tây 52 lá truyền thống rõ nét (Jumbo Index + khung hoàng gia J, Q, K)
 * - Hiển thị 4 vị trí người chơi (Dưới, Phải, Trên, Trái) xoay tự động theo ghế của người chơi
 * - Quản lý các hộp thoại <dialog> chuẩn HTML5 (Cài đặt, Chơi cùng bạn, Giọng đọc 79 câu, Luật chơi, Tổng kết ván)
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});
  const POS_NAMES = ['bottom', 'right', 'top', 'left'];
  const COURT_CROWNS = { J: '⚔', Q: '♛', K: '♚' };

  let activeMediaRecorder = null;
  let recordingBtnEl = null;

  /**
   * Khởi tạo hỗ trợ đóng hộp thoại khi click ra ngoài backdrop cho trình duyệt chưa hỗ trợ `closedby="any"`
   */
  function initDialogs() {
    const allDialogs = document.querySelectorAll('dialog.retro-dialog');
    allDialogs.forEach((dlg) => {
      dlg.addEventListener('close', () => {
        dlg.returnValue = '';
      });
    });

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
        let pressedOutside = false;
        const isOutside = (e) => {
          const r = dialog.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        dialog.addEventListener('pointerdown', (e) => {
          pressedOutside = e.target === dialog && isOutside(e);
        });
        dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && e.target === dialog && isOutside(e)) {
            dialog.close();
          }
          pressedOutside = false;
        });
      });
    }

    // Các nút đóng hộp thoại [data-close-dialog]
    document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dlg = btn.closest('dialog');
        if (dlg && dlg.open) dlg.close();
      });
    });
  }

  function openModal(dialogId) {
    const dlg = document.getElementById(dialogId);
    if (dlg && !dlg.open) {
      dlg.showModal();
    }
  }

  function closeModal(dialogId) {
    const dlg = document.getElementById(dialogId);
    if (dlg && dlg.open) {
      dlg.close();
    }
  }

  /**
   * Tạo phần tử DOM cho một lá bài Tây truyền thống
   */
  function createCardElement(card, options) {
    const opts = Object.assign({ selectable: false, selected: false, mini: false, onClick: null }, options);
    const el = document.createElement(opts.selectable ? 'button' : 'div');
    if (opts.selectable) {
      el.type = 'button';
      el.setAttribute('aria-pressed', opts.selected ? 'true' : 'false');
      el.setAttribute('aria-label', `Lá ${card.rankLabel} ${card.suitName}`);
    }

    const classes = ['playing-card', card.color === 'red' ? 'suit-red' : 'suit-black'];
    if (opts.selected) classes.push('is-selected');
    if (opts.mini) classes.push('card-mini');
    if (card.rankIndex === 12) classes.push('is-pig-card');
    if (card.power === 0) classes.push('is-three-spades');
    el.className = classes.join(' ');
    el.dataset.power = String(card.power);

    // Góc trên trái
    const topCorner = document.createElement('div');
    topCorner.className = 'card-corner corner-top';
    topCorner.innerHTML = `<span class="card-rank">${card.rankLabel}</span><span class="card-suit-small">${card.suitSymbol}</span>`;

    // Nghệ thuật giữa mặt bài
    const centerArt = document.createElement('div');
    centerArt.className = 'card-center-art';
    if (card.rankCode === 'J' || card.rankCode === 'Q' || card.rankCode === 'K') {
      const crown = COURT_CROWNS[card.rankCode] || '♛';
      centerArt.innerHTML = `
        <div class="card-court-box">
          <span class="court-crown">${crown}</span>
          <span class="court-letter">${card.rankLabel}</span>
          <span class="court-suit">${card.suitSymbol}</span>
        </div>
      `;
    } else {
      centerArt.innerHTML = `<span class="card-big-pip">${card.suitSymbol}</span>`;
    }

    // Góc dưới phải
    const bottomCorner = document.createElement('div');
    bottomCorner.className = 'card-corner corner-bottom';
    bottomCorner.innerHTML = `<span class="card-rank">${card.rankLabel}</span><span class="card-suit-small">${card.suitSymbol}</span>`;

    el.appendChild(topCorner);
    el.appendChild(centerArt);
    el.appendChild(bottomCorner);

    if (opts.selectable && typeof opts.onClick === 'function') {
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        opts.onClick(card, el);
      });
    }

    return el;
  }

  /**
   * Chuyển đổi chỉ số ghế tuyệt đối (0..3) sang vị trí hiển thị tương đối ('bottom'=0, 'right'=1, 'top'=2, 'left'=3)
   * sao cho người chơi hiện tại luôn ngồi ở phía Dưới (0).
   */
  function seatToVisualPos(seatIndex, mySeatIndex) {
    return (seatIndex - mySeatIndex + 4) % 4;
  }

  /**
   * Cập nhật hiển thị 4 khung người chơi xung quanh bàn
   */
  function renderSeats(viewState) {
    const { seats, currentTurnSeat, mySeat, difficultyLabel, roomMode, roomCode } = viewState;

    // Cập nhật tiêu đề phòng trên thanh header
    const roomBadge = document.getElementById('room-badge');
    const rulePill = document.getElementById('rule-status-pill');
    if (roomBadge) {
      if (roomMode === 'solo') {
        roomBadge.textContent = 'BÀN ĐƠN #108';
        roomBadge.classList.remove('online-active');
      } else {
        roomBadge.textContent = `BÀN BẠN BÈ #${roomCode}`;
        roomBadge.classList.add('online-active');
      }
    }
    if (rulePill) {
      rulePill.textContent = `${viewState.ruleSetLabel} • Bot: ${difficultyLabel}`;
    }

    // Cập nhật HUD lượt hiện tại góc trên bàn
    const turnHud = document.getElementById('table-turn-hud');
    if (turnHud) {
      const activePlayer = seats[currentTurnSeat];
      const activeName = activePlayer ? activePlayer.name : '---';
      turnHud.innerHTML = `Ván <strong>#${viewState.roundNumber}</strong> • Đang tới lượt: <strong>${escapeHtml(activeName)}</strong>`;
    }

    for (let s = 0; s < 4; s++) {
      const p = seats[s];
      const visualPos = seatToVisualPos(s, mySeat);
      const posName = POS_NAMES[visualPos];
      const slot = document.querySelector(`.seat-slot[data-pos="${posName}"]`);
      if (!slot || !p) continue;

      slot.classList.toggle('is-active-turn', viewState.phase === 'PLAYING' && currentTurnSeat === s);

      const avatarImg = slot.querySelector('.avatar-frame img');
      if (avatarImg && avatarImg.getAttribute('src') !== p.avatar) {
        avatarImg.setAttribute('src', p.avatar);
      }

      const nameEl = slot.querySelector('.player-name');
      if (nameEl) nameEl.textContent = p.name;

      const roleEl = slot.querySelector('.player-role-tag');
      if (roleEl) {
        if (s === mySeat) {
          roleEl.textContent = `Bạn • Giọng ${p.voiceProfile.gender === 'female' ? 'Nữ' : 'Nam'}`;
        } else if (p.isBot) {
          roleEl.textContent = `Máy (${difficultyLabel}) • ${p.voiceProfile.label || 'Miền Nam'}`;
        } else {
          roleEl.textContent = 'Bạn bè trực tuyến';
        }
      }

      const scoreEl = slot.querySelector('.player-score');
      if (scoreEl) {
        scoreEl.textContent = `${p.funScore} điểm vui`;
      }

      const countBadge = slot.querySelector('.card-count-badge');
      const countNum = slot.querySelector('.card-count-num');
      if (countNum) countNum.textContent = String(p.cardCount);
      if (countBadge) {
        countBadge.classList.toggle('danger-one', p.cardCount === 1 && viewState.phase === 'PLAYING');
      }

      // Con dấu BỎ LƯỢT hoặc XẾP HẠNG TỚI
      const stampEl = slot.querySelector('.seat-status-stamp');
      if (stampEl) {
        stampEl.className = 'seat-status-stamp';
        stampEl.textContent = '';
        if (p.finishRank > 0) {
          const rankLabels = { 1: 'TỚI NHẤT!', 2: 'VỀ NHÌ', 3: 'VỀ BA', 4: 'VỀ BÉT' };
          stampEl.classList.add('stamp-rank');
          stampEl.textContent = rankLabels[p.finishRank] || `HẠNG ${p.finishRank}`;
        } else if (p.hasPassed && viewState.phase === 'PLAYING') {
          stampEl.classList.add('stamp-pass');
          stampEl.textContent = 'BỎ LƯỢT';
        }
      }
    }
  }

  /**
   * Vẽ 13 lá bài trên tay người chơi dưới cùng
   */
  function renderPlayerHand(hand, selectedPowersSet, onToggleCard) {
    const container = document.getElementById('player-hand');
    if (!container) return;
    container.innerHTML = '';

    // Điều chỉnh khoảng cách chồng bài mượt mà theo số lượng lá còn lại
    const overlapPx = hand.length > 10 ? -30 : hand.length > 7 ? -22 : -14;

    hand.forEach((card, index) => {
      const isSelected = selectedPowersSet.has(card.power);
      const cardEl = createCardElement(card, {
        selectable: true,
        selected: isSelected,
        onClick: onToggleCard
      });
      if (index > 0) {
        cardEl.style.marginLeft = `${overlapPx}px`;
      }
      container.appendChild(cardEl);
    });
  }

  /**
   * Vẽ các lá bài vừa đánh ra giữa bàn (kèm lớp bài trước đó nằm mờ phía dưới)
   */
  function renderCenterTable(currentCombo, previousCombo, lastActorName) {
    const prevZone = document.getElementById('previous-trick-cards');
    const curZone = document.getElementById('current-trick-cards');
    const captionEl = document.getElementById('trick-owner-caption');

    if (prevZone) {
      prevZone.innerHTML = '';
      if (previousCombo && Array.isArray(previousCombo.cards)) {
        previousCombo.cards.forEach((c) => {
          prevZone.appendChild(createCardElement(c, { selectable: false }));
        });
      }
    }

    if (curZone) {
      curZone.innerHTML = '';
      if (currentCombo && Array.isArray(currentCombo.cards)) {
        currentCombo.cards.forEach((c, idx) => {
          const el = createCardElement(c, { selectable: false });
          const tilt = ((idx - (currentCombo.cards.length - 1) / 2) * 2.2).toFixed(1);
          el.style.transform = `rotate(${tilt}deg)`;
          curZone.appendChild(el);
        });
      }
    }

    if (captionEl) {
      if (currentCombo && lastActorName) {
        captionEl.textContent = `${lastActorName}: ${currentCombo.spokenText.replace('!', '')}`;
      } else {
        captionEl.textContent = '';
      }
    }
  }

  /**
   * Cập nhật thanh nhắc nhở hợp lệ & trạng thái 5 nút điều khiển dưới bàn
   */
  function updateActionControls(controlState) {
    const feedbackBar = document.getElementById('hand-feedback-bar');
    const btnPlay = document.getElementById('btn-play');
    const btnPass = document.getElementById('btn-pass');
    const btnHint = document.getElementById('btn-hint');
    const btnSort = document.getElementById('btn-sort');
    const btnRestart = document.getElementById('btn-restart');

    if (feedbackBar) {
      feedbackBar.textContent = controlState.feedbackText;
      feedbackBar.className = 'hand-feedback-bar';
      if (controlState.feedbackTone === 'valid') feedbackBar.classList.add('is-valid');
      else if (controlState.feedbackTone === 'invalid') feedbackBar.classList.add('is-invalid');
    }

    if (btnPlay) btnPlay.disabled = !controlState.canPlay;
    if (btnPass) btnPass.disabled = !controlState.canPass;
    if (btnHint) btnHint.disabled = !controlState.canHint;
    if (btnSort) btnSort.disabled = !controlState.canSort;
    if (btnRestart) btnRestart.disabled = !controlState.canRestart;
  }

  /**
   * Hiển thị bảng Tổng Kết Ván Bài (Lật toàn bộ bài còn lại của 4 người chơi + chi tiết chặt heo / thối heo / cóng)
   */
  function showRoundResultDialog(summary) {
    const titleEl = document.getElementById('result-headline');
    const subEl = document.getElementById('result-subline');
    const tbody = document.getElementById('result-tbody');
    const chopLogEl = document.getElementById('result-chop-log');

    if (titleEl) titleEl.textContent = summary.headline;
    if (subEl) subEl.textContent = summary.subline;

    if (tbody) {
      tbody.innerHTML = '';
      summary.rows.forEach((row) => {
        const tr = document.createElement('tr');

        // Cột tên
        const tdName = document.createElement('td');
        tdName.innerHTML = `<strong>${escapeHtml(row.name)}</strong><div style="font-size:11px;color:#d7c29e">${escapeHtml(row.statusLabel)}</div>`;

        // Cột bài còn lại (lật ngửa minh bạch)
        const tdCards = document.createElement('td');
        if (row.remainingCards && row.remainingCards.length > 0) {
          const wrap = document.createElement('div');
          wrap.style.display = 'flex';
          wrap.style.alignItems = 'center';
          row.remainingCards.forEach((c) => {
            wrap.appendChild(createCardElement(c, { mini: true }));
          });
          tdCards.appendChild(wrap);
        } else {
          tdCards.innerHTML = '<span style="color:#55efc4;font-weight:800">Hết bài (0 lá)</span>';
        }

        // Cột ghi chú phạt / thưởng
        const tdNotes = document.createElement('td');
        tdNotes.textContent = row.notesText || '—';

        // Cột biến động điểm vui
        const tdDelta = document.createElement('td');
        const sign = row.deltaScore > 0 ? '+' : '';
        tdDelta.className = row.deltaScore >= 0 ? 'score-plus' : 'score-minus';
        tdDelta.textContent = `${sign}${row.deltaScore} đ`;

        tr.appendChild(tdName);
        tr.appendChild(tdCards);
        tr.appendChild(tdNotes);
        tr.appendChild(tdDelta);
        tbody.appendChild(tr);
      });
    }

    if (chopLogEl) {
      if (summary.chopEvents && summary.chopEvents.length > 0) {
        chopLogEl.style.display = 'block';
        chopLogEl.innerHTML =
          '<strong>Lịch sử chặt hàng trong ván:</strong><br>' +
          summary.chopEvents.map((e) => `• ${escapeHtml(e)}`).join('<br>');
      } else {
        chopLogEl.style.display = 'none';
        chopLogEl.innerHTML = '';
      }
    }

    openModal('result-dialog');
  }

  /**
   * Vẽ bảng danh sách 79 câu thu âm MP3 & công cụ nghe thử / thu Micro trực tiếp
   */
  function renderVoiceStudioTable(filterCategory) {
    const tbody = document.getElementById('voice-studio-tbody');
    const summaryEl = document.getElementById('voice-engine-summary');
    if (!tbody) return;

    const status = TLMN.Voice.getStatusSummary();
    if (summaryEl) {
      summaryEl.textContent =
        `Giọng Nam dự phòng: ${status.maleVoiceName} | Giọng Nữ dự phòng: ${status.femaleVoiceName}` +
        (status.customRecordedCount > 0 ? ` | Đã tự thu: ${status.customRecordedCount} câu` : '');
    }

    const lines = TLMN.VoiceManifest.VOICE_LINES.filter(
      (item) => !filterCategory || filterCategory === 'ALL' || item.category === filterCategory
    );

    tbody.innerHTML = '';
    lines.forEach((item, idx) => {
      const tr = document.createElement('tr');
      const hasMaleRec = TLMN.Voice.hasCustomClip('male', item.key);
      const hasFemaleRec = TLMN.Voice.hasCustomClip('female', item.key);

      tr.innerHTML = `
        <td>${idx + 1}</td>
        <td>${escapeHtml(item.category)}</td>
        <td><code>${escapeHtml(item.key)}.mp3</code></td>
        <td><strong>“${escapeHtml(item.text)}”</strong></td>
        <td>
          <button type="button" class="mini-btn" data-test-voice="male" data-key="${item.key}">▶ Nam${hasMaleRec ? ' ★' : ''}</button>
          <button type="button" class="mini-btn" data-test-voice="female" data-key="${item.key}">▶ Nữ${hasFemaleRec ? ' ★' : ''}</button>
          <button type="button" class="mini-btn" data-rec-voice="male" data-key="${item.key}" title="Thu âm giọng Nam bằng Micro">🎙 Thu Nam</button>
          <button type="button" class="mini-btn" data-rec-voice="female" data-key="${item.key}" title="Thu âm giọng Nữ bằng Micro">🎙 Thu Nữ</button>
        </td>
      `;
      tbody.appendChild(tr);
    });

    tbody.querySelectorAll('[data-test-voice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const gender = btn.getAttribute('data-test-voice');
        const key = btn.getAttribute('data-key');
        const entry = TLMN.VoiceManifest.VOICE_MAP[key];
        TLMN.Voice.speakSequence(
          { key, text: entry ? entry.text : '' },
          { gender, pitch: gender === 'female' ? 1.22 : 0.96, rate: 1.18 }
        );
      });
    });

    tbody.querySelectorAll('[data-rec-voice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const gender = btn.getAttribute('data-rec-voice');
        const key = btn.getAttribute('data-key');
        toggleMicRecording(btn, gender, key, filterCategory);
      });
    });
  }

  function toggleMicRecording(btnEl, gender, clipKey, currentFilter) {
    if (activeMediaRecorder && activeMediaRecorder.state === 'recording') {
      activeMediaRecorder.stop();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      global.alert('Trình duyệt không hỗ trợ thu âm Micro trực tiếp hoặc chưa cấp quyền Micro.');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        const chunks = [];
        const recorder = new MediaRecorder(stream);
        activeMediaRecorder = recorder;
        recordingBtnEl = btnEl;
        btnEl.classList.add('recording-now');
        btnEl.textContent = '⏹ Dừng (Đang thu...)';

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          activeMediaRecorder = null;
          if (recordingBtnEl) recordingBtnEl.classList.remove('recording-now');
          if (chunks.length > 0) {
            const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
            TLMN.Voice.saveCustomClip(gender, clipKey, blob);
            renderVoiceStudioTable(currentFilter);
            TLMN.Voice.speakSequence({ key: clipKey }, { gender, pitch: 1.0, rate: 1.15 });
          }
        };

        recorder.start();
        // Tự dừng sau 1.6 giây để câu đọc bài luôn gọn, dứt khoát
        global.setTimeout(() => {
          if (recorder.state === 'recording') {
            recorder.stop();
          }
        }, 1600);
      })
      .catch(() => {
        global.alert('Không thể mở Micro. Vui lòng kiểm tra quyền truy cập Micro của trình duyệt.');
      });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  TLMN.UI = {
    initDialogs,
    openModal,
    closeModal,
    createCardElement,
    seatToVisualPos,
    renderSeats,
    renderPlayerHand,
    renderCenterTable,
    updateActionControls,
    showRoundResultDialog,
    renderVoiceStudioTable
  };
})(window);
