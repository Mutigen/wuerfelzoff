import { Game, makeRules, chooseBotMove, PRESETS } from './engine.js';
import { buildLayout, armsFor } from './board.js';
import { Stage } from './scene.js';
import { sfx, unlockAudio, setSound } from './audio.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) e.append(kid);
  return e;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* voll oder gesperrt */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* egal */ } },
};

const COLORS = [
  ['Rot', '#f0364f'], ['Blau', '#2f7df6'], ['Grün', '#1fbf68'], ['Gelb', '#f5c21b'],
  ['Lila', '#8e5bf0'], ['Orange', '#ff8a1f'], ['Türkis', '#12b5c9'], ['Pink', '#f25fb5'],
];
const AVATARS = ['🦊', '🐼', '🐸', '🦁', '🐙', '🦄', '🐯', '🐵', '🐶', '🐱', '🐲', '🦉', '🐧', '🐨', '🐰', '🐷', '🐮', '🐔', '🦖', '🦈', '🐝', '🦋', '🐢', '🦩', '🤖', '👽', '👻', '🎃', '🧙', '🥷', '🦸', '🧛', '👑', '🚀', '⚽', '🌈', '🔥', '⭐', '🍕', '🎸'];
const BOT_NAMES = ['Robo', 'Chip', 'Pixel', 'Bitti', 'Nulli', 'Eins'];

const settings = { sound: true, fast: false, auto: true, cam: 'tilt', ...store.get('wz.settings', {}) };
const saveSettings = () => store.set('wz.settings', settings);
setSound(settings.sound);

let setup = store.get('wz.setup', null);
if (!setup || !Array.isArray(setup.players)) {
  setup = {
    count: 4,
    players: COLORS.slice(0, 6).map((c, i) => ({ name: `Spieler ${i + 1}`, avatar: AVATARS[i], color: c[1], bot: false })),
    preset: 'classic',
    rules: makeRules('classic', { playOn: false }),
  };
}

const stage = new Stage($('stage'));
let game = null, players = [], session = 0, rollWaiter = null, wake = null;
window.__wz = { stage, get game() { return game; }, settings };

// ---------- Bildschirmaufteilung ----------
function applyLayout() {
  const w = window.innerWidth, h = window.innerHeight;
  const land = w > h * 1.18;
  document.body.classList.toggle('land', land);
  document.body.classList.toggle('port', !land);
  document.body.classList.toggle('narrow', land ? h < 520 : w < 520);
  const inGame = !$('hud').hidden;
  if (!inGame) stage.setInsets({ top: 0, bottom: 0, left: 0, right: 0 });
  else if (land) {
    // links die Namen, rechts der Wuerfel: das Brett bekommt den Platz dazwischen
    const need = h < 520 ? 128 : 192;
    stage.setInsets({ top: 6, bottom: 6, left: need, right: need });
  } else {
    const narrow = w < 520;
    stage.setInsets({ top: (narrow ? 52 : 66) + safe('top'), bottom: 124 + safe('bottom'), left: 0, right: 0 });
  }
}
function safe(side) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(side === 'top' ? '--sat' : '--sab');
  const probe = el('div', { style: `position:fixed;height:${v || '0px'};visibility:hidden` });
  document.body.append(probe);
  const px = probe.getBoundingClientRect().height;
  probe.remove();
  return px || 0;
}
window.addEventListener('resize', applyLayout);
window.addEventListener('orientationchange', () => setTimeout(applyLayout, 250));
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
for (const evName of ['pointerdown', 'touchend', 'click']) document.addEventListener(evName, unlockAudio, { passive: true });

// ---------- Dialoge ----------
function openModal(nodes, { onClose } = {}) {
  const card = $('modalCard');
  card.replaceChildren(...[nodes].flat());
  card.scrollTop = 0;
  $('modal').hidden = false;
  $('modal')._onClose = onClose;
}
function closeModal() {
  const m = $('modal');
  if (m.hidden) return;
  m.hidden = true;
  const cb = m._onClose; m._onClose = null;
  cb?.();
}
$('modal').addEventListener('pointerdown', (e) => { if (e.target === $('modal') && !$('modal').dataset.lock) closeModal(); });
const actions = (...btns) => el('div', { class: 'modal-actions' }, btns);
const button = (label, cls, fn) => el('button', { class: 'btn ' + cls, onclick: () => { sfx.click(); fn(); } }, label);

function showRules() {
  const frag = $('tplRules').content.cloneNode(true);
  openModal([frag, actions(button('Schließen', 'primary', closeModal))]);
}
function showInstall() {
  const frag = $('tplInstall').content.cloneNode(true);
  const standalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const secure = window.isSecureContext && 'serviceWorker' in navigator;
  frag.getElementById('installState').textContent = standalone
    ? 'Das Spiel läuft gerade als eigene App vom Home-Bildschirm.'
    : secure ? 'Diese Seite ist über eine sichere Adresse geladen. Nach dem Ablegen läuft das Spiel auch ohne Internet.'
      : 'Diese Seite ist ohne sichere Adresse geladen (http). Spielen und Ablegen funktionieren, aber nur solange der Rechner erreichbar ist, der das Spiel ausliefert.';
  openModal([frag, actions(button('Schließen', 'primary', closeModal))]);
}

// ---------- Aufstellung ----------
const RULE_UI = [
  ['armLen', 'Brett', [[5, 'kurz (11 Felder je Arm)'], [8, 'lang (17 Felder je Arm)']]],
  ['pieces', 'Figuren je Person', [[4, '4'], [3, '3'], [2, '2']]],
  ['hasGoal', 'Ziel', [[false, 'Einzelplätze in der Gasse'], [true, 'Ziel in der Mitte']]],
  ['exitRolls', 'Rauskommen mit', [['6', 'einer 6'], ['5', 'einer 5'], ['1,6', '1 oder 6'], ['5,6', '5 oder 6']]],
  ['startPieces', 'Eine Figur steht zu Beginn schon draußen', 'bool01'],
  ['mustExit', 'Rauskommen ist Pflicht', 'bool'],
  ['mustClearStart', 'Startfeld muss geräumt werden', 'bool'],
  ['tries3', 'Drei Versuche, wenn nichts ziehen kann', 'bool'],
  ['sixAgain', 'Nach einer 6 nochmal würfeln', 'bool'],
  ['sixAsSeven', 'Die 6 zählt 7, wenn alle Figuren draußen sind', 'bool'],
  ['threeSixes', 'Dreimal 6 hintereinander', [['none', 'ohne Folgen'], ['end', 'Zug endet'], ['home', 'letzte Figur zurück']]],
  ['captureRule', 'Schlagen', [['free', 'freiwillig'], ['must', 'Schlagzwang'], ['huff', 'Pusten']]],
  ['captureBonus', 'Schlagen bringt 20 Felder', 'bonus20'],
  ['goalBonus', 'Ziel bringt 10 Felder', 'bonus10'],
  ['captureAgain', 'Nach dem Schlagen nochmal würfeln', 'bool'],
  ['safe', 'Sicherheitsfelder', [['none', 'keine'], ['starts', 'nur Startfelder'], ['spanish', 'Startfelder und Sternfelder']]],
  ['barriers', 'Sperren aus zwei eigenen Figuren', 'bool'],
  ['mustBreakBarrier', 'Bei einer 6 muss eine Sperre geöffnet werden', 'bool', 'barriers'],
  ['mixedBarrier', 'Zwei Farben auf einem Sicherheitsfeld sperren auch', 'bool', 'barriers'],
  ['exitCaptures', 'Rauskommen schlägt auf vollem Startfeld', 'bool', 'barriers'],
  ['jumpInHome', 'In der Zielgasse darf übersprungen werden', 'bool'],
  ['playOn', 'Nach dem Sieg um die Plätze weiterspielen', 'bool'],
];
const PRESET_TEXT = {
  classic: 'Kurzes Brett. Rauskommen mit der 6, Startfeld räumen, drei Versuche, vier Einzelplätze im Haus. Geschlagen wird überall.',
  spanish: 'Großes Brett. Rauskommen mit der 5, Sicherheitsfelder, Sperren, 20 Felder fürs Schlagen, 10 fürs Ziel, dreimal 6 kostet eine Figur.',
  custom: 'Deine eigene Mischung. Unten lässt sich jede Regel einzeln umschalten.',
};

function normalizeRules(r) {
  const out = { ...r };
  out.exitOffset = out.armLen >= 8 ? 4 : 0;
  out.maxPerSquare = out.barriers || out.safe === 'spanish' ? 2 : 1;
  if (!out.hasGoal) out.goalBonus = 0;
  return makeRules('classic', out);
}

function renderSetup() {
  const st = $('countStepper');
  st.replaceChildren(...[2, 3, 4, 5, 6].map((n) => el('button', {
    class: n === setup.count ? 'on' : '', onclick: () => { sfx.click(); setup.count = n; renderSetup(); },
  }, String(n))));

  const used = new Set(setup.players.slice(0, setup.count).map((p) => p.color));
  $('playerList').replaceChildren(...setup.players.slice(0, setup.count).map((pl, i) => {
    const input = el('input', { type: 'text', maxlength: '14', value: pl.name, 'aria-label': `Name ${i + 1}`, autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'done' });
    input.addEventListener('input', () => { pl.name = input.value; });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    const dots = COLORS.map(([nm, c]) => el('button', {
      class: 'dot' + (c === pl.color ? ' on' : used.has(c) ? ' used' : ''), style: `background:${c}`, 'aria-label': nm,
      onclick: () => {
        sfx.click();
        const other = setup.players.slice(0, setup.count).find((q) => q !== pl && q.color === c);
        if (other) other.color = pl.color;
        pl.color = c; fixColors(); renderSetup();
      },
    }));
    return el('div', { class: 'pcard', style: `--pc:${pl.color}` },
      el('button', { class: 'ava', 'aria-label': 'Figur wählen', onclick: () => pickAvatar(pl) }, pl.avatar),
      el('div', {}, input, el('div', { class: 'row2' }, dots,
        el('button', { class: 'kind', onclick: () => {
          sfx.click(); pl.bot = !pl.bot;
          if (pl.bot && /^Spieler \d$/.test(pl.name)) pl.name = BOT_NAMES[i];
          else if (!pl.bot && BOT_NAMES.includes(pl.name)) pl.name = `Spieler ${i + 1}`;
          renderSetup();
        } }, pl.bot ? '🤖 Computer' : '🙂 Mensch'))));
  }));

  $('presetSeg').replaceChildren(...[['classic', 'Klassisch'], ['spanish', 'Spanisch'], ['custom', 'Eigene']].map(([k, label]) => el('button', {
    class: k === setup.preset ? 'on' : '', onclick: () => {
      sfx.click();
      if (k !== 'custom') setup.rules = makeRules(k, { playOn: setup.rules.playOn, pieces: setup.rules.pieces });
      else $('ruleDetails').open = true;
      setup.preset = k; setup.rules.preset = k; renderSetup();
    },
  }, label)));
  $('presetDesc').textContent = PRESET_TEXT[setup.preset];

  const r = setup.rules;
  $('ruleList').replaceChildren(...RULE_UI.map(([key, label, kind, needs]) => {
    let ctl;
    const changed = (val) => {
      r[key] = val;
      setup.rules = normalizeRules(r);
      const same = (name) => { const a = normalizeRules(makeRules(name)), b = { ...setup.rules }; return ['playOn', 'pieces', 'preset'].every((k2) => (a[k2] = b[k2], true)) && JSON.stringify(a) === JSON.stringify(b); };
      setup.preset = same('classic') ? 'classic' : same('spanish') ? 'spanish' : 'custom';
      setup.rules.preset = setup.preset;
      renderSetup();
    };
    if (Array.isArray(kind)) {
      const cur = key === 'exitRolls' ? r.exitRolls.join(',') : String(r[key]);
      ctl = el('select', { 'aria-label': label, onchange: (e) => {
        const raw = e.target.value;
        const opt = kind.find((o) => String(o[0]) === raw);
        changed(key === 'exitRolls' ? raw.split(',').map(Number) : opt[0]);
      } }, kind.map(([v, t]) => el('option', { value: String(v), selected: String(v) === cur }, t)));
    } else {
      const on = kind === 'bool' ? !!r[key] : r[key] > 0;
      const input = el('input', { type: 'checkbox', 'aria-label': label, checked: on });
      input.addEventListener('change', () => {
        const v = input.checked;
        changed(kind === 'bool' ? v : kind === 'bool01' ? (v ? 1 : 0) : kind === 'bonus20' ? (v ? 20 : 0) : (v ? 10 : 0));
      });
      ctl = el('label', { class: 'sw' }, input, el('i'));
    }
    const off = (needs && !r[needs]) || (key === 'goalBonus' && !r.hasGoal);
    return el('div', { class: 'rule' + (off ? ' off' : '') }, el('span', {}, label), ctl);
  }));
  store.set('wz.setup', setup);
}

function fixColors() {
  const act = setup.players.slice(0, setup.count);
  const seen = new Set();
  for (const pl of act) {
    if (seen.has(pl.color)) pl.color = COLORS.map((c) => c[1]).find((c) => !seen.has(c) && !act.some((q) => q !== pl && q.color === c)) || pl.color;
    seen.add(pl.color);
  }
}

function pickAvatar(pl) {
  sfx.click();
  openModal([
    el('h2', {}, 'Figur wählen'),
    el('div', { class: 'ava-grid' }, AVATARS.map((a) => el('button', {
      class: a === pl.avatar ? 'on' : '', onclick: () => { sfx.click(); pl.avatar = a; closeModal(); renderSetup(); },
    }, a))),
  ]);
}

// ---------- Spielanzeige ----------
function show(id) {
  for (const s of ['home', 'setup', 'hud']) $(s).hidden = s !== id;
  applyLayout();
}

function renderChips() {
  $('chips').replaceChildren(...players.map((pl, p) => {
    const done = game.doneCount(p), n = game.rules.pieces;
    const place = game.s.finished.indexOf(p);
    return el('div', { class: 'chip' + (p === game.cur && game.phase !== 'over' ? ' on' : '') + (place >= 0 ? ' fin' : ''), style: `--pc:${pl.color}` },
      el('div', { class: 'cav' }, pl.avatar),
      el('div', { class: 'cname' }, pl.name),
      place >= 0 ? el('div', { class: 'place' }, ['🥇', '🥈', '🥉'][place] || `${place + 1}.`)
        : el('div', { class: 'pips' }, Array.from({ length: n }, (_, k) => el('i', { class: k < done ? 'done' : '' }))));
  }));
}

function setStatus(text) { $('status').textContent = text || ''; }
function toast(text, color) {
  const t = el('div', { class: 'toast', style: color ? `--tc:${color}` : '' }, text);
  $('toasts').append(t);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
  setTimeout(() => t.remove(), 1950);
}
function setRoll(mode, sub = '') {
  const b = $('rollBtn');
  b.disabled = mode !== 'ready';
  b.classList.toggle('ready', mode === 'ready');
  b.querySelector('.roll-main').textContent = mode === 'ready' ? 'Würfeln' : mode === 'pick' ? 'Figur wählen' : mode === 'bot' ? 'Computer …' : '…';
  $('rollSub').textContent = sub;
}
const dockRect = () => $('dock').getBoundingClientRect();
stage._dockEl = () => $('dock');
const speed = () => (window.__wzSpeed || (settings.fast ? 1.9 : 1));
const pause = (ms) => sleep(ms / speed());

function d6() {
  if (window.crypto?.getRandomValues) {
    const b = new Uint8Array(1);
    do { crypto.getRandomValues(b); } while (b[0] >= 252);
    return 1 + (b[0] % 6);
  }
  return 1 + Math.floor(Math.random() * 6);
}

$('dock').addEventListener('click', () => $('rollBtn').click());
$('rollBtn').addEventListener('click', () => { if (rollWaiter) { const r = rollWaiter; rollWaiter = null; r(); } });
document.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && rollWaiter && $('modal').hidden && document.activeElement?.tagName !== 'INPUT') { e.preventDefault(); $('rollBtn').click(); } });

stage.onStep = (k, n, ev) => { if (ev.from === -1) sfx.exit(); else sfx.hop(k, n); };
stage.onDiceHit = (n) => sfx.diceHit(n);

function startGame(fromSave) {
  session++;
  rollWaiter = null;
  closeModal();
  if (fromSave) {
    players = fromSave.players;
    game = Game.fromJSON(fromSave.state);
  } else {
    fixColors();
    players = setup.players.slice(0, setup.count).map((p, i) => ({ ...p, name: (p.name || '').trim() || `Spieler ${i + 1}` }));
    game = Game.create({ players: players.length, rules: normalizeRules(setup.rules) });
  }
  const r = game.rules;
  const layout = buildLayout({ arms: game.s.arms, armLen: r.armLen, homeLen: game.H, hasGoal: r.hasGoal, pieces: r.pieces });
  stage.spin = false;
  stage.hideDie();
  stage.speed = speed();
  show('hud');
  stage.build({ layout, game, players });
  stage.setCameraMode(settings.cam);
  stage.setActive(game.phase === 'over' ? null : game.cur);
  renderChips();
  applyLayout();
  keepAwake();
  saveGame();
  if (game.phase === 'over') showRanking(true);
  else loop(session);
}

function saveGame() {
  if (!game) return;
  store.set('wz.save', { players, state: game.toJSON(), at: Date.now() });
}

async function loop(token) {
  const alive = () => token === session;
  while (alive() && game.phase !== 'over') {
    const p = game.cur, pl = players[p];
    stage.speed = speed();
    stage.setActive(p);
    renderChips();
    if (game.phase === 'roll') {
      const tries = game.s.tries > 1 ? `noch ${game.s.tries} Versuche` : '';
      if (pl.bot) { setRoll('bot'); setStatus(`${pl.avatar} ${pl.name} würfelt`); await pause(520); }
      else {
        setRoll('ready', tries); setStatus(`${pl.avatar} ${pl.name} ist dran`);
        if (window.__wzAuto) await pause(200); else await new Promise((res) => { rollWaiter = res; });
      }
      if (!alive()) return;
      setRoll('wait');
      const value = window.__wzDice?.length ? window.__wzDice.shift() : d6();
      sfx.diceThrow();
      await stage.rollDie(value, pl.color, dockRect());
      if (!alive()) return;
      const ev = game.roll(value);
      if (value === 6) sfx.six();
      if (game.phase === 'move' && game.s.moveVal === 7) toast('Die 6 zählt 7!', pl.color);
      await play(ev, alive);
    } else {
      const moves = game.moves;
      const v = game.s.moveVal;
      let idx;
      if (pl.bot || window.__wzAuto) { setRoll('bot'); setStatus(`${pl.avatar} ${pl.name} zieht ${v}`); await pause(480); idx = chooseBotMove(game); }
      else if (moves.length === 1 && settings.auto) { setRoll('wait'); setStatus(`${pl.avatar} ${pl.name} zieht ${v}`); await pause(380); idx = 0; }
      else {
        setRoll('pick'); setStatus(game.s.isBonus ? `${pl.avatar} ${pl.name}: Bonus ${v} – Figur antippen` : `${pl.avatar} ${pl.name}: ${v} ziehen – Figur antippen`);
        idx = await new Promise((res) => stage.showMoves(moves, pl.color, res));
      }
      if (!alive()) return;
      stage.clearMoves();
      setRoll('wait');
      const ev = game.applyMove(idx);
      await play(ev, alive);
    }
    if (!alive()) return;
    saveGame();
  }
  if (alive()) { renderChips(); setRoll('wait'); setStatus(''); stage.setActive(null); showRanking(false); }
}

async function play(events, alive) {
  for (const e of events) {
    if (!alive()) return;
    const pl = players[e.p ?? 0];
    switch (e.t) {
      case 'move': await stage.animateMove(e); break;
      case 'capture': {
        const v = players[e.vp];
        sfx.capture();
        toast(`${pl.avatar} schlägt ${v.avatar} ${v.name}!`, pl.color);
        await stage.flyToBase(e.vp, e.vi);
        break;
      }
      case 'huff':
        sfx.huff(); toast('Gepustet! Schlagen verpasst – Figur zurück', '#9ad1ff');
        await stage.flyToBase(e.p, e.i, 0xbfe3ff);
        break;
      case 'threeSixes':
        sfx.nomove();
        toast(e.i != null ? 'Dreimal 6! Die letzte Figur muss zurück' : 'Dreimal 6! Der Zug ist vorbei', '#ff6b81');
        if (e.i != null) await stage.flyToBase(e.p, e.i);
        else await pause(700);
        break;
      case 'bonus': sfx.bonus(); toast(`+${e.value} Felder Bonus`, pl.color); await pause(350); break;
      case 'bonusLost': toast(`Bonus ${e.value} verfällt`, '#aaa'); await pause(500); break;
      case 'goal': {
        sfx.goal();
        const pc = stage.pieces[e.p][e.i].grp.position;
        stage.burst(pc.x, 0.6, pc.z, 0xffd978, 44, 1.2);
        toast(`${pl.avatar} ist im Ziel!`, pl.color);
        break;
      }
      case 'nomove': sfx.nomove(); setStatus(`${pl.avatar} ${pl.name}: kein Zug möglich`); await pause(750); break;
      case 'retry': break;
      case 'again': if (e.why === 'capture') toast('Geschlagen – nochmal würfeln', pl.color); break;
      case 'finish':
        if (game.phase !== 'over') { sfx.win(); stage.confetti(); toast(`🏆 ${pl.name} ist fertig – Platz ${e.place}`, pl.color); await pause(1400); }
        break;
      case 'turn': sfx.turn(); break;
      default: break;
    }
  }
  if (!alive()) return;
  await stage.arrange(game);
  renderChips();
}

function showRanking(quiet) {
  const order = game.s.finished;
  const win = players[order[0]];
  if (!quiet) { sfx.win(); stage.confetti(); }
  const rows = order.map((p, n) => {
    const st = game.s.stats[p];
    return el('div', { class: 'rank-row', style: `--pc:${players[p].color}` },
      el('div', { class: 'n' }, ['🥇', '🥈', '🥉'][n] || `${n + 1}.`),
      el('div', { class: 'a' }, players[p].avatar),
      el('div', { class: 'nm' }, players[p].name),
      el('div', { class: 'st' }, `${st.captures}× geschlagen`, el('br'), `${st.sixes}× Sechs · ${st.rolls} Würfe`));
  });
  $('modal').dataset.lock = '1';
  openModal([
    el('div', { class: 'win-emoji' }, '🏆'),
    el('h2', { class: 'win-title' }, `${win.avatar} ${win.name} gewinnt!`),
    el('div', { class: 'rank' }, rows),
    actions(
      button('Nochmal spielen', 'primary big', () => { delete $('modal').dataset.lock; store.del('wz.save'); startGame(null); }),
      button('Neue Aufstellung', '', () => { delete $('modal').dataset.lock; closeModal(); store.del('wz.save'); goSetup(); }),
      button('Zum Start', 'ghost', () => { delete $('modal').dataset.lock; closeModal(); store.del('wz.save'); goHome(); }),
    ),
  ]);
}

function describeRules(r) {
  const out = [];
  for (const [key, label, kind, needs] of RULE_UI) {
    if (needs && !r[needs]) continue;
    if (Array.isArray(kind)) {
      const cur = key === 'exitRolls' ? r.exitRolls.join(',') : String(r[key]);
      const opt = kind.find((o) => String(o[0]) === cur);
      out.push(`${label}: ${opt ? opt[1] : cur}`);
    } else if (kind === 'bool' ? r[key] : r[key] > 0) out.push(label);
  }
  return out;
}
function showGameRules() {
  const r = game.rules;
  const title = r.preset === 'spanish' ? 'Spanisch' : r.preset === 'classic' ? 'Klassisch' : 'Eigene Regeln';
  openModal([
    el('h2', {}, `Regeln dieser Partie: ${title}`),
    el('ul', {}, describeRules(r).map((t) => el('li', {}, t))),
    actions(button('Alle Regeln erklärt', '', showRules), button('Schließen', 'primary', closeModal)),
  ]);
}

function showMenu() {
  const sw = (label, key, after) => {
    const input = el('input', { type: 'checkbox', checked: !!settings[key], 'aria-label': label });
    input.addEventListener('change', () => { settings[key] = input.checked; saveSettings(); after?.(); });
    return el('div', { class: 'opt-row' }, el('span', {}, label), el('label', { class: 'sw' }, input, el('i')));
  };
  openModal([
    el('h2', {}, 'Pause'),
    sw('Ton', 'sound', () => setSound(settings.sound)),
    sw('Schnelle Animationen', 'fast', () => { stage.speed = speed(); }),
    sw('Einzigen möglichen Zug selbst ziehen', 'auto'),
    actions(
      button('Weiterspielen', 'primary big', closeModal),
      button('Regeln dieser Partie', '', showGameRules),
      button('Spiel beenden', 'danger', () => { closeModal(); goHome(); }),
    ),
    el('p', { class: 'mut' }, 'Der Spielstand bleibt gespeichert. Über „Weiterspielen“ auf der Startseite geht es an derselben Stelle weiter.'),
  ]);
}

const CAM = { tilt: 'Schräge Ansicht', top: 'Draufsicht', follow: 'Dreht sich zur Person am Zug' };
$('btnCam').addEventListener('click', () => {
  sfx.click();
  const order = ['tilt', 'top', 'follow'];
  settings.cam = order[(order.indexOf(settings.cam) + 1) % order.length];
  saveSettings();
  stage.setCameraMode(settings.cam);
  toast(CAM[settings.cam]);
});
$('btnMenu').addEventListener('click', () => { sfx.click(); showMenu(); });

async function keepAwake() {
  try { if ('wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch { /* nicht erlaubt */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !$('hud').hidden) keepAwake(); if (document.visibilityState === 'hidden') saveGame(); });
window.addEventListener('pagehide', saveGame);

// ---------- Startseite ----------
function demoBoard() {
  const n = 6;
  const g = Game.create({ players: n, rules: makeRules('spanish') });
  // ein paar Figuren verteilen, damit das Brett lebendig aussieht
  g.s.pieces.forEach((arr, p) => { arr[0].pos = 3 + p * 5; arr[1].pos = 30 + p * 7; arr[2].pos = g.P + 2; });
  const demoPlayers = COLORS.slice(0, n).map((c, i) => ({ name: ['Mia', 'Ben', 'Lea', 'Tom', 'Ida', 'Max'][i], avatar: AVATARS[i], color: c[1] }));
  const layout = buildLayout({ arms: armsFor(n), armLen: 8, homeLen: g.H, hasGoal: true });
  stage.hideDie();
  stage.build({ layout, game: g, players: demoPlayers });
  stage.setActive(null);
  stage.setCameraMode('tilt');
  stage.spin = true;
}

const isApp = () => !!window.Capacitor?.isNativePlatform?.() || window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
function goHome() {
  session++;
  rollWaiter = null;
  stage.clearMoves();
  wake?.release?.().catch(() => {});
  show('home');
  const sv = store.get('wz.save', null);
  $('btnResume').hidden = !(sv && sv.state && sv.state.phase !== 'over');
  $('btnInstall').hidden = isApp();
  demoBoard();
}
function goSetup() { session++; show('setup'); renderSetup(); demoBoard(); }

$('btnNew').addEventListener('click', () => { sfx.click(); goSetup(); });
$('btnResume').addEventListener('click', () => { sfx.click(); const sv = store.get('wz.save', null); if (sv) startGame(sv); });
$('btnRules').addEventListener('click', () => { sfx.click(); showRules(); });
$('btnInstall').addEventListener('click', () => { sfx.click(); showInstall(); });
$('setupBack').addEventListener('click', () => { sfx.click(); goHome(); });
$('btnStart').addEventListener('click', () => { sfx.click(); store.set('wz.setup', setup); startGame(null); });

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}

// Prueflauf per Adresse: ?demo=6&rules=spanish&speed=6
const q = new URLSearchParams(location.search);
if (q.has('demo')) {
  const n = Math.max(2, Math.min(6, +q.get('demo') || 4));
  const preset = q.get('rules') === 'spanish' ? 'spanish' : 'classic';
  setup.count = n; setup.preset = preset; setup.rules = makeRules(preset, { playOn: q.has('playon') });
  setup.players.forEach((p, i) => { p.bot = !q.has('human') || i > 0; });
  if (q.has('speed')) window.__wzSpeed = +q.get('speed');
  if (q.has('cam')) settings.cam = q.get('cam');
  if (q.has('norender')) stage.skipRender = true;
  settings.sound = false; setSound(false);
  startGame(null);
} else {
  goHome();
}
void PRESETS;
