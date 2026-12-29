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
  let hardwareUnlocked = false;
  let sfxPreloaded = false;

  // Bộ đệm Web Audio API (AudioBuffer) giúp phát âm thanh 0ms trên mọi điện thoại, iOS Safari & FB Messenger WebView
  // kể cả trong setTimeout của lượt Bot mà không bị chặn NotAllowedError
  const sfxBuffers = new Map();
  const sfxLoadingPromises = new Map();

  // Pool HTMLAudioElement dự phòng khi mở trực tiếp qua giao thức file:// ngoại tuyến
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

  function isHttpProtocol() {
    const proto = global.location && global.location.protocol;
    return proto === 'http:' || proto === 'https:';
  }

  function ensureContext() {
    if (!audioCtx) {
      const Ctx = global.AudioContext || global.webkitAudioContext;
      if (Ctx) {
        try {
          audioCtx = new Ctx();
        } catch (_) {}
      }
    }
    if (audioCtx && (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted')) {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function decodeArrayBuffer(ctx, arrayBuf) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const onOk = (decoded) => {
        if (!settled) {
          settled = true;
          resolve(decoded);
        }
      };
      const onErr = (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      };
      try {
        const maybePromise = ctx.decodeAudioData(arrayBuf, onOk, onErr);
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(onOk).catch(onErr);
        }
      } catch (e) {
        onErr(e);
      }
    });
  }

  function loadSfxBuffer(name) {
    if (sfxBuffers.has(name)) return Promise.resolve(sfxBuffers.get(name));
    if (sfxLoadingPromises.has(name)) return sfxLoadingPromises.get(name);

    const src = SFX_FILES[name];
    const ctx = ensureContext();
    if (!src || !ctx || !isHttpProtocol() || typeof global.fetch !== 'function') {
      return Promise.resolve(null);
    }

    const p = global
      .fetch(src)
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.arrayBuffer();
      })
      .then((buf) => decodeArrayBuffer(ctx, buf))
      .then((audioBuf) => {
        sfxBuffers.set(name, audioBuf);
        sfxLoadingPromises.delete(name);
        return audioBuf;
      })
      .catch(() => {
        sfxLoadingPromises.delete(name);
        return null;
      });

    sfxLoadingPromises.set(name, p);
    return p;
  }

  function preloadAllSfxBuffers() {
    if (sfxPreloaded || !isHttpProtocol()) return;
    sfxPreloaded = true;
    Object.keys(SFX_FILES).forEach((name) => {
      loadSfxBuffer(name);
    });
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

  /**
   * Mở khóa phần cứng âm thanh cho iOS Safari, Android Chrome & Facebook Messenger / Zalo In-App WebView.
   * Phát 1 xung im lặng 1-sample trực tiếp trong thao tác chạm (touchend / click) để giữ AudioContext mở suốt phiên chơi.
   */
  function unlock() {
    const ctx = ensureContext();
    if (ctx) {
      try {
        const silentBuf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
      } catch (_) {}

      if (ctx.state === 'running') {
        hardwareUnlocked = true;
      } else if (typeof ctx.resume === 'function') {
        ctx
          .resume()
          .then(() => {
            if (ctx.state === 'running') hardwareUnlocked = true;
          })
          .catch(() => {});
      }
    }

    preloadAllSfxBuffers();
    if (TLMN.Voice && typeof TLMN.Voice.onAudioUnlocked === 'function') {
      TLMN.Voice.onAudioUnlocked();
    }
    if (bgmEnabled && !bgmTimer) {
      startBgm();
    }
  }

  function bindGlobalGestureUnlocker() {
    if (typeof document === 'undefined') return;
    const events = ['touchstart', 'touchend', 'mousedown', 'click', 'keydown'];
    const onGesture = () => {
      if (audioCtx && audioCtx.state === 'running' && hardwareUnlocked) return;
      unlock();
    };
    events.forEach((evName) => {
      document.addEventListener(evName, onGesture, { capture: true, passive: true });
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && audioCtx && audioCtx.state !== 'running') {
        hardwareUnlocked = false;
      }
    });
  }

  function playDecodedBuffer(audioBuf, volumeScale) {
    const ctx = ensureContext();
    if (!ctx || !audioBuf) return false;
    try {
      const source = ctx.createBufferSource();
      const gainNode = ctx.createGain();
      source.buffer = audioBuf;
      gainNode.gain.setValueAtTime(Math.min(1, masterVolume * (volumeScale || 0.92)), ctx.currentTime);
      source.connect(gainNode);
      gainNode.connect(ctx.destination);
      source.start(0);
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * Phát hiệu ứng âm thanh theo tên sự kiện:
   * 'shuffle' | 'deal' | 'click' | 'play' | 'flip' | 'chop' | 'quad' | 'win' | 'lose' | 'pass'
   */
  function play(name) {
    if (!sfxEnabled || masterVolume <= 0.01) return;

    // 1. Ưu tiên phát qua Web Audio AudioBuffer đã giải mã sẵn (0ms, chạy hoàn hảo trên điện thoại & FB Messenger!)
    if (sfxBuffers.has(name)) {
      if (playDecodedBuffer(sfxBuffers.get(name), 0.92)) return;
    }
    if (isHttpProtocol() && SFX_FILES[name] && !failedFiles.has(name)) {
      loadSfxBuffer(name).then((buf) => {
        if (buf) playDecodedBuffer(buf, 0.92);
        else playSynthFallback(name);
      });
      return;
    }

    // 2. Chế độ mở file:// cục bộ: dùng HTMLAudioElement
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
              playSynthFallback(name);
              return;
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

  /**
   * Tạo xung tiếng ồn trắng ngắn (dùng cho tiếng vỗ tay & tiếng xì khói hoạt hình)
   */
  function playNoiseBurst(ctx, startTime, duration, filterType, filterFreq, peakGain) {
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, startTime);
    filter.Q.setValueAtTime(1.4, startTime);

    const g = ctx.createGain();
    g.gain.setValueAtTime(peakGain, startTime);
    g.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }

  /**
   * Phát hiệu ứng âm thanh biểu cảm vui nhộn riêng cho từng Icon động / Tán gẫu nhanh
   */
  function playEmoteSfx(emoteId) {
    if (!sfxEnabled || masterVolume <= 0.01) return;
    const ctx = ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const vol = Math.min(1, masterVolume * 0.42);

    if (emoteId === 'laugh') {
      // Tiếng cười nảy tưng tưng vui nhộn ("ha-ha-ha-ha-ha!")
      const notes = [523.25, 659.25, 587.33, 783.99, 880.0];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.075;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq * 0.86, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.12, t + 0.035);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.92, t + 0.068);
        g.gain.setValueAtTime(vol * 0.85, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.072);
      });
    } else if (emoteId === 'cry') {
      // Tiếng khóc "wah-wah-waaaah" trượt giọng xuống kèm rung vibrato hài hước
      const steps = [
        { f1: 440, f2: 392, dur: 0.14, delay: 0 },
        { f1: 392, f2: 349.23, dur: 0.14, delay: 0.15 },
        { f1: 349.23, f2: 233.08, dur: 0.38, delay: 0.3 }
      ];
      steps.forEach((st) => {
        const t = now + st.delay;
        const osc = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const g = ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(st.f1, t);
        osc.frequency.exponentialRampToValueAtTime(st.f2, t + st.dur);

        lfo.frequency.setValueAtTime(7.5, t);
        lfoGain.gain.setValueAtTime(10, t);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);

        g.gain.setValueAtTime(vol * 0.45, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + st.dur);

        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        lfo.start(t);
        osc.stop(t + st.dur + 0.01);
        lfo.stop(t + st.dur + 0.01);
      });
    } else if (emoteId === 'hurry') {
      // Tiếng gõ chuông bàn giục giã "keng-keng-keng-keng!"
      for (let i = 0; i < 4; i++) {
        const t = now + i * 0.082;
        [1760, 2637].forEach((freq, hIdx) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t);
          g.gain.setValueAtTime(vol * (hIdx === 0 ? 0.72 : 0.36), t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.08);
        });
      }
    } else if (emoteId === 'cool') {
      // Hợp âm ngầu + tiếng lấp lánh kính đen "bling!"
      [329.63, 415.3, 493.88, 659.25].forEach((freq) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        g.gain.setValueAtTime(vol * 0.38, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.29);
      });
      const ping = ctx.createOscillator();
      const pg = ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(1975.5, now + 0.12);
      ping.frequency.exponentialRampToValueAtTime(2637, now + 0.28);
      pg.gain.setValueAtTime(vol * 0.65, now + 0.12);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      ping.connect(pg);
      pg.connect(ctx.destination);
      ping.start(now + 0.12);
      ping.stop(now + 0.33);
    } else if (emoteId === 'tease') {
      // Tiếng lò xo "lêu lêu" trêu chọc ("nyah-nyah boing!")
      const seq = [587.33, 493.88, 659.25, 493.88];
      seq.forEach((f, idx) => {
        const t = now + idx * 0.07;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(vol * 0.72, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.068);
      });
      const boing = ctx.createOscillator();
      const bg = ctx.createGain();
      boing.type = 'sine';
      boing.frequency.setValueAtTime(240, now + 0.27);
      boing.frequency.exponentialRampToValueAtTime(660, now + 0.43);
      bg.gain.setValueAtTime(vol * 0.75, now + 0.27);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      boing.connect(bg);
      bg.connect(ctx.destination);
      boing.start(now + 0.27);
      boing.stop(now + 0.46);
    } else if (emoteId === 'angry') {
      // Tiếng hầm hừ trầm + tiếng xì khói ấm nước sôi
      const growl = ctx.createOscillator();
      const gg = ctx.createGain();
      growl.type = 'sawtooth';
      growl.frequency.setValueAtTime(145, now);
      growl.frequency.linearRampToValueAtTime(92, now + 0.26);
      gg.gain.setValueAtTime(vol * 0.65, now);
      gg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      growl.connect(gg);
      gg.connect(ctx.destination);
      growl.start(now);
      growl.stop(now + 0.29);
      playNoiseBurst(ctx, now + 0.08, 0.22, 'highpass', 1800, vol * 0.55);
    } else if (emoteId === 'shock') {
      // Tiếng giật mình "whooop-ĐÙNG!"
      const gasp = ctx.createOscillator();
      const gg = ctx.createGain();
      gasp.type = 'sine';
      gasp.frequency.setValueAtTime(260, now);
      gasp.frequency.exponentialRampToValueAtTime(1180, now + 0.13);
      gg.gain.setValueAtTime(vol * 0.75, now);
      gg.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      gasp.connect(gg);
      gg.connect(ctx.destination);
      gasp.start(now);
      gasp.stop(now + 0.16);

      [196, 277.18].forEach((f) => {
        const hit = ctx.createOscillator();
        const hg = ctx.createGain();
        hit.type = 'triangle';
        hit.frequency.setValueAtTime(f, now + 0.14);
        hg.gain.setValueAtTime(vol * 0.65, now + 0.14);
        hg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        hit.connect(hg);
        hg.connect(ctx.destination);
        hit.start(now + 0.14);
        hit.stop(now + 0.35);
      });
    } else {
      // 'clap': 3 nhịp vỗ tay giòn giã + hợp âm reo vui
      [0, 0.095, 0.19].forEach((offset) => {
        playNoiseBurst(ctx, now + offset, 0.065, 'bandpass', 1350, vol * 0.9);
      });
      [523.25, 659.25, 783.99].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + 0.12 + idx * 0.05);
        g.gain.setValueAtTime(vol * 0.5, now + 0.12 + idx * 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + 0.12 + idx * 0.05);
        osc.stop(now + 0.37);
      });
    }
  }

  bindGlobalGestureUnlocker();

  TLMN.Audio = {
    configure,
    unlock,
    getContext: ensureContext,
    decodeArrayBuffer,
    play,
    playEmoteSfx,
    startBgm,
    stopBgm
  };
})(window);
