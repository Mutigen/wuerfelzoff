// Regelwerk. Reine Logik ohne DOM, laeuft auch in Node (Tests).
// Position einer Figur: -1 = Startbereich, 0..P-1 = Laufbahn (0 = eigenes Startfeld),
// P..P+H-1 = Zielgasse, P+H = Ziel in der Mitte (nur wenn hasGoal).

import { seatsFor, armsFor } from './board.js';

export const PRESETS = {
  classic: {
    preset: 'classic',
    armLen: 5,
    pieces: 4,
    hasGoal: false,        // Zielgasse mit Einzelplaetzen
    exitRolls: [6],
    exitOffset: 0,
    startPieces: 0,
    doubleStart: false,    // stehen alle zu Hause, kommen mit dem Startwurf zwei Figuren heraus
    maxPerSquare: 1,
    barriers: false,
    mixedBarrier: false,
    safe: 'none',
    sixAgain: true,
    sixAsSeven: false,
    threeSixes: 'none',    // 'none' | 'home' | 'end'
    captureBonus: 0,
    goalBonus: 0,
    captureAgain: false,
    mustExit: true,
    mustClearStart: true,
    mustBreakBarrier: false,
    captureRule: 'free',   // 'free' | 'must' | 'huff'
    tries3: true,
    jumpInHome: false,
    exitCaptures: false,
    playOn: true,
  },
  spanish: {
    preset: 'spanish',
    armLen: 8,
    pieces: 4,
    hasGoal: true,
    exitRolls: [5],
    exitOffset: 4,
    startPieces: 0,
    doubleStart: false,
    maxPerSquare: 2,
    barriers: true,
    mixedBarrier: false,
    safe: 'spanish',
    sixAgain: true,
    sixAsSeven: true,
    threeSixes: 'home',
    captureBonus: 20,
    goalBonus: 10,
    captureAgain: false,
    mustExit: true,
    mustClearStart: false,
    mustBreakBarrier: true,
    captureRule: 'free',
    tries3: false,
    jumpInHome: true,
    exitCaptures: true,
    playOn: true,
  },
};

export function makeRules(preset = 'classic', overrides = {}) {
  const r = { ...PRESETS[preset] || PRESETS.classic, ...overrides };
  r.exitRolls = [...r.exitRolls];
  r.exitOffset = Math.max(0, Math.min(r.exitOffset, r.armLen - 1));
  r.pieces = Math.max(2, Math.min(4, r.pieces));
  r.doubleStart = !!r.doubleStart;
  if (r.barriers && r.maxPerSquare < 2) r.maxPerSquare = 2;
  if (!r.barriers) { r.mustBreakBarrier = false; r.mixedBarrier = false; }
  if (r.maxPerSquare < 2) r.exitCaptures = false;
  return r;
}

const clone = (o) => JSON.parse(JSON.stringify(o));

export class Game {
  constructor(state) {
    this.s = state;
    this._derive();
  }

  static create({ players, rules }) {
    const n = players;
    const arms = armsFor(n);
    const seats = seatsFor(n);
    const s = {
      n, arms, seats, rules: clone(rules),
      pieces: [], cur: 0, phase: 'roll', die: null, moveVal: null, isBonus: false,
      sixes: 0, tries: 1, bonus: [], lastMoved: null, finished: [], stamp: 1, turnNo: 1,
      moves: [], huff: [], captured: false,
      stats: Array.from({ length: n }, () => ({ rolls: 0, sixes: 0, captures: 0, lost: 0 })),
    };
    for (let p = 0; p < n; p++) {
      const arr = [];
      for (let i = 0; i < rules.pieces; i++) {
        arr.push({ pos: i < rules.startPieces ? 0 : -1, stamp: i < rules.startPieces ? s.stamp++ : 0 });
      }
      s.pieces.push(arr);
    }
    const g = new Game(s);
    s.tries = g._triesFor(0);
    return g;
  }

  static fromJSON(json) { return new Game(clone(json)); }
  toJSON() { return clone(this.s); }

  _derive() {
    const s = this.s, r = s.rules;
    const A = r.armLen;
    this.seg = 2 * A + 1;
    this.T = s.arms * this.seg;
    this.H = r.hasGoal ? A - 1 : r.pieces;
    this.P = this.T - r.exitOffset;
    this.G = r.hasGoal ? this.P + this.H : -99;
    this.maxPos = r.hasGoal ? this.P + this.H : this.P + this.H - 1;
    this.exitIdx = s.seats.map((seat) => (seat * this.seg + A + 1 + r.exitOffset) % this.T);
    this.safeSet = new Set();
    if (r.safe === 'spanish') {
      for (let k = 0; k < s.arms; k++) {
        const tip = k * this.seg + A;
        const exit = (tip + 1 + r.exitOffset) % this.T;
        this.safeSet.add(tip);
        this.safeSet.add(exit);
        this.safeSet.add((exit + A - 1) % this.T);
      }
    } else if (r.safe === 'starts') {
      for (let k = 0; k < s.arms; k++) this.safeSet.add((k * this.seg + A + 1 + r.exitOffset) % this.T);
    }
  }

  // ---------- Abfragen ----------
  get cur() { return this.s.cur; }
  get phase() { return this.s.phase; }
  get moves() { return this.s.moves; }
  get rules() { return this.s.rules; }

  globalIdx(p, pos) { return (this.exitIdx[p] + pos) % this.T; }
  isSafe(g) { return this.safeSet.has(g); }
  onTrack(pos) { return pos >= 0 && pos < this.P; }
  inCorridor(pos) { return pos >= this.P && pos < this.P + this.H; }

  occupants(g) {
    const out = [];
    const s = this.s;
    for (let p = 0; p < s.n; p++) {
      for (let i = 0; i < s.pieces[p].length; i++) {
        const pos = s.pieces[p][i].pos;
        if (pos >= 0 && pos < this.P && this.globalIdx(p, pos) === g) out.push({ p, i });
      }
    }
    return out;
  }

  ownAt(p, pos) {
    const out = [];
    this.s.pieces[p].forEach((pc, i) => { if (pc.pos === pos) out.push(i); });
    return out;
  }

  isBarrierAt(g, occ = this.occupants(g)) {
    const r = this.s.rules;
    if (!r.barriers || occ.length < 2) return false;
    if (occ[0].p === occ[1].p) return true;
    return r.mixedBarrier && this.isSafe(g);
  }

  baseCount(p) { return this.s.pieces[p].filter((x) => x.pos === -1).length; }
  doneCount(p) {
    const r = this.s.rules;
    return this.s.pieces[p].filter((x) => (r.hasGoal ? x.pos === this.G : x.pos >= this.P)).length;
  }
  isFinished(p) { return this.doneCount(p) === this.s.rules.pieces; }

  moveValue(die, p = this.s.cur) {
    const r = this.s.rules;
    return die === 6 && r.sixAsSeven && this.baseCount(p) === 0 ? 7 : die;
  }

  // ---------- Zugermittlung ----------
  _rawMoves(p, v, die, allowExit) {
    const s = this.s, r = s.rules;
    const moves = [];
    const seenFrom = new Set();
    for (let i = 0; i < s.pieces[p].length; i++) {
      const pos = s.pieces[p][i].pos;
      if (pos === -1) {
        if (!allowExit || !r.exitRolls.includes(die)) continue;
        if (seenFrom.has(-1)) continue; // Figuren im Startbereich sind gleichwertig
        const g = this.exitIdx[p];
        const occ = this.occupants(g);
        const own = occ.filter((o) => o.p === p);
        const opp = occ.filter((o) => o.p !== p);
        let ok = false, capture = null;
        if (occ.length === 0) ok = true;
        else if (occ.length === 1) {
          if (own.length === 1) ok = r.maxPerSquare >= 2;
          else if (this.isSafe(g) && r.maxPerSquare >= 2) ok = true;
          else { ok = true; capture = opp[0]; }
        } else if (own.length < 2 && r.exitCaptures) {
          ok = true;
          capture = opp.reduce((a, b) => (s.pieces[a.p][a.i].stamp > s.pieces[b.p][b.i].stamp ? a : b));
        }
        if (ok) {
          const mv = { i, from: -1, to: 0, kind: 'exit', capture };
          // Doppelstart: stehen alle Figuren zu Hause, kommt eine zweite gleich mit heraus.
          // Sie zieht nach der ersten ein; steht dann noch eine fremde Figur dort, braucht es die Regel
          // "Rauskommen schlaegt auf vollem Startfeld", sonst bleibt es bei einer Figur.
          if (r.doubleStart && this.baseCount(p) === s.pieces[p].length) {
            let j = -1;
            for (let q = i + 1; q < s.pieces[p].length; q++) if (s.pieces[p][q].pos === -1) { j = q; break; }
            const rest = opp.filter((o) => o !== capture);
            if (j >= 0 && rest.length === 0) mv.twin = j;
            else if (j >= 0 && rest.length === 1 && r.exitCaptures) { mv.twin = j; mv.capture2 = rest[0]; }
          }
          moves.push(mv); seenFrom.add(-1);
        }
        continue;
      }
      if (r.hasGoal && pos === this.G) continue;
      const t = pos + v;
      if (t > this.maxPos) continue;
      let blocked = false;
      for (let q = pos + 1; q <= t && !blocked; q++) {
        if (q < this.P) {
          if (this.isBarrierAt(this.globalIdx(p, q))) blocked = true;
        } else if (q < this.P + this.H) {
          const occ = this.ownAt(p, q);
          if (r.hasGoal && r.barriers && occ.length >= 2) blocked = true;
          if (q < t && occ.length >= 1 && !r.jumpInHome) blocked = true;
        }
      }
      if (blocked) continue;
      let capture = null, kind = 'move';
      if (r.hasGoal && t === this.G) kind = 'goal';
      else if (t >= this.P) {
        const cap = r.hasGoal ? r.maxPerSquare : 1;
        if (this.ownAt(p, t).length >= cap) continue;
        kind = 'home';
      } else {
        const g = this.globalIdx(p, t);
        const occ = this.occupants(g);
        if (occ.length >= 2) continue;
        if (occ.length === 1) {
          if (occ[0].p === p) { if (r.maxPerSquare < 2) continue; }
          else if (this.isSafe(g)) { if (r.maxPerSquare < 2) continue; }
          else capture = occ[0];
        }
      }
      moves.push({ i, from: pos, to: t, kind, capture });
    }
    return moves;
  }

  _legal(p, v, die, isBonus) {
    const s = this.s, r = s.rules;
    let moves = this._rawMoves(p, v, die, !isBonus);
    s.huff = [];
    if (!isBonus) {
      const exits = moves.filter((m) => m.kind === 'exit');
      const fromStart = moves.filter((m) => m.from === 0);
      if (r.mustExit && exits.length) moves = exits;
      else if (r.mustClearStart && this.baseCount(p) > 0 && fromStart.length) moves = fromStart;
      else if (r.mustBreakBarrier && die === 6) {
        const br = moves.filter((m) => m.from >= 0 && this._ownBarrierAt(p, m.from));
        if (br.length) moves = br;
      }
    }
    const caps = moves.filter((m) => m.capture || m.capture2);
    if (caps.length && caps.length < moves.length) {
      if (r.captureRule === 'must') moves = caps;
      else if (r.captureRule === 'huff') s.huff = caps.map((m) => m.i);
    }
    return moves;
  }

  // Steht auf dem Feld dieser Figur gerade eine Sperre?
  _barrierAtPos(p, pos) {
    const r = this.s.rules;
    if (!r.barriers || pos < 0 || (r.hasGoal && pos === this.G)) return false;
    if (pos < this.P) return this.isBarrierAt(this.globalIdx(p, pos));
    return r.hasGoal && this.ownAt(p, pos).length >= 2;
  }

  _ownBarrierAt(p, pos) {
    if (!this.s.rules.barriers) return false;
    if (pos < 0 || (this.s.rules.hasGoal && pos === this.G)) return false;
    return this.ownAt(p, pos).length >= 2;
  }

  _stuck(p) {
    if (this.baseCount(p) === 0) return false;
    const pcs = this.s.pieces[p];
    if (pcs.some((x) => this.onTrack(x.pos))) return false;
    for (let v = 1; v <= 6; v++) if (this._rawMoves(p, v, 0, false).length) return false;
    return true;
  }

  _triesFor(p) { return this.s.rules.tries3 && this._stuck(p) ? 3 : 1; }

  // ---------- Ablauf ----------
  roll(value) {
    const s = this.s, r = s.rules;
    if (s.phase !== 'roll') throw new Error('roll in phase ' + s.phase);
    const p = s.cur;
    const ev = [];
    s.die = value;
    s.captured = false;
    s.stats[p].rolls++;
    if (value === 6) { s.sixes++; s.stats[p].sixes++; }
    ev.push({ t: 'roll', p, value });
    if (value === 6 && r.threeSixes !== 'none' && s.sixes >= 3) {
      let sent = null;
      if (r.threeSixes === 'home' && s.lastMoved != null) {
        const pc = s.pieces[p][s.lastMoved];
        if (this.onTrack(pc.pos)) { sent = s.lastMoved; pc.pos = -1; pc.stamp = 0; s.stats[p].lost++; }
      }
      ev.push({ t: 'threeSixes', p, i: sent });
      this._next(ev);
      return ev;
    }
    const v = this.moveValue(value, p);
    const moves = this._legal(p, v, value, false);
    if (!moves.length) {
      ev.push({ t: 'nomove', p, value });
      this._after(ev, true);
    } else {
      s.phase = 'move'; s.moves = moves; s.moveVal = v; s.isBonus = false;
    }
    return ev;
  }

  applyMove(index) {
    const s = this.s, r = s.rules;
    if (s.phase !== 'move') throw new Error('move in phase ' + s.phase);
    const m = s.moves[index];
    if (!m) throw new Error('bad move index');
    const p = s.cur;
    const ev = [];
    const pc = s.pieces[p][m.i];
    const path = [];
    if (m.from === -1) path.push(0);
    else for (let q = m.from + 1; q <= m.to; q++) path.push(q);
    const brokeBarrier = this._barrierAtPos(p, m.from);
    const hadBarrier = this._barrierAtPos(p, m.to);
    pc.pos = m.to; pc.stamp = s.stamp++;
    s.lastMoved = m.i;
    ev.push({ t: 'move', p, i: m.i, from: m.from, to: m.to, path, kind: m.kind, bonus: s.isBonus });
    if (brokeBarrier && !this._barrierAtPos(p, m.from)) ev.push({ t: 'barrierOff', p, i: m.i, pos: m.from });
    const doCapture = (c, by) => {
      const v = s.pieces[c.p][c.i];
      v.pos = -1; v.stamp = 0;
      s.stats[p].captures++; s.stats[c.p].lost++;
      s.captured = true;
      ev.push({ t: 'capture', p, i: by, vp: c.p, vi: c.i });
      if (r.captureBonus > 0) { s.bonus.push(r.captureBonus); ev.push({ t: 'bonus', p, value: r.captureBonus, why: 'capture' }); }
    };
    if (m.capture) doCapture(m.capture, m.i);
    if (m.twin != null) {
      const tw = s.pieces[p][m.twin];
      tw.pos = 0; tw.stamp = s.stamp++;
      s.lastMoved = m.twin;
      ev.push({ t: 'double', p, i: m.twin });
      ev.push({ t: 'move', p, i: m.twin, from: -1, to: 0, path: [0], kind: 'exit', bonus: false, twin: true });
      if (m.capture2) doCapture(m.capture2, m.twin);
    }
    if (!hadBarrier && this._barrierAtPos(p, m.to)) ev.push({ t: 'barrierOn', p, i: m.twin ?? m.i, pos: m.to });
    if (!r.hasGoal && m.kind === 'home' && m.to === this.maxPos) ev.push({ t: 'top', p, i: m.i });
    if (m.capture || m.capture2) {
      // geschlagen: kein Pusten
    } else if (s.huff.length) {
      // Pusten: Schlagen verpasst, eine der Figuren, die haette schlagen koennen, muss zurueck
      const hi = s.huff[0];
      const hp = s.pieces[p][hi];
      hp.pos = -1; hp.stamp = 0; s.stats[p].lost++;
      ev.push({ t: 'huff', p, i: hi });
    }
    s.huff = [];
    if (m.kind === 'goal') {
      ev.push({ t: 'goal', p, i: m.i });
      if (r.goalBonus > 0 && !this.isFinished(p)) { s.bonus.push(r.goalBonus); ev.push({ t: 'bonus', p, value: r.goalBonus, why: 'goal' }); }
    }
    s.moves = [];
    if (this.isFinished(p)) { s.bonus = []; this._after(ev, false); return ev; }
    while (s.bonus.length) {
      const v = s.bonus.shift();
      const moves = this._legal(p, v, 0, true);
      if (moves.length) {
        s.phase = 'move'; s.moves = moves; s.moveVal = v; s.isBonus = true;
        return ev;
      }
      ev.push({ t: 'bonusLost', p, value: v });
    }
    this._after(ev, false);
    return ev;
  }

  _after(ev, noMove) {
    const s = this.s, r = s.rules;
    const p = s.cur;
    s.moves = []; s.isBonus = false; s.moveVal = null;
    if (this.isFinished(p) && !s.finished.includes(p)) {
      s.finished.push(p);
      ev.push({ t: 'finish', p, place: s.finished.length });
      const left = [];
      for (let q = 0; q < s.n; q++) if (!s.finished.includes(q)) left.push(q);
      if (!r.playOn || left.length <= 1) {
        if (left.length === 1 && r.playOn) s.finished.push(left[0]);
        s.phase = 'over';
        ev.push({ t: 'over', ranking: [...s.finished] });
        return;
      }
      this._next(ev);
      return;
    }
    if (s.die === 6 && r.sixAgain) {
      s.phase = 'roll'; s.tries = 1;
      ev.push({ t: 'again', p, why: 'six' });
      return;
    }
    if (r.captureAgain && s.captured && !noMove) {
      s.phase = 'roll'; s.tries = 1; s.sixes = 0;
      ev.push({ t: 'again', p, why: 'capture' });
      return;
    }
    if (noMove && s.tries > 1) {
      s.tries--;
      s.phase = 'roll';
      ev.push({ t: 'retry', p, left: s.tries });
      return;
    }
    this._next(ev);
  }

  _next(ev) {
    const s = this.s;
    let q = s.cur;
    for (let k = 0; k < s.n; k++) {
      q = (q + 1) % s.n;
      if (!s.finished.includes(q)) break;
    }
    s.cur = q; s.phase = 'roll'; s.die = null; s.sixes = 0; s.lastMoved = null;
    s.bonus = []; s.moves = []; s.isBonus = false; s.moveVal = null; s.captured = false;
    s.turnNo++;
    s.tries = this._triesFor(q);
    ev.push({ t: 'turn', p: q });
  }

  // ---------- Hilfen fuer Bot und Anzeige ----------
  threatTo(p, pos) {
    // Wie viele gegnerische Figuren koennten das Feld mit einem Wurf erreichen?
    if (!this.onTrack(pos)) return 0;
    const g = this.globalIdx(p, pos);
    if (this.isSafe(g)) return 0;
    const s = this.s;
    let n = 0;
    for (let q = 0; q < s.n; q++) {
      if (q === p) continue;
      for (const pc of s.pieces[q]) {
        if (!this.onTrack(pc.pos)) continue;
        const d = (g - this.globalIdx(q, pc.pos) + this.T) % this.T;
        if (d >= 1 && d <= 7 && pc.pos + d < this.P) n++;
      }
      if (this.exitIdx[q] === g && this.baseCount(q) > 0) n++;
    }
    return n;
  }
}

export function chooseBotMove(game) {
  const s = game.s, p = s.cur;
  let best = 0, bestScore = -1e9;
  game.moves.forEach((m, idx) => {
    let sc = Math.random() * 2;
    const progress = m.from < 0 ? 0 : m.from / game.P;
    if (m.capture) sc += 60 + 30 * (s.pieces[m.capture.p][m.capture.i].pos / game.P);
    if (m.kind === 'goal') sc += 45;
    if (m.kind === 'home') sc += m.from < game.P ? 28 : 4;
    if (m.kind === 'exit') sc += 30;
    if (m.kind === 'move') {
      const g = game.globalIdx(p, m.to);
      if (game.isSafe(g)) sc += 12;
      if (s.rules.barriers && game.ownAt(p, m.to).length === 1) sc += 10;
      else sc -= game.threatTo(p, m.to) * (8 + 22 * (m.to / game.P));
    }
    if (m.from >= 0 && game.onTrack(m.from)) {
      const alone = game.ownAt(p, m.from).length === 1;
      if (alone) sc += game.threatTo(p, m.from) * (6 + 18 * progress);
      else if (s.rules.barriers) sc -= 5;
      if (m.from === 0) sc += 6;
    }
    sc += (m.to - Math.max(0, m.from)) * 0.4;
    if (s.huff.length && !m.capture) sc -= 40;
    if (sc > bestScore) { bestScore = sc; best = idx; }
  });
  return best;
}
