// Aufnahmen in iPad-Groesse: quer und hochkant fuer 4, 5 und 6 Personen, dazu der Wuerfelknopf bei
// Personen an verschiedenen Tischseiten. Server muss laufen (PORT), z. B. `PORT=8391 node server.mjs`.
import puppeteer from 'puppeteer-core';
const port = process.env.PORT || 8377;
const only = process.argv[2] || '';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || `${process.env.HOME}/.cache/puppeteer/chrome-headless-shell/mac_arm-152.0.7977.42/chrome-headless-shell-mac-arm64/chrome-headless-shell`,
  headless: 'shell', args: '--no-sandbox --enable-unsafe-swiftshader --use-angle=swiftshader --ignore-gpu-blocklist --hide-scrollbars'.split(' '),
});
const errors = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(w, h, query) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(`http://127.0.0.1:${port}/${query}`, { waitUntil: 'load' });
  return page;
}
const until = async (page, fn, ms = 40000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(fn)) return true; await wait(150); } return false; };
const ready = () => !document.getElementById('rollBtn').disabled && !document.getElementById('turn').classList.contains('away');
// Lage des Knopfs: Drehung, Abstand zum Haus der Person am Zug und was er verdeckt
const info = () => {
  const z = window.__wz, s = z.stage, g = z.game, L = s.L;
  const r = document.getElementById('rollBtn').getBoundingClientRect();
  const bc = L.baseCenter[g.s.seats[g.cur]], hs = s._screen(bc.x, 0, bc.z);
  // der Knopf ist gedreht: seine wirkliche Flaeche abtasten, nicht das umschliessende Rechteck
  const el = document.getElementById('rollBtn'), w = el.offsetWidth, h = el.offsetHeight;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2, ph = (+document.getElementById('turn').dataset.rot) * Math.PI / 180;
  let worst = 0, inView = true;
  for (let a = 0; a <= 6; a++) for (let b = 0; b <= 6; b++) {
    const lx = (a / 6 - 0.5) * w, ly = (b / 6 - 0.5) * h;
    const px = cx + lx * Math.cos(ph) - ly * Math.sin(ph), py = cy + lx * Math.sin(ph) + ly * Math.cos(ph);
    if (px < 0 || py < 0 || px > innerWidth || py > innerHeight) inView = false;
    const q = s.boardPoint(px, py); if (q) worst = Math.max(worst, s.boardWeight(q.x, q.z));
  }
  return { amZug: g.cur + 1, drehung: +document.getElementById('turn').dataset.rot, abstandZumHaus: Math.round(Math.hypot(r.left + r.width / 2 - hs.x, r.top + r.height / 2 - hs.y)), imBild: inView, verdeckt: worst >= 100 ? 'WICHTIGES' : worst >= 30 ? 'Namen' : worst > 0 ? 'freie Brettfläche' : 'nichts' };
};
const jobs = [];
for (const [n, rules] of [[4, 'spanish'], [5, 'classic'], [6, 'spanish'], [3, 'classic']]) {
  for (const [fmt, w, h] of [['quer', 1180, 820], ['hoch', 820, 1180]]) {
    jobs.push({ name: `brett-${n}-${fmt}`, w, h, query: `?demo=${n}&rules=${rules}&human=all&speed=4`, rolls: 0 });
  }
}
// Wuerfelknopf bei Personen an anderen Tischseiten (jede Person wuerfelt einmal eine 1, dann ist die naechste dran)
jobs.push({ name: 'knopf-oben-4-quer', w: 1180, h: 820, query: '?demo=4&rules=spanish&human=all&speed=4', rolls: 2 });
jobs.push({ name: 'knopf-rechts-4-quer', w: 1180, h: 820, query: '?demo=4&rules=spanish&human=all&speed=4', rolls: 1 });
jobs.push({ name: 'knopf-oben-4-hoch', w: 820, h: 1180, query: '?demo=4&rules=spanish&human=all&speed=4', rolls: 2 });
jobs.push({ name: 'knopf-oben-6-quer', w: 1180, h: 820, query: '?demo=6&rules=spanish&human=all&speed=4', rolls: 3 });
jobs.push({ name: 'knopf-oben-5-hoch', w: 820, h: 1180, query: '?demo=5&rules=spanish&human=all&speed=4', rolls: 2 });
jobs.push({ name: 'knopf-klassisch-4-quer', w: 1180, h: 820, query: '?demo=4&rules=classic&human=all&speed=4', rolls: 0 });
jobs.push({ name: 'knopf-draufsicht-6-quer', w: 1180, h: 820, query: '?demo=6&rules=classic&human=all&speed=4&cam=top', rolls: 4, tries: 3 });
jobs.push({ name: 'knopf-handy-6-hoch', w: 390, h: 844, query: '?demo=6&rules=spanish&human=all&speed=4', rolls: 5 });
jobs.push({ name: 'knopf-handy-4-quer', w: 844, h: 390, query: '?demo=4&rules=classic&human=all&speed=4', rolls: 0 });

for (const j of jobs) {
  if (only && !j.name.includes(only)) continue;
  const page = await open(j.w, j.h, j.query);
  await until(page, ready);
  const per = j.tries || 1;
  for (let k = 0; k < j.rolls * per; k++) {
    await page.evaluate(() => { window.__wzDice = [1]; });
    const t = await page.evaluate(() => window.__wz.game.s.stats.reduce((a, x) => a + x.rolls, 0));
    const b = await (await page.$('#rollBtn')).boundingBox();
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await until(page, `window.__wz.game.s.stats.reduce((a, x) => a + x.rolls, 0) > ${t}`);
    await until(page, ready);
  }
  await wait(900);
  await page.screenshot({ path: `test/shots/${j.name}.png` });
  console.log(j.name, JSON.stringify(await page.evaluate(info)));
  await page.close();
}
console.log(errors.length ? 'Fehlermeldungen:\n' + [...new Set(errors)].join('\n') : 'keine Fehlermeldungen im Browser');
await browser.close();
