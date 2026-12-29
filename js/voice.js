/**
 * Module Giọng Đọc Bài Tiếng Việt Miền Nam (YÊU CẦU TRỌNG TÂM)
 * - Ưu tiên 1: Bản thu âm cá nhân trong trình duyệt (IndexedDB Phòng Thu Nhanh nếu người chơi tự thu)
 * - Ưu tiên 2: File MP3 thu sẵn tại `assets/voices/male/<key>.mp3` và `assets/voices/female/<key>.mp3`
 * - Ưu tiên 3 (Dự phòng tự động): Web Speech API (`speechSynthesis`) giọng tiếng Việt (`vi-VN`),
 *   tự phân tách giọng Nam (Microsoft An / NamMinh) và giọng Nữ (Google Tiếng Việt / HoaiMy)
 *   cùng cao độ (pitch) & tốc độ (rate) riêng cho từng bot.
 * - Hỗ trợ PHÁT CHỒNG ĐA LUỒNG (Polyphonic Mixing) qua Web Audio API kèm bộ cân bằng âm lượng (DynamicsCompressor):
 *   Khi nhịp đánh nhanh (2–4 người đánh/bỏ lượt hoặc chat biểu cảm liên tiếp), các câu hô bài được phát chồng tự nhiên
 *   như sòng bài ngoài đời thật, tuyệt đối KHÔNG ngắt cụt câu đang đọc dở của lượt trước!
 *   Riêng chuỗi 2 thông báo của cùng 1 người trong 1 nước đi (ví dụ: "Át!" -> "Còn một lá!") vẫn nối tiếp mượt mà.
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});

  let voiceEnabled = true;
  let masterVolume = 0.85;
  let voiceGenderMode = 'mixed'; // 'mixed' (Nam Nữ lộn xộn) | 'male' (Nam) | 'female' (Nữ)
  let lastMixedGender = '';
  let sameGenderStreak = 0;

  const MIXED_MALE_PROFILES = [
    { gender: 'male', pitch: 1.0, rate: 1.16 },
    { gender: 'male', pitch: 0.88, rate: 1.14 },
    { gender: 'male', pitch: 1.08, rate: 1.22 }
  ];
  const MIXED_FEMALE_PROFILES = [
    { gender: 'female', pitch: 1.18, rate: 1.18 },
    { gender: 'female', pitch: 1.24, rate: 1.22 }
  ];
  const activeBufferSources = new Set();
  const activeHtmlAudios = new Set();
  const htmlAudioPool = [];
  const pendingTimers = new Set();
  let voiceCompressor = null;
  let voiceCompressorCtx = null;
  let stopGeneration = 0; // Chỉ tăng khi người dùng tắt Giọng đọc hoặc chuyển tab game (stopAll)
  let commonClipsWarmed = false;

  // Cache trạng thái file MP3 & AudioBuffer đã giải mã (cắt sẵn khoảng lặng đầu/cuối để khớp 0ms với lá bài)
  const mp3Availability = new Map();
  const decodedVoiceBuffers = new Map();
  const loadingVoicePromises = new Map();

  // Cache bản thu âm tùy chỉnh lưu trong IndexedDB (nếu người dùng thu thử ngay trên web)
  const customBlobUrls = new Map();
  let idbInstance = null;

  // Danh sách giọng Web Speech API tiếng Việt thật (TUYỆT ĐỐI không dùng giọng tiếng Anh đọc lớ lớ!)
  let cachedVoices = [];
  let maleViVoice = null;
  let femaleViVoice = null;
  let anyViVoice = null;

  function isHttpProtocol() {
    const proto = global.location && global.location.protocol;
    return proto === 'http:' || proto === 'https:';
  }

  function init() {
    refreshSpeechVoices();
    if (global.speechSynthesis) {
      global.speechSynthesis.onvoiceschanged = refreshSpeechVoices;
    }
    initCustomVoiceDB();
  }

  /**
   * Được gọi ngay khi người chơi chạm màn hình / bấm Bắt đầu:
   * - Mở khóa sẵn 1 thẻ HTMLAudioElement dự phòng cho file://
   * - Nạp ngầm vào RAM các câu đọc bài phổ biến nhất để tốc độ phát 0ms trên mọi điện thoại & FB Messenger
   */
  function onAudioUnlocked() {
    if (htmlAudioPool.length === 0 && typeof Audio === 'function') {
      for (let i = 0; i < 4; i++) {
        try {
          const el = new Audio();
          el.preload = 'auto';
          htmlAudioPool.push(el);
        } catch (_) {}
      }
    }
    warmCommonVoiceClips();
  }

  function warmCommonVoiceClips() {
    if (commonClipsWarmed || !isHttpProtocol() || !TLMN.VoiceManifest) return;
    commonClipsWarmed = true;

    const priorityKeys = [
      'pass',
      'no_card',
      'one_card_left',
      'win',
      'chop_pig',
      'single_3',
      'single_4',
      'single_5',
      'single_6',
      'single_7',
      'single_8',
      'single_9',
      'single_10',
      'single_J',
      'single_Q',
      'single_K',
      'single_A',
      'single_2',
      'pair_2'
    ];

    let idx = 0;
    const step = () => {
      if (idx >= priorityKeys.length) return;
      const key = priorityKeys[idx++];
      if (shouldTryPrebuiltMp3('male', key)) loadAndDecodeMp3('male', key);
      if (shouldTryPrebuiltMp3('female', key)) loadAndDecodeMp3('female', key);
      global.setTimeout(step, 45);
    };
    global.setTimeout(step, 120);
  }

  function configure(opts) {
    if (typeof opts.voiceEnabled === 'boolean') {
      voiceEnabled = opts.voiceEnabled;
      if (!voiceEnabled) stopAll();
    }
    if (typeof opts.masterVolume === 'number') {
      masterVolume = Math.max(0, Math.min(1, opts.masterVolume));
    }
    if (typeof opts.voiceGenderMode === 'string' && ['mixed', 'male', 'female'].includes(opts.voiceGenderMode)) {
      voiceGenderMode = opts.voiceGenderMode;
    }
  }

  /**
   * Chọn giọng Nam / Nữ ngẫu nhiên cân bằng (tránh lặp quá 2 lần cùng 1 giới tính liên tiếp)
   * giúp bàn chơi luôn rộn ràng cả giọng Nam lẫn giọng Nữ lộn xộn tự nhiên.
   */
  function pickMixedVoiceProfile(baseProfile) {
    let nextGender;
    if (!lastMixedGender) {
      nextGender = Math.random() < 0.5 ? 'male' : 'female';
    } else if (sameGenderStreak >= 2) {
      nextGender = lastMixedGender === 'male' ? 'female' : 'male';
    } else {
      const flip = Math.random() < 0.64;
      nextGender = flip ? (lastMixedGender === 'male' ? 'female' : 'male') : lastMixedGender;
    }

    if (nextGender === lastMixedGender) {
      sameGenderStreak++;
    } else {
      lastMixedGender = nextGender;
      sameGenderStreak = 1;
    }

    const pool = nextGender === 'female' ? MIXED_FEMALE_PROFILES : MIXED_MALE_PROFILES;
    const variant = pool[Math.floor(Math.random() * pool.length)];
    return Object.assign({}, baseProfile, variant);
  }

  /**
   * Quy đổi cấu hình giọng đọc thực tế theo chế độ người chơi chọn:
   * - 'mixed': Nam & Nữ đọc lộn xộn xen kẽ sinh động
   * - 'male': Toàn bộ đọc giọng Nam
   * - 'female': Toàn bộ đọc giọng Nữ
   */
  function resolveEffectiveProfile(rawProfile) {
    const base = Object.assign({ gender: 'male', pitch: 1.0, rate: 1.18 }, rawProfile);
    if (base.forceExactGender && (base.gender === 'male' || base.gender === 'female')) {
      return base;
    }
    if (voiceGenderMode === 'mixed' || base.gender === 'mixed') {
      return pickMixedVoiceProfile(base);
    }
    if (voiceGenderMode === 'female') {
      base.gender = 'female';
      if (typeof base.pitch !== 'number' || base.pitch < 1.12) {
        base.pitch = 1.2;
      }
      return base;
    }
    base.gender = 'male';
    if (typeof base.pitch !== 'number' || base.pitch > 1.12) {
      base.pitch = 1.0;
    }
    return base;
  }

  /**
   * Phân loại tên giọng đọc tiếng Việt chính xác (tránh nhầm "Vietnamese" với "Nam" hoặc "Female" với "Male")
   */
  function classifyVietnameseVoiceGender(rawName) {
    const name = String(rawName || '');
    if (
      /\bhoaimy\b|\bhoài my\b|\blinh\b|\bfemale\b|\bgiọng nữ\b|google tiếng việt|google vietnamese|vi-vn-(?:standard|wavenet|neural2)-[ac]\b/i.test(
        name
      )
    ) {
      return 'female';
    }
    if (
      /\bnamminh\b|\bnam minh\b|\bmicrosoft an\b|\ban\b|\bmale\b|\bgiọng nam\b|vi-vn-(?:standard|wavenet|neural2)-[bd]\b/i.test(
        name
      )
    ) {
      return 'male';
    }
    return 'unknown';
  }

  /**
   * Quét và phân loại giọng đọc tiếng Việt Nam & Nữ trong trình duyệt
   */
  function refreshSpeechVoices() {
    if (!global.speechSynthesis) return;
    const all = global.speechSynthesis.getVoices() || [];
    cachedVoices = all;

    const viVoices = all.filter((v) => {
      const lang = (v.lang || '').toLowerCase();
      const name = (v.name || '').toLowerCase();
      return lang.startsWith('vi') || name.includes('vietnam') || name.includes('tiếng việt');
    });

    anyViVoice = viVoices[0] || null;

    const explicitMales = viVoices.filter((v) => classifyVietnameseVoiceGender(v.name) === 'male');
    const explicitFemales = viVoices.filter((v) => classifyVietnameseVoiceGender(v.name) === 'female');

    maleViVoice =
      explicitMales[0] ||
      viVoices.find((v) => !explicitFemales.includes(v)) ||
      viVoices[0] ||
      null;

    femaleViVoice =
      explicitFemales[0] ||
      viVoices.find((v) => v !== maleViVoice) ||
      viVoices[0] ||
      null;
  }

  function shouldTryPrebuiltMp3(gender, clipKey) {
    if (!clipKey || !TLMN.VoiceManifest) return false;
    const flags = TLMN.VoiceManifest.HAS_PREBUILT_MP3;
    if (flags && flags[gender]) return true;
    const list = TLMN.VoiceManifest.AVAILABLE_MP3_KEYS;
    if (list && Array.isArray(list[gender]) && list[gender].includes(clipKey)) return true;
    return false;
  }

  /**
   * Chỉ dừng toàn bộ âm thanh đang phát khi người chơi chủ động TẮT Giọng đọc hoặc chuyển sang game khác
   */
  function stopAll() {
    stopGeneration++;
    for (const timerId of Array.from(pendingTimers)) {
      global.clearTimeout(timerId);
    }
    pendingTimers.clear();

    for (const src of Array.from(activeBufferSources)) {
      try {
        src.onended = null;
        src.stop(0);
      } catch (_) {}
    }
    activeBufferSources.clear();

    for (const audio of Array.from(activeHtmlAudios)) {
      try {
        audio.onended = null;
        audio.pause();
        audio.currentTime = 0;
      } catch (_) {}
    }
    activeHtmlAudios.clear();

    if (global.speechSynthesis) {
      try {
        global.speechSynthesis.cancel();
      } catch (_) {}
    }
  }

  function getVoiceOutputDestination(ctx) {
    if (!ctx) return null;
    if (voiceCompressor && voiceCompressorCtx === ctx) {
      return voiceCompressor;
    }
    if (typeof ctx.createDynamicsCompressor === 'function') {
      try {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-9, ctx.currentTime);
        comp.knee.setValueAtTime(14, ctx.currentTime);
        comp.ratio.setValueAtTime(3.5, ctx.currentTime);
        comp.attack.setValueAtTime(0.003, ctx.currentTime);
        comp.release.setValueAtTime(0.14, ctx.currentTime);
        comp.connect(ctx.destination);
        voiceCompressor = comp;
        voiceCompressorCtx = ctx;
        return comp;
      } catch (_) {}
    }
    return ctx.destination;
  }

  /**
   * Cắt gọn khoảng lặng thừa ở đầu & cuối file MP3 sau giải mã giúp câu hô bài bật ra tức thì 0ms ngay khi hạ bài
   */
  function trimAudioBufferSilence(ctx, buffer) {
    if (!ctx || !buffer || buffer.numberOfChannels < 1) return buffer;
    const ch0 = buffer.getChannelData(0);
    const len = ch0.length;
    const sr = buffer.sampleRate;
    const threshold = 0.0065;

    let start = 0;
    while (start < len && Math.abs(ch0[start]) < threshold) {
      start++;
    }
    let end = len - 1;
    while (end > start && Math.abs(ch0[end]) < threshold) {
      end--;
    }

    const padLead = Math.floor(sr * 0.01);
    const padTail = Math.floor(sr * 0.025);
    start = Math.max(0, start - padLead);
    end = Math.min(len - 1, end + padTail);

    const trimmedLen = end - start + 1;
    if (trimmedLen <= 0 || trimmedLen >= len - Math.floor(sr * 0.03)) {
      return buffer;
    }

    try {
      const out = ctx.createBuffer(buffer.numberOfChannels, trimmedLen, sr);
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        out.getChannelData(c).set(buffer.getChannelData(c).subarray(start, end + 1));
      }
      return out;
    } catch (_) {
      return buffer;
    }
  }

  function loadAndDecodeMp3(gender, clipKey) {
    const fullKey = `${gender}/${clipKey}`;
    if (decodedVoiceBuffers.has(fullKey)) {
      return Promise.resolve(decodedVoiceBuffers.get(fullKey));
    }
    if (loadingVoicePromises.has(fullKey)) {
      return loadingVoicePromises.get(fullKey);
    }
    if (
      !isHttpProtocol() ||
      typeof global.fetch !== 'function' ||
      !TLMN.Audio ||
      typeof TLMN.Audio.getContext !== 'function'
    ) {
      return Promise.resolve(null);
    }

    const ctx = TLMN.Audio.getContext();
    if (!ctx) return Promise.resolve(null);

    const mp3Path = `assets/voices/${gender}/${clipKey}.mp3`;
    const p = global
      .fetch(mp3Path)
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.arrayBuffer();
      })
      .then((arr) => TLMN.Audio.decodeArrayBuffer(ctx, arr))
      .then((decoded) => {
        const trimmed = trimAudioBufferSilence(ctx, decoded);
        decodedVoiceBuffers.set(fullKey, trimmed);
        mp3Availability.set(fullKey, 'available');
        loadingVoicePromises.delete(fullKey);
        return trimmed;
      })
      .catch(() => {
        mp3Availability.set(fullKey, 'missing');
        loadingVoicePromises.delete(fullKey);
        return null;
      });

    loadingVoicePromises.set(fullKey, p);
    return p;
  }

  function playViaWebAudioBuffer(audioBuf, profile, genToken) {
    return new Promise((resolve) => {
      if (!audioBuf || genToken !== stopGeneration || !TLMN.Audio) {
        resolve('aborted');
        return;
      }
      const ctx = TLMN.Audio.getContext();
      if (!ctx) {
        resolve('error');
        return;
      }
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        try { ctx.resume(); } catch (_) {}
      }

      let settled = false;
      let source = null;
      const finish = (status) => {
        if (!settled) {
          settled = true;
          if (source) activeBufferSources.delete(source);
          resolve(status);
        }
      };

      try {
        source = ctx.createBufferSource();
        const gainNode = ctx.createGain();
        source.buffer = audioBuf;

        // Tinh chỉnh tốc độ đọc bài nhanh gọn dứt khoát & phân hóa cá tính riêng cho từng ghế trên bàn
        let playbackRate = profile && profile.isExpressive ? 1.04 : 1.12;
        if (!profile || !profile.isExpressive) {
          if (profile && typeof profile.pitch === 'number') {
            if (profile.gender !== 'female' && profile.pitch < 0.92) {
              playbackRate = 1.04; // Anh Hai Nam trầm
            } else if (profile.gender !== 'female' && profile.pitch > 1.05) {
              playbackRate = 1.17; // Chú Tư Nam lanh lẹ
            } else if (profile.gender === 'female') {
              playbackRate = 1.13; // Út Lan Nữ miền Nam
            }
          }
        } else if (profile.gender !== 'female' && source.detune) {
          // Hạ trầm âm sắc tự nhiên cho câu tán gẫu giọng Nam
          try {
            source.detune.setValueAtTime(-280, ctx.currentTime);
          } catch (_) {}
        }
        source.playbackRate.setValueAtTime(playbackRate, ctx.currentTime);
        gainNode.gain.setValueAtTime(Math.min(1, masterVolume * 1.05), ctx.currentTime);

        const outDest = getVoiceOutputDestination(ctx) || ctx.destination;
        source.connect(gainNode);
        gainNode.connect(outDest);
        activeBufferSources.add(source);

        source.onended = () => finish('played');
        source.start(0);
      } catch (_) {
        finish('error');
      }
    });
  }

  /**
   * Phát 1 hoặc chuỗi câu thoại của một lượt đánh.
   * Cho phép PHÁT CHỒNG TỰ NHIÊN giữa các người chơi khi đánh nhanh (không ngắt cụt câu đang phát của người trước!).
   * @param {Array<{key: string, text?: string}>|{key: string, text?: string}} items
   * @param {Object} voiceProfile - { gender: 'male'|'female', pitch: 1.0, rate: 1.16 }
   */
  function speakSequence(items, voiceProfile) {
    if (!voiceEnabled || masterVolume <= 0.01) return;
    const list = Array.isArray(items) ? items.filter(Boolean) : [items].filter(Boolean);
    if (list.length === 0) return;

    const genToken = stopGeneration;
    const profile = resolveEffectiveProfile(voiceProfile);

    const playNext = (index) => {
      if (genToken !== stopGeneration || index >= list.length || !voiceEnabled) return;
      const item = list[index];
      const manifestEntry = TLMN.VoiceManifest.VOICE_MAP[item.key];
      const phrase = item.text || (manifestEntry ? manifestEntry.text : '');
      if (!phrase && !item.key) {
        playNext(index + 1);
        return;
      }

      playSingleClip(item.key, phrase, profile, genToken).then(() => {
        if (genToken === stopGeneration && index + 1 < list.length) {
          const tid = global.setTimeout(() => {
            pendingTimers.delete(tid);
            playNext(index + 1);
          }, 45);
          pendingTimers.add(tid);
        }
      });
    };

    playNext(0);
  }

  /**
   * Phát 1 clip đơn lẻ (hỗ trợ phát chồng nhiều kênh cùng lúc):
   * 1. Bản thu Micro cá nhân trong IndexedDB
   * 2. File MP3 tiếng Việt bản xứ qua Web Audio API AudioBuffer (chạy đa luồng 0ms trên mọi thiết bị & FB Messenger)
   * 3. Pool HTMLAudioElement đa kênh khi mở trực tiếp file:// trên máy tính
   * 4. Dự phòng Web Speech API CHỈ KHI máy thực sự có giọng tiếng Việt (vi-VN)
   */
  function playSingleClip(clipKey, fallbackText, profile, genToken) {
    return new Promise((resolve) => {
      const gender = profile.gender === 'female' ? 'female' : 'male';
      const fullKey = `${gender}/${clipKey}`;

      // 1. Kiểm tra bản thu âm người dùng tự thu trong IndexedDB
      if (clipKey && customBlobUrls.has(fullKey)) {
        playHtmlAudioUrl(customBlobUrls.get(fullKey), profile, genToken).then((result) => {
          if (result === 'played') resolve();
          else speakWithWebSpeech(fallbackText, profile, genToken).then(resolve);
        });
        return;
      }

      // 2. Phát file MP3 tiếng Việt bản xứ (NamMinhNeural / HoaiMyNeural)
      if (shouldTryPrebuiltMp3(gender, clipKey) && mp3Availability.get(fullKey) !== 'missing') {
        if (isHttpProtocol()) {
          loadAndDecodeMp3(gender, clipKey).then((audioBuf) => {
            if (genToken !== stopGeneration) {
              resolve();
              return;
            }
            if (audioBuf) {
              playViaWebAudioBuffer(audioBuf, profile, genToken).then((res) => {
                if (res === 'played' || genToken !== stopGeneration) {
                  resolve();
                } else {
                  playHtmlAudioUrl(`assets/voices/${gender}/${clipKey}.mp3`, profile, genToken).then(() => resolve());
                }
              });
              return;
            }
            speakWithWebSpeech(fallbackText, profile, genToken).then(resolve);
          });
          return;
        }

        // Mở trực tiếp index.html qua file:// ngoại tuyến
        const mp3Path = `assets/voices/${gender}/${clipKey}.mp3`;
        playHtmlAudioUrl(mp3Path, profile, genToken).then((result) => {
          if (result === 'played') {
            mp3Availability.set(fullKey, 'available');
            resolve();
          } else {
            if (result === 'error') {
              mp3Availability.set(fullKey, 'missing');
            }
            if (genToken === stopGeneration) {
              speakWithWebSpeech(fallbackText, profile, genToken).then(resolve);
            } else {
              resolve();
            }
          }
        });
        return;
      }

      // 3. Dự phòng bằng Web Speech API (chỉ chạy nếu trình duyệt có giọng tiếng Việt bản xứ thật)
      speakWithWebSpeech(fallbackText, profile, genToken).then(resolve);
    });
  }

  function acquirePooledHtmlAudio() {
    for (const el of htmlAudioPool) {
      if ((el.paused || el.ended) && !activeHtmlAudios.has(el)) {
        return el;
      }
    }
    const fresh = new Audio();
    fresh.preload = 'auto';
    if (htmlAudioPool.length < 10) {
      htmlAudioPool.push(fresh);
    }
    return fresh;
  }

  function playHtmlAudioUrl(url, profile, genToken) {
    return new Promise((resolve) => {
      if (genToken !== stopGeneration) {
        resolve('aborted');
        return;
      }
      let settled = false;
      const audio = acquirePooledHtmlAudio();
      activeHtmlAudios.add(audio);

      const done = (status) => {
        if (!settled) {
          settled = true;
          activeHtmlAudios.delete(audio);
          resolve(status);
        }
      };

      audio.volume = Math.min(1, masterVolume);
      const rateAdjust =
        profile && profile.isExpressive
          ? 1.0
          : Math.max(0.94, Math.min(1.08, (profile.rate || 1.16) / 1.16));

      audio.onended = () => done('played');
      audio.onerror = () => done('error');

      audio.src = url;
      try {
        audio.playbackRate = rateAdjust;
      } catch (_) {}

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          if (err && err.name === 'NotAllowedError') {
            done('blocked');
          } else {
            done('error');
          }
        });
      }
    });
  }

  function hasNativeVietnameseSpeechVoice() {
    if (!global.speechSynthesis) return false;
    if (cachedVoices.length === 0) {
      refreshSpeechVoices();
    }
    return Boolean(maleViVoice || femaleViVoice || anyViVoice);
  }

  /**
   * Dự phòng cuối bằng Web Speech API — CHỈ phát khi trình duyệt thực sự có gói giọng Tiếng Việt (vi-VN).
   * Tuyệt đối KHÔNG cho phép giọng Tiếng Anh mặc định của máy đọc chữ Việt kiểu "lớ lớ"!
   */
  function speakWithWebSpeech(text, profile, genToken) {
    return new Promise((resolve) => {
      if (!text || !global.speechSynthesis || genToken !== stopGeneration) {
        resolve();
        return;
      }

      if (!hasNativeVietnameseSpeechVoice()) {
        // Ngăn chặn triệt để hiện tượng trình duyệt dùng giọng TTS tiếng Anh đọc lớ lớ tiếng Việt!
        resolve();
        return;
      }

      const utter = new SpeechSynthesisUtterance(text.replace(/!/g, ''));
      utter.lang = 'vi-VN';
      utter.volume = Math.min(1, masterVolume);

      const isFemale = profile.gender === 'female';
      const chosenVoice = isFemale ? femaleViVoice || anyViVoice : maleViVoice || anyViVoice;
      if (!chosenVoice) {
        resolve();
        return;
      }
      utter.voice = chosenVoice;

      // Tinh chỉnh cao độ & tốc độ để giọng đọc nhanh, gọn, dứt khoát kiểu game bài Việt xưa
      let targetPitch = Number(profile.pitch) || (isFemale ? 1.22 : 0.98);
      // Nếu trình duyệt chỉ có 1 giọng tiếng Việt duy nhất, kéo giãn pitch rõ hơn để phân biệt Nam / Nữ
      if (maleViVoice && femaleViVoice && maleViVoice === femaleViVoice) {
        targetPitch = isFemale ? Math.max(1.24, targetPitch) : Math.min(0.88, targetPitch);
      }

      utter.pitch = Math.max(0.6, Math.min(1.6, targetPitch));
      utter.rate = Math.max(1.0, Math.min(1.45, Number(profile.rate) || 1.2));

      let finished = false;
      const safetyTimer = global.setTimeout(() => {
        if (!finished) {
          finished = true;
          resolve();
        }
      }, 2200);

      utter.onend = () => {
        if (!finished) {
          finished = true;
          global.clearTimeout(safetyTimer);
          resolve();
        }
      };
      utter.onerror = () => {
        if (!finished) {
          finished = true;
          global.clearTimeout(safetyTimer);
          resolve();
        }
      };

      try {
        global.speechSynthesis.speak(utter);
      } catch (_) {
        global.clearTimeout(safetyTimer);
        resolve();
      }
    });
  }

  /**
   * Đọc câu tán gẫu / biểu cảm:
   * - Ưu tiên phát ngay file MP3 Neural tiếng Việt bản xứ đã thu sẵn đúng ngữ điệu cảm xúc (cười, khóc, hối thúc, trêu chọc...)
   * - Hỗ trợ cả dạng gọi 5 tham số (clipKey, text, profile, emotion, delay) và 4 tham số (text, profile, emotion, delay)
   */
  function speakExpressive(clipKeyOrText, maybeText, maybeProfile, maybeEmotion, maybeDelay) {
    let clipKey = '';
    let expressiveText = '';
    let baseVoiceProfile = null;
    let emotion = '';
    let leadInDelayMs = 75;

    if (typeof maybeText === 'string') {
      clipKey = String(clipKeyOrText || '');
      expressiveText = maybeText;
      baseVoiceProfile = maybeProfile;
      emotion = maybeEmotion;
      leadInDelayMs = typeof maybeDelay === 'number' ? maybeDelay : 75;
    } else {
      expressiveText = String(clipKeyOrText || '');
      baseVoiceProfile = maybeText;
      emotion = maybeProfile;
      leadInDelayMs = typeof maybeEmotion === 'number' ? maybeEmotion : 75;
    }

    if (!voiceEnabled || masterVolume <= 0.01 || (!clipKey && !expressiveText)) return;

    // Không gọi stopAll() để câu tán gẫu / icon động phát chồng sống động cùng tiếng hô bài trên bàn!
    const genToken = stopGeneration;
    const delay = Math.max(0, leadInDelayMs);
    const resolvedProfile = resolveEffectiveProfile(baseVoiceProfile);
    const gender = resolvedProfile.gender === 'female' ? 'female' : 'male';

    const run = () => {
      if (genToken !== stopGeneration || !voiceEnabled) return;

      // 1. Ưu tiên tuyệt đối MP3 tiếng Việt bản xứ có sẵn ngữ điệu cảm xúc (chạy trên mọi trình duyệt & FB Messenger!)
      if (clipKey && shouldTryPrebuiltMp3(gender, clipKey) && mp3Availability.get(`${gender}/${clipKey}`) !== 'missing') {
        playSingleClip(
          clipKey,
          expressiveText,
          { gender, pitch: 1.0, rate: 1.16, isExpressive: true },
          genToken
        );
        return;
      }

      // 2. Dự phòng Web Speech API CHỈ KHI có giọng tiếng Việt bản xứ thật (không dùng giọng Anh đọc lớ lớ)
      if (!hasNativeVietnameseSpeechVoice()) return;

      const isFemale = gender === 'female';
      const prosodyTable = (TLMN.Constants && TLMN.Constants.EMOTION_PROSODY) || {};
      const curve = prosodyTable[emotion] || {
        malePitch: 1.0,
        femalePitch: 1.26,
        rate: 1.16
      };

      const utter = new SpeechSynthesisUtterance(String(expressiveText));
      utter.lang = 'vi-VN';
      utter.volume = Math.min(1, masterVolume);
      const chosenVoice = isFemale ? femaleViVoice || anyViVoice : maleViVoice || anyViVoice;
      if (!chosenVoice) return;
      utter.voice = chosenVoice;

      let pitch = isFemale ? curve.femalePitch : curve.malePitch;
      if (maleViVoice && femaleViVoice && maleViVoice === femaleViVoice) {
        pitch = isFemale ? Math.min(1.7, pitch + 0.1) : Math.max(0.62, pitch - 0.08);
      }

      utter.pitch = Math.max(0.6, Math.min(1.7, pitch));
      utter.rate = Math.max(0.78, Math.min(1.42, Number(curve.rate) || 1.15));

      try {
        global.speechSynthesis.speak(utter);
      } catch (_) {}
    };

    if (delay > 0) {
      const tid = global.setTimeout(() => {
        pendingTimers.delete(tid);
        run();
      }, delay);
      pendingTimers.add(tid);
    } else {
      run();
    }
  }

  // --- HỖ TRỢ LƯU TRỮ THU ÂM MICRO TRỰC TIẾP TRONG TRÌNH DUYỆT (INDEXEDDB) ---
  function initCustomVoiceDB() {
    if (!global.indexedDB) return;
    try {
      const req = global.indexedDB.open('tlmn_custom_voices_v1', 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('clips')) {
          db.createObjectStore('clips');
        }
      };
      req.onsuccess = (e) => {
        idbInstance = e.target.result;
        loadAllCustomClips();
      };
    } catch (_) {}
  }

  function loadAllCustomClips() {
    if (!idbInstance) return;
    try {
      const tx = idbInstance.transaction('clips', 'readonly');
      const store = tx.objectStore('clips');
      const req = store.openCursor();
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          const blob = cursor.value;
          if (blob instanceof Blob) {
            customBlobUrls.set(cursor.key, URL.createObjectURL(blob));
          }
          cursor.continue();
        }
      };
    } catch (_) {}
  }

  function saveCustomClip(gender, clipKey, blob) {
    const fullKey = `${gender}/${clipKey}`;
    if (customBlobUrls.has(fullKey)) {
      URL.revokeObjectURL(customBlobUrls.get(fullKey));
    }
    customBlobUrls.set(fullKey, URL.createObjectURL(blob));

    if (!idbInstance) return;
    try {
      const tx = idbInstance.transaction('clips', 'readwrite');
      tx.objectStore('clips').put(blob, fullKey);
    } catch (_) {}
  }

  function deleteCustomClip(gender, clipKey) {
    const fullKey = `${gender}/${clipKey}`;
    if (customBlobUrls.has(fullKey)) {
      URL.revokeObjectURL(customBlobUrls.get(fullKey));
      customBlobUrls.delete(fullKey);
    }
    if (!idbInstance) return;
    try {
      const tx = idbInstance.transaction('clips', 'readwrite');
      tx.objectStore('clips').delete(fullKey);
    } catch (_) {}
  }

  function hasCustomClip(gender, clipKey) {
    return customBlobUrls.has(`${gender}/${clipKey}`);
  }

  function getStatusSummary() {
    refreshSpeechVoices();
    const viCount = cachedVoices.filter((v) => (v.lang || '').toLowerCase().startsWith('vi')).length;
    return {
      viVoicesDetected: viCount,
      maleVoiceName: maleViVoice ? maleViVoice.name : 'Tự động (Web Speech)',
      femaleVoiceName: femaleViVoice ? femaleViVoice.name : 'Tự động (Web Speech)',
      customRecordedCount: customBlobUrls.size
    };
  }

  TLMN.Voice = {
    init,
    configure,
    onAudioUnlocked,
    hasNativeVietnameseSpeechVoice,
    stopAll,
    speakSequence,
    speakExpressive,
    saveCustomClip,
    deleteCustomClip,
    hasCustomClip,
    getStatusSummary,
    classifyVietnameseVoiceGender,
    resolveEffectiveProfile
  };
})(window);
