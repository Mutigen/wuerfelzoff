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
await tap(page, '#btnNew'); await wait(400);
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

// 2) Spiel starten, würfeln (festgelegte Würfe), Figur per Tipp ziehen
const until = async (fn, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(fn)) return true; await wait(150); } return false; };
const rollReady = () => !document.getElementById('rollBtn').disabled;
const rollOnce = async () => { await until(rollReady); const t = await page.evaluate(() => window.__wz.game.s.stats.reduce((a, x) => a + x.rolls, 0)); await tap(page, '#rollBtn'); await until(`window.__wz.game.s.stats.reduce((a, x) => a + x.rolls, 0) > ${t}`); };
await page.evaluate(() => { window.__wzDice = [5]; window.__wzSpeed = 3.5; });
await tap(page, '#btnStart');
check(await until(() => !document.getElementById('hud').hidden && window.__wz.game.s.n === 6), 'Partie mit 6 Personen läuft');
check(await page.evaluate(() => window.__wz.stage.players[0].name === 'Testname' && window.__wz.stage.players[0].avatar === '🦈'), 'Name und Avatar übernommen');
await rollOnce();
check(await until(() => window.__wz.game.s.pieces[0].some((x) => x.pos === 0) && window.__wz.game.cur === 1), 'mit der 5 kommt eine Figur heraus (einziger Zug, automatisch)');
await page.evaluate(() => { window.__wzDice = [3, 1, 2, 4, 1, 5]; });
for (let k = 0; k < 5; k++) await rollOnce();
check(await until(() => window.__wz.game.cur === 0 && window.__wz.game.phase === 'roll'), 'reihum zurück bei Person 1, niemand sonst kam heraus');
await rollOnce(); // 5: Pflicht rauszukommen -> zweite Figur, Sperre auf dem Startfeld
check(await until(() => window.__wz.game.s.pieces[0].filter((x) => x.pos === 0).length === 2 && window.__wz.game.cur === 1), 'zweite Figur bildet eine Sperre auf dem Startfeld');
await page.evaluate(() => { window.__wzDice = [1, 1, 1, 1, 1, 6]; });
for (let k = 0; k < 5; k++) await rollOnce();
await until(() => window.__wz.game.cur === 0 && window.__wz.game.phase === 'roll');
await page.evaluate(() => { window.__wz.settings.auto = false; });
await rollOnce(); // 6 mit Sperre
await until(() => !!window.__wz.stage.picker);
const st = await page.evaluate(() => ({ phase: window.__wz.game.phase, n: window.__wz.game.moves.length, v: window.__wz.game.s.moveVal, picker: !!window.__wz.stage.picker }));
console.log('   Zustand vor der Zugauswahl:', JSON.stringify(st));
await wait(300);
await shot(page, 'flow-pick');
check(st.picker && st.v === 6, 'nach der 6 leuchten die ziehbaren Figuren (6 zählt 6, weil noch Figuren im Startbereich stehen)');
const pt = await page.evaluate(() => { const s = window.__wz.stage; const it = s.picker.items[0]; return s._screen(it.pc.grp.position.x, 0.35, it.pc.grp.position.z); });
await page.touchscreen.tap(pt.x, pt.y);
check(await until(() => window.__wz.game.s.pieces[0].some((x) => x.pos === 6) && window.__wz.game.phase === 'roll' && window.__wz.game.cur === 0), 'Figur per Fingertipp 6 Felder gezogen, Sperre geöffnet, Person 1 darf nochmal');
// 3) Pause-Menü und Kamera
await tap(page, '#btnCam'); await wait(1500); await shot(page, 'flow-top');
await tap(page, '#btnMenu'); await wait(300); await shot(page, 'flow-menu');
check(await page.evaluate(() => !document.getElementById('modal').hidden), 'Pause-Menü offen');
// 4) Speichern und Weiterspielen
const before = await page.evaluate(() => JSON.stringify(window.__wz.game.s.pieces));
await page.reload({ waitUntil: 'load' }); await wait(800);
check(await page.evaluate(() => !document.getElementById('btnResume').hidden), '„Weiterspielen“ nach Neuladen sichtbar');
await tap(page, '#btnResume'); await wait(800);
check(before === await page.evaluate(() => JSON.stringify(window.__wz.game.s.pieces)), 'Spielstand unverändert geladen');
await page.close();

// 5) Komplette Partien mit Computerspielern bis zur Rangliste
for (const [name, query, w, h] of [['klassisch-4', '?demo=4&speed=60&norender', 1180, 820], ['spanisch-6', '?demo=6&rules=spanish&speed=60&playon&norender', 820, 1180], ['klassisch-5', '?demo=5&speed=60&norender', 844, 390]]) {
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
