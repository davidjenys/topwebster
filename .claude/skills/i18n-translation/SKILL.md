---
name: i18n-translation
description: Překlad a lokalizace textů webu do jazyků EU (24 úředních + ukrajinština) s glosářem, kontrolou délky a hreflang. Použij při BUILD, při změně textů a pro web TopWebster.
---

# Překlady

1. Zdroj: `src/i18n/strings/<zdroj>.json` + obsah `src/content/pages/<zdroj>/`. Cíl: jazyky ze `spec.md` (TopWebster: všech 25).
2. Glosář `src/i18n/glossary.json` (názvy značky, produktů a výrazy, které se nepřekládají). Respektuj ho vždy.
3. Překládej po souborech, zachovej klíče, placeholdery `{name}`, Markdown a HTML. Lokalizuj (měna, formát data, oslovení: vykání).
4. Kontroly: `npm run i18n:check` (chybějící klíče, nepřeložené řetězce, délka ≤ 130 % zdroje u tlačítek a nadpisů).
5. Jazyky bez lidské kontroly označ v patičce stránky: „Přeloženo pomocí AI“ (ADR 0003).
6. URL slugy lokalizuj (`/de/leistungen/`), aktualizuj sitemapu a hreflang.
7. Dávkuj levně: model Haiku, jedna dávka = jeden jazyk, cache glosáře v promptu.
