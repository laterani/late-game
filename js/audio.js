/**
 * Module Hiệu Ứng Âm Thanh (SFX) & Nhạc Nền Tùy Chọn
 * - Ưu tiên phát file âm thanh gốc trong `assets/sfx/*.wav`
 * - Có bộ tổng hợp Web Audio API dự phòng nếu trình duyệt chặn file cục bộ
 * - Nhạc nền ngũ cung dân gian Việt Nam nhẹ nhàng (mô phỏng tiếng Đàn Tranh truyền thống)
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});

  const SFX_FILES = {
    shuffle: 'assets/sfx/shuffle.wav',
    deal: 'assets/sfx/deal.wav',
    click: 'assets/sfx/click.wav',
    play: 'assets/sfx/play.wav',
    flip: 'assets/sfx/flip.wav',
    chop: 'assets/sfx/chop.wav',
    quad: 'assets/sfx/quad.wav',
    win: 'assets/sfx/win.wav',
    lose: 'assets/sfx/lose.wav',
    pass: 'assets/sfx/pass.wav'
  };

  let audioCtx = null;
  let sfxEnabled = true;
  let bgmEnabled = false;
  let masterVolume = 0.85;

  // Pool HTMLAudioElement để phát nhiều hiệu ứng nhanh liên tiếp (chia bài, chọn bài)
  const audioPools = {};
  const failedFiles = new Set();

  // Trạng thái nhạc nền ngũ cung
  let bgmTimer = null;
  let bgmStep = 0;

  // Giai điệu ngũ cung Nam Bộ (Hò - Xự - Xang - Xê - Cống: C - D - F - G - A) nhẹ nhàng, thư thái
  const PENTATONIC_MELODY = [
    261.63, 293.66, 349.23, 392.00, 440.00, 392.00, 349.23, 293.66,
    349.23, 392.00, 523.25, 440.00, 392.00, 349.23, 293.66, 261.63,
    196.00, 261.63, 293.66, 349.23, 392.00, 440.00, 392.00, 293.66
  ];

  function ensureContext() {
    if (!audioCtx) {
      const Ctx = global.AudioContext || global.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function configure(opts) {
    if (typeof opts.sfxEnabled === 'boolean') sfxEnabled = opts.sfxEnabled;
    if (typeof opts.masterVolume === 'number') {
      masterVolume = Math.max(0, Math.min(1, opts.masterVolume));
    }
    if (typeof opts.bgmEnabled === 'boolean') {
      bgmEnabled = opts.bgmEnabled;
      if (bgmEnabled) startBgm();
      else stopBgm();
    }
  }

  function unlock() {
    ensureContext();
    if (bgmEnabled && !bgmTimer) {
      startBgm();
    }
  }

  /**
   * Phát hiệu ứng âm thanh theo tên sự kiện:
   * 'shuffle' | 'deal' | 'click' | 'play' | 'flip' | 'chop' | 'quad' | 'win' | 'lose' | 'pass'
   */
  function play(name) {
    if (!sfxEnabled || masterVolume <= 0.01) return;

    const src = SFX_FILES[name];
    if (src && !failedFiles.has(name)) {
      try {
        if (!audioPools[name]) {
          audioPools[name] = [];
        }
        const pool = audioPools[name];
        let el = pool.find((a) => a.paused || a.ended);
        if (!el && pool.length < 5) {
          el = new Audio(src);
          el.preload = 'auto';
          pool.push(el);
        } else if (!el) {
          el = pool[0];
        }

        el.onerror = () => {
          failedFiles.add(name);
        };
        el.currentTime = 0;
        el.volume = Math.min(1, masterVolume * 0.92);
        const p = el.play();
        if (p && typeof p.catch === 'function') {
          p.catch((err) => {
            if (err && err.name === 'NotAllowedError') {
              return; // Chờ thao tác click đầu tiên của người chơi, không đánh dấu lỗi file
            }
            failedFiles.add(name);
            playSynthFallback(name);
          });
        }
        return;
      } catch (_) {
        failedFiles.add(name);
      }
    }

    playSynthFallback(name);
  }

  /**
   * Dự phòng bằng Web Audio API trong trường hợp file WAV chưa tải kịp
   */
  function playSynthFallback(name) {
    const ctx = ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    const vol = masterVolume * 0.35;

    if (name === 'click' || name === 'deal' || name === 'flip') {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(name === 'click' ? 1100 : 720, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.055);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.065);
    } else if (name === 'play' || name === 'pass') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(name === 'play' ? 210 : 280, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.1);
      gain.gain.setValueAtTime(vol * 1.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (name === 'chop' || name === 'quad') {
      const freqs = name === 'chop' ? [880, 440, 140] : [523.25, 659.25, 783.99, 1046.5];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = name === 'chop' ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(f, now + idx * 0.04);
        g.gain.setValueAtTime(vol * 0.7, now + idx * 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.04 + 0.35);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + idx * 0.04);
        osc.stop(now + idx * 0.04 + 0.36);
      });
    } else if (name === 'win' || name === 'lose') {
      const seq = name === 'win' ? [523.25, 659.25, 783.99, 1046.5] : [392, 370, 349, 311];
      seq.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + idx * 0.14);
        g.gain.setValueAtTime(vol * 0.8, now + idx * 0.14);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.28);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 0.3);
      });
    } else if (name === 'shuffle') {
      for (let i = 0; i < 8; i++) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(650 + i * 40, now + i * 0.045);
        g.gain.setValueAtTime(vol * 0.35, now + i * 0.045);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.03);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + i * 0.045);
        osc.stop(now + i * 0.045 + 0.035);
      }
    }
  }

  /**
   * Nhạc nền ngũ cung truyền thống nhẹ nhàng (mặc định tắt hoặc bật tùy cài đặt)
   */
  function startBgm() {
    if (bgmTimer || !bgmEnabled) return;
    bgmTimer = global.setInterval(() => {
      if (!bgmEnabled || masterVolume <= 0.01) return;
      const ctx = ensureContext();
      if (!ctx || ctx.state !== 'running') return;

      const freq = PENTATONIC_MELODY[bgmStep % PENTATONIC_MELODY.length];
      bgmStep++;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const harm = ctx.createOscillator();
      const gain = ctx.createGain();

      // Âm sắc gảy dây đàn tranh nhẹ
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      harm.type = 'sine';
      harm.frequency.setValueAtTime(freq * 2, now);

      const noteVol = masterVolume * 0.075;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(noteVol, now + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.72);

      osc.connect(gain);
      harm.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      harm.start(now);
      osc.stop(now + 0.75);
      harm.stop(now + 0.75);
    }, 460);
  }

  function stopBgm() {
    if (bgmTimer) {
      global.clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }

  TLMN.Audio = {
    configure,
    unlock,
    play,
    startBgm,
    stopBgm
  };
})(window);
