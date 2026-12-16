// Kontrola právních dokumentů před spuštěním: nevyplněná místa [DOPLNIT …] = blokátor G2 pro web TopWebster.
// Použití: node scripts/legal-check.mjs [--strict]  (--strict = chyba, jinak jen upozornění)
import { readdirSync, readFileSync } from 'node:fs';
const dir = new URL('../../../docs/legal/', import.meta.url);
let n = 0;
for (const f of readdirSync(dir).filter((x) => x.endsWith('.md') && x !== 'README.md')) {
  readFileSync(new URL(f, dir), 'utf8').split('\n').forEach((line, i) => {
    for (const m of line.match(/\[DOPLNIT[^\]]*\]/g) ?? []) { console.warn(`[legal] ${f}:${i + 1} ${m}`); n++; }
  });
}
console.log(`legal check: ${n} nevyplněných míst`);
if (n && process.argv.includes('--strict')) process.exit(1);
