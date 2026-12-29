/**
 * Module Lưu trữ Cài đặt & Thống kê ván chơi bằng localStorage
 * Không sử dụng tài khoản, không lưu tiền tệ / cá cược.
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});
  const SETTINGS_KEY = 'tlmn_bigmax_classic_settings_v1';
  const STATS_KEY = 'tlmn_bigmax_classic_stats_v1';

  const DEFAULT_STATS = {
    gamesPlayed: 0,
    gamesWon: 0,
    instantWins: 0,
    pigsChopped: 0,
    funScores: [1000, 1000, 1000, 1000] // Điểm vui giải trí (không nạp/đổi thưởng)
  };

  function safeParse(raw, fallback) {
    if (!raw) return Object.assign({}, fallback);
    try {
      const parsed = JSON.parse(raw);
      return Object.assign({}, fallback, parsed);
    } catch (_) {
      return Object.assign({}, fallback);
    }
  }

  function loadSettings() {
    const defaults = TLMN.Constants.DEFAULT_SETTINGS;
    try {
      const raw = global.localStorage ? global.localStorage.getItem(SETTINGS_KEY) : null;
      let rawParsed = null;
      if (raw) {
        try {
          rawParsed = JSON.parse(raw);
        } catch (_) {}
      }
      const merged = safeParse(raw, defaults);
      let shouldPersistMigration = false;
      merged.masterVolume = Math.max(0, Math.min(1, Number(merged.masterVolume) || 0.85));
      if (rawParsed && !rawParsed.voiceGenderV2) {
        merged.playerVoiceGender = 'mixed';
        merged.voiceGenderV2 = true;
        shouldPersistMigration = true;
      } else {
        merged.voiceGenderV2 = true;
      }
      if (!['mixed', 'male', 'female'].includes(merged.playerVoiceGender)) {
        merged.playerVoiceGender = 'mixed';
      }
      if (!['fast', 'normal', 'slow'].includes(merged.botSpeed)) {
        merged.botSpeed = 'normal';
      }
      if (!['easy', 'medium', 'hard'].includes(merged.difficulty)) {
        merged.difficulty = 'medium';
      }
      if (!['nhat_an_tat', 'xep_hang'].includes(merged.ruleSet)) {
        merged.ruleSet = 'nhat_an_tat';
      }
      merged.noPigLast = Boolean(merged.noPigLast);
      if (![15, 20, 30].includes(Number(merged.turnTimeoutSec))) {
        merged.turnTimeoutSec = 20;
      } else {
        merged.turnTimeoutSec = Number(merged.turnTimeoutSec);
      }
      merged.autoNextRound = typeof merged.autoNextRound === 'boolean' ? merged.autoNextRound : true;
      if (![3, 5, 10, 15].includes(Number(merged.caroBoardSize))) {
        merged.caroBoardSize = 10;
      } else {
        merged.caroBoardSize = Number(merged.caroBoardSize);
      }
      if (!['easy', 'medium', 'hard'].includes(merged.caroBotDifficulty)) {
        merged.caroBotDifficulty = 'medium';
      }
      if (!['X', 'O', 'alternate'].includes(merged.caroFirstTurn)) {
        merged.caroFirstTurn = 'X';
      }
      merged.caroHighlightLast =
        typeof merged.caroHighlightLast === 'boolean' ? merged.caroHighlightLast : true;

      const cleanedName = String(merged.playerName || '').trim().replace(/\s+/g, ' ').slice(0, 18);
      if (!cleanedName || (!merged.isCustomName && cleanedName === 'Đại Hiệp')) {
        merged.playerName = TLMN.Constants.generateAutoPlayerName();
        merged.isCustomName = false;
        saveSettings(merged);
      } else {
        merged.playerName = cleanedName;
        merged.isCustomName = Boolean(merged.isCustomName);
        if (shouldPersistMigration) {
          saveSettings(merged);
        }
      }
      return merged;
    } catch (_) {
      return Object.assign({}, defaults);
    }
  }

  function saveSettings(settings) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      }
    } catch (_) {
      // Bỏ qua nếu trình duyệt chặn localStorage ở chế độ riêng tư nghiêm ngặt
    }
  }

  function loadStats() {
    try {
      const raw = global.localStorage ? global.localStorage.getItem(STATS_KEY) : null;
      const stats = safeParse(raw, DEFAULT_STATS);
      if (!Array.isArray(stats.funScores) || stats.funScores.length !== 4) {
        stats.funScores = [1000, 1000, 1000, 1000];
      }
      return stats;
    } catch (_) {
      return JSON.parse(JSON.stringify(DEFAULT_STATS));
    }
  }

  function saveStats(stats) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STATS_KEY, JSON.stringify(stats));
      }
    } catch (_) {
      // Bỏ qua lỗi ghi
    }
  }

  function resetStats() {
    const fresh = JSON.parse(JSON.stringify(DEFAULT_STATS));
    saveStats(fresh);
    return fresh;
  }

  TLMN.Storage = {
    loadSettings,
    saveSettings,
    loadStats,
    saveStats,
    resetStats
  };
})(window);
