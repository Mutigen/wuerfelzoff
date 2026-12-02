// Simulationstest: viele Partien, Regeln als Invarianten geprueft.
import { Game, makeRules, chooseBotMove, PRESETS } from '../src/engine.js';
import { buildLayout, armsFor } from '../src/board.js';
import assert from 'node:assert/strict';

let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const d6 = () => 1 + Math.floor(rnd() * 6);

function check(g) {
  const s = g.s, r = s.rules;
  const squares = new Map();
  for (let p = 0; p < s.n; p++) {
    const homeSeen = new Map();
    for (const pc of s.pieces[p]) {
      assert.ok(pc.pos >= -1 && pc.pos <= g.maxPos, 'pos im Bereich');
      if (g.onTrack(pc.pos)) {
        const k = g.globalIdx(p, pc.pos);
        if (!squares.has(k)) squares.set(k, []);
        squares.get(k).push(p);
      } else if (g.inCorridor(pc.pos)) {
        homeSeen.set(pc.pos, (homeSeen.get(pc.pos) || 0) + 1);
      }
    }
    for (const [, c] of homeSeen) assert.ok(c <= (r.hasGoal ? r.maxPerSquare : 1), 'Zielgasse ueberfuellt');
  }
  for (const [k, occ] of squares) {
    assert.ok(occ.length <= r.maxPerSquare, `Feld ${k} ueberfuellt: ${occ}`);
    if (occ.length === 2 && occ[0] !== occ[1]) assert.ok(g.isSafe(k), `zwei Farben auf unsicherem Feld ${k}`);
  }
}

function play(n, rules, useBot) {
  const g = Game.create({ players: n, rules });
  let steps = 0;
  const counts = {};
  while (g.phase !== 'over') {
    assert.ok(++steps < 200000, 'Partie endet nicht');
    let ev;
    if (g.phase === 'roll') ev = g.roll(d6());
    else {
      assert.ok(g.moves.length > 0);
      const idx = useBot ? chooseBotMove(g) : Math.floor(rnd() * g.moves.length);
      ev = g.applyMove(idx);
    }
    for (const e of ev) counts[e.t] = (counts[e.t] || 0) + 1;
    check(g);
    if (steps % 97 === 0) { // Speichern und Laden mitten im Spiel
      const g2 = Game.fromJSON(JSON.parse(JSON.stringify(g.toJSON())));
      assert.deepEqual(g2.toJSON(), g.toJSON());
    }
  }
  assert.equal(g.s.finished.length, rules.playOn ? n : 1);
  assert.equal(new Set(g.s.finished).size, g.s.finished.length);
  return { steps, counts, turns: g.s.turnNo };
}

const variants = [
  ['klassisch', makeRules('classic')],
  ['klassisch, Schlagzwang', makeRules('classic', { captureRule: 'must' })],
  ['klassisch, Pusten, 1 oder 6', makeRules('classic', { captureRule: 'huff', exitRolls: [1, 6] })],
  ['klassisch, Blockade, Springen im Haus', makeRules('classic', { barriers: true, jumpInHome: true, threeSixes: 'end', captureAgain: true })],
  ['klassisch, 2 Figuren, sichere Startfelder', makeRules('classic', { pieces: 2, safe: 'starts', playOn: false })],
  ['spanisch', makeRules('spanish')],
  ['spanisch, gemischte Sperren, 1 Figur draussen', makeRules('spanish', { mixedBarrier: true, startPieces: 1 })],
  ['spanisch, Schlagzwang, 3 Figuren', makeRules('spanish', { captureRule: 'must', pieces: 3 })],
  ['gemischt: langes Brett, Einzelplaetze', makeRules('classic', { armLen: 8, barriers: true, safe: 'spanish', captureBonus: 20, exitOffset: 4 })],
  ['gemischt: kurzes Brett mit Ziel', makeRules('spanish', { armLen: 5 })],
];

let total = 0;
for (const [name, rules] of variants) {
  for (let n = 2; n <= 6; n++) {
    const agg = { steps: 0, turns: 0, counts: {} };
    const runs = 12;
    for (let k = 0; k < runs; k++) {
      const res = play(n, rules, k % 2 === 0);
      agg.steps += res.steps; agg.turns += res.turns;
      for (const [t, c] of Object.entries(res.counts)) agg.counts[t] = (agg.counts[t] || 0) + c;
      total++;
    }
    if (n === 4 || n === 6) {
      const c = agg.counts;
      console.log(`${name} | ${n} Spieler | Ø Runden ${(agg.turns / runs / n).toFixed(0)} | geschlagen ${c.capture || 0} | Bonus ${c.bonus || 0} | Pusten ${c.huff || 0} | 3x6 ${c.threeSixes || 0} | Zielbonus/Ziel ${c.goal || 0}`);
    }
  }
}

// Geometrie: keine doppelten Feldmitten, Abstand benachbarter Bahnfelder plausibel
for (const A of [5, 8]) for (let n = 2; n <= 6; n++) {
  const L = buildLayout({ arms: armsFor(n), armLen: A, homeLen: 4, hasGoal: A === 8 });
  assert.equal(L.track.length, L.T);
  for (let i = 0; i < L.T; i++) {
    const a = L.track[i], b = L.track[(i + 1) % L.T];
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    assert.ok(d > 0.9 && d < 3.2, `Feldabstand ${d} bei ${i} (A=${A}, n=${n})`);
  }
  assert.ok(L.baseR > 1.2, `Startbereich zu klein: ${L.baseR} (A=${A}, n=${n})`);
}

// Gezielte Regelfaelle
{
  // Spanisch: Sperre haelt auf, Schlagen bringt 20, Ziel bringt 10
  const g = Game.create({ players: 4, rules: makeRules('spanish') });
  const s = g.s;
  s.pieces[0][0].pos = 10; s.pieces[0][1].pos = 10;      // Sperre von Spieler 0
  const gi = g.globalIdx(0, 10);
  const back = (gi - g.exitIdx[1] + g.T) % g.T;           // Fortschritt von Spieler 1 auf demselben Feld
  s.pieces[1][0].pos = back - 3; s.cur = 1;
  g.roll(4);
  assert.ok(!g.moves.some((m) => m.i === 0), 'Sperre darf nicht uebersprungen werden');
  // Dreimal Sechs
  const h = Game.create({ players: 2, rules: makeRules('spanish') });
  h.s.pieces[0][0].pos = 3;
  h.roll(6); h.applyMove(0); h.roll(6); h.applyMove(0);
  const ev = h.roll(6);
  assert.ok(ev.some((e) => e.t === 'threeSixes'), 'dritte Sechs');
  assert.equal(h.s.pieces[0][0].pos, -1, 'Figur nach dritter Sechs zurueck');
  assert.equal(h.cur, 1);
  // Schlagen gibt 20
  const k = Game.create({ players: 2, rules: makeRules('spanish') });
  k.s.pieces[0][0].pos = 1;
  const tgt = k.globalIdx(0, 3);
  k.s.pieces[1][0].pos = (tgt - k.exitIdx[1] + k.T) % k.T;
  k.roll(2);
  const ev2 = k.applyMove(k.moves.findIndex((m) => m.capture));
  assert.ok(ev2.some((e) => e.t === 'bonus' && e.value === 20));
  assert.equal(k.phase, 'move'); assert.equal(k.s.moveVal, 20);
  // Klassisch: drei Versuche, Rauswurf auf dem Startfeld
  const c = Game.create({ players: 2, rules: makeRules('classic') });
  assert.equal(c.s.tries, 3);
  c.roll(2); assert.equal(c.cur, 0); c.roll(3); assert.equal(c.cur, 0); c.roll(4); assert.equal(c.cur, 1);
  c.s.pieces[0][0].pos = (c.exitIdx[1] - c.exitIdx[0] + c.T) % c.T; // Figur von 0 steht auf Startfeld von 1
  c.roll(6);
  assert.ok(c.moves.length === 1 && c.moves[0].kind === 'exit' && c.moves[0].capture, 'Startfeld wird freigeschlagen');
  c.applyMove(0);
  assert.equal(c.s.pieces[0][0].pos, -1);
  assert.equal(c.cur, 1); assert.equal(c.phase, 'roll');
  c.roll(3);
  assert.ok(c.moves.every((m) => m.from === 0), 'Startfeld muss geraeumt werden');
}

console.log(`OK: ${total} Partien ohne Regelverstoss, ${PRESETS ? Object.keys(PRESETS).length : 0} Grundregelwerke`);
