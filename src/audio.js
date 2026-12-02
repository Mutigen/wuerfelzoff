// Toene, vollstaendig im Geraet erzeugt (Web Audio, keine Tondateien, keine Dienste).
let ctx = null;
let master = null;
let enabled = true;
let primed = false;
const played = {};           // Zaehler je Klang, fuer die Pruefung
const LEVEL = 0.6;

function make() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC({ latencyHint: 'interactive' });
  } catch { try { ctx = new AC(); } catch { ctx = null; return null; } }
  master = ctx.createGain();
  master.gain.value = enabled ? LEVEL : 0;
  // Begrenzer, damit sich ueberlagernde Klaenge nicht verzerren
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18;
  master.connect(comp); comp.connect(ctx.destination);
  primed = false;
  return ctx;
}

// Muss aus einer Beruehrung heraus aufgerufen werden. Auf dem iPad startet der Ton erst dann.
// Laeuft bei jeder Beruehrung erneut, weil iOS den Ton nach einer Unterbrechung wieder anhaelt.
export function unlockAudio() {
  // iPad und iPhone: Ton auch bei stummgeschaltetem Geraet abspielen (Safari ab 16.4)
  try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch { /* nicht vorhanden */ }
  if (!ctx || ctx.state === 'closed') make();
  if (!ctx) return;
  if (ctx.state !== 'running') { try { ctx.resume().catch(() => {}); } catch { /* egal */ } }
  if (!primed) {
    // ein stiller Ton innerhalb der Beruehrung schaltet die Ausgabe sicher frei
    try {
      const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination); s.start(0);
      primed = true;
    } catch { /* egal */ }
  }
}

export function setSound(on) {
  enabled = !!on;
  if (ctx && master) { try { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(enabled ? LEVEL : 0, ctx.currentTime, 0.015); } catch { master.gain.value = enabled ? LEVEL : 0; } }
}
export const soundOn = () => enabled;
export const audioState = () => ({ state: ctx ? ctx.state : 'none', enabled, played: { ...played } });

// Nur spielen, wenn der Ton laeuft. Ein angehaltener Zusammenhang wuerde alles aufstauen
// und beim Fortsetzen auf einmal abspielen.
function live() {
  if (!enabled || !ctx) return null;
  if (ctx.state !== 'running') return null;
  return ctx;
}

function tone(freq, dur, { type = 'sine', vol = 0.3, at = 0, slide = 0, attack = 0.006, vib = 0, vibHz = 7 } = {}) {
  const c = live(); if (!c) return;
  const t0 = c.currentTime + at;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t0 + dur);
  if (vib) {
    const l = c.createOscillator(), lg = c.createGain();
    l.frequency.value = vibHz; lg.gain.value = vib;
    l.connect(lg); lg.connect(o.frequency); l.start(t0); l.stop(t0 + dur + 0.05);
  }
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.05);
}

function noise(dur, { vol = 0.3, at = 0, freq = 1800, q = 1.2, type = 'bandpass', to = 0, attack = 0.004 } = {}) {
  const c = live(); if (!c) return;
  const t0 = c.currentTime + at;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(); s.buffer = buf;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
  if (to) f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t0); s.stop(t0 + dur + 0.02);
}

// Holzklang (Laufbahn): kurzer Schlag mit dumpfem Koerper
function knock(f, vol = 0.3, at = 0) {
  noise(0.035, { vol: vol * 0.8, at, freq: 1500, q: 0.9 });
  tone(f, 0.075, { type: 'sine', vol, at, slide: 0.62, attack: 0.002 });
  tone(f * 2.4, 0.03, { type: 'triangle', vol: vol * 0.35, at, attack: 0.002 });
}
// Klangstab (Treppe): Grundton mit hellem Oberton, klingt nach
function bar(f, vol = 0.26, at = 0, dur = 0.42) {
  tone(f, dur, { type: 'sine', vol, at, attack: 0.003 });
  tone(f * 4, dur * 0.3, { type: 'sine', vol: vol * 0.4, at, attack: 0.002 });
  tone(f * 2, dur * 0.6, { type: 'triangle', vol: vol * 0.16, at, attack: 0.003 });
}
// Glocke: unharmonische Teiltoene
function bell(f, vol = 0.22, at = 0, dur = 0.9) {
  tone(f, dur, { vol, at });
  tone(f * 2.76, dur * 0.55, { vol: vol * 0.45, at });
  tone(f * 5.4, dur * 0.3, { vol: vol * 0.22, at });
}
const brass = (f, dur, vol, at) => { tone(f, dur, { type: 'sawtooth', vol: vol * 0.5, at, attack: 0.02 }); tone(f, dur, { type: 'triangle', vol, at, attack: 0.02 }); };

const STAIR = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5]; // Fuenftonleiter aufwaerts

const raw = {
  click() { tone(660, 0.06, { type: 'triangle', vol: 0.18 }); },
  toggle() { tone(520, 0.07, { type: 'triangle', vol: 0.2 }); tone(780, 0.1, { type: 'triangle', vol: 0.2, at: 0.07 }); },
  diceThrow() { for (let k = 0; k < 6; k++) noise(0.04, { vol: 0.15, at: k * 0.032, freq: 2600 + k * 180 }); },
  diceHit(n) { noise(0.07, { vol: 0.5 - Math.min(n, 4) * 0.07, freq: 2400 - n * 150 }); tone(190 - n * 12, 0.07, { type: 'square', vol: 0.12 }); },
  six() { tone(784, 0.1, { type: 'triangle', vol: 0.2 }); tone(1175, 0.22, { type: 'triangle', vol: 0.22, at: 0.08 }); tone(1568, 0.3, { vol: 0.12, at: 0.16 }); },
  turn() { tone(494, 0.07, { vol: 0.1 }); tone(659, 0.09, { vol: 0.08, at: 0.06 }); },
  nomove() { tone(220, 0.16, { type: 'square', vol: 0.1 }); tone(165, 0.22, { type: 'square', vol: 0.1, at: 0.13 }); },

  // Schritt auf der Laufbahn: Holz, wechselt leicht die Tonhoehe
  step(k = 0, n = 1) { knock(250 + (k % 2) * 34 + Math.min(k, 20) * 5, 0.3); if (k === n - 1) tone(150, 0.1, { vol: 0.16, slide: 0.6 }); },
  // Schritt auf der Treppe: Klangstab, jede Stufe einen Ton hoeher
  stair(j = 0) { bar(STAIR[Math.min(j, STAIR.length - 1)], 0.26); noise(0.02, { vol: 0.12, freq: 4200, q: 2 }); },
  // Rauskommen: Plopp und Aufschwung
  exit() { tone(260, 0.13, { vol: 0.34, slide: 3.4, attack: 0.003 }); noise(0.2, { vol: 0.14, freq: 700, to: 3800, q: 0.8, at: 0.02 }); },
  land() { knock(190, 0.34); tone(95, 0.14, { vol: 0.22, slide: 0.55 }); },
  // Doppelstart: zwei Plopps und ein kleiner Tusch
  double() { tone(300, 0.1, { vol: 0.3, slide: 3 }); tone(380, 0.1, { vol: 0.3, slide: 3, at: 0.12 }); bell(1046.5, 0.16, 0.24, 0.5); bell(1318.5, 0.14, 0.32, 0.6); },
  // Schlagen: dumpfer Einschlag mit Krach
  capture() {
    tone(150, 0.3, { vol: 0.5, slide: 0.3, attack: 0.002 });
    noise(0.22, { vol: 0.42, freq: 2400, to: 500, q: 0.6 });
    tone(466, 0.12, { type: 'square', vol: 0.1 }); tone(440, 0.14, { type: 'square', vol: 0.1, at: 0.02 });
  },
  // Figur fliegt nach Hause: fallender Pfiff
  flyHome(dur = 0.55) { tone(1500, dur, { vol: 0.18, slide: 0.16, vib: 26, vibHz: 11, attack: 0.02 }); noise(dur, { vol: 0.06, freq: 2600, to: 600, q: 0.7 }); },
  homeLand() { tone(210, 0.2, { vol: 0.3, slide: 0.5, vib: 18, vibHz: 22 }); knock(160, 0.28); },
  // Sperre entsteht: zwei Riegel und ein Schloss
  barrierOn() {
    tone(880, 0.04, { type: 'square', vol: 0.14 }); tone(660, 0.05, { type: 'square', vol: 0.14, at: 0.07 });
    knock(120, 0.36, 0.13); bell(392, 0.14, 0.15, 0.5); bell(587.33, 0.12, 0.15, 0.5);
  },
  // Sperre bricht: Knacken und fallende Toene
  barrierOff() {
    noise(0.05, { vol: 0.36, freq: 5200, q: 0.7, type: 'highpass' }); noise(0.12, { vol: 0.2, freq: 1800, to: 500, q: 0.8, at: 0.04 });
    tone(587.33, 0.1, { type: 'triangle', vol: 0.16, at: 0.03 }); tone(392, 0.16, { type: 'triangle', vol: 0.16, at: 0.11, slide: 0.8 });
  },
  // dreimal 6: trauriger Dreiklang abwaerts
  threeSixes() {
    [392, 369.99, 349.23].forEach((f, k) => brass(f, 0.2, 0.2, k * 0.2));
    tone(261.63, 0.6, { type: 'sawtooth', vol: 0.16, at: 0.6, slide: 0.8, vib: 9, vibHz: 6, attack: 0.03 });
    tone(261.63, 0.6, { type: 'triangle', vol: 0.2, at: 0.6, slide: 0.8, attack: 0.03 });
  },
  // Pusten: Luftstoss
  huff() { noise(0.65, { vol: 0.34, freq: 350, to: 2400, q: 0.5, attack: 0.12 }); noise(0.3, { vol: 0.16, freq: 2400, to: 500, q: 0.6, at: 0.4 }); tone(300, 0.5, { vol: 0.07, slide: 1.9, attack: 0.1 }); },
  // Bonusfelder: Muenzklang
  bonus() { tone(987.77, 0.08, { type: 'square', vol: 0.12 }); tone(1318.5, 0.34, { type: 'square', vol: 0.12, at: 0.075 }); bell(2637, 0.06, 0.075, 0.4); },
  bonusLost() { tone(440, 0.12, { type: 'triangle', vol: 0.14 }); tone(311, 0.2, { type: 'triangle', vol: 0.14, at: 0.1 }); },
  // oberste Stufe oder Turm erreicht: Glockenaufgang
  goal() { [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => bell(f, 0.2, k * 0.09, 0.8)); noise(0.5, { vol: 0.05, freq: 6000, q: 1.5, at: 0.3 }); },
  // Person ist fertig: Fanfare
  finish() {
    [[392, 0], [523.25, 0.13], [659.25, 0.26]].forEach(([f, t]) => brass(f, 0.14, 0.2, t));
    brass(783.99, 0.55, 0.24, 0.39); brass(523.25, 0.55, 0.14, 0.39); brass(659.25, 0.55, 0.14, 0.39);
    [1046.5, 1318.5, 1568].forEach((f, k) => bell(f, 0.1, 0.5 + k * 0.08, 0.7));
  },
  // Sieg: grosse Fanfare mit Schlussakkord
  win() {
    const seq = [[523.25, 0, 0.14], [523.25, 0.16, 0.1], [523.25, 0.28, 0.1], [659.25, 0.4, 0.2], [523.25, 0.62, 0.14], [659.25, 0.78, 0.14], [783.99, 0.94, 0.3]];
    for (const [f, t, d] of seq) { brass(f, d, 0.24, t); brass(f / 2, d, 0.1, t); }
    for (const f of [523.25, 659.25, 783.99, 1046.5]) brass(f, 1.1, 0.16, 1.3);
    tone(130.81, 1.1, { type: 'triangle', vol: 0.26, at: 1.3 });
    [1568, 2093, 2637, 3136].forEach((f, k) => bell(f, 0.08, 1.4 + k * 0.1, 0.9));
    noise(0.9, { vol: 0.08, freq: 7000, q: 1.2, at: 1.3 });
  },
};

// Jeder Aufruf wird gezaehlt und laeuft nur, wenn der Ton an ist.
export const sfx = {};
for (const [name, fn] of Object.entries(raw)) {
  sfx[name] = (...args) => {
    if (!enabled) return;
    played[name] = (played[name] || 0) + 1;
    try { fn(...args); } catch { /* Ton darf das Spiel nie anhalten */ }
  };
}
sfx.hop = sfx.step;
