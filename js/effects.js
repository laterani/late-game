/**
 * Module Hiệu Ứng Hình Ảnh Phong Cách Game Bài Việt Nam Đời Cũ (2010–2016)
 * - Hoạt ảnh nhanh, gọn, rõ nét, không rườm rà 3D nặng nề:
 *   + Chia bài bay nhanh về 4 tụ
 *   + Lá bài bay từ vị trí tay người đánh ra giữa bàn
 *   + Chữ nổi: "ĐÔI HEO!", "TỨ QUÝ!" (vàng kim rực sáng), "BA ĐÔI THÔNG!", "BỐN ĐÔI THÔNG!", "CHẶT!" (vệt chém + rung bàn)
 *   + Dấu "BỎ LƯỢT" và bong bóng lời thoại
 *   + Pháo giấy chiến thắng khi "TỚI!" / "TỚI TRẮNG!"
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});

  const POS_NAMES = ['bottom', 'right', 'top', 'left'];
  let bannerTimeout = null;
  const bubbleTimeouts = {};
  const emoteTimeouts = {};

  function getLayer() {
    return document.getElementById('fx-layer');
  }

  function getTableEl() {
    return document.getElementById('poker-table');
  }

  function isForceRotated90() {
    return document.documentElement.classList.contains('force-landscape-rotate');
  }

  function screenDeltaToLocal(dxScreen, dyScreen) {
    if (isForceRotated90()) {
      return { x: dyScreen, y: -dxScreen };
    }
    return { x: dxScreen, y: dyScreen };
  }

  /**
   * Lấy tọa độ tâm của một vị trí ghế hiển thị ('bottom' | 'right' | 'top' | 'left')
   */
  function getSeatAnchorRect(visualPos) {
    const posName = POS_NAMES[visualPos] || 'bottom';
    if (posName === 'bottom') {
      const handEl = document.getElementById('player-hand');
      if (handEl) return handEl.getBoundingClientRect();
    }
    const seatEl = document.querySelector(`.seat-slot[data-pos="${posName}"] .avatar-frame`);
    if (seatEl) return seatEl.getBoundingClientRect();
    return { left: global.innerWidth / 2, top: global.innerHeight / 2, width: 60, height: 60 };
  }

  function getCenterPileRect() {
    const pile = document.getElementById('center-play-zone');
    if (pile) return pile.getBoundingClientRect();
    return { left: global.innerWidth / 2 - 40, top: global.innerHeight / 2 - 50, width: 80, height: 100 };
  }

  /**
   * Hoạt ảnh chia bài đầu ván (16 lá đại diện bay tốc độ cao về 4 ghế trong ~520ms)
   */
  function animateDeal(onComplete) {
    const layer = getLayer();
    if (!layer) {
      if (onComplete) onComplete();
      return;
    }

    const centerRect = getCenterPileRect();
    const startX = centerRect.left + centerRect.width / 2 - 26;
    const startY = centerRect.top + centerRect.height / 2 - 36;

    const totalVisualCards = 16;
    const stepMs = 26;

    for (let i = 0; i < totalVisualCards; i++) {
      const targetPos = i % 4;
      global.setTimeout(() => {
        const cardBack = document.createElement('div');
        cardBack.className = 'fx-flying-card-back';
        cardBack.style.left = `${startX}px`;
        cardBack.style.top = `${startY}px`;
        layer.appendChild(cardBack);

        if (i % 2 === 0) {
          TLMN.Audio.play('deal');
        }

        const dest = getSeatAnchorRect(targetPos);
        const destX = dest.left + dest.width / 2 - 26;
        const destY = dest.top + dest.height / 2 - 36;
        const dx = destX - startX;
        const dy = destY - startY;
        const rot = (targetPos - 1.5) * 18 + (isForceRotated90() ? 90 : 0);

        global.requestAnimationFrame(() => {
          cardBack.style.transform = `translate(${dx}px, ${dy}px) rotate(${rot}deg) scale(0.86)`;
          cardBack.style.opacity = '0.25';
        });

        global.setTimeout(() => {
          cardBack.remove();
        }, 230);
      }, i * stepMs);
    }

    global.setTimeout(() => {
      if (onComplete) onComplete();
    }, totalVisualCards * stepMs + 220);
  }

  /**
   * Hoạt ảnh lá bài bay từ ghế người đánh vào giữa bàn
   * @param {number} visualPos - 0 (dưới), 1 (phải), 2 (trên), 3 (trái)
   * @param {Array< DOMRect >|null} sourceRects - Tọa độ thực các lá vừa chọn (nếu là người chơi dưới)
   */
  function animatePlayToCenter(visualPos, sourceRects) {
    const centerZone = document.getElementById('current-trick-cards');
    if (!centerZone) return;

    const cardNodes = Array.from(centerZone.querySelectorAll('.playing-card'));
    if (cardNodes.length === 0) return;

    const fallbackAnchor = getSeatAnchorRect(visualPos);
    const originX = fallbackAnchor.left + fallbackAnchor.width / 2;
    const originY = fallbackAnchor.top + fallbackAnchor.height / 2;

    cardNodes.forEach((node, idx) => {
      const targetRect = node.getBoundingClientRect();
      let startX = originX - targetRect.width / 2;
      let startY = originY - targetRect.height / 2;

      if (Array.isArray(sourceRects) && sourceRects[idx]) {
        startX = sourceRects[idx].left;
        startY = sourceRects[idx].top;
      }

      const dxScreen = startX - targetRect.left;
      const dyScreen = startY - targetRect.top;
      const localDelta = screenDeltaToLocal(dxScreen, dyScreen);

      node.animate(
        [
          {
            transform: `translate(${localDelta.x}px, ${localDelta.y}px) scale(0.88) rotate(${(idx - cardNodes.length / 2) * 5}deg)`,
            opacity: 0.75
          },
          {
            transform: 'translate(0, 0) scale(1.05) rotate(0deg)',
            opacity: 1,
            offset: 0.78
          },
          {
            transform: 'translate(0, 0) scale(1) rotate(0deg)',
            opacity: 1
          }
        ],
        {
          duration: 210,
          easing: 'cubic-bezier(0.18, 0.89, 0.32, 1.12)',
          fill: 'none'
        }
      );
    });
  }

  /**
   * Hiển thị dòng chữ hiệu ứng nổi bật giữa bàn:
   * styleType: 'pair-pig' | 'quad' | 'pairs-seq' | 'chop' | 'win' | 'instant-win'
   */
  function showCenterBanner(mainText, subText, styleType) {
    const banner = document.getElementById('center-callout-banner');
    if (!banner) return;

    if (bannerTimeout) {
      global.clearTimeout(bannerTimeout);
      bannerTimeout = null;
    }

    banner.className = `center-callout-banner active style-${styleType || 'normal'}`;
    banner.innerHTML = '';

    const mainEl = document.createElement('div');
    mainEl.className = 'callout-main';
    mainEl.textContent = mainText;
    banner.appendChild(mainEl);

    if (subText) {
      const subEl = document.createElement('div');
      subEl.className = 'callout-sub';
      subEl.textContent = subText;
      banner.appendChild(subEl);
    }

    // Hiệu ứng đặc biệt đi kèm
    if (styleType === 'chop') {
      triggerChopSlashAndShake();
    } else if (styleType === 'quad') {
      triggerGoldenBurst();
    } else if (styleType === 'win' || styleType === 'instant-win') {
      spawnVictoryConfetti(styleType === 'instant-win' ? 48 : 30);
    }

    const duration = styleType === 'win' || styleType === 'instant-win' ? 1550 : 1350;
    bannerTimeout = global.setTimeout(() => {
      banner.classList.remove('active');
    }, duration);
  }

  /**
   * Vệt chém ánh sáng + rung bàn nhanh khi CHẶT HEO / CHẶT ĐÔI HEO
   */
  function triggerChopSlashAndShake() {
    const table = getTableEl();
    const layer = getLayer();

    if (table) {
      table.classList.remove('fx-table-shake');
      void table.offsetWidth; // Force reflow
      table.classList.add('fx-table-shake');
      global.setTimeout(() => table.classList.remove('fx-table-shake'), 420);
    }

    if (layer) {
      const slash = document.createElement('div');
      slash.className = 'fx-chop-slash';
      layer.appendChild(slash);
      global.setTimeout(() => slash.remove(), 480);
    }
  }

  /**
   * Hào quang vàng kim tỏa sáng khi đánh TỨ QUÝ
   */
  function triggerGoldenBurst() {
    const layer = getLayer();
    if (!layer) return;
    const burst = document.createElement('div');
    burst.className = 'fx-quad-gold-burst';
    layer.appendChild(burst);
    global.setTimeout(() => burst.remove(), 760);
  }

  /**
   * Bong bóng thoại nhanh cạnh khung người chơi ("Đôi heo!", "Bỏ!", "Còn 1 lá!", câu chat)
   */
  function showSpeechBubble(visualPos, text, variant, durationMs) {
    const posName = POS_NAMES[visualPos] || 'bottom';
    const slot = document.querySelector(`.seat-slot[data-pos="${posName}"]`);
    if (!slot) return;

    const bubble = slot.querySelector('.speech-bubble');
    if (!bubble) return;

    if (bubbleTimeouts[posName]) {
      global.clearTimeout(bubbleTimeouts[posName]);
    }

    bubble.textContent = text;
    bubble.className = `speech-bubble visible ${variant ? 'bubble-' + variant : ''}`;

    const stayMs = typeof durationMs === 'number' && durationMs > 0 ? durationMs : 1550;
    bubbleTimeouts[posName] = global.setTimeout(() => {
      bubble.classList.remove('visible');
    }, stayMs);
  }

  /**
   * Hiển thị Sticker Icon động vui nhộn bật lên ngay trên khung người chơi
   */
  function showEmoteSticker(visualPos, svgMarkup) {
    if (!svgMarkup) return;
    const posName = POS_NAMES[visualPos] || 'bottom';
    const slot = document.querySelector(`.seat-slot[data-pos="${posName}"]`);
    if (!slot) return;

    const stage = slot.querySelector('.seat-emote-stage');
    if (!stage) return;

    if (emoteTimeouts[posName]) {
      global.clearTimeout(emoteTimeouts[posName]);
    }

    stage.classList.remove('is-active');
    stage.innerHTML = svgMarkup;
    void stage.offsetWidth; // Reflow để kích hoạt lại hiệu ứng bật nảy mỗi lần bấm
    stage.classList.add('is-active');

    emoteTimeouts[posName] = global.setTimeout(() => {
      stage.classList.remove('is-active');
    }, 2350);
  }

  /**
   * Pháo giấy cổ điển nhẹ nhàng khi TỚI / TỚI TRẮNG
   */
  function spawnVictoryConfetti(count) {
    const layer = getLayer();
    if (!layer) return;

    const colors = ['#ffd32a', '#ff3f34', '#0be881', '#0fbcf9', '#ffa801', '#fff200'];
    for (let i = 0; i < count; i++) {
      const piece = document.createElement('div');
      piece.className = 'fx-confetti';
      const color = colors[i % colors.length];
      const leftVw = 15 + Math.random() * 70;
      const driftX = (Math.random() - 0.5) * 180;
      const dur = 1100 + Math.random() * 900;

      piece.style.left = `${leftVw}vw`;
      piece.style.top = '-16px';
      piece.style.backgroundColor = color;
      layer.appendChild(piece);

      piece.animate(
        [
          { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
          {
            transform: `translate(${driftX}px, ${global.innerHeight * 0.82}px) rotate(${360 + Math.random() * 360}deg)`,
            opacity: 0.15
          }
        ],
        {
          duration: dur,
          easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)'
        }
      );

      global.setTimeout(() => piece.remove(), dur + 50);
    }
  }

  TLMN.Effects = {
    animateDeal,
    animatePlayToCenter,
    showCenterBanner,
    showSpeechBubble,
    showEmoteSticker,
    spawnVictoryConfetti
  };
})(window);
