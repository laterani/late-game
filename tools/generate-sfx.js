/**
 * Script tạo bộ file âm thanh hiệu ứng (.wav) gốc 100% không bản quyền cho Tiến Lên Miền Nam
 * Chạy bằng: node tools/generate-sfx.js
 * Tạo ra các file WAV PCM 16-bit 44.1kHz trong thư mục assets/sfx/
 */
'use strict';

const fs = require('fs');
const path = require('path');

const SAMPLE_RATE = 44100;
const OUT_DIR = path.join(__dirname, '..', 'assets', 'sfx');

function writeWav(filename, samplesFloat) {
  const numSamples = samplesFloat.length;
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  // RIFF header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);

  // fmt subchunk
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM
  buffer.writeUInt16LE(1, 20);  // AudioFormat = 1
  buffer.writeUInt16LE(1, 22);  // Mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);

  // data subchunk
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samplesFloat[i]));
    const intVal = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
    buffer.writeInt16LE(intVal, 44 + i * 2);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, filename), buffer);
}

// Bộ tạo nhiễu trắng tất định (deterministic PRNG) để file tạo lại luôn đồng nhất
let seed = 20120140;
function randNoise() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 0xffffffff) * 2 - 1;
}

// 1. Tiếng click chọn bài: ngắn, đanh, rõ kiểu game bài cổ điển
function genClick() {
  const dur = 0.045;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 95);
    const tone = Math.sin(2 * Math.PI * (1250 - t * 9000) * t) * 0.65;
    const snap = randNoise() * Math.exp(-t * 180) * 0.35;
    out[i] = (tone + snap) * env * 0.85;
  }
  return out;
}

// 2. Tiếng chia 1 lá bài (whoosh-flick)
function genDeal() {
  const dur = 0.085;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.sin(Math.min(1, t / 0.012) * (Math.PI / 2)) * Math.exp(-t * 42);
    const noise = randNoise();
    lp = lp * 0.62 + noise * 0.38;
    const high = noise - lp;
    const flick = Math.sin(2 * Math.PI * (680 + t * 2400) * t) * Math.exp(-t * 65) * 0.25;
    out[i] = (high * 0.75 + flick) * env * 0.85;
  }
  return out;
}

// 3. Tiếng xào bài (chuỗi nhiều nhịp lạch cạch nhanh của chồng bài)
function genShuffle() {
  const dur = 0.62;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  const pulses = 16;
  for (let p = 0; p < pulses; p++) {
    const offsetSec = p * 0.034 + (p % 2) * 0.004;
    const startIdx = Math.floor(offsetSec * SAMPLE_RATE);
    const pulseLen = Math.floor(0.032 * SAMPLE_RATE);
    for (let j = 0; j < pulseLen && startIdx + j < n; j++) {
      const t = j / SAMPLE_RATE;
      const env = Math.exp(-t * 115);
      const val =
        (randNoise() * 0.72 + Math.sin(2 * Math.PI * (900 + p * 35) * t) * 0.28) * env * 0.68;
      out[startIdx + j] += val;
    }
  }
  return out;
}

// 4. Tiếng đặt bài xuống bàn nỉ (thud + crisp card slap)
function genPlay() {
  const dur = 0.13;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const thud = Math.sin(2 * Math.PI * (195 * Math.exp(-t * 22)) * t) * Math.exp(-t * 32) * 0.7;
    const slap = randNoise() * Math.exp(-t * 78) * 0.58;
    const crisp = Math.sin(2 * Math.PI * 820 * t) * Math.exp(-t * 95) * 0.22;
    out[i] = (thud + slap + crisp) * 0.9;
  }
  return out;
}

// 5. Tiếng lật bài
function genFlip() {
  const dur = 0.095;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 48);
    const sweep = Math.sin(2 * Math.PI * (420 + t * 4800) * t) * 0.42;
    const paper = randNoise() * Math.exp(-t * 62) * 0.48;
    out[i] = (sweep + paper) * env * 0.85;
  }
  return out;
}

// 6. Tiếng chặt heo (tiếng chém kim loại sắc + tiếng nổ trầm uy lực kiểu game bài 2012)
function genChop() {
  const dur = 0.52;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    // Tiếng vung kiếm sắc đầu nhịp
    const slashFreq = 2400 * Math.exp(-t * 8.5) + 320;
    const slash = Math.sin(2 * Math.PI * slashFreq * t) * Math.exp(-t * 14) * 0.45;
    const metalRing =
      (Math.sin(2 * Math.PI * 1680 * t) + 0.6 * Math.sin(2 * Math.PI * 2530 * t)) *
      Math.exp(-t * 8.5) *
      0.24;
    // Tiếng chấn động trầm khi chặt xuống bàn
    const boom = Math.sin(2 * Math.PI * (125 * Math.exp(-t * 9)) * t) * Math.exp(-t * 7.5) * 0.65;
    const burst = randNoise() * Math.exp(-t * 28) * 0.45;
    out[i] = Math.tanh((slash + metalRing + boom + burst) * 1.15) * 0.88;
  }
  return out;
}

// 7. Hiệu ứng Tứ Quý (hợp âm vàng kim vang dội)
function genQuad() {
  const dur = 0.68;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    let sum = 0;
    notes.forEach((freq, idx) => {
      const start = idx * 0.045;
      if (t >= start) {
        const lt = t - start;
        const env = Math.min(1, lt / 0.01) * Math.exp(-lt * 4.5);
        sum +=
          (Math.sin(2 * Math.PI * freq * lt) * 0.65 +
            Math.sin(2 * Math.PI * freq * 2 * lt) * 0.25 +
            Math.sin(2 * Math.PI * freq * 3 * lt) * 0.1) *
          env;
      }
    });
    out[i] = Math.tanh(sum * 0.55) * 0.85;
  }
  return out;
}

// 8. Âm thanh chiến thắng (kèn fanfare vui tươi cổ điển)
function genWin() {
  const dur = 1.15;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  const melody = [
    { f: 523.25, start: 0.0, len: 0.14 },
    { f: 659.25, start: 0.14, len: 0.14 },
    { f: 783.99, start: 0.28, len: 0.14 },
    { f: 1046.5, start: 0.43, len: 0.68 }
  ];
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    let s = 0;
    for (const note of melody) {
      if (t >= note.start && t <= note.start + note.len + 0.15) {
        const lt = t - note.start;
        const env = Math.min(1, lt / 0.012) * Math.exp(-lt * (note.len > 0.3 ? 2.6 : 7.5));
        s +=
          (Math.sin(2 * Math.PI * note.f * lt) * 0.6 +
            Math.sin(2 * Math.PI * note.f * 2 * lt) * 0.25 +
            Math.sin(2 * Math.PI * (note.f * 0.5) * lt) * 0.2) *
          env;
      }
    }
    out[i] = Math.tanh(s * 0.85) * 0.85;
  }
  return out;
}

// 9. Âm thanh thua cuộc (giai điệu trầm xuống)
function genLose() {
  const dur = 0.95;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  const melody = [
    { f: 392.0, start: 0.0, len: 0.2 },
    { f: 369.99, start: 0.21, len: 0.2 },
    { f: 349.23, start: 0.42, len: 0.2 },
    { f: 311.13, start: 0.63, len: 0.32 }
  ];
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    let s = 0;
    for (const note of melody) {
      if (t >= note.start) {
        const lt = t - note.start;
        const env = Math.min(1, lt / 0.015) * Math.exp(-lt * 4.8);
        const vib = 1 + Math.sin(2 * Math.PI * 5.5 * lt) * 0.006;
        s +=
          (Math.sin(2 * Math.PI * note.f * vib * lt) * 0.65 +
            Math.sin(2 * Math.PI * note.f * 2 * vib * lt) * 0.2) *
          env;
      }
    }
    out[i] = Math.tanh(s * 0.8) * 0.8;
  }
  return out;
}

// 10. Tiếng bỏ lượt (gõ gỗ nhẹ)
function genPass() {
  const dur = 0.09;
  const n = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 55);
    out[i] = Math.sin(2 * Math.PI * (310 - t * 900) * t) * env * 0.65;
  }
  return out;
}

writeWav('click.wav', genClick());
writeWav('deal.wav', genDeal());
writeWav('shuffle.wav', genShuffle());
writeWav('play.wav', genPlay());
writeWav('flip.wav', genFlip());
writeWav('chop.wav', genChop());
writeWav('quad.wav', genQuad());
writeWav('win.wav', genWin());
writeWav('lose.wav', genLose());
writeWav('pass.wav', genPass());

console.log('Đã tạo thành công 10 file WAV hiệu ứng âm thanh trong assets/sfx/');
