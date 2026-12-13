import { FALLBACK } from './locales.mjs';

// Načte všechny jazyky, které existují. Chybějící soubor/klíč → angličtina (ADR 0003). Ostatní jazyky generuje skill i18n-translation.
const files = import.meta.glob<Record<string, string>>('./strings/*.json', { eager: true, import: 'default' });
const dict: Record<string, Record<string, string>> = {};
for (const [path, data] of Object.entries(files)) dict[path.match(/(\w+)\.json$/)![1]] = data;

export function useT(lang: string) {
  const primary = dict[lang] ?? {};
  const fb = dict[FALLBACK];
  return (key: string): string => primary[key] ?? fb[key] ?? key;
}

export const hasHumanTranslation = (lang: string) => Boolean(dict[lang]);
