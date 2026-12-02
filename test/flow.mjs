// Bedienpruefung im Browser: Aufstellung, Zugauswahl per Fingertipp, Pause, komplette Partie bis zur Rangliste.
import puppeteer from 'puppeteer-core';
const port = process.env.PORT || 8377;
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || `${process.env.HOME}/.cache/puppeteer/chrome-headless-shell/mac_arm-152.0.7977.42/chrome-headless-shell-mac-arm64/chrome-headless-shell`,
  headless: 'shell', args: '--no-sandbox --enable-unsafe-swiftshader --use-angle=swiftshader --ignore-gpu-blocklist --hide-scrollbars'.split(' '),
});
const errors = [];
const open = async (w, h, query = '') => {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(`http://127.0.0.1:${port}/${query}`, { waitUntil: 'load' });
  return page;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (page, name) => page.screenshot({ path: `test/shots/${name}.png` });
const tap = async (page, sel) => { const b = await (await page.$(sel)).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FEHLER ') + msg); if (!ok) process.exitCode = 1; };

// 1) Aufstellung auf dem iPad (quer)
let page = await open(1180, 820);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await wait(800);
check(await page.evaluate(() => document.querySelector('.sub').textContent.includes('2 bis 6 Personen')), 'Startseite nennt 2 bis 6 Personen');
await tap(page, '#btnNew'); await wait(400);
check(await page.evaluate(() => [...document.querySelectorAll('#countStepper button')].map((b) => b.textContent).join() === '2,3,4,5,6'), 'Auswahl 2 bis 6 Personen');
await page.evaluate(() => document.querySelectorAll('#countStepper button')[4].click()); // 6 Personen
await page.evaluate(() => document.querySelectorAll('#presetSeg button')[1].click());   // Spanisch
await wait(200);
await page.evaluate(() => { const i = document.querySelector('.pcard input'); i.value = 'Testname'; i.dispatchEvent(new Event('input')); });
await page.evaluate(() => document.querySelector('.pcard .ava').click()); await wait(200);
await shot(page, 'flow-avatar');
await page.evaluate(() => document.querySelectorAll('.ava-grid button')[19].click()); await wait(200);
await page.evaluate(() => { document.getElementById('ruleDetails').open = true; });
await shot(page, 'flow-setup');
check(await page.evaluate(() => document.querySelectorAll('.pcard').length === 6), '6 Spielerkarten in der Aufstellung');
check(await page.evaluate(() => document.querySelector('#presetSeg .on').textContent === 'Spanisch'), 'Regelwerk Spanisch gewählt');
// eine Regel aendern -> "Eigene"
await page.evaluate(() => { const s = [...document.querySelectorAll('.rule select')].find((x) => x.getAttribute('aria-label') === 'Schlagen'); s.value = 'huff'; s.dispatchEvent(new Event('change')); });
check(await page.evaluate(() => document.querySelector('#presetSeg .on').textContent === 'Eigene'), 'geänderte Regel schaltet auf „Eigene“');
await page.evaluate(() => { const s = [...document.querySelectorAll('.rule select')].find((x) => x.getAttribute('aria-label') === 'Schlagen'); s.value = 'free'; s.dispatchEvent(new Event('change')); });
check(await page.evaluate(() => document.querySelector('#presetSeg .on').textContent === 'Spanisch'), 'zurückgestellt ist es wieder „Spanisch“');
// Doppelstart: als Schalter vorhanden, Standard aus, einzeln zuschaltbar
const dbl = () => [...document.querySelectorAll('.rule input')].find((x) => x.getAttribute('aria-label').startsWith('Doppelstart'));
check(await page.evaluate(`(${dbl})() && !(${dbl})().checked`), 'Regel „Doppelstart“ steht in der Liste und ist aus');
await page.evaluate(`(${dbl})().click()`);
check(await page.evaluate(`(${dbl})().checked && document.querySelector('#presetSeg .on').textContent === 'Eigene'`), 'Doppelstart zugeschaltet, Regelwerk heißt jetzt „Eigene“');
await page.evaluate(`(${dbl})().click()`);
check(await page.evaluate(`!(${dbl})().checked && document.querySelector('#presetSeg .on').textContent === 'Spanisch'`), 'Doppelstart wieder aus');

// 2) Spiel starten, würfeln (festgelegte Würfe), Figur per Tipp ziehen
const until = async (fn, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(fn)) return true; await wait(150); } return false; };
const rollReady = () => !document.getElementById('rollBtn').disabled && !document.getElementById('turn').classList.contains('away');
const rolls = () => window.__wz.game.s.stats.reduce((a, x) => a + x.rolls, 0);
const rollOnce = async () => { await until(rollReady); const t = await page.evaluate(rolls); await tap(page, '#rollBtn'); await until(`(${rolls})() > ${t}`); };
// Lage des Wuerfelknopfs: Drehung, im Bild, verdeckt nichts Wichtiges, nah am Haus der Person am Zug
const knob = () => {
  const z = window.__wz, s = z.stage, g = z.game, L = s.L, el = document.getElementById('rollBtn');
  const r = el.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, rot = +document.getElementById('turn').dataset.rot;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2, ph = rot * Math.PI / 180;
  let worst = 0, inView = true;
  for (let a = 0; a <= 6; a++) for (let b = 0; b <= 6; b++) {
    const lx = (a / 6 - 0.5) * w, ly = (b / 6 - 0.5) * h;
    const px = cx + lx * Math.cos(ph) - ly * Math.sin(ph), py = cy + lx * Math.sin(ph) + ly * Math.cos(ph);
    if (px < 0 || py < 0 || px > innerWidth || py > innerHeight) inView = false;
    const q = s.boardPoint(px, py); if (q) worst = Math.max(worst, s.boardWeight(q.x, q.z));
  }
  const hs = L.baseCenter.map((bc) => s._screen(bc.x, 0, bc.z)).map((p) => Math.hypot(p.x - cx, p.y - cy));
  const mine = hs[g.s.seats[g.cur]];
  return { rot, inView, worst, nearest: mine <= Math.min(...hs) + 1, glow: s.podiums.map((p) => +p.k.toFixed(2)), cur: g.cur };
};
await page.evaluate(() => { window.__wzDice = [5]; window.__wzSpeed = 3.5; });
await tap(page, '#btnStart');
check(await until(() => !document.getElementById('hud').hidden && window.__wz.game.s.n === 6), 'Partie mit 6 Personen läuft');
check(await page.evaluate(() => window.__wz.stage.L.sides === 6 && !window.__wz.stage.L.square), 'Brett ist ein Sechseck');
check(await page.evaluate(() => window.__wz.stage.players[0].name === 'Testname' && window.__wz.stage.players[0].avatar === '🦈'), 'Name und Avatar übernommen');
await until(rollReady); await until(() => window.__wz.stage.podiums[0].k > 0.9, 8000);
let kb = await page.evaluate(knob);
console.log('   Würfelknopf Person 1:', JSON.stringify(kb));
check(kb.inView && kb.worst < 100 && kb.nearest, 'Würfelknopf liegt am Haus von Person 1, ganz im Bild, verdeckt weder Haus noch Laufbahn noch Turm');
check(kb.glow[0] > 0.9 && kb.glow.slice(1).every((k) => k < 0.1), 'nur das Podest von Person 1 leuchtet');
const rots = [kb.rot];
await rollOnce();
check(await until(() => window.__wz.game.s.pieces[0].some((x) => x.pos === 0) && window.__wz.game.cur === 1), 'mit der 5 kommt eine Figur heraus (einziger Zug, automatisch)');
// Ton: laeuft nach dem ersten Antippen, Rauskommen und Wuerfel waren zu hoeren
await until(() => window.__wz.audio().played.land >= 1, 8000);
let au = await page.evaluate(() => window.__wz.audio());
console.log('   Ton:', JSON.stringify(au));
check(au.state === 'running', 'Ton läuft nach dem ersten Antippen');
check(au.played.diceThrow >= 1 && au.played.exit >= 1 && au.played.land >= 1, 'Würfel, Rauskommen und Aufsetzen haben einen Klang ausgelöst');
await page.evaluate(() => { window.__wzDice = [3, 1, 2, 4, 1, 5]; });
for (let k = 0; k < 5; k++) {
  await until(rollReady); await until(`window.__wz.stage.podiums[${k + 1}].k > 0.9`, 8000);
  kb = await page.evaluate(knob); rots.push(kb.rot);
  check(kb.cur === k + 1 && kb.inView && kb.worst < 100 && kb.nearest && kb.glow[k + 1] > 0.9, `Würfelknopf und Leuchten sind bei Person ${k + 2} (Drehung ${kb.rot}°)`);
  if (k === 2) await shot(page, 'flow-knopf-oben');
  await rollOnce();
}
check(new Set(rots.map((r) => ((r % 360) + 360) % 360)).size === 6, `jede Person hat ihre eigene Schriftrichtung (${rots.join(', ')})`);
check(await until(() => window.__wz.game.cur === 0 && window.__wz.game.phase === 'roll'), 'reihum zurück bei Person 1, niemand sonst kam heraus');
await rollOnce(); // 5: Pflicht rauszukommen -> zweite Figur, Sperre auf dem Startfeld
check(await until(() => window.__wz.game.s.pieces[0].filter((x) => x.pos === 0).length === 2 && window.__wz.game.cur === 1), 'zweite Figur bildet eine Sperre auf dem Startfeld');
check(await until(() => window.__wz.audio().played.barrierOn >= 1, 8000), 'Klang „Sperre entsteht“');
// Ton-Schalter wirkt auf alles: aus -> kein Klang mehr, an -> wieder
await tap(page, '#btnMenu'); await wait(250);
await page.evaluate(() => document.querySelector('.opt-row input').click());
await page.evaluate(() => [...document.querySelectorAll('.modal-actions .btn')][0].click()); await wait(200);
const sum = (o) => Object.values(o.played).reduce((a, b) => a + b, 0);
const before0 = sum(await page.evaluate(() => window.__wz.audio()));
await page.evaluate(() => { window.__wzDice = [1, 1]; });
await rollOnce(); await rollOnce();
au = await page.evaluate(() => window.__wz.audio());
check(!au.enabled && sum(au) === before0, 'Ton aus: zwei Würfe ohne einen einzigen Klang');
await tap(page, '#btnMenu'); await wait(250);
await page.evaluate(() => document.querySelector('.opt-row input').click());
await page.evaluate(() => [...document.querySelectorAll('.modal-actions .btn')][0].click()); await wait(200);
await page.evaluate(() => { window.__wzDice = [1, 1, 1, 6]; });
for (let k = 0; k < 3; k++) await rollOnce();
au = await page.evaluate(() => window.__wz.audio());
check(au.enabled && sum(au) > before0 && au.state === 'running', 'Ton wieder an: Klänge laufen');
await until(() => window.__wz.game.cur === 0 && window.__wz.game.phase === 'roll');
await page.evaluate(() => { window.__wz.settings.auto = false; });
await rollOnce(); // 6 mit Sperre
await until(() => !!window.__wz.stage.picker);
const st = await page.evaluate(() => ({ phase: window.__wz.game.phase, n: window.__wz.game.moves.length, v: window.__wz.game.s.moveVal, picker: !!window.__wz.stage.picker, label: document.querySelector('.roll-main').textContent, sub: document.getElementById('rollSub').textContent }));
console.log('   Zustand vor der Zugauswahl:', JSON.stringify(st));
await wait(300);
await shot(page, 'flow-pick');
check(st.picker && st.v === 6 && st.label === 'Figur wählen', 'nach der 6 leuchten die ziehbaren Figuren (6 zählt 6, weil noch Figuren im Startbereich stehen)');
const pt = await page.evaluate(() => { const s = window.__wz.stage; const it = s.picker.items[0]; return s._screen(it.pc.grp.position.x, 0.35, it.pc.grp.position.z); });
await page.touchscreen.tap(pt.x, pt.y);
check(await until(() => window.__wz.game.s.pieces[0].some((x) => x.pos === 6) && window.__wz.game.phase === 'roll' && window.__wz.game.cur === 0), 'Figur per Fingertipp 6 Felder gezogen, Sperre geöffnet, Person 1 darf nochmal');
await until(() => { const p = window.__wz.audio().played; return p.barrierOff >= 1 && p.step >= 6 && p.six >= 1; }, 10000); // die Klaenge kommen mit der Bewegung, nicht sofort
au = await page.evaluate(() => window.__wz.audio());
console.log('   Klänge bisher:', JSON.stringify(au.played));
check(au.played.barrierOff >= 1 && au.played.step >= 6 && au.played.six >= 1, 'Klänge „Sperre bricht“, Schritte auf der Laufbahn und die Sechs');
// 3) Pause-Menü und Kamera
await tap(page, '#btnCam'); await wait(1500); await shot(page, 'flow-top');
kb = await page.evaluate(knob);
check(kb.inView && kb.worst < 100 && kb.nearest, 'Würfelknopf sitzt auch in der Draufsicht richtig');
await tap(page, '#btnMenu'); await wait(300); await shot(page, 'flow-menu');
check(await page.evaluate(() => !document.getElementById('modal').hidden), 'Pause-Menü offen');
// 4) Speichern und Weiterspielen
const before = await page.evaluate(() => JSON.stringify(window.__wz.game.s.pieces));
await page.reload({ waitUntil: 'load' }); await wait(800);
check(await page.evaluate(() => !document.getElementById('btnResume').hidden), '„Weiterspielen“ nach Neuladen sichtbar (Partie mit 6 Personen)');
await tap(page, '#btnResume'); await wait(800);
check(before === await page.evaluate(() => JSON.stringify(window.__wz.game.s.pieces)), 'Spielstand unverändert geladen');
await page.close();

// 4b) Doppelstart im Spiel, mit 5 Personen (Fuenfeck), klassisch, mit Speichern und Laden
page = await open(820, 1180, '?demo=5&human=all&double&speed=3.5');
await until(rollReady);
check(await page.evaluate(() => window.__wz.stage.L.sides === 5 && window.__wz.game.rules.doubleStart === true), 'Fünfeck mit Regel Doppelstart');
await page.evaluate(() => { window.__wz.settings.auto = true; window.__wzDice = [6]; }); // der vorige Abschnitt hat „selbst ziehen“ abgeschaltet
await rollOnce();
check(await until(() => window.__wz.game.s.pieces[0].filter((x) => x.pos === 0).length === 2 && window.__wz.game.phase === 'roll' && window.__wz.game.cur === 0), 'alle zu Hause + 6: zwei Figuren stehen auf dem Startfeld, Person 1 würfelt nochmal');
await wait(400); await shot(page, 'flow-doppelstart');
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('wz.save')));
check(saved.state.rules.doubleStart === true && saved.state.pieces[0].filter((x) => x.pos === 0).length === 2 && saved.players.length === 5, 'Spielstand enthält die Regel und beide Figuren');
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' }); await wait(700);
await tap(page, '#btnResume');
check(await until(() => window.__wz.game && window.__wz.game.rules.doubleStart === true && window.__wz.game.s.pieces[0].filter((x) => x.pos === 0).length === 2 && window.__wz.game.s.n === 5), 'nach dem Laden gilt Doppelstart weiter, Brett bleibt ein Fünfeck');
await page.close();

// 5) Komplette Partien mit Computerspielern bis zur Rangliste
for (const [name, query, w, h] of [['klassisch-4', '?demo=4&speed=60&norender', 1180, 820], ['spanisch-6', '?demo=6&rules=spanish&speed=60&playon&norender', 820, 1180], ['klassisch-5', '?demo=5&speed=60&norender', 844, 390], ['spanisch-5-doppelstart', '?demo=5&rules=spanish&double&speed=60&playon&norender', 1180, 820], ['klassisch-6-doppelstart', '?demo=6&double&speed=60&norender', 820, 1180]]) {
  page = await open(w, h, query);
  let done = false, mid = false;
  for (let k = 0; k < 900 && !done; k++) {
    await wait(400);
    const s = await page.evaluate(() => ({ over: window.__wz.game.phase === 'over', turn: window.__wz.game.s.turnNo }));
    if (!mid && s.turn > 90) {
      mid = true;
      await page.evaluate(() => { window.__wz.stage.skipRender = false; });
      await wait(700); await shot(page, `flow-${name}-mitte`);
      await page.evaluate(() => { window.__wz.stage.skipRender = true; });
    }
    done = s.over;
  }
  await page.evaluate(() => { window.__wz.stage.skipRender = false; });
  await wait(1800);
  await shot(page, `flow-${name}-ende`);
  const info = await page.evaluate(() => ({ turn: window.__wz.game.s.turnNo, rank: document.querySelectorAll('.rank-row').length, title: document.querySelector('.win-title')?.textContent }));
  check(done && info.rank >= 1, `Partie ${name} bis zum Ende gespielt (${info.turn} Züge, Rangliste ${info.rank} Zeilen, „${info.title}“)`);
  await page.close();
}
console.log(errors.length ? 'Fehlermeldungen:\n' + [...new Set(errors)].join('\n') : 'keine Fehlermeldungen im Browser');
if (errors.length) process.exitCode = 1;
await browser.close();
