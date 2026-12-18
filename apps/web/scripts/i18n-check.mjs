// Kontrola překladů: chybějící klíče proti cs.json (zdroj) a délka nadpisů/tlačítek ≤ 130 % (ADR 0003). Nechybí build, jen varuje.
import { readdirSync, readFileSync } from 'node:fs';
import { LOCALES } from '../src/i18n/locales.mjs';

const dir = new URL('../src/i18n/strings/', import.meta.url).pathname;
const src = JSON.parse(readFileSync(dir + 'cs.json', 'utf8'));
const present = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', ''));
let warnings = 0;
for (const { code } of LOCALES) {
  if (!present.includes(code)) { console.warn(`[i18n] ${code}: soubor chybí → fallback en`); warnings++; continue; }
  const t = JSON.parse(readFileSync(`${dir}${code}.json`, 'utf8'));
  for (const k of Object.keys(src)) {
    // Tvary podle čísla (.zero/.one/.two/.few/.many/.other) má každý jazyk jiné, jsou volitelné.
    if (/\.(zero|one|two|few|many|other)$/.test(k)) continue;
    if (!(k in t)) { console.warn(`[i18n] ${code}: chybí klíč ${k}`); warnings++; }
    else if (/^(cta|nav|hero\.title)/.test(k) && t[k].length > src[k].length * 1.3 + 4) { console.warn(`[i18n] ${code}: ${k} je výrazně delší než zdroj`); warnings++; }
  }
}
console.log(`i18n check: ${warnings} upozornění (${present.length}/${LOCALES.length} jazyků přeloženo)`);
