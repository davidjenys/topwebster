# Tři designové směry webu TopWebster

Interaktivní návrhy jsou na Design plátně „TopWebster – 3 návrhy webu“ (claude.ai). Všechny tři mají stejný obsah a funkce:
hlavička s přepínačem 25 jazyků (vlajky, výchozí podle prohlížeče, fallback EN), hero, **hlavní výhoda 1: jednoduché
a flexibilní jednání (5 kroků + review zadavatelem)**, **výhoda 2: krátké dodací lhůty**, SEO + optimalizace pro roboty,
náhledy webových systémů, ceník, ověřené recenze s formulářem, FAQ, CTA, patička s IČO a právními dokumenty, AI chat.

| | A · Noc | B · Editorial | C · Bento |
|---|---|---|---|
| Nálada | technická precize, „wow“ | prémiová jistota, sebevědomí | přátelský, srozumitelný |
| Barvy | #0A0C10, limetka #C8F560 | bílá, černá #111, signální #D4380D | #F4F6FF, kobalt #2F4BFF, žlutá #FFD23F |
| Písmo | Space Grotesk + Inter | Archivo (900) + Inter | Bricolage Grotesque + Plus Jakarta Sans |
| Silné stránky | metriky výkonu, kód llms.txt v hero | obří typografie, čísla, mřížka | dlaždice, vlajky v hero, vysoká čitelnost |
| Riziko | tmavý web může působit „pro ajťáky“ | méně hravý, náročnější na texty | méně exkluzivní |
| Pro koho | technologické firmy, startupy | firmy s vyšším rozpočtem, B2B | široká veřejnost, živnostníci, malé firmy |

**Doporučení (OQ-10):** C jako základ pro hlavní web (cílovka = široká česká veřejnost), s tmavou sekcí SEO ve stylu A.
B je vhodný jako alternativa pro prémiovou landing page „Webové systémy“.

Výkon: všechny tři jsou navržené bez obrázků v hero (LCP = text), jen s CSS tvary, takže Lighthouse 95+ je realistický.

## Zvolený směr (17. 12. 2026): „Tkadlec“ – mix A + C, den/noc automaticky
- **Pojem:** webster = tkadlec. Indigová (barvivo) a šafránová nit, která se vine celým webem (odrážky, proces, fokus).
- **Barvy:** den #F5F6FA / #15133A / indigo #4A3AFF / nit #E9A100; noc #0F0E26 / #EEEDFF / #8F85FF / #FFC233. Přepíná `prefers-color-scheme`.
- **Písmo:** Space Grotesk (nadpisy, z A) + Instrument Sans (text), self-hosted (CSP font-src 'self').
- **Hero:** slib vlevo, důkaz vpravo: ilustrační web truhlářství ve třech pohledech (člověk / vyhledávač / AI asistent),
  jednou automaticky projde, ovládání jako ARIA tabs, bez automatiky při reduced motion.
- **Bento:** dlaždice různých velikostí, hluboká indigová dlaždice SEO s llms.txt (obsah z A), dlaždice „Kontrola před
  zveřejněním“ (95+ hlídá CI, pravdivé tvrzení), dodací lhůty jako pruhy z ceníku.
- **Proces:** nit s uzly 1–5, kroky se schválením klienta jsou plné uzly.
- Ověřeno: Lighthouse mobil 99/100/96*/100 v obou režimech (*lokálně bez API), axe bez chyb ve světlém i tmavém.
