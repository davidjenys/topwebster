# ADR 0003: Jazyky, přepínání a fallback

- **Stav:** přijato · **Datum:** 2026-12-13

## Rozhodnutí
- Podporované jazyky: 24 úředních jazyků EU (bg, cs, da, de, el, en, es, et, fi, fr, ga, hr, hu, it, lt, lv, mt, nl, pl, pt, ro, sk, sl, sv)
  + **uk** (velká ukrajinská komunita v CZ/PL/SK).
- URL `/<lang>/…` pro každý jazyk (SEO, sdílení). Kořen `/` vybere jazyk podle `navigator.languages` (první podporovaný),
  jinak **en**. Volba uživatele se uloží (`localStorage` + cookie `lang`, nezbytná funkční cookie) a má přednost.
- `hreflang` pro všechny jazyky + `x-default` → `/en/`.
- Přepínač v hlavičce: vlajky jako **self-hosted SVG** (bez externích CDN, kvůli rychlosti a GDPR), vedle vlajky vždy kód a název
  jazyka v daném jazyce (vlajka ≠ jazyk, např. němčina pro DE/AT).
- Překlady: zdrojový jazyk **cs**, překládá i18n skill (Claude). CS/SK/EN/DE/PL kontroluje člověk (OQ-15),
  ostatní jazyky označeny „Strojový překlad“ (v jazyce stránky).
- Chybějící klíč → fallback **en** a CI warning (`npm run i18n:check`), build neselže.
- Fonty s latin-ext, greek a cyrillic subsetem (bg, el, uk).

## Důsledky
25 jazykových verzí × ~10 stránek = ~250 statických stránek; build < 1 min. Náklady na překlad jen tokeny Claude.
