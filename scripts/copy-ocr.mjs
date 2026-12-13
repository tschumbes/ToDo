// Kopiert Texterkennung (Tesseract.js) und deutsche Sprachdaten nach public/ocr/,
// damit die App sie selbst ausliefert (kein fremdes CDN, offline nutzbar). Läuft vor dev und build.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');
const version = JSON.parse(readFileSync(join(nm, 'tesseract.js/package.json'), 'utf8')).version;
rmSync(join(root, 'public', 'ocr'), { recursive: true, force: true });
const out = join(root, 'public', 'ocr', version);
mkdirSync(out, { recursive: true });
const files = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  // „best_int“: LSTM-Modell, klein (1,3 MB) und genau
  ['@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz', 'deu.traineddata.gz'],
];
for (const [from, to] of files) {
  const src = join(nm, from);
  if (!existsSync(src)) throw new Error(`Fehlt: ${src} – bitte „npm install“ ausführen`);
  copyFileSync(src, join(out, to));
}
console.log(`Texterkennung nach public/ocr kopiert (${files.length} Dateien)`);
