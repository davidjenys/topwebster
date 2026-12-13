import { FALLBACK, LOCALES } from './locales.mjs';

// Načte všechny jazyky, které existují. Chybějící soubor/klíč → angličtina (ADR 0003). Ostatní jazyky generuje skill i18n-translation.
const files = import.meta.glob<Record<string, string>>('./strings/*.json', { eager: true, import: 'default' });
const dict: Record<string, Record<string, string>> = {};
for (const [path, data] of Object.entries(files)) dict[path.match(/(\w+)\.json$/)![1]] = data;

export type T = (key: string, vars?: Record<string, string | number>) => string;

export function useT(lang: string): T {
  const primary = dict[lang] ?? {};
  const fb = dict[FALLBACK];
  return (key, vars) => {
    let s = primary[key] ?? fb[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}

/** Jazyk má vlastní překlad (jinak se stránka zobrazí anglicky s noindex, aby nevznikal duplicitní obsah). */
export const isTranslated = (lang: string) => Boolean(dict[lang]);
export const translatedLocales = () => LOCALES.filter((l) => dict[l.code]);
/** Jazyk, ve kterém je text stránky skutečně napsán (pro atribut lang). */
export const contentLang = (lang: string) => (dict[lang] ? lang : FALLBACK);
