// Stáhne denní referenční kurzy ECB do src/data/fx.json (spouští se před buildem).
// Selhání sítě build nezastaví: zůstane poslední uložený stav a vypíše se varování.
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = new URL('../src/data/fx.json', import.meta.url);
const URL_ECB = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';

export function parseEcb(xml) {
  const date = /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1];
  const rates = {};
  for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) rates[m[1]] = Number(m[2]);
  if (!date || Object.keys(rates).length < 10) throw new Error('neočekávaný formát ECB');
  return { date, rates };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const res = await fetch(URL_ECB, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { date, rates } = parseEcb(await res.text());
    const old = JSON.parse(readFileSync(FILE, 'utf8'));
    writeFileSync(FILE, JSON.stringify({ _comment: old._comment, date, rates }, null, 2) + '\n');
    console.log(`fx: kurzy ECB ze dne ${date}`);
  } catch (e) {
    console.warn(`fx: kurzy ECB nejdou stáhnout (${e.message}), používám uložené.`);
  }
}
