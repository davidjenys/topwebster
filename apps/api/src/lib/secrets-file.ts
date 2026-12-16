import { existsSync, readFileSync } from 'node:fs';

/**
 * Tajné hodnoty v jednom souboru KEY=VALUE (Cloud Run je připojí ze Secret Manageru jako soubor).
 * Jeden secret místo deseti = v bezplatném limitu Secret Manageru. Hodnoty z prostředí mají přednost.
 */
export function loadSecretsFile(path = process.env.SECRETS_FILE): number {
  if (!path || !existsSync(path)) return 0;
  let n = 0;
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 1) continue;
    const key = line.slice(0, i).trim();
    const value = line.slice(i + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    if (!/^[A-Z][A-Z0-9_]*$/.test(key) || process.env[key] !== undefined) continue;
    process.env[key] = value;
    n++;
  }
  return n;
}
