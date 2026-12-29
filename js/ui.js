/**
 * Module Giao Diện Người Dùng (UI) — Tiến Lên Miền Nam Phong Cách BigMax 2010–2016
 * - Vẽ lá bài Tây 52 lá truyền thống rõ nét (Jumbo Index + khung hoàng gia J, Q, K)
 * - Hỗ trợ Click chọn bài, Kéo chuột/chạm lướt chọn nhiều lá liên tiếp & Bấm đúp (Double-click) chọn cả bộ
 * - Hiển thị thanh danh sách người trong phòng Online trực tiếp trên bàn (#live-room-bar) & thông báo nổi (#portal-toast)
 * - Quản lý các hộp thoại <dialog> chuẩn HTML5
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});
  const POS_NAMES = ['bottom', 'right', 'top', 'left'];
  const COURT_CROWNS = { J: '⚔', Q: '♛', K: '♚' };

  let activeMediaRecorder = null;
  let recordingBtnEl = null;
  let toastTimerId = null;

  // Trạng thái kéo lướt chuột / ngón tay chọn nhiều lá bài
  let handGesturesBound = false;
  let currentHandCallbacks = {
    onToggleCard: null,
    onSetCardSelected: null,
    onDoubleClickCard: null
  };
  const dragSelect = {
    active: false,
    startPower: -1,
    targetSelected: true,
    didSweepMultiple: false,
    touchedPowers: new Set(),
    suppressClickUntil: 0
  };

  // Trạng thái khung hiển thị thực tế (tự xoay ngang trên điện thoại cầm dọc & né toàn bộ thanh trình duyệt)
  let viewportBound = false;
  const stageMetrics = {
    stageW: 1280,
    stageH: 720,
    isRotated90: false,
    isCompact: false,
    isUltraCompact: false
  };

  function syncViewportMetrics() {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const vv = global.visualViewport;

    const vw = Math.max(240, Math.round(vv ? vv.width : global.innerWidth || 1024));
    const vh = Math.max(240, Math.round(vv ? vv.height : global.innerHeight || 768));
    const offsetTop = Math.round(vv ? vv.offsetTop : 0);
    const offsetLeft = Math.round(vv ? vv.offsetLeft : 0);

    root.style.setProperty('--vvw', `${vw}px`);
    root.style.setProperty('--vvh', `${vh}px`);
    root.style.setProperty('--vv-top', `${offsetTop}px`);
    root.style.setProperty('--vv-left', `${offsetLeft}px`);

    const activeTag = (document.activeElement && document.activeElement.tagName) || '';
    const isTypingInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
    if (isTypingInput && stageMetrics.stageW > 0 && stageMetrics.stageH > 0) {
      return;
    }

    const layoutW = global.innerWidth || vw;
    const layoutH = global.innerHeight || vh;
    // Khi mở trên điện thoại cầm dọc bình thường -> Mặc định đặt bàn chơi nằm ngang 90 độ luôn, khỏi cần xoay máy!
    const shouldRotate90 = layoutH > layoutW && Math.min(layoutW, layoutH) <= 920;

    const stageW = shouldRotate90 ? vh : vw;
    const stageH = shouldRotate90 ? vw : vh;
    const centerX = offsetLeft + vw / 2;
    const centerY = offsetTop + vh / 2;

    const isCompact = stageH <= 540 || stageW <= 960;
    const isUltraCompact = stageH <= 355;
    const hasCoarsePointer = Boolean(
      global.matchMedia && global.matchMedia('(hover: none) and (pointer: coarse)').matches
    );
    const isMobileStage =
      shouldRotate90 ||
      stageW <= 960 ||
      (hasCoarsePointer && Math.min(stageW, stageH) <= 560);

    stageMetrics.stageW = stageW;
    stageMetrics.stageH = stageH;
    stageMetrics.isRotated90 = shouldRotate90;
    stageMetrics.isCompact = isCompact;
    stageMetrics.isUltraCompact = isUltraCompact;
    stageMetrics.isMobileStage = isMobileStage;

    root.style.setProperty('--stage-w', `${stageW}px`);
    root.style.setProperty('--stage-h', `${stageH}px`);
    root.style.setProperty('--stage-center-x', `${centerX}px`);
    root.style.setProperty('--stage-center-y', `${centerY}px`);

    root.classList.toggle('force-landscape-rotate', shouldRotate90);
    root.classList.toggle('is-compact-stage', isCompact);
    root.classList.toggle('is-ultra-compact-stage', isUltraCompact);
    root.classList.toggle('is-mobile-stage', isMobileStage);
  }

  function initResponsiveViewport() {
    if (viewportBound || typeof document === 'undefined') return;
    viewportBound = true;

    syncViewportMetrics();

    const onResize = () => {
      syncViewportMetrics();
      global.setTimeout(syncViewportMetrics, 120);
    };

    global.addEventListener('resize', onResize);
    global.addEventListener('orientationchange', onResize);
    if (global.visualViewport) {
      global.visualViewport.addEventListener('resize', syncViewportMetrics);
      global.visualViewport.addEventListener('scroll', syncViewportMetrics);
    }
    document.addEventListener('focusout', () => {
      global.setTimeout(syncViewportMetrics, 140);
    });

    // Nút Toàn màn hình (ẩn hết thanh địa chỉ trình duyệt trên Android / Máy tính)
    const fsBtn = document.getElementById('btn-fullscreen');
    if (fsBtn) {
      const docEl = document.documentElement;
      const canFs = Boolean(docEl.requestFullscreen || docEl.webkitRequestFullscreen);
      if (!canFs) {
        fsBtn.hidden = true;
      } else {
        fsBtn.addEventListener('click', () => {
          const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
          if (!isFs) {
            const req = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
            if (req) {
              Promise.resolve(req.call(docEl))
                .then(() => {
                  if (global.screen && global.screen.orientation && global.screen.orientation.lock) {
                    global.screen.orientation.lock('landscape').catch(() => {});
                  }
                  onResize();
                })
                .catch(() => {});
            }
          } else {
            const exit = document.exitFullscreen || document.webkitExitFullscreen;
            if (exit) Promise.resolve(exit.call(document)).catch(() => {});
          }
        });
      }
    }
  }

  /**
   * Khởi tạo hỗ trợ đóng hộp thoại khi click ra ngoài backdrop cho trình duyệt chưa hỗ trợ `closedby="any"`
   */
  function initDialogs() {
    initResponsiveViewport();
    const allDialogs = document.querySelectorAll('dialog.retro-dialog');
    allDialogs.forEach((dlg) => {
      dlg.addEventListener('close', () => {
        dlg.returnValue = '';
      });

      // Đảm bảo vuốt cuộn dọc trong .dialog-body luôn mượt trên mọi trình duyệt di động / WebView kể cả khi xoay 90 độ
      const body = dlg.querySelector('.dialog-body');
      if (body) {
        let touchStartX = 0;
        let touchStartY = 0;
        let startScrollTop = 0;
        let trackingTouch = false;
        let nativeHandled = false;

        body.addEventListener(
          'touchstart',
          (e) => {
            if (!stageMetrics.isRotated90 || e.touches.length !== 1) {
              trackingTouch = false;
              return;
            }
            if (e.target && e.target.closest && e.target.closest('input[type="range"]')) {
              trackingTouch = false;
              return;
            }
            if (body.scrollHeight <= body.clientHeight + 1) {
              trackingTouch = false;
              return;
            }
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
            startScrollTop = body.scrollTop;
            trackingTouch = true;
            nativeHandled = false;
          },
          { passive: true }
        );

        body.addEventListener(
          'touchmove',
          (e) => {
            if (!trackingTouch || !stageMetrics.isRotated90 || e.touches.length !== 1 || nativeHandled) {
              return;
            }
            const dx = e.touches[0].clientX - touchStartX;
            const dy = e.touches[0].clientY - touchStartY;
            if (Math.abs(body.scrollTop - startScrollTop) > 1.5) {
              nativeHandled = true;
              return;
            }
            if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
              body.scrollTop = startScrollTop + dx;
              startScrollTop = body.scrollTop;
              touchStartX = e.touches[0].clientX;
              touchStartY = e.touches[0].clientY;
            }
          },
          { passive: true }
        );
      }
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
      const body = dlg.querySelector('.dialog-body');
      if (body) {
        body.scrollTop = 0;
      }
    }
  }

  function closeModal(dialogId) {
    const dlg = document.getElementById(dialogId);
    if (dlg && dlg.open) {
      dlg.close();
    }
  }

  /**
   * Hiển thị thông báo nổi trực tiếp trên màn hình (kết nối, rớt mạng, tự nối lại, bạn mới vào phòng)
   */
  function showToast(message, tone) {
    const toastEl = document.getElementById('portal-toast');
    if (!toastEl || !message) return;

    if (toastTimerId) {
      global.clearTimeout(toastTimerId);
      toastTimerId = null;
    }

    toastEl.textContent = message;
    toastEl.className = `portal-toast is-visible tone-${tone || 'info'}`;

    toastTimerId = global.setTimeout(() => {
      toastEl.classList.remove('is-visible');
    }, 3600);
  }

  /**
   * Hiển thị thanh thông tin ai đang ở trong phòng ngay trên bàn chơi (Mục #9)
   */
  function renderLiveRoomBar(roomInfo) {
    const bar = document.getElementById('live-room-bar');
    const connDot = document.getElementById('live-room-conn-badge');
    const codeText = document.getElementById('live-room-code-text');
    const membersWrap = document.getElementById('live-room-members');
    if (!bar) return;

    if (!roomInfo || roomInfo.mode === 'solo') {
      bar.hidden = true;
      return;
    }

    bar.hidden = false;

    if (connDot) {
      const stateLabels = {
        connected: { text: 'Đã kết nối', cls: 'conn-ok' },
        connecting: { text: 'Đang nối...', cls: 'conn-wait' },
        reconnecting: { text: 'Đang tự nối lại...', cls: 'conn-wait' },
        disconnected: { text: 'Mất kết nối', cls: 'conn-err' }
      };
      const st = stateLabels[roomInfo.connectionState] || stateLabels.connected;
      connDot.textContent = st.text;
      connDot.className = `live-conn-pill ${st.cls}`;
    }

    if (codeText) {
      codeText.textContent = `#${roomInfo.roomCode}`;
    }

    if (membersWrap && Array.isArray(roomInfo.members)) {
      membersWrap.innerHTML = '';
      roomInfo.members.forEach((m) => {
        const chip = document.createElement('span');
        chip.className =
          'room-member-chip' +
          (m.isWaiting ? ' is-waiting' : '') +
          (m.isBot ? ' is-bot' : '') +
          (m.isMe ? ' is-me' : '');
        const prefix = m.isHost ? '👑 ' : m.isWaiting ? '⏳ ' : m.isBot ? '🤖 ' : '🟢 ';
        const suffix = m.isWaiting ? ' (Chờ ván sau)' : m.isMe ? ' (Bạn)' : '';
        chip.textContent = `${prefix}${m.name}${suffix}`;
        membersWrap.appendChild(chip);
      });
    }
  }

  /**
   * Tạo phần tử DOM cho một lá bài Tây truyền thống
   */
  function createCardElement(card, options) {
    const opts = Object.assign(
      { selectable: false, selected: false, mini: false, onClick: null, onDoubleClick: null },
      options
    );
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

    const topCorner = document.createElement('div');
    topCorner.className = 'card-corner corner-top';
    topCorner.innerHTML = `<span class="card-rank">${card.rankLabel}</span><span class="card-suit-small">${card.suitSymbol}</span>`;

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

    const bottomCorner = document.createElement('div');
    bottomCorner.className = 'card-corner corner-bottom';
    bottomCorner.innerHTML = `<span class="card-rank">${card.rankLabel}</span><span class="card-suit-small">${card.suitSymbol}</span>`;

    el.appendChild(topCorner);
    el.appendChild(centerArt);
    el.appendChild(bottomCorner);

    if (opts.selectable) {
      if (typeof opts.onClick === 'function') {
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (Date.now() < dragSelect.suppressClickUntil) {
            return; // Đã chọn qua thao tác kéo lướt nhiều lá
          }
          opts.onClick(card, el);
        });
      }
      if (typeof opts.onDoubleClick === 'function') {
        el.addEventListener('dblclick', (ev) => {
          ev.stopPropagation();
          ev.preventDefault();
          opts.onDoubleClick(card, el);
        });
      }
    }

    return el;
  }

  /**
   * Gắn sự kiện kéo chuột / lướt ngón tay qua nhiều lá bài để chọn nhanh một lần
   */
  function ensureHandDragSelectionBound(container) {
    if (handGesturesBound || !container) return;
    handGesturesBound = true;

    container.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const cardEl = e.target && e.target.closest ? e.target.closest('.playing-card[data-power]') : null;
      if (!cardEl || !container.contains(cardEl)) return;

      const power = Number(cardEl.dataset.power);
      if (Number.isNaN(power)) return;

      dragSelect.active = true;
      dragSelect.startPower = power;
      dragSelect.targetSelected = !cardEl.classList.contains('is-selected');
      dragSelect.didSweepMultiple = false;
      dragSelect.touchedPowers.clear();
    });

    container.addEventListener(
      'touchmove',
      (e) => {
        if (dragSelect.active && dragSelect.didSweepMultiple) {
          e.preventDefault();
        }
      },
      { passive: false }
    );

    global.addEventListener('pointermove', (e) => {
      if (!dragSelect.active) return;
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const cardEl = hit && hit.closest ? hit.closest('#player-hand .playing-card[data-power]') : null;
      if (!cardEl) return;

      const power = Number(cardEl.dataset.power);
      if (Number.isNaN(power)) return;

      if (power !== dragSelect.startPower && !dragSelect.didSweepMultiple) {
        dragSelect.didSweepMultiple = true;
        dragSelect.touchedPowers.add(dragSelect.startPower);
        if (typeof currentHandCallbacks.onSetCardSelected === 'function') {
          currentHandCallbacks.onSetCardSelected(dragSelect.startPower, dragSelect.targetSelected, true);
        }
      }

      if (dragSelect.didSweepMultiple && !dragSelect.touchedPowers.has(power)) {
        dragSelect.touchedPowers.add(power);
        if (typeof currentHandCallbacks.onSetCardSelected === 'function') {
          currentHandCallbacks.onSetCardSelected(power, dragSelect.targetSelected, false);
        }
      }
    });

    const endDrag = () => {
      if (!dragSelect.active) return;
      if (dragSelect.didSweepMultiple) {
        dragSelect.suppressClickUntil = Date.now() + 220;
      }
      dragSelect.active = false;
      dragSelect.didSweepMultiple = false;
      dragSelect.touchedPowers.clear();
    };

    global.addEventListener('pointerup', endDrag);
    global.addEventListener('pointercancel', endDrag);
  }

  function seatToVisualPos(seatIndex, mySeatIndex) {
    return (seatIndex - mySeatIndex + 4) % 4;
  }

  /**
   * Cập nhật hiển thị 4 khung người chơi xung quanh bàn
   */
  function renderSeats(viewState) {
    const { seats, currentTurnSeat, mySeat, roomMode, roomCode } = viewState;

    const roomBadge = document.getElementById('room-badge');
    const rulePill = document.getElementById('rule-status-pill');
    if (roomBadge) {
      if (roomMode === 'solo') {
        roomBadge.hidden = true;
        roomBadge.textContent = '';
        roomBadge.classList.remove('online-active');
        if (roomBadge.parentElement) roomBadge.parentElement.hidden = true;
      } else {
        roomBadge.hidden = false;
        roomBadge.textContent = `#${roomCode}`;
        roomBadge.classList.add('online-active');
        if (roomBadge.parentElement) roomBadge.parentElement.hidden = false;
      }
    }
    if (rulePill) {
      rulePill.hidden = true;
      rulePill.textContent = '';
    }

    const turnHud = document.getElementById('table-turn-hud');
    if (turnHud) {
      if (viewState.phase === 'WAITING_START' || viewState.phase === 'IDLE') {
        turnHud.hidden = true;
        turnHud.innerHTML = '';
      } else {
        turnHud.hidden = false;
        const activePlayer = seats[currentTurnSeat];
        const activeName = activePlayer ? activePlayer.name : '---';
        turnHud.innerHTML = `Ván <strong>#${viewState.roundNumber}</strong> • <strong>${escapeHtml(activeName)}</strong>`;
      }
    }

    const tableTimeoutEl = document.getElementById('table-turn-timeout');
    if (tableTimeoutEl) {
      tableTimeoutEl.disabled = roomMode === 'guest';
      if (viewState.turnTimeoutSec) {
        tableTimeoutEl.value = String(viewState.turnTimeoutSec);
      }
    }

    const tableNoPigEl = document.getElementById('table-no-pig-last');
    if (tableNoPigEl) {
      tableNoPigEl.disabled = roomMode === 'guest';
      tableNoPigEl.checked = Boolean(viewState.noPigLast);
    }

    for (let s = 0; s < 4; s++) {
      const p = seats[s];
      const visualPos = seatToVisualPos(s, mySeat);
      const posName = POS_NAMES[visualPos];
      const slot = document.querySelector(`.seat-slot[data-pos="${posName}"]`);
      if (!slot || !p) continue;

      const isFinished = viewState.phase === 'FINISHED';
      const isActiveTurn = viewState.phase === 'PLAYING' && currentTurnSeat === s;
      slot.classList.toggle('is-active-turn', isActiveTurn);
      slot.classList.toggle('is-finished-round', isFinished);

      const turnBadgeEl = slot.querySelector('.turn-badge-indicator');
      if (turnBadgeEl) {
        const baseLabel = s === mySeat ? 'LƯỢT BẠN' : 'ĐANG ĐÁNH';
        const sec = Math.max(0, Math.ceil(Number(viewState.turnRemainingSec) || 0));
        if (isActiveTurn && sec > 0) {
          turnBadgeEl.textContent = `${baseLabel} • ${sec}s`;
          turnBadgeEl.classList.toggle('is-urgent', sec <= 5);
        } else {
          turnBadgeEl.textContent = baseLabel;
          turnBadgeEl.classList.remove('is-urgent');
        }
      }

      const avatarImg = slot.querySelector('.avatar-frame img');
      if (avatarImg && avatarImg.getAttribute('src') !== p.avatar) {
        avatarImg.setAttribute('src', p.avatar);
      }

      const nameEl = slot.querySelector('.player-name');
      if (nameEl) nameEl.textContent = p.name;

      const roleEl = slot.querySelector('.player-role-tag');
      if (roleEl) {
        if (s === mySeat && p.waitingNextRound) {
          roleEl.textContent = 'Chờ ván sau';
        } else if (p.waitingHumanName) {
          roleEl.textContent = `${p.waitingHumanName} chờ ván sau`;
        } else {
          roleEl.textContent = '';
        }
      }

      const scoreEl = slot.querySelector('.player-score');
      if (scoreEl) {
        scoreEl.textContent = `${p.funScore}`;
      }

      const countBadge = slot.querySelector('.card-count-badge');
      const countNum = slot.querySelector('.card-count-num');
      if (countNum) countNum.textContent = String(p.cardCount);
      if (countBadge) {
        countBadge.classList.toggle('danger-one', p.cardCount === 1 && viewState.phase === 'PLAYING');
      }

      const stampEl = slot.querySelector('.seat-status-stamp');
      if (stampEl) {
        stampEl.className = 'seat-status-stamp';
        stampEl.textContent = '';
        if (isFinished && p.roundStamp) {
          stampEl.classList.add(p.roundStampIsPenalty ? 'stamp-pass' : 'stamp-rank');
          stampEl.textContent = p.roundStamp;
        } else if (p.finishRank > 0) {
          const rankLabels = { 1: 'TỚI NHẤT!', 2: 'VỀ NHÌ', 3: 'VỀ BA', 4: 'VỀ BÉT' };
          stampEl.classList.add('stamp-rank');
          stampEl.textContent = rankLabels[p.finishRank] || `HẠNG ${p.finishRank}`;
        } else if (p.hasPassed && viewState.phase === 'PLAYING') {
          stampEl.classList.add('stamp-pass');
          stampEl.textContent = 'BỎ LƯỢT';
        }
      }

      const deltaEl = slot.querySelector('.seat-round-delta');
      if (deltaEl) {
        if (isFinished && typeof p.roundDelta === 'number') {
          const sign = p.roundDelta > 0 ? '+' : '';
          deltaEl.className = `seat-round-delta ${p.roundDelta >= 0 ? 'is-plus' : 'is-minus'}`;
          deltaEl.textContent = p.roundTag
            ? `${sign}${p.roundDelta} • ${p.roundTag}`
            : `${sign}${p.roundDelta}`;
        } else {
          deltaEl.className = 'seat-round-delta';
          deltaEl.textContent = '';
        }
      }

      const revealedEl = slot.querySelector('.seat-revealed-hand');
      if (revealedEl) {
        if (
          isFinished &&
          posName !== 'bottom' &&
          Array.isArray(p.revealedCards) &&
          p.revealedCards.length > 0
        ) {
          const sig =
            (stageMetrics.isCompact ? 'C:' : 'D:') +
            p.revealedCards.map((c) => c.power).join(',');
          if (revealedEl.dataset.sig !== sig) {
            revealedEl.dataset.sig = sig;
            revealedEl.innerHTML = '';
            const len = p.revealedCards.length;
            const miniOverlap = stageMetrics.isCompact
              ? len > 9
                ? -15
                : len > 6
                ? -13
                : -9
              : len > 9
              ? -23
              : len > 6
              ? -18
              : -13;

            p.revealedCards.forEach((cardObj, idx) => {
              const cardNode = createCardElement(cardObj, { mini: true });
              cardNode.style.marginLeft = idx === 0 ? '0px' : `${miniOverlap}px`;
              cardNode.style.animationDelay = `${idx * 22}ms`;
              revealedEl.appendChild(cardNode);
            });
          }
        } else if (revealedEl.dataset.sig || revealedEl.childNodes.length > 0) {
          delete revealedEl.dataset.sig;
          revealedEl.innerHTML = '';
        }
      }
    }
  }

  /**
   * Vẽ các lá bài trên tay người chơi dưới cùng (tự co khoảng cách theo màn hình máy tính & điện thoại xoay ngang)
   */
  function renderPlayerHand(hand, selectedPowersSet, callbacks) {
    const container = document.getElementById('player-hand');
    if (!container) return;

    if (typeof callbacks === 'function') {
      currentHandCallbacks = {
        onToggleCard: callbacks,
        onSetCardSelected: null,
        onDoubleClickCard: null
      };
    } else {
      currentHandCallbacks = Object.assign(currentHandCallbacks, callbacks);
    }

    ensureHandDragSelectionBound(container);
    container.innerHTML = '';

    const baseOverlap = stageMetrics.isUltraCompact
      ? hand.length > 10
        ? -23
        : hand.length > 7
        ? -18
        : -12
      : stageMetrics.isCompact
      ? hand.length > 10
        ? -25
        : hand.length > 7
        ? -19
        : -13
      : hand.length > 10
      ? -30
      : hand.length > 7
      ? -22
      : -14;

    hand.forEach((card, index) => {
      const isSelected = selectedPowersSet.has(card.power);
      const cardEl = createCardElement(card, {
        selectable: true,
        selected: isSelected,
        onClick: currentHandCallbacks.onToggleCard,
        onDoubleClick: currentHandCallbacks.onDoubleClickCard
      });
      if (index > 0) {
        cardEl.style.marginLeft = `${baseOverlap}px`;
      }
      container.appendChild(cardEl);
    });
  }

  /**
   * Vẽ các lá bài vừa đánh ra giữa bàn & thông báo đếm ngược 5s chia ván tiếp theo
   */
  function renderCenterTable(currentCombo, previousCombo, lastActorName, endCountdownState) {
    const prevZone = document.getElementById('previous-trick-cards');
    const curZone = document.getElementById('current-trick-cards');
    const captionEl = document.getElementById('trick-owner-caption');
    const isEndCountdown = Boolean(endCountdownState && endCountdownState.active);

    if (prevZone) {
      prevZone.innerHTML = '';
      if (!isEndCountdown && previousCombo && Array.isArray(previousCombo.cards)) {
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
      if (isEndCountdown) {
        captionEl.classList.add('is-countdown');
        const sec = Math.max(0, Math.ceil(Number(endCountdownState.remainingSec) || 0));
        const prefix = endCountdownState.headline ? `${endCountdownState.headline} • ` : '';
        captionEl.textContent = sec > 0 ? `${prefix}Chia bài sau ${sec}s` : endCountdownState.headline || '';
      } else {
        captionEl.classList.remove('is-countdown');
        if (currentCombo && lastActorName) {
          captionEl.textContent = `${lastActorName}: ${currentCombo.spokenText.replace('!', '')}`;
        } else {
          captionEl.textContent = '';
        }
      }
    }
  }

  /**
   * Cập nhật nhanh chữ đếm ngược 5s -> 1s giữa bàn mà không vẽ lại các lá bài đang lật
   */
  function updateNextRoundCountdown(headline, remainingSec) {
    const captionEl = document.getElementById('trick-owner-caption');
    if (!captionEl) return;
    captionEl.classList.add('is-countdown');
    const sec = Math.max(0, Math.ceil(Number(remainingSec) || 0));
    const prefix = headline ? `${headline} • ` : '';
    captionEl.textContent = sec > 0 ? `${prefix}Chia bài sau ${sec}s` : headline || '';
  }

  /**
   * Cập nhật thanh nhắc nhở hợp lệ & trạng thái 5 nút điều khiển dưới bàn
   */
  function updateActionControls(controlState) {
    const feedbackBar = document.getElementById('hand-feedback-bar');
    const btnPlay = document.getElementById('btn-play');
    const btnPass = document.getElementById('btn-pass');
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
    if (btnSort) btnSort.disabled = !controlState.canSort;
    if (btnRestart) btnRestart.disabled = !controlState.canRestart;
  }

  /**
   * Hiển thị bảng Tổng Kết Ván Bài
   */
  function showRoundResultDialog(summary) {
    const titleEl = document.getElementById('result-headline');
    const subEl = document.getElementById('result-subline');
    const tbody = document.getElementById('result-tbody');
    const chopLogEl = document.getElementById('result-chop-log');

    if (titleEl) titleEl.textContent = summary.headline;
    if (subEl) {
      subEl.textContent = summary.subline || '';
      if (subEl.parentElement) {
        subEl.parentElement.hidden = !summary.subline;
      }
    }

    if (tbody) {
      tbody.innerHTML = '';
      summary.rows.forEach((row) => {
        const tr = document.createElement('tr');

        const tdName = document.createElement('td');
        tdName.innerHTML = `<strong>${escapeHtml(row.name)}</strong><div style="font-size:11px;color:#d7c29e">${escapeHtml(row.statusLabel)}</div>`;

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
          tdCards.innerHTML = '<span style="color:#55efc4;font-weight:800">Hết bài</span>';
        }

        const tdNotes = document.createElement('td');
        tdNotes.textContent = row.notesText || '—';

        const tdDelta = document.createElement('td');
        const sign = row.deltaScore > 0 ? '+' : '';
        tdDelta.className = row.deltaScore >= 0 ? 'score-plus' : 'score-minus';
        tdDelta.textContent = `${sign}${row.deltaScore}`;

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
          { gender, pitch: gender === 'female' ? 1.22 : 0.96, rate: 1.18, forceExactGender: true }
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
            TLMN.Voice.speakSequence({ key: clipKey }, { gender, pitch: 1.0, rate: 1.15, forceExactGender: true });
          }
        };

        recorder.start();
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

  /**
   * Hiển thị / ẩn nút BẮT ĐẦU VÁN CHƠI ở chính giữa bàn bài
   */
  function updateStartOverlay(overlayState) {
    const wrap = document.getElementById('table-start-overlay');
    const btn = document.getElementById('btn-start-game');
    const hint = document.getElementById('table-start-hint');
    if (!wrap) return;

    if (!overlayState || !overlayState.visible) {
      wrap.hidden = true;
      return;
    }

    wrap.hidden = false;
    if (btn) {
      btn.hidden = Boolean(overlayState.hideButton);
      btn.disabled = !overlayState.canStart;
      btn.textContent = overlayState.buttonLabel || '▶ BẮT ĐẦU';
    }
    if (hint) {
      hint.textContent = overlayState.hintText || '';
    }
  }

  /**
   * Cập nhật nhanh đồng hồ đếm ngược trên ghế đang tới lượt mà không vẽ lại bộ bài trên tay
   */
  function updateTurnCountdown(activeVisualPos, isMyTurn, remainingSec) {
    const posName = POS_NAMES[activeVisualPos];
    if (!posName) return;
    const slot = document.querySelector(`.seat-slot[data-pos="${posName}"]`);
    if (!slot) return;
    const turnBadgeEl = slot.querySelector('.turn-badge-indicator');
    if (!turnBadgeEl) return;

    const baseLabel = isMyTurn ? 'LƯỢT BẠN' : 'ĐANG ĐÁNH';
    const sec = Math.max(0, Math.ceil(Number(remainingSec) || 0));
    turnBadgeEl.textContent = sec > 0 ? `${baseLabel} • ${sec}s` : baseLabel;
    turnBadgeEl.classList.toggle('is-urgent', sec > 0 && sec <= 5);
  }

  if (typeof document !== 'undefined') {
    syncViewportMetrics();
  }

  TLMN.UI = {
    initDialogs,
    initResponsiveViewport,
    getStageMetrics: () => stageMetrics,
    openModal,
    closeModal,
    showToast,
    renderLiveRoomBar,
    updateStartOverlay,
    updateTurnCountdown,
    updateNextRoundCountdown,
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
