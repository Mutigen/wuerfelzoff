// Toene, vollstaendig im Geraet erzeugt (keine Tondateien).
let ctx = null;
let master = null;
let enabled = true;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function unlockAudio() { ac(); }
export function setSound(on) { enabled = on; }

function tone(freq, dur, { type = 'sine', vol = 0.3, at = 0, slide = 0 } = {}) {
  if (!enabled) return;
  const c = ac(); if (!c) return;
  const t0 = c.currentTime + at;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.02);
}

function noise(dur, { vol = 0.3, at = 0, freq = 1800, q = 1.2 } = {}) {
  if (!enabled) return;
  const c = ac(); if (!c) return;
  const t0 = c.currentTime + at;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = c.createBufferSource(); s.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t0);
}

export const sfx = {
  click() { tone(660, 0.06, { type: 'triangle', vol: 0.18 }); },
  diceHit(n) { noise(0.07, { vol: 0.5 - Math.min(n, 4) * 0.07, freq: 2400 - n * 150 }); tone(190 - n * 12, 0.07, { type: 'square', vol: 0.12 }); },
  diceThrow() { for (let k = 0; k < 5; k++) noise(0.04, { vol: 0.16, at: k * 0.035, freq: 3000 }); },
  hop(k, n) { tone(420 + Math.min(k, 24) * 22, 0.07, { type: 'triangle', vol: 0.2 }); if (k === n - 1) tone(200, 0.09, { vol: 0.16 }); },
  exit() { tone(330, 0.16, { type: 'triangle', vol: 0.25, slide: 2 }); },
  capture() { tone(520, 0.34, { type: 'sawtooth', vol: 0.2, slide: 0.25 }); noise(0.2, { vol: 0.35, freq: 900 }); },
  huff() { noise(0.45, { vol: 0.3, freq: 500, q: 0.6 }); tone(300, 0.4, { vol: 0.12, slide: 0.5 }); },
  bonus() { tone(660, 0.1, { type: 'triangle', vol: 0.22 }); tone(880, 0.14, { type: 'triangle', vol: 0.22, at: 0.09 }); },
  goal() { [523, 659, 784, 1047].forEach((f, k) => tone(f, 0.2, { type: 'triangle', vol: 0.24, at: k * 0.09 })); },
  nomove() { tone(220, 0.16, { type: 'square', vol: 0.1 }); tone(165, 0.22, { type: 'square', vol: 0.1, at: 0.13 }); },
  six() { tone(784, 0.1, { type: 'triangle', vol: 0.2 }); tone(1175, 0.2, { type: 'triangle', vol: 0.2, at: 0.08 }); },
  win() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, k) => tone(f, 0.26, { type: 'triangle', vol: 0.26, at: k * 0.13 })); },
  turn() { tone(494, 0.07, { vol: 0.1 }); },
};
