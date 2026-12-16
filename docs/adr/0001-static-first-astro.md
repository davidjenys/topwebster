# ADR 0001: Statické weby (Astro) jako výchozí technologie

- **Stav:** přijato · **Datum:** 2026-12-13 · **Rozhodl:** agent (developer + PO)

## Kontext
Cena ~1 000 € a dodání v týdnech vyžadují rychlou výrobu, minimum provozních nákladů a nulovou údržbu serveru.
Rychlost a SEO jsou hlavní prodejní argumenty.

## Rozhodnutí
- Web TopWebster i prezentační weby klientů stavíme v **Astro** (statický výstup, nulový JS kromě „ostrovů“).
- Obsah v Markdown/JSON v repu (Content Collections). Klienti, kteří chtějí upravovat texty sami,
  dostanou Git-based CMS (Decap/Keystatic) bez databáze.
- Webové systémy (rezervace, portály, e-shop na míru): Astro frontend + API (Node/Hono) + Postgres; e-shopy se standardním
  rozsahem raději na hotové platformě (Shoptet/Shopify), pokud je to pro klienta levnější. Rozhodne PO v briefu.

## Alternativy
| Varianta | Pro | Proti |
|---|---|---|
| WordPress | klienti znají | údržba, bezpečnostní záplaty, pomalost, hosting zdarma nejde |
| Next.js | silný ekosystém | zbytečně těžké pro prezentační weby, vyšší nároky na hosting |
| Webflow/Wix | rychlé | měsíční poplatky pro klienta, vendor lock-in, slabší kontrola SEO |

## Důsledky
Hosting statických webů je zdarma (Render/Cloudflare/GitHub Pages). Lighthouse 95+ je realistický standard.
Dynamické funkce (formuláře, chat) jdou přes naše API.
