// Prueft den Offline-Betrieb: Seite laden, Netz kappen, neu laden, Spiel muss starten.
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || `${process.env.HOME}/.cache/puppeteer/chrome-headless-shell/mac_arm-152.0.7977.42/chrome-headless-shell-mac-arm64/chrome-headless-shell`,
  headless: 'shell', args: '--no-sandbox --enable-unsafe-swiftshader --use-angle=swiftshader --ignore-gpu-blocklist'.split(' '),
});
const page = await browser.newPage();
const url = `http://localhost:${process.env.PORT || 8377}/`;
await page.goto(url, { waitUntil: 'load' });
await page.evaluate(() => navigator.serviceWorker.ready);
await new Promise((r) => setTimeout(r, 1500));
const cached = await page.evaluate(async () => { const keys = await caches.keys(); const c = await caches.open(keys[0]); return { keys, files: (await c.keys()).length }; });
console.log('Zwischenspeicher:', JSON.stringify(cached));
await page.setOfflineMode(true);
await page.reload({ waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 1500));
const ok = await page.evaluate(() => !!window.__wz && document.querySelector('h1')?.textContent === 'Würfelzoff' && !!document.querySelector('link[rel=manifest]'));
const icon = await page.evaluate(() => fetch('icons/apple-touch-icon.png').then((r) => r.ok).catch(() => false));
console.log(ok && icon ? 'ok   Spiel startet ohne Netz, Symbol kommt aus dem Zwischenspeicher' : 'FEHLER Offline-Start');
if (!(ok && icon)) process.exitCode = 1;
await browser.close();
