// Prueflauf im Browser: node test/shot.mjs <name> <breite> <hoehe> "<query>" <wartezeit ms> [js]
import puppeteer from 'puppeteer-core';
const [name, w, h, query = '', wait = '2500', js = ''] = process.argv.slice(2);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || `${process.env.HOME}/.cache/puppeteer/chrome-headless-shell/mac_arm-152.0.7977.42/chrome-headless-shell-mac-arm64/chrome-headless-shell`,
  headless: 'shell', args: (process.env.CHROME_ARGS || '--no-sandbox --enable-unsafe-swiftshader --use-angle=swiftshader --ignore-gpu-blocklist --hide-scrollbars').split(' '),
});
const page = await browser.newPage();
await page.setViewport({ width: +w, height: +h, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.goto(`http://127.0.0.1:${process.env.PORT || 8377}/${query}`, { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, +wait));
if (js) { const res = await page.evaluate(js); if (res !== undefined) console.log('js:', JSON.stringify(res)); await new Promise((r) => setTimeout(r, 900)); }
await page.screenshot({ path: `test/shots/${name}.png` });
console.log(name, errors.length ? errors.join('\n') : 'ohne Fehlermeldung');
await browser.close();
