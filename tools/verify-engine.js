/**
 * Bộ kiểm thử tự động toàn diện cho Luật Tiến Lên Miền Nam, Ánh xạ Giọng Đọc & AI Bot
 * Chạy bằng: node tools/verify-engine.js
 */
'use strict';

const assert = require('assert');
global.window = global;

require('../js/constants.js');
require('../assets/voices/voice-manifest.js');
require('../js/rules.js');
require('../js/bot.js');
require('../js/voice.js');
require('../js/audio.js');
require('../js/caro.js');

const { Rules, Bot, Voice, Audio, VoiceManifest, Constants, Caro } = global.TLMN;
const { COMBO_TYPES } = Constants;

function card(code) {
  const suitChar = code.slice(-1);
  const rankStr = code.slice(0, -1);
  const rIdx = Constants.RANKS.findIndex((r) => r.code === rankStr);
  const sIdx = Constants.SUITS.findIndex((s) => s.code === suitChar);
  assert(rIdx >= 0 && sIdx >= 0, 'Mã bài không hợp lệ: ' + code);
  return Rules.createCard(rIdx, sIdx);
}

function cards(str) {
  return str.trim().split(/\s+/).map(card);
}

console.log('1. Kiểm tra thứ tự bộ bài 52 lá (3♠ -> 2♥)...');
const deck = Rules.createDeck();
assert.strictEqual(deck.length, 52);
assert.strictEqual(card('3S').power, 0);
assert.strictEqual(card('3C').power, 1);
assert.strictEqual(card('3D').power, 2);
assert.strictEqual(card('3H').power, 3);
assert.strictEqual(card('2H').power, 51);
assert(card('2H').power > card('2D').power);
assert(card('2D').power > card('2C').power);
assert(card('2C').power > card('2S').power);

console.log('2. Kiểm tra nhận diện tổ hợp & cấm ghép Heo (2) vào Sảnh / Đôi thông...');
assert.strictEqual(Rules.analyzeCombo(cards('3S')).type, COMBO_TYPES.SINGLE);
assert.strictEqual(Rules.analyzeCombo(cards('5S 5H')).type, COMBO_TYPES.PAIR);
assert.strictEqual(Rules.analyzeCombo(cards('AS AC AH')).type, COMBO_TYPES.TRIPLE);
assert.strictEqual(Rules.analyzeCombo(cards('4S 4C 4D 4H')).type, COMBO_TYPES.QUAD);
assert.strictEqual(Rules.analyzeCombo(cards('3S 4D 5H')).type, COMBO_TYPES.STRAIGHT);
assert.strictEqual(Rules.analyzeCombo(cards('10S JC QD KH AS')).type, COMBO_TYPES.STRAIGHT);
// Sảnh chứa 2 phải bị từ chối!
assert.strictEqual(Rules.analyzeCombo(cards('QH KD AS 2H')).valid, false);
assert.strictEqual(Rules.analyzeCombo(cards('2S 3C 4D')).valid, false);
// Đôi thông hợp lệ & không hợp lệ
const threePairs = Rules.analyzeCombo(cards('7S 7C 8D 8H 9S 9D'));
assert.strictEqual(threePairs.type, COMBO_TYPES.CONSECUTIVE_PAIRS);
assert.strictEqual(threePairs.pairCount, 3);
const fourPairs = Rules.analyzeCombo(cards('JS JC QD QH KS KC AD AH'));
assert.strictEqual(fourPairs.type, COMBO_TYPES.CONSECUTIVE_PAIRS);
assert.strictEqual(fourPairs.pairCount, 4);
assert.strictEqual(Rules.analyzeCombo(cards('KS KC AD AH 2S 2H')).valid, false);

console.log('3. Kiểm tra 100% mã giọng đọc (voiceKey) khớp với VoiceManifest...');
for (const r of Constants.RANKS) {
  for (const prefix of ['single_', 'pair_', 'triple_', 'quad_']) {
    const key = prefix + r.code;
    assert(VoiceManifest.VOICE_MAP[key], 'Thiếu voiceKey trong manifest: ' + key);
  }
}
for (let rIdx = 2; rIdx <= 11; rIdx++) {
  const key = 'straight_to_' + Constants.RANKS[rIdx].code;
  assert(VoiceManifest.VOICE_MAP[key], 'Thiếu voiceKey sảnh: ' + key);
}
for (const specialKey of [
  'straight_dragon',
  'three_pairs',
  'four_pairs',
  'five_pairs',
  'six_pairs',
  'chop_pig',
  'chop_pair_pig',
  'chop_overlap',
  'pass',
  'no_card',
  'one_card_left',
  'win',
  'instant_win'
]) {
  assert(VoiceManifest.VOICE_MAP[specialKey], 'Thiếu voiceKey đặc biệt: ' + specialKey);
}

console.log('4. Kiểm tra luật Chặt Heo, Chặt Đôi Heo và Bốn Đôi Thông không cần vòng...');
const singlePigRed = Rules.analyzeCombo(cards('2H'));
const pairPig = Rules.analyzeCombo(cards('2D 2H'));
const quad3 = Rules.analyzeCombo(cards('3S 3C 3D 3H'));
const quad4 = Rules.analyzeCombo(cards('4S 4C 4D 4H'));

// 3 đôi thông chặt 1 Heo Cơ (cần vòng), không chặt được Đôi Heo
assert.strictEqual(Rules.canBeatCombo(threePairs, singlePigRed, { hasPassedInTrick: false }).isChop, true);
assert.strictEqual(Rules.canBeatCombo(threePairs, singlePigRed, { hasPassedInTrick: true }).ok, false);
assert.strictEqual(Rules.canBeatCombo(threePairs, pairPig, { hasPassedInTrick: false }).ok, false);

// Tứ quý 3 chặt 1 Heo, Đôi Heo, 3 đôi thông; thua Tứ quý 4
assert.strictEqual(Rules.canBeatCombo(quad3, singlePigRed, { hasPassedInTrick: false }).chopType, 'CHOP_PIG');
assert.strictEqual(Rules.canBeatCombo(quad3, pairPig, { hasPassedInTrick: false }).chopType, 'CHOP_PAIR_PIG');
assert.strictEqual(Rules.canBeatCombo(quad3, threePairs, { hasPassedInTrick: false }).chopType, 'CHOP_OVERLAP');
assert.strictEqual(Rules.canBeatCombo(quad3, quad4, { hasPassedInTrick: false }).ok, false);
assert.strictEqual(Rules.canBeatCombo(quad4, quad3, { hasPassedInTrick: false }).isChop, true);
assert.strictEqual(Rules.canBeatCombo(quad3, singlePigRed, { hasPassedInTrick: true }).ok, false);

// Bốn đôi thông chặt được tất cả kể cả Tứ quý và chặt KHÔNG CẦN VÒNG!
assert.strictEqual(Rules.canBeatCombo(fourPairs, singlePigRed, { hasPassedInTrick: true }).isChop, true);
assert.strictEqual(Rules.canBeatCombo(fourPairs, pairPig, { hasPassedInTrick: true }).chopType, 'CHOP_PAIR_PIG');
assert.strictEqual(Rules.canBeatCombo(fourPairs, quad4, { hasPassedInTrick: true }).chopType, 'CHOP_OVERLAP');

console.log('5. Kiểm tra Tới Trắng & Thối Heo / Cóng...');
const dragonHand = cards('3S 4C 5D 6H 7S 8C 9D 10H JS QC KD AH 2S');
assert.strictEqual(Rules.checkInstantWin(dragonHand, false).title, 'SẢNH RỒNG');
const fourPigsHand = cards('2S 2C 2D 2H 3S 5C 7D 9H JS KC AD 4H 6S');
assert.strictEqual(Rules.checkInstantWin(fourPigsHand, false).title, 'TỨ QUÝ HEO');
const sixPairsHand = cards('3S 3C 5D 5H 7S 7C 9D 9H JS JC KD KH AS');
assert.strictEqual(Rules.checkInstantWin(sixPairsHand, false).title, 'SÁU ĐÔI');

const congWithRedPig = Rules.evaluateRemainingHandPenalty(
  cards('3S 4C 5C 7D 8H 9S 10C JD QH KS AC 2S 2H'),
  0
);
assert.strictEqual(congWithRedPig.isCong, true);
assert.strictEqual(congWithRedPig.isBurned, true);
assert.strictEqual(congWithRedPig.totalPenaltyPoints, 26 + 3 + 6);

console.log('6. Mô phỏng 150 ván đấu tự động 4 Bot ở cả 3 mức độ (Dễ / Trung bình / Khó)...');
const difficulties = ['easy', 'medium', 'hard'];
for (let g = 0; g < 150; g++) {
  const diff = difficulties[g % 3];
  const hands = Rules.dealHands();
  let turn = Rules.findThreeSpadesHolder(hands);
  let must3S = true;

  // Nếu ván chia ngẫu nhiên trúng Tới Trắng thì hợp lệ kết thúc luôn
  let instant = false;
  for (let s = 0; s < 4; s++) {
    if (Rules.checkInstantWin(hands[s], true)) instant = true;
  }
  if (instant) continue;

  let currentCombo = null;
  let lastActor = -1;
  let passed = [false, false, false, false];
  const playedHistory = [];
  let steps = 0;

  while (steps < 400) {
    steps++;
    const move = Bot.decideMove(hands[turn], {
      currentCombo,
      hasPassedInTrick: passed[turn],
      mustIncludeThreeSpades: must3S,
      opponentCardCounts: [
        hands[(turn + 1) % 4].length,
        hands[(turn + 2) % 4].length,
        hands[(turn + 3) % 4].length
      ],
      playedCardsHistory: playedHistory,
      difficulty: diff
    });

    if (move) {
      const check = Rules.canBeatCombo(move, currentCombo, {
        hasPassedInTrick: passed[turn],
        mustIncludeThreeSpades: must3S
      });
      assert.strictEqual(check.ok, true, `Bot (${diff}) đánh nước không hợp lệ!`);
      const pSet = new Set(move.cards.map((c) => c.power));
      hands[turn] = hands[turn].filter((c) => !pSet.has(c.power));
      playedHistory.push(...move.cards);
      currentCombo = move;
      lastActor = turn;
      must3S = false;
      passed[turn] = false;

      if (hands[turn].length === 0) break; // Có người tới!
    } else {
      assert(currentCombo !== null, 'Bot không được bỏ lượt khi mở vòng mới!');
      passed[turn] = true;
    }

    // Tìm lượt tiếp theo
    let nextFound = false;
    for (let k = 1; k <= 4; k++) {
      const cand = (turn + k) % 4;
      if (cand === lastActor) {
        currentCombo = null;
        passed = [false, false, false, false];
        turn = lastActor;
        nextFound = true;
        break;
      }
      if (hands[cand].length > 0 && !passed[cand]) {
        turn = cand;
        nextFound = true;
        break;
      }
    }
    assert(nextFound, 'Không tìm thấy lượt tiếp theo!');
  }

  assert(steps < 400, 'Ván bài vượt quá giới hạn bước!');
  const totalRemaining = hands.reduce((acc, h) => acc + h.length, 0);
  assert.strictEqual(totalRemaining + playedHistory.length, 52, 'Tổng số lá bài phải bảo toàn đúng 52 lá!');
}

console.log('7. Kiểm tra luật Cờ Caro (3x3, 5x5, 10x10, 15x15) & AI Kỳ Thủ Caro...');
// 3x3: thắng 3 chéo
const b3 = ['X', '', '', '', 'X', '', '', '', 'X'];
const w3 = Caro.checkWinAt(b3, 3, 3, 8);
assert.strictEqual(w3.isWin, true);
assert.strictEqual(w3.winningCells.length, 3);

// 5x5: thắng 4 dọc
const b5 = new Array(25).fill('');
[2, 7, 12, 17].forEach((idx) => (b5[idx] = 'O'));
assert.strictEqual(Caro.checkWinAt(b5, 5, 4, 12).isWin, true);

// 10x10: 4 ô chưa thắng, 5 ô mới thắng
const b10 = new Array(100).fill('');
[22, 23, 24, 25].forEach((idx) => (b10[idx] = 'X'));
assert.strictEqual(Caro.checkWinAt(b10, 10, 5, 25).isWin, false);
// AI Khó phải chặn ngay ở ô 21 hoặc 26!
const blockMove = Caro.chooseBotMove(b10, 10, 5, 'hard');
assert(blockMove === 21 || blockMove === 26, 'AI Caro Khó phải chặn đường 4 ô liên tiếp! Nước chọn: ' + blockMove);
b10[26] = 'X';
assert.strictEqual(Caro.checkWinAt(b10, 10, 5, 26).isWin, true);

// 15x15: thắng chéo ngược / (hàng tăng 1, cột giảm 1 -> bước +14)
const b15 = new Array(225).fill('');
[38, 52, 66, 80].forEach((idx) => (b15[idx] = 'O'));
// AI Trung bình/Khó cầm O thấy mình có 4 ô liên tiếp phải đánh dứt điểm thắng ngay ở 24 hoặc 94!
const winMove = Caro.chooseBotMove(b15, 15, 5, 'hard');
assert(winMove === 24 || winMove === 94, 'AI Caro phải đánh nước thắng trực tiếp 5 ô! Nước chọn: ' + winMove);
b15[winMove] = 'O';
assert.strictEqual(Caro.checkWinAt(b15, 15, 5, winMove).isWin, true);

console.log('8. Kiểm tra phân loại giọng Nam/Nữ, cờ MP3 0ms và bấm đúp chọn nhanh tổ hợp...');
assert.strictEqual(
  Voice.classifyVietnameseVoiceGender('Microsoft HoaiMy Online (Natural) - Vietnamese (Vietnam)'),
  'female'
);
assert.strictEqual(Voice.classifyVietnameseVoiceGender('Samsung Vietnamese Female'), 'female');
assert.strictEqual(Voice.classifyVietnameseVoiceGender('Google Tiếng Việt'), 'female');
assert.strictEqual(
  Voice.classifyVietnameseVoiceGender('Microsoft NamMinh Online (Natural) - Vietnamese (Vietnam)'),
  'male'
);
assert.strictEqual(Voice.classifyVietnameseVoiceGender('Microsoft An - Vietnamese (Vietnam)'), 'male');
assert.strictEqual(Voice.classifyVietnameseVoiceGender('Samsung Vietnamese Male'), 'male');
assert.strictEqual(VoiceManifest.HAS_PREBUILT_MP3.male, true);
assert.strictEqual(VoiceManifest.HAS_PREBUILT_MP3.female, true);

// Giả lập trình duyệt CHỈ có giọng Tiếng Anh (không có giọng Việt) -> tuyệt đối không gọi TTS tiếng Anh đọc lớ lớ!
let englishTtsCalled = false;
global.speechSynthesis = {
  getVoices: () => [
    { name: 'Microsoft David - English (United States)', lang: 'en-US' },
    { name: 'Samantha', lang: 'en-US' }
  ],
  speak: () => {
    englishTtsCalled = true;
  },
  cancel: () => {}
};
Voice.init();
assert.strictEqual(
  Voice.hasNativeVietnameseSpeechVoice(),
  false,
  'Trình duyệt chỉ có giọng en-US thì hasNativeVietnameseSpeechVoice phải trả về false!'
);
Voice.speakExpressive('Câu không có MP3 thử nghiệm', { gender: 'male' }, 'laugh', 0);
assert.strictEqual(englishTtsCalled, false, 'Tuyệt đối không được cho TTS tiếng Anh đọc chữ tiếng Việt!');

// Kiểm tra phát chồng đa luồng (Polyphonic overlap): Khi 2 giọng phát liên tiếp sát nhau, KHÔNG được gọi cancel() ngắt câu trước!
let cancelCountOnOverlap = 0;
let spokenCountOnOverlap = 0;
global.SpeechSynthesisUtterance = function (txt) {
  this.text = txt;
};
global.speechSynthesis = {
  getVoices: () => [{ name: 'Microsoft HoaiMy Online (Natural) - Vietnamese (Vietnam)', lang: 'vi-VN' }],
  speak: () => {
    spokenCountOnOverlap++;
  },
  cancel: () => {
    cancelCountOnOverlap++;
  }
};
Voice.init();
Voice.speakExpressive('Câu 1 đang đọc', { gender: 'female' }, 'laugh', 0);
Voice.speakExpressive('Câu 2 phát chồng luôn', { gender: 'male' }, 'hurry', 0);
assert.strictEqual(spokenCountOnOverlap, 2, 'Cả 2 câu phát sát nhau đều phải được phát!');
assert.strictEqual(cancelCountOnOverlap, 0, 'Phát câu thứ 2 không được cancel() ngắt cụt câu thứ 1!');
delete global.SpeechSynthesisUtterance;
delete global.speechSynthesis;

// Kiểm tra chế độ đọc Nam Nữ lộn xộn ('mixed') so với cố định 'male' và 'female'
Voice.configure({ voiceGenderMode: 'mixed' });
const sampledMixedGenders = [];
let streakCount = 0;
let prevSampled = '';
for (let i = 0; i < 24; i++) {
  const g = Voice.resolveEffectiveProfile({ gender: 'male' }).gender;
  sampledMixedGenders.push(g);
  streakCount = g === prevSampled ? streakCount + 1 : 1;
  prevSampled = g;
  assert(streakCount <= 2, 'Chế độ Nam Nữ lộn xộn không được lặp quá 2 lần liên tiếp cùng 1 giới tính!');
}
assert(
  sampledMixedGenders.includes('male') && sampledMixedGenders.includes('female'),
  'Chế độ Nam Nữ lộn xộn phải phát xen kẽ cả giọng Nam lẫn giọng Nữ!'
);
Voice.configure({ voiceGenderMode: 'male' });
for (let i = 0; i < 6; i++) {
  assert.strictEqual(Voice.resolveEffectiveProfile({ gender: 'female' }).gender, 'male');
}
Voice.configure({ voiceGenderMode: 'female' });
for (let i = 0; i < 6; i++) {
  assert.strictEqual(Voice.resolveEffectiveProfile({ gender: 'male' }).gender, 'female');
}
assert.strictEqual(
  Voice.resolveEffectiveProfile({ gender: 'male', forceExactGender: true }).gender,
  'male',
  'Nút nghe thử Phòng thu phải giữ đúng giới tính cần nghe thử!'
);
Voice.configure({ voiceGenderMode: 'mixed' });

// Kiểm tra bấm đúp lá 8 tự chọn cả Sảnh hoặc Đôi chứa lá 8
const testHand = cards('3S 7C 8D 9H JS JC 2H');
const smartLead = Bot.findSmartCombosForCard(testHand, card('8D'), null, {});
assert(smartLead.length > 0 && smartLead[0].length === 3, 'Đúp vào lá 8 trong sảnh 7-8-9 phải chọn cả sảnh 3 lá!');
const smartBeatPair = Bot.findSmartCombosForCard(testHand, card('JS'), Rules.analyzeCombo(cards('5S 5D')), {});
assert(
  smartBeatPair.length > 0 && smartBeatPair[0].type === COMBO_TYPES.PAIR,
  'Đúp vào lá J khi bàn đang đánh Đôi 5 phải chọn ngay Đôi J!'
);

// Kiểm tra tự động gợi ý khi tới lượt: Ưu tiên Sảnh -> Đôi -> Con lẻ
const autoSuggestStraight = Bot.suggestMovesForPlayer(testHand, null, {});
assert.strictEqual(autoSuggestStraight[0].type, COMBO_TYPES.STRAIGHT, 'Có Sảnh phải tự gợi ý Sảnh khi mở vòng!');
const handWithPairNoStraight = cards('4S 8C 8D QH 2S');
const autoSuggestPair = Bot.suggestMovesForPlayer(handWithPairNoStraight, null, {});
assert.strictEqual(autoSuggestPair[0].type, COMBO_TYPES.PAIR, 'Không có Sảnh nhưng có Đôi phải tự gợi ý Đôi!');
const handOnlySingles = cards('4S 7D 10C KH 2S');
const autoSuggestSingle = Bot.suggestMovesForPlayer(handOnlySingles, null, {});
assert.strictEqual(autoSuggestSingle[0].type, COMBO_TYPES.SINGLE, 'Chỉ có lẻ phải tự gợi ý lá lẻ nhỏ nhất!');
assert.strictEqual(autoSuggestSingle[0].cards[0].id, '4S');

console.log('9. Kiểm tra tạo tên tự động & khử trùng lặp tên 100% trong cùng ván bài...');
const usedSet = new Set();
const n1 = Constants.makeUniqueName('Minh', usedSet, 18);
const n2 = Constants.makeUniqueName('minh', usedSet, 18);
const n3 = Constants.makeUniqueName('  MINH  ', usedSet, 18);
const n4 = Constants.makeUniqueName('Minh (2)', usedSet, 18);
assert.strictEqual(n1, 'Minh');
assert.strictEqual(n2, 'minh (2)');
assert.strictEqual(n3, 'MINH (3)');
assert.strictEqual(n4, 'Minh (4)');
assert.strictEqual(new Set([n1, n2, n3, n4].map(Constants.normalizeNameKey)).size, 4);

// Tên tự động không bao giờ trùng tên 3 Bot mặc định
for (let i = 0; i < 30; i++) {
  const autoName = Constants.generateAutoPlayerName();
  for (let b = 1; b <= 3; b++) {
    assert.notStrictEqual(
      Constants.normalizeNameKey(autoName),
      Constants.normalizeNameKey(Constants.DEFAULT_CHARACTERS[b].name)
    );
  }
}

console.log('9b. Kiểm tra tự động đánh con nhỏ nhất hợp lệ khi hết 15s / 20s / 30s...');
assert.deepStrictEqual(Constants.TURN_TIMEOUT_OPTIONS, [15, 20, 30]);
// Ván đầu có 3♠: dù trên tay có đôi 3 hay sảnh 3-4-5, hết giờ tự đánh đúng 1 con 3♠ nhỏ nhất
const firstTurnHand = cards('3S 3H 4C 5D 9S 2H');
const autoFirst = Rules.findSmallestValidMove(firstTurnHand, null, { mustIncludeThreeSpades: true });
assert(autoFirst && autoFirst.length === 1 && autoFirst.cards[0].id === '3S');
// Mở vòng thường: dù có Đôi 4 và Sảnh 4-5-6, hết giờ chỉ đánh đúng 1 con lẻ nhỏ nhất (4♣)
const openTurnHand = cards('4C 4H 5S 6D 10C 2S');
const autoOpen = Rules.findSmallestValidMove(openTurnHand, null, { mustIncludeThreeSpades: false });
assert(autoOpen && autoOpen.length === 1 && autoOpen.cards[0].id === '4C');
// Đỡ bài lẻ: chọn con lẻ nhỏ nhất lớn hơn bài trên bàn
const beatSingleHand = cards('5S 8C 8H JC 2D');
const autoBeatSingle = Rules.findSmallestValidMove(beatSingleHand, Rules.analyzeCombo(cards('8D')), {});
assert(autoBeatSingle && autoBeatSingle.length === 1 && autoBeatSingle.cards[0].id === '8H');
// Đỡ đôi: có 3 lá 7 (7♠, 7♣, 7♥) đè Đôi 6 -> chọn đúng cặp chất nhỏ nhất (7♠ + 7♣)
const beatPairHand = cards('4S 7S 7C 7H QS QD');
const autoBeatPair = Rules.findSmallestValidMove(beatPairHand, Rules.analyzeCombo(cards('6C 6D')), {});
assert(
  autoBeatPair &&
    autoBeatPair.type === COMBO_TYPES.PAIR &&
    autoBeatPair.cards[0].id === '7S' &&
    autoBeatPair.cards[1].id === '7C'
);
// Không có bài đỡ -> trả về null để tự Bỏ lượt
const noMoveHand = cards('4S 6C 9D KH');
assert.strictEqual(Rules.findSmallestValidMove(noMoveHand, Rules.analyzeCombo(cards('AS')), {}), null);

console.log('9c. Kiểm tra 8 Icon động vui nhộn, âm thanh SFX biểu cảm & ngữ điệu giọng đọc Tán gẫu nhanh...');
assert.strictEqual(Constants.QUICK_EMOTES.length, 8);
assert.strictEqual(Constants.QUICK_CHAT_ITEMS.length, 6);
assert.strictEqual(typeof Audio.playEmoteSfx, 'function');
assert.strictEqual(typeof Voice.speakExpressive, 'function');
for (const em of Constants.QUICK_EMOTES) {
  assert(em.svg && em.svg.startsWith('<svg') && !/\bid="/.test(em.svg), 'SVG icon động không hợp lệ hoặc chứa trùng ID: ' + em.id);
  assert(Constants.EMOTION_PROSODY[em.emotion], 'Thiếu cấu hình ngữ điệu cho cảm xúc: ' + em.emotion);
  assert(em.spokenText && em.spokenText.length > 3, 'Thiếu câu thoại biểu cảm cho: ' + em.id);
}
for (const ci of Constants.QUICK_CHAT_ITEMS) {
  assert(Constants.EMOTION_PROSODY[ci.emotion], 'Thiếu cấu hình ngữ điệu cho câu chat: ' + ci.id);
  assert(Constants.QUICK_EMOTES.some((e) => e.emoteId === ci.emoteId), 'Thiếu icon động liên kết cho câu chat: ' + ci.id);
}

console.log('9d. Kiểm tra luật tùy chọn "Heo không được đánh cuối" & mô phỏng 120 ván 4 Bot...');
// Mặc định không tích (noPigLast = false): được đánh Heo cuối bình thường
const lastSinglePig = Rules.analyzeCombo(cards('2H'));
assert.strictEqual(Rules.canBeatCombo(lastSinglePig, null, { noPigLast: false, handSize: 1 }).ok, true);
// Khi tích chọn (noPigLast = true): cấm đánh Heo lẻ / Đôi Heo ở nước cuối cùng (handSize === length)
const checkSinglePigLast = Rules.canBeatCombo(lastSinglePig, null, { noPigLast: true, handSize: 1 });
assert.strictEqual(checkSinglePigLast.ok, false);
assert.strictEqual(checkSinglePigLast.reason, 'Heo không được đánh cuối');
assert.strictEqual(
  Rules.canBeatCombo(Rules.analyzeCombo(cards('2S 2H')), null, { noPigLast: true, handSize: 2 }).ok,
  false
);
// Nhưng nếu trên tay còn 2 lá (ví dụ [2♠, 2♥] hoặc [5♠, 2♥]) mà chỉ đánh 1 lá Heo (chưa phải lá cuối) thì vẫn HỢP LỆ!
assert.strictEqual(Rules.canBeatCombo(lastSinglePig, null, { noPigLast: true, handSize: 2 }).ok, true);
// Gợi ý thông minh khi cầm [5♠, 2♥] với noPigLast = true: phải gợi ý đánh 2♥ trước để chừa 5♠ về đích hợp lệ!
const suggestNoPigLast = Bot.suggestMovesForPlayer(cards('5S 2H'), null, { noPigLast: true });
assert.strictEqual(suggestNoPigLast[0].cards[0].id, '2H');

// Mô phỏng 120 ván đấu 4 Bot với noPigLast = true
for (let g = 0; g < 120; g++) {
  const diff = difficulties[g % 3];
  const hands = Rules.dealHands();
  let turn = Rules.findThreeSpadesHolder(hands);
  let must3S = true;
  if ([0, 1, 2, 3].some((s) => Rules.checkInstantWin(hands[s], true))) continue;

  let currentCombo = null;
  let lastActor = -1;
  let passed = [false, false, false, false];
  const playedHistory = [];
  let steps = 0;

  while (steps < 450) {
    steps++;
    const move = Bot.decideMove(hands[turn], {
      currentCombo,
      hasPassedInTrick: passed[turn],
      mustIncludeThreeSpades: must3S,
      noPigLast: true,
      opponentCardCounts: [
        hands[(turn + 1) % 4].length,
        hands[(turn + 2) % 4].length,
        hands[(turn + 3) % 4].length
      ],
      playedCardsHistory: playedHistory,
      difficulty: diff
    });

    if (move) {
      const check = Rules.canBeatCombo(move, currentCombo, {
        hasPassedInTrick: passed[turn],
        mustIncludeThreeSpades: must3S,
        noPigLast: true,
        handSize: hands[turn].length
      });
      assert.strictEqual(check.ok, true, 'Bot vi phạm luật Heo không được đánh cuối!');
      const pSet = new Set(move.cards.map((c) => c.power));
      hands[turn] = hands[turn].filter((c) => !pSet.has(c.power));
      playedHistory.push(...move.cards);
      currentCombo = move;
      lastActor = turn;
      must3S = false;
      passed[turn] = false;

      if (hands[turn].length === 0) {
        assert(
          !move.cards.some((c) => c.rankIndex === Constants.RANK_2_INDEX),
          'Nước về đích cuối cùng không bao giờ được chứa Heo khi bật noPigLast!'
        );
        break;
      }
    } else {
      passed[turn] = true;
    }

    // Tìm lượt tiếp theo (nếu chủ vòng bị kẹt 1 lá Heo cuối thì nhường cái cho người kế tiếp)
    let nextFound = false;
    const startFresh = (owner) => {
      currentCombo = null;
      passed = [false, false, false, false];
      for (let off = 0; off < 4; off++) {
        const cSeat = (owner + off) % 4;
        if (
          hands[cSeat].length > 0 &&
          Rules.generateValidMoves(hands[cSeat], null, { noPigLast: true }).length > 0
        ) {
          turn = cSeat;
          lastActor = cSeat;
          return true;
        }
      }
      return false;
    };

    if (!currentCombo) {
      if (!startFresh((turn + 1) % 4)) break;
      nextFound = true;
    } else {
      for (let k = 1; k <= 4; k++) {
        const cand = (turn + k) % 4;
        if (cand === lastActor) {
          if (!startFresh(lastActor)) {
            steps = -1; // Tất cả người còn lại đều chỉ còn 1 lá Heo bị khóa -> ván kết thúc hợp lệ
          }
          nextFound = true;
          break;
        }
        if (hands[cand].length > 0 && !passed[cand]) {
          turn = cand;
          nextFound = true;
          break;
        }
      }
    }
    if (steps === -1) break;
    assert(nextFound, 'Không tìm thấy lượt tiếp theo ở chế độ cấm Heo cuối!');
  }
  assert(steps < 450, 'Ván bài vượt quá giới hạn bước khi bật cấm Heo cuối!');
}

console.log('9e. Kiểm tra trí tuệ Gợi Ý Thông Minh Nhất (Grandmaster Lookahead & Card-Counting)...');
// 1) Tách 2 sảnh sạch không để lẻ rác: 3-4-5-5-6-7 phải gợi ý đánh sảnh 3 lá (3-4-5) để giữ sảnh 5-6-7 thay vì kéo 3-4-5-6-7 bỏ lẻ 5!
const twinStraightHand = cards('3S 4C 5D 5H 6S 7C');
const twinSug = Bot.suggestMovesForPlayer(twinStraightHand, null, {});
assert.strictEqual(twinSug[0].type, COMBO_TYPES.STRAIGHT);
assert.strictEqual(twinSug[0].length, 3, 'Phải tách sảnh 3 lá (3-4-5) để không bỏ lại lá 5 lẻ!');

// 2) Không phá sảnh 5 lá khi đã có lá lẻ rời đủ sức đỡ bài trên bàn: Bàn đánh 8♦, tay cầm sảnh 7-8-9-10-J + Q♣ rời -> phải gợi ý Q♣!
const keepStraightHand = cards('7S 8C 9D 10H JS QC');
const defendWithoutBreak = Bot.suggestMovesForPlayer(keepStraightHand, Rules.analyzeCombo(cards('8D')), {});
assert.strictEqual(defendWithoutBreak[0].cards[0].id, 'QC', 'Phải dùng Q♣ rời thay vì xé lá 9♦ trong sảnh 5 lá!');

// 3) Chiến thuật "Về đích 2 nhịp chắc thắng" (Boss Checkmate): Tay còn Đôi 3 + 2♥ (bài chủ lớn nhất) -> phải gợi ý đánh 2♥ trước để cướp cái tuyệt đối rồi về Đôi 3!
const checkmate2TurnHand = cards('3S 3C 2H');
const checkmateSug = Bot.suggestMovesForPlayer(checkmate2TurnHand, null, {
  opponentCardCounts: [4, 5, 3]
});
assert.strictEqual(checkmateSug[0].cards[0].id, '2H', 'Còn Đôi 3 + 2♥ bất bại phải đánh 2♥ trước để về đích 2 nhịp chắc thắng!');

// 4) Đếm bài công khai nhận diện Đôi Chủ: Khi 4 con Heo đã đánh hết, Đôi Át trở thành Đôi Chủ bất bại -> trên tay còn [4♠ 4♣ A♦ A♥] phải đánh Đôi Át trước!
const countedBossHand = cards('4S 4C AD AH');
const countedBossSug = Bot.suggestMovesForPlayer(countedBossHand, null, {
  playedCardsHistory: cards('2S 2C 2D 2H'),
  opponentCardCounts: [4, 6, 5]
});
assert.strictEqual(countedBossSug[0].type, COMBO_TYPES.PAIR);
assert.strictEqual(countedBossSug[0].cards[0].rankCode, 'A', 'Khi 4 con Heo đã ra hết, phải nhận diện Đôi Át là bất bại và đánh trước để dứt điểm Đôi 4!');

// 5) Chặn cửa đối thủ kế tiếp báo còn 1 lá: Tay chỉ còn bài lẻ [3♦, 6♣, J♠, A♥], người kế bên còn 1 lá -> phải gợi ý A♥ đè cửa thay vì thả 3♦!
const blockOneCardHand = cards('3D 6C JS AH');
const blockSug = Bot.suggestMovesForPlayer(blockOneCardHand, null, {
  opponentCardCounts: [1, 7, 8]
});
assert.strictEqual(blockSug[0].cards[0].id, 'AH', 'Người kế bên còn 1 lá phải gợi ý lá lẻ lớn nhất (A♥) để chặn cửa!');

// 6a) Về đích 2 nhịp thiên tài với Sảnh tới Át Cơ: Tay chỉ còn đúng 6 lá [10♠, J♣, Q♦, K♥, A♠, A♥] -> đánh luôn sảnh bất bại 10-J-Q-K-A♥ (không sảnh nào đè nổi!) để về luôn A♠!
const aceStraightCheckmateHand = cards('10S JC QD KH AS AH');
const aceCheckmateSug = Bot.suggestMovesForPlayer(aceStraightCheckmateHand, null, {});
assert.strictEqual(aceCheckmateSug[0].type, COMBO_TYPES.STRAIGHT);
assert.strictEqual(aceCheckmateSug[0].length, 5, 'Còn đúng 6 lá phải đánh sảnh bất bại 10-J-Q-K-A♥ để về đích chắc thắng 100%!');

// 6b) Giữa ván còn nhiều bộ [4♠, 4♣, 10♠, J♣, Q♦, K♥, A♠, A♥]: phải gợi ý sảnh 4 lá (10-J-Q-K) để bảo toàn nguyên vẹn Đôi Át làm chốt chặn!
const preserveAcePairHand = cards('4S 4C 10S JC QD KH AS AH');
const preserveAceSug = Bot.suggestMovesForPlayer(preserveAcePairHand, null, {});
assert.strictEqual(preserveAceSug[0].type, COMBO_TYPES.STRAIGHT);
assert.strictEqual(preserveAceSug[0].length, 4, 'Giữa ván phải gợi ý sảnh 10-J-Q-K (4 lá) để bảo toàn Đôi Át!');

// 7) Khi người chơi không đánh bộ gợi ý đầu (Sảnh 7-8-9) mà bấm sang con khác (Đôi 5 hoặc Đôi 9) -> phải tự gợi ý theo Đôi / Sảnh mới của con vừa chọn!
const switchHand = cards('3S 5C 5D 7C 8D 9S 9H');
const switchToFive = Bot.getSmartChoicesForCard(switchHand, card('5C'), null, {
  previousShapeKey: 'STRAIGHT:3:6'
});
assert.strictEqual(switchToFive[0].type, COMBO_TYPES.PAIR, 'Bấm sang lá 5 phải tự gợi ý ngay Đôi 5!');
const switchToNinePair = Bot.getSmartChoicesForCard(switchHand, card('9H'), null, {
  previousShapeKey: 'STRAIGHT:3:6'
});
assert.strictEqual(
  switchToNinePair[0].type,
  COMBO_TYPES.PAIR,
  'Đang nhô Sảnh 7-8-9♠ mà bấm sang 9♥ phải tự hạ sảnh cũ và gợi ý ngay Đôi 9!'
);
assert.strictEqual(
  switchToNinePair[switchToNinePair.length - 1].type,
  COMBO_TYPES.SINGLE,
  'Danh sách xoay vòng của lá bài phải bao gồm cả phương án đánh Lẻ trước khi hạ hết!'
);

console.log('10. Kiểm tra cú pháp toàn bộ module JS (kể cả server.js) và đối chiếu 100% DOM ID với index.html...');
const fs = require('fs');
const path = require('path');
const rootDir = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const htmlIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
const jsDir = path.join(rootDir, 'js');
const jsFiles = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'));
const missingIds = [];

// Kiểm tra cú pháp server.js
new Function(fs.readFileSync(path.join(rootDir, 'server.js'), 'utf8'));

for (const file of jsFiles) {
  const src = fs.readFileSync(path.join(jsDir, file), 'utf8');
  new Function(src);
  for (const match of src.matchAll(/getElementById\('([^']+)'\)/g)) {
    if (!htmlIds.has(match[1])) {
      missingIds.push(`${file} -> #${match[1]}`);
    }
  }
}
assert.strictEqual(missingIds.length, 0, 'Phát hiện ID thiếu trong index.html: ' + missingIds.join(', '));

const allVoiceKeys = Object.keys(VoiceManifest.VOICE_MAP);
const missingMp3s = [];
for (const gender of ['male', 'female']) {
  for (const key of allVoiceKeys) {
    const mp3File = path.join(rootDir, 'assets', 'voices', gender, `${key}.mp3`);
    if (!fs.existsSync(mp3File) || fs.statSync(mp3File).size < 500) {
      missingMp3s.push(`${gender}/${key}.mp3`);
    }
  }
}
assert.strictEqual(missingMp3s.length, 0, 'Thiếu file MP3 giọng đọc tiếng Việt: ' + missingMp3s.join(', '));

// Kiểm tra CSS Cài đặt trên điện thoại xếp dọc 1 cột & không bị giới hạn max-width UA khi xoay ngang tự động
const mainCss = fs.readFileSync(path.join(rootDir, 'css', 'main.css'), 'utf8');
assert(
  !/html\.is-compact-stage\s+\.settings-split-layout[\s\S]{0,80}1fr\s+1fr/.test(mainCss),
  'Không được ép .settings-split-layout thành 2 cột trên màn hình điện thoại compact!'
);
assert(
  /html\.is-mobile-stage\s+\.settings-split-layout[\s\S]{0,120}grid-template-columns:\s*1fr/.test(mainCss),
  'Cài đặt trên điện thoại (is-mobile-stage) phải xếp dọc 1 cột (grid-template-columns: 1fr)!'
);
assert(
  /\.retro-dialog\s*\{[\s\S]*?max-width:\s*calc\(var\(--stage-w/.test(mainCss),
  '.retro-dialog phải khai báo max-width theo --stage-w để không bị cắt ngang bởi UA stylesheet khi điện thoại xoay 90 độ!'
);
console.log(
  `Đã xác thực cú pháp ${jsFiles.length} module client + server.js, ${htmlIds.size} phần tử DOM và ${allVoiceKeys.length * 2} file MP3 giọng Việt khớp 100%!`
);

console.log('TẤT CẢ BÀI KIỂM THỬ ĐỀU THÀNH CÔNG 100%!');
