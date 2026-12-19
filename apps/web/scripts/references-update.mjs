// Stáhne zveřejněné reference z API do src/data/references.json (spouští se před buildem).
// Jen když je nastavené PUBLIC_API_URL (nasazení). Selhání nezastaví build: zůstane poslední uložený stav.
import { writeFileSync } from 'node:fs';

const api = process.env.PUBLIC_API_URL;
const FILE = new URL('../src/data/references.json', import.meta.url);

if (api) {
  try {
    const res = await fetch(`${api}/public/references`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = await res.json();
    if (!Array.isArray(rows)) throw new Error('neočekávaný formát');
    const clean = rows
      .filter((r) => typeof r.url === 'string' && r.url.startsWith('https://') && typeof r.title === 'string')
      .map(({ url, title, summary, pkg, launchedAt }) => ({ url, title, summary: summary ?? {}, pkg, launchedAt }));
    writeFileSync(FILE, JSON.stringify(clean, null, 2) + '\n');
    console.log(`references: ${clean.length} zveřejněných referencí`);
  } catch (e) {
    console.warn(`references: nejde načíst z API (${e.message}), používám uložené.`);
  }
}
