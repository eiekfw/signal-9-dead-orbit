import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const AUDIO_DIR = path.resolve(__dirname, '../public/audio');

const SAMPLE_RATE = 16000;

function encodeWavMono16(samples, sampleRate = SAMPLE_RATE) {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20);  // PCM format
  buffer.writeUInt16LE(1, 22);  // Mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  buffer.writeUInt16LE(2, 32);  // Block align
  buffer.writeUInt16LE(16, 34); // Bits per sample
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buffer;
}

function envelope(t, duration, attack = 0.015, release = 0.05) {
  if (t < attack) return t / attack;
  if (t > duration - release) return Math.max(0, (duration - t) / release);
  return 1;
}

function seededNoise(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return (s / 0xffffffff) * 2 - 1;
  };
}

function buildAlarm() {
  const dur = 1.4;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const pulse = (t % 0.45) < 0.24 ? 1 : 0;
    const f1 = 740;
    const f2 = 987.77;
    const sig = 0.55 * Math.sin(2 * Math.PI * f1 * t) + 0.35 * Math.sin(2 * Math.PI * f2 * t);
    out[i] = sig * pulse * 0.38 * envelope(t, dur, 0.02, 0.08);
  }
  return out;
}

function buildAirlockUnlock() {
  const dur = 1.8;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  const noise = seededNoise(904729);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    let val = 0;
    // Heavy bolt clunk at t=0.05..0.28
    if (t >= 0.04 && t < 0.28) {
      const lt = t - 0.04;
      val += Math.sin(2 * Math.PI * (140 - lt * 260) * lt) * Math.exp(-lt * 14) * 0.7;
    }
    // Pneumatic hiss at t=0.25..1.35
    if (t >= 0.25 && t < 1.35) {
      const ht = t - 0.25;
      const hissEnv = Math.sin((ht / 1.1) * Math.PI) * 0.32;
      val += noise() * hissEnv;
    }
    // Crisp confirmation triad at t=1.25..1.75
    if (t >= 1.25) {
      const ct = t - 1.25;
      const freq = ct < 0.14 ? 523.25 : ct < 0.28 ? 659.25 : 1046.5;
      val += Math.sin(2 * Math.PI * freq * ct) * 0.32 * Math.exp(-((ct % 0.14)) * 6);
    }
    out[i] = val * envelope(t, dur, 0.01, 0.05);
  }
  return out;
}

function buildPowerSurge() {
  const dur = 1.5;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  const noise = seededNoise(80411);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const freq = 95 + 420 * Math.pow(t / dur, 1.4);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const hum = 0.45 * Math.sin(phase) + 0.18 * Math.sin(phase * 2);
    const snap = t > 1.15 && t < 1.25 ? noise() * 0.35 : 0;
    out[i] = (hum + snap) * 0.55 * envelope(t, dur, 0.06, 0.18);
  }
  return out;
}

function buildAegisChime() {
  const dur = 0.95;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  const notes = [
    { start: 0.0, dur: 0.28, freq: 880 },
    { start: 0.18, dur: 0.32, freq: 659.25 },
    { start: 0.38, dur: 0.55, freq: 1174.66 },
  ];
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    let val = 0;
    for (const n of notes) {
      if (t >= n.start && t <= n.start + n.dur) {
        const lt = t - n.start;
        val += (Math.sin(2 * Math.PI * n.freq * lt) + 0.25 * Math.sin(4 * Math.PI * n.freq * lt)) *
          Math.exp(-lt * 6.5) * 0.3;
      }
    }
    out[i] = val;
  }
  return out;
}

function buildMaraComms() {
  const dur = 0.55;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  const noise = seededNoise(1999);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    let val = 0;
    if (t < 0.14) {
      val += noise() * 0.22 * (1 - t / 0.14);
    }
    if (t >= 0.12 && t < 0.36) {
      const lt = t - 0.12;
      val += Math.sin(2 * Math.PI * 1020 * lt) * 0.28 * Math.exp(-lt * 10);
    }
    if (t >= 0.28 && t < 0.5) {
      const lt = t - 0.28;
      val += Math.sin(2 * Math.PI * 1360 * lt) * 0.25 * Math.exp(-lt * 10);
    }
    out[i] = val;
  }
  return out;
}

function buildThrusterIgnition() {
  const dur = 2.2;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  const noise = seededNoise(91109);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    // Low-pass filtered roar
    lp = lp * 0.92 + noise() * 0.08;
    const rumble = lp * 2.4 * Math.sin(Math.min(1, t / 1.5) * Math.PI * 0.85);
    const sub = Math.sin(2 * Math.PI * (52 + t * 28) * t) * 0.35;
    let chime = 0;
    if (t > 1.45) {
      const ct = t - 1.45;
      chime = (Math.sin(2 * Math.PI * 523.25 * ct) + Math.sin(2 * Math.PI * 783.99 * ct)) * 0.22 * Math.exp(-ct * 3);
    }
    out[i] = (rumble + sub + chime) * 0.6 * envelope(t, dur, 0.08, 0.25);
  }
  return out;
}

function buildKeypadBeep() {
  const dur = 0.22;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    out[i] = Math.sin(2 * Math.PI * 1240 * t) * 0.28 * envelope(t, dur, 0.01, 0.04);
  }
  return out;
}

function buildKeypadReject() {
  const dur = 0.65;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const pulse = (t < 0.24 || (t > 0.32 && t < 0.6)) ? 1 : 0;
    const freq = t < 0.3 ? 260 : 195;
    const sq = Math.sin(2 * Math.PI * freq * t) + 0.33 * Math.sin(6 * Math.PI * freq * t);
    out[i] = sq * pulse * 0.32 * envelope(t, dur, 0.01, 0.04);
  }
  return out;
}

function buildRadioStatic() {
  const dur = 0.45;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  const noise = seededNoise(7731);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    out[i] = noise() * 0.26 * envelope(t, dur, 0.02, 0.08);
  }
  return out;
}

function buildJettisonVent() {
  const dur = 2.0;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  const noise = seededNoise(660909);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    let val = 0;
    // Explosive separation bolts at t=0.05..0.32
    if (t >= 0.04 && t < 0.32) {
      const lt = t - 0.04;
      val += Math.sin(2 * Math.PI * (185 - lt * 340) * lt) * Math.exp(-lt * 11) * 0.78;
      val += noise() * Math.exp(-lt * 16) * 0.42;
    }
    // Vacuum decompression vent whoosh at t=0.28..1.45
    if (t >= 0.28 && t < 1.45) {
      const vt = t - 0.28;
      lp = lp * 0.84 + noise() * 0.16;
      val += lp * 1.45 * Math.sin((vt / 1.17) * Math.PI) * 0.55;
    }
    // Cold descending protocol tones at t=1.35..1.95
    if (t >= 1.35) {
      const ct = t - 1.35;
      const freq = ct < 0.28 ? 587.33 : 392.0;
      val += Math.sin(2 * Math.PI * freq * ct) * 0.28 * Math.exp(-((ct % 0.28)) * 4.5);
    }
    out[i] = val * envelope(t, dur, 0.015, 0.08);
  }
  return out;
}

export const AUDIO_MANIFEST = {
  alarm: { file: 'alarm.wav', generator: buildAlarm },
  'airlock-unlock': { file: 'airlock-unlock.wav', generator: buildAirlockUnlock },
  'power-surge': { file: 'power-surge.wav', generator: buildPowerSurge },
  'aegis-chime': { file: 'aegis-chime.wav', generator: buildAegisChime },
  'mara-comms': { file: 'mara-comms.wav', generator: buildMaraComms },
  'thruster-ignition': { file: 'thruster-ignition.wav', generator: buildThrusterIgnition },
  'keypad-beep': { file: 'keypad-beep.wav', generator: buildKeypadBeep },
  'keypad-reject': { file: 'keypad-reject.wav', generator: buildKeypadReject },
  'radio-static': { file: 'radio-static.wav', generator: buildRadioStatic },
  'jettison-vent': { file: 'jettison-vent.wav', generator: buildJettisonVent },
};

export function ensureAudioAssets() {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  const generated = [];
  for (const [key, entry] of Object.entries(AUDIO_MANIFEST)) {
    const fullPath = path.join(AUDIO_DIR, entry.file);
    if (!fs.existsSync(fullPath)) {
      const wav = encodeWavMono16(entry.generator());
      fs.writeFileSync(fullPath, wav);
      generated.push(key);
    }
  }
  return generated;
}
