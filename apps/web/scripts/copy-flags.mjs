// Zkopíruje SVG vlajky (4×3) z balíčku flag-icons do public/flags, aby se servírovaly z vlastní domény (bez CDN, ADR 0003).
import { mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { LOCALES } from '../src/i18n/locales.mjs';

const require = createRequire(import.meta.url);
const pkgDir = dirname(require.resolve('flag-icons/package.json'));
const out = new URL('../public/flags/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
for (const { flag } of LOCALES) {
  const src = join(pkgDir, 'flags', '4x3', `${flag}.svg`);
  if (!existsSync(src)) throw new Error(`Chybí vlajka ${flag}`);
  copyFileSync(src, join(out, `${flag}.svg`));
}
console.log(`flags: ${LOCALES.length} SVG → public/flags`);
