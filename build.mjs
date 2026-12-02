// Baut das Spiel nach dist/: ein Skript, alle Dateien lokal, nichts wird aus dem Netz nachgeladen.
import { build } from 'esbuild';
import { cp, rm, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const out = 'dist';
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp('public', out, { recursive: true });
await build({
  entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife',
  target: ['safari15', 'chrome100'], outfile: join(out, 'app.js'), legalComments: 'none', logLevel: 'info',
});

async function list(dir, base = '') {
  const res = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) res.push(...await list(join(dir, e.name), rel));
    else res.push(rel);
  }
  return res;
}
const files = (await list(out)).filter((f) => f !== 'sw.js').sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(await readFile(join(out, f)));
const version = hash.digest('hex').slice(0, 12);
const sw = (await readFile('src/sw.template.js', 'utf8'))
  .replace('__VERSION__', version)
  .replace('__FILES__', JSON.stringify(['./', ...files]));
await writeFile(join(out, 'sw.js'), sw);
console.log(`dist/ fertig: ${files.length} Dateien, Stand ${version}`);
