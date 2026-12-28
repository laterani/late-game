/**
 * Module Giọng Đọc Bài Tiếng Việt Miền Nam (YÊU CẦU TRỌNG TÂM)
 * - Ưu tiên 1: Bản thu âm cá nhân trong trình duyệt (IndexedDB Phòng Thu Nhanh nếu người chơi tự thu)
 * - Ưu tiên 2: File MP3 thu sẵn tại `assets/voices/male/<key>.mp3` và `assets/voices/female/<key>.mp3`
 * - Ưu tiên 3 (Dự phòng tự động): Web Speech API (`speechSynthesis`) giọng tiếng Việt (`vi-VN`),
 *   tự phân tách giọng Nam (Microsoft An / NamMinh) và giọng Nữ (Google Tiếng Việt / HoaiMy)
 *   cùng cao độ (pitch) & tốc độ (rate) riêng cho từng bot.
 * - Tuyệt đối KHÔNG để giọng đọc chồng chéo: Luôn ngắt câu cũ khi có lượt mới, và nối chuỗi tuần tự
 *   nếu trong cùng 1 lượt có 2 thông báo (ví dụ: "Át!" -> "Còn một lá!").
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});

  let voiceEnabled = true;
  let masterVolume = 0.85;
  let activeAudio = null;
  let currentSequenceToken = 0;
  let expressiveDelayTimer = null;

  // Cache trạng thái file MP3: 'unknown' | 'available' | 'missing'
  const mp3Availability = new Map();

  // Cache bản thu âm tùy chỉnh lưu trong IndexedDB (nếu người dùng thu thử ngay trên web)
  const customBlobUrls = new Map();
  let idbInstance = null;

  // Danh sách giọng Web Speech API đã phân loại
  let cachedVoices = [];
  let maleViVoice = null;
  let femaleViVoice = null;
  let anyViVoice = null;

  function init() {
    refreshSpeechVoices();
    if (global.speechSynthesis) {
      global.speechSynthesis.onvoiceschanged = refreshSpeechVoices;
    }
    initCustomVoiceDB();
  }

  function configure(opts) {
    if (typeof opts.voiceEnabled === 'boolean') {
      voiceEnabled = opts.voiceEnabled;
      if (!voiceEnabled) stopAll();
    }
    if (typeof opts.masterVolume === 'number') {
      masterVolume = Math.max(0, Math.min(1, opts.masterVolume));
    }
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
   * Dừng toàn bộ âm thanh giọng đọc hiện tại ngay lập tức (chống chồng chéo)
   */
  function stopAll() {
    currentSequenceToken++;
    if (expressiveDelayTimer) {
      global.clearTimeout(expressiveDelayTimer);
      expressiveDelayTimer = null;
    }
    if (activeAudio) {
      try {
        activeAudio.pause();
        activeAudio.currentTime = 0;
      } catch (_) {}
      activeAudio = null;
    }
    if (global.speechSynthesis) {
      try {
        global.speechSynthesis.cancel();
      } catch (_) {}
    }
  }

  /**
   * Phát 1 hoặc chuỗi câu thoại tuần tự, đảm bảo KHÔNG BAO GIỜ chồng chéo.
   * @param {Array<{key: string, text?: string}>|{key: string, text?: string}} items
   * @param {Object} voiceProfile - { gender: 'male'|'female', pitch: 1.0, rate: 1.16 }
   */
  function speakSequence(items, voiceProfile) {
    if (!voiceEnabled || masterVolume <= 0.01) return;
    const list = Array.isArray(items) ? items.filter(Boolean) : [items].filter(Boolean);
    if (list.length === 0) return;

    // Ngắt giọng cũ của lượt trước ngay lập tức
    stopAll();
    const token = currentSequenceToken;
    const profile = Object.assign({ gender: 'male', pitch: 1.0, rate: 1.18 }, voiceProfile);

    const playNext = (index) => {
      if (token !== currentSequenceToken || index >= list.length || !voiceEnabled) return;
      const item = list[index];
      const manifestEntry = TLMN.VoiceManifest.VOICE_MAP[item.key];
      const phrase = item.text || (manifestEntry ? manifestEntry.text : '');
      if (!phrase && !item.key) {
        playNext(index + 1);
        return;
      }

      playSingleClip(item.key, phrase, profile, token).then(() => {
        if (token === currentSequenceToken && index + 1 < list.length) {
          global.setTimeout(() => playNext(index + 1), 65);
        }
      });
    };

    playNext(0);
  }

  /**
   * Phát 1 clip đơn lẻ: Ưu tiên Custom DB -> MP3 thu sẵn -> Web Speech API tiếng Việt
   */
  function playSingleClip(clipKey, fallbackText, profile, token) {
    return new Promise((resolve) => {
      const gender = profile.gender === 'female' ? 'female' : 'male';
      const fullKey = `${gender}/${clipKey}`;

      // 1. Kiểm tra bản thu âm người dùng lưu trong IndexedDB
      if (clipKey && customBlobUrls.has(fullKey)) {
        playHtmlAudioUrl(customBlobUrls.get(fullKey), profile, token)
          .then((result) => {
            if (result === 'played') resolve();
            else speakWithWebSpeech(fallbackText, profile, token).then(resolve);
          });
        return;
      }

      // 2. Kiểm tra file MP3 thu sẵn tại assets/voices/<gender>/<clipKey>.mp3 (chỉ thử khi đã bật cờ có MP3)
      if (shouldTryPrebuiltMp3(gender, clipKey) && mp3Availability.get(fullKey) !== 'missing') {
        const mp3Path = `assets/voices/${gender}/${clipKey}.mp3`;
        playHtmlAudioUrl(mp3Path, profile, token).then((result) => {
          if (result === 'played') {
            mp3Availability.set(fullKey, 'available');
            resolve();
          } else {
            if (result === 'error') {
              mp3Availability.set(fullKey, 'missing');
            }
            if (token === currentSequenceToken) {
              speakWithWebSpeech(fallbackText, profile, token).then(resolve);
            } else {
              resolve();
            }
          }
        });
        return;
      }

      // 3. Dự phòng bằng Web Speech API tiếng Việt
      speakWithWebSpeech(fallbackText, profile, token).then(resolve);
    });
  }

  function playHtmlAudioUrl(url, profile, token) {
    return new Promise((resolve) => {
      if (token !== currentSequenceToken) {
        resolve('aborted');
        return;
      }
      let settled = false;
      const done = (status) => {
        if (!settled) {
          settled = true;
          if (activeAudio === audio) activeAudio = null;
          resolve(status);
        }
      };

      const audio = new Audio();
      activeAudio = audio;
      audio.preload = 'auto';
      audio.volume = Math.min(1, masterVolume);
      // Biến thiên nhẹ tốc độ phát MP3 cho từng bot để giọng đọc dứt khoát và có cá tính riêng
      const rateAdjust = Math.max(0.92, Math.min(1.18, (profile.rate || 1.15) / 1.15));
      audio.playbackRate = rateAdjust;

      audio.onended = () => done('played');
      audio.onerror = () => done('error');

      audio.src = url;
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

  /**
   * Đọc câu bài bằng Web Speech API tiếng Việt ngắn gọn, nhanh, dứt khoát
   */
  function speakWithWebSpeech(text, profile, token) {
    return new Promise((resolve) => {
      if (!text || !global.speechSynthesis || token !== currentSequenceToken) {
        resolve();
        return;
      }

      if (cachedVoices.length === 0) {
        refreshSpeechVoices();
      }

      const utter = new SpeechSynthesisUtterance(text.replace(/!/g, ''));
      utter.lang = 'vi-VN';
      utter.volume = Math.min(1, masterVolume);

      const isFemale = profile.gender === 'female';
      const chosenVoice = isFemale ? femaleViVoice : maleViVoice;
      if (chosenVoice) {
        utter.voice = chosenVoice;
      } else if (anyViVoice) {
        utter.voice = anyViVoice;
      }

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
   * Đọc câu tán gẫu / biểu cảm với ngữ điệu cảm xúc thật (giữ nguyên dấu ?, !, ... để lên/xuống giọng tự nhiên)
   * @param {string} expressiveText - Câu thoại giàu cảm xúc tiếng Việt
   * @param {Object} baseVoiceProfile - { gender: 'male' | 'female' }
   * @param {string} emotion - 'laugh' | 'cry' | 'hurry' | 'cool' | 'tease' | 'angry' | 'shock' | 'clap'
   * @param {number} [leadInDelayMs=75] - Độ trễ nhỏ sau tiếng SFX icon để nghe rõ cả hiệu ứng lẫn giọng nói
   */
  function speakExpressive(expressiveText, baseVoiceProfile, emotion, leadInDelayMs) {
    if (!voiceEnabled || masterVolume <= 0.01 || !expressiveText || !global.speechSynthesis) return;

    stopAll();
    const token = currentSequenceToken;
    const delay = typeof leadInDelayMs === 'number' ? Math.max(0, leadInDelayMs) : 75;

    const run = () => {
      expressiveDelayTimer = null;
      if (token !== currentSequenceToken || !voiceEnabled || !global.speechSynthesis) return;

      if (cachedVoices.length === 0) {
        refreshSpeechVoices();
      }

      const isFemale = Boolean(baseVoiceProfile && baseVoiceProfile.gender === 'female');
      const prosodyTable = (TLMN.Constants && TLMN.Constants.EMOTION_PROSODY) || {};
      const curve = prosodyTable[emotion] || {
        malePitch: 1.0,
        femalePitch: 1.26,
        rate: 1.16
      };

      // Giữ nguyên dấu chấm than (!), chấm hỏi (?), dấu lửng (...) để bộ đọc giọng Việt nhấn nhá đúng cảm xúc!
      const utter = new SpeechSynthesisUtterance(String(expressiveText));
      utter.lang = 'vi-VN';
      utter.volume = Math.min(1, masterVolume);

      const chosenVoice = isFemale ? femaleViVoice : maleViVoice;
      if (chosenVoice) {
        utter.voice = chosenVoice;
      } else if (anyViVoice) {
        utter.voice = anyViVoice;
      }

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
      expressiveDelayTimer = global.setTimeout(run, delay);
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
    stopAll,
    speakSequence,
    speakExpressive,
    saveCustomClip,
    deleteCustomClip,
    hasCustomClip,
    getStatusSummary,
    classifyVietnameseVoiceGender
  };
})(window);
