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
    // Ausnahme Doppelstart: zwei eigene Figuren duerfen gemeinsam auf dem eigenen Startfeld stehen
    const twins = r.doubleStart && occ.length === 2 && occ[0] === occ[1] && k === g.exitIdx[occ[0]];
    assert.ok(occ.length <= r.maxPerSquare || twins, `Feld ${k} ueberfuellt: ${occ}`);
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
  ['klassisch, Doppelstart', makeRules('classic', { doubleStart: true })],
  ['klassisch, Doppelstart, 2 Figuren, Schlagzwang', makeRules('classic', { doubleStart: true, pieces: 2, captureRule: 'must' })],
  ['klassisch, Doppelstart, 3 Figuren, Pusten, 1 oder 6', makeRules('classic', { doubleStart: true, pieces: 3, captureRule: 'huff', exitRolls: [1, 6] })],
  ['spanisch, Doppelstart', makeRules('spanish', { doubleStart: true })],
  ['spanisch, Doppelstart, 3 Figuren, gemischte Sperren', makeRules('spanish', { doubleStart: true, pieces: 3, mixedBarrier: true })],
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
    if (n >= 4) {
      const c = agg.counts;
      console.log(`${name} | ${n} Spieler | Ø Runden ${(agg.turns / runs / n).toFixed(0)} | geschlagen ${c.capture || 0} | Bonus ${c.bonus || 0} | Pusten ${c.huff || 0} | 3x6 ${c.threeSixes || 0} | Ziel ${(c.goal || 0) + (c.top || 0)} | Sperre auf/zu ${c.barrierOn || 0}/${c.barrierOff || 0} | Doppelstart ${c.double || 0}`);
    }
    if (rules.doubleStart) assert.ok(agg.counts.double > 0, `Doppelstart kam nie vor (${name}, ${n})`);
    else assert.ok(!agg.counts.double, 'Doppelstart ohne Regel');
    if (rules.barriers) assert.ok(agg.counts.barrierOn >= agg.counts.barrierOff, 'mehr Sperren gebrochen als entstanden');
  }
}

// Geometrie fuer Quadrat (bis 4 Personen), Fuenfeck (5) und Sechseck (6), kurzes und langes Brett
assert.deepEqual([2, 3, 4, 5, 6].map(armsFor), [4, 4, 4, 5, 6], 'Brettform folgt der Personenzahl');
for (const A of [5, 8]) for (const hasGoal of [false, true]) for (let n = 2; n <= 6; n++) {
  const N = armsFor(n);
  const L = buildLayout({ arms: N, armLen: A, homeLen: hasGoal ? A - 1 : 4, hasGoal });
  const tag = `(A=${A}, Ziel in der Mitte=${hasGoal}, n=${n})`;
  assert.equal(L.sides, N); assert.equal(L.square, N === 4);
  assert.equal(L.track.length, L.T);
  for (let i = 0; i < L.T; i++) {
    const a = L.track[i], b = L.track[(i + 1) % L.T];
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    assert.ok(d > 0.9 && d < 3.2, `Feldabstand ${d} bei ${i} ${tag}`);
  }
  assert.ok(L.baseR > 1.2, `Haus zu klein: ${L.baseR} ${tag}`);
  // Abstand eines Punkts zur naechsten Brettkante (positiv = innen)
  const inside = (x, z) => Math.min(...L.armAngle.map((a) => L.half - (x * Math.sin(a) + z * Math.cos(a))));
  for (let k = 0; k < N; k++) {
    const bc = L.baseCenter[k];
    // Haus liegt in der Ecke: ganz auf dem Brett, mit Rand, und beruehrt keinen Arm
    assert.ok(inside(bc.x, bc.z) >= L.baseR + L.margin - 1e-6, `Haus ${k} ragt ueber den Rand ${tag}`);
    const va = L.armAngle[k] + Math.PI / N;
    assert.ok(Math.abs(Math.atan2(bc.x, bc.z) - Math.atan2(Math.sin(va), Math.cos(va))) < 1e-6, `Haus ${k} liegt nicht in der Ecke ${tag}`);
    for (let m = 0; m < N; m++) {
      const a = L.armAngle[m];
      const u = bc.x * Math.sin(a) + bc.z * Math.cos(a), sd = bc.x * Math.sin(a + Math.PI / 2) + bc.z * Math.cos(a + Math.PI / 2);
      if (u > 0) assert.ok(Math.abs(sd) - 1.5 >= L.baseR + 0.1, `Haus ${k} beruehrt Arm ${m} ${tag}`);
    }
    for (const sl of L.base[k]) assert.ok(Math.hypot(sl.x - bc.x, sl.z - bc.z) < L.baseR - 0.4, 'Stellplatz im Haus');
    // Treppe steigt nach innen, oberste Stufe endet an der Turmwand; Turmplaetze liegen auf dem Turm im eigenen Keil
    for (let j = 1; j < L.homeLen; j++) assert.ok(L.stepH(j) > L.stepH(j - 1));
    assert.ok(L.towerHalf < L.apothem && L.towerHalf >= 1.1, `Turm passt nicht in die Mitte ${tag}`);
    // auf dem Turm steht nur jemand, wenn das Ziel in der Mitte liegt
    if (hasGoal) for (const gp of L.goal[k]) {
      const a = L.armAngle[k];
      const u = gp.x * Math.sin(a) + gp.z * Math.cos(a), sd = Math.abs(gp.x * Math.sin(a + Math.PI / 2) + gp.z * Math.cos(a + Math.PI / 2));
      assert.ok(u > 0 && u < L.towerHalf - 0.1, `Turmplatz ausserhalb ${tag}`);
      assert.ok(u * Math.sin(Math.PI / N) - sd * Math.cos(Math.PI / N) > 0.15, `Turmplatz im fremden Keil ${tag}`);
    }
  }
}

// Fuenf und sechs Personen: Sitzordnung, Startfelder und Bahnlaenge
for (const n of [5, 6]) for (const preset of ['classic', 'spanish']) {
  const g = Game.create({ players: n, rules: makeRules(preset) });
  assert.equal(g.s.arms, n); assert.deepEqual(g.s.seats, Array.from({ length: n }, (_, i) => i));
  assert.equal(g.T, n * (2 * g.rules.armLen + 1));
  assert.equal(new Set(g.exitIdx).size, n, 'jede Person hat ihr eigenes Startfeld');
  // eine Figur laeuft einmal ganz herum und landet im eigenen Ziel
  g.s.pieces[n - 1][0].pos = g.P - 1; g.s.cur = n - 1;
  g.roll(1);
  assert.ok(g.moves.some((m) => m.kind === 'home' || m.kind === 'goal'), `Einzug ins Ziel bei ${n} Personen`);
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

// Doppelstart
{
  // klassisch: alle zu Hause + 6 -> zwei Figuren auf dem Startfeld, danach nochmal wuerfeln
  const g = Game.create({ players: 3, rules: makeRules('classic', { doubleStart: true }) });
  g.roll(6);
  assert.equal(g.moves.length, 1); assert.equal(g.moves[0].twin, 1);
  // Speichern und Laden mitten im Zug: der Zug bleibt ein Doppelstart
  const h = Game.fromJSON(JSON.parse(JSON.stringify(g.toJSON())));
  assert.deepEqual(h.toJSON(), g.toJSON()); assert.equal(h.rules.doubleStart, true); assert.equal(h.moves[0].twin, 1);
  const ev = h.applyMove(0);
  assert.deepEqual(h.s.pieces[0].map((x) => x.pos), [0, 0, -1, -1]);
  assert.deepEqual(ev.filter((e) => e.t === 'move').map((e) => e.i), [0, 1]);
  assert.ok(ev.some((e) => e.t === 'double'));
  assert.equal(h.phase, 'roll'); assert.equal(h.cur, 0);
  // nicht alle zu Hause: mit der naechsten 6 kommt nur noch eine heraus, und zuerst muss das Startfeld frei werden
  h.roll(6);
  assert.ok(h.moves.every((m) => m.from === 0 && m.twin == null), 'Startfeld raeumen geht vor');
  h.applyMove(0); h.roll(2); h.applyMove(h.moves.findIndex((m) => m.from === 0));
  assert.equal(h.cur, 1);
  // auf dem doppelt besetzten Startfeld kann niemand landen
  const k = Game.create({ players: 2, rules: makeRules('classic', { doubleStart: true }) });
  k.roll(6); k.applyMove(0);
  const start0 = k.exitIdx[0];
  k.s.cur = 1; k.s.phase = 'roll'; k.s.sixes = 0;
  k.s.pieces[1][0].pos = (start0 - k.exitIdx[1] + k.T) % k.T - 3;
  k.roll(3);
  assert.ok(!k.moves.some((m) => m.i === 0), 'kein Landen auf zwei Figuren');
  // beide werden geschlagen und stehen wieder zu Hause -> wieder Doppelstart
  const w = Game.create({ players: 2, rules: makeRules('classic', { doubleStart: true }) });
  w.roll(6); w.applyMove(0);
  w.s.pieces[0].forEach((pc) => { pc.pos = -1; pc.stamp = 0; });
  w.s.phase = 'roll'; w.s.sixes = 0;
  w.roll(6);
  assert.equal(w.moves[0].twin, 1, 'Doppelstart gilt jedes Mal, wenn alle zu Hause stehen');
  // eine Figur schon im Haus fertig: dann stehen nicht alle zu Hause
  const f = Game.create({ players: 2, rules: makeRules('classic', { doubleStart: true }) });
  f.s.pieces[0][3].pos = f.maxPos;
  f.roll(6);
  assert.ok(f.moves[0].kind === 'exit' && f.moves[0].twin == null, 'ohne alle zu Hause kein Doppelstart');
  // Regel aus: nie
  const o = Game.create({ players: 2, rules: makeRules('classic') });
  o.roll(6); assert.equal(o.moves[0].twin, undefined);
  // fremde Figur auf dem Startfeld (klassisch): wird geschlagen, beide kommen heraus
  const c = Game.create({ players: 2, rules: makeRules('classic', { doubleStart: true }) });
  c.s.pieces[1][0].pos = (c.exitIdx[0] - c.exitIdx[1] + c.T) % c.T;
  c.roll(6);
  assert.ok(c.moves[0].capture && c.moves[0].twin === 1);
  c.applyMove(0);
  assert.equal(c.s.pieces[1][0].pos, -1); assert.deepEqual(c.s.pieces[0].map((x) => x.pos), [0, 0, -1, -1]);
  // 2 und 3 Figuren je Person
  for (const pieces of [2, 3]) {
    const q = Game.create({ players: 4, rules: makeRules('classic', { doubleStart: true, pieces }) });
    q.roll(6); assert.equal(q.moves[0].twin, 1); q.applyMove(0);
    assert.equal(q.s.pieces[0].filter((x) => x.pos === 0).length, 2, `Doppelstart mit ${pieces} Figuren`);
    assert.equal(q.baseCount(0), pieces - 2);
  }
  // spanisch: mit der 5, die beiden bilden eine Sperre
  const sp = Game.create({ players: 6, rules: makeRules('spanish', { doubleStart: true }) });
  sp.roll(5);
  const ev2 = sp.applyMove(0);
  assert.equal(sp.s.pieces[0].filter((x) => x.pos === 0).length, 2);
  assert.ok(ev2.some((e) => e.t === 'barrierOn'), 'Doppelstart bildet im Spanischen eine Sperre');
  assert.ok(sp.isBarrierAt(sp.exitIdx[0]));
  assert.equal(sp.cur, 1, 'nach der 5 ist die naechste Person dran');
  // spanisch: eine fremde Figur steht sicher auf dem Startfeld -> die zweite eigene schlaegt sie (volles Startfeld), 20 Bonus
  const s2 = Game.create({ players: 2, rules: makeRules('spanish', { doubleStart: true }) });
  s2.s.pieces[1][0].pos = (s2.exitIdx[0] - s2.exitIdx[1] + s2.T) % s2.T; s2.s.pieces[1][0].stamp = 5;
  s2.roll(5);
  assert.ok(s2.moves[0].twin === 1 && s2.moves[0].capture == null && s2.moves[0].capture2);
  const ev3 = s2.applyMove(0);
  assert.equal(s2.s.pieces[1][0].pos, -1);
  assert.ok(ev3.some((e) => e.t === 'capture' && e.i === 1) && ev3.some((e) => e.t === 'bonus' && e.value === 20));
  // ohne die Regel "volles Startfeld" bleibt es bei einer Figur
  const s3 = Game.create({ players: 2, rules: makeRules('spanish', { doubleStart: true, exitCaptures: false }) });
  s3.s.pieces[1][0].pos = (s3.exitIdx[0] - s3.exitIdx[1] + s3.T) % s3.T;
  s3.roll(5);
  assert.ok(s3.moves[0].kind === 'exit' && s3.moves[0].twin == null);
  // Sperre bricht, wenn eine der beiden weiterzieht
  const b = Game.create({ players: 2, rules: makeRules('spanish', { doubleStart: true }) });
  b.roll(5); b.applyMove(0); b.s.cur = 0; b.s.phase = 'roll';
  b.roll(3);
  assert.ok(b.applyMove(0).some((e) => e.t === 'barrierOff'), 'Sperre bricht');
  // klassisch: oberste Stufe meldet sich
  const t = Game.create({ players: 2, rules: makeRules('classic') });
  t.s.pieces[0][0].pos = t.maxPos - 2;
  t.roll(2);
  assert.ok(t.applyMove(t.moves.findIndex((m) => m.i === 0)).some((e) => e.t === 'top'), 'oberste Stufe');
}

console.log(`OK: ${total} Partien ohne Regelverstoss, ${PRESETS ? Object.keys(PRESETS).length : 0} Grundregelwerke`);
