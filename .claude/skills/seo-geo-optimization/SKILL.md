---
name: seo-geo-optimization
description: SEO a optimalizace pro AI vyhledávače (GEO) pro každý web, tedy meta data, sitemap, robots.txt pro AI crawlery, llms.txt, schema.org, hreflang a citovatelný obsah. Použij při BUILD a při měsíčním SEO reportu.
---

# SEO + optimalizace pro roboty

## Technické minimum (každá stránka × jazyk)
- Unikátní `<title>` (≤ 60 znaků) a `meta description` (≤ 155), jeden `<h1>`, logická hierarchie nadpisů
- `rel=canonical`, `hreflang` pro všechny jazyky + `x-default`, `lang` na `<html>`
- Open Graph + Twitter Card, OG obrázek 1200×630 generovaný při buildu
- `sitemap-index.xml` (@astrojs/sitemap s i18n), odeslat do Google Search Console, Seznam Webmaster, Bing Webmaster (IndexNow)

## Roboti a AI
- `robots.txt`: povolit vyhledávače i AI crawlery (GPTBot, OAI-SearchBot, ClaudeBot, Claude-SearchBot, PerplexityBot,
  Google-Extended, Applebot-Extended, SeznamBot), pokud klient nechce jinak. Zakázat jen `/preview`, `/admin`, `/api`.
- `/llms.txt`: kdo je firma, služby, lokalita, ceník (pokud veřejný), kontakty, odkazy na klíčové stránky v Markdownu.
- Obsah psát citovatelně: krátké definiční odstavce, FAQ s přímými odpověďmi, konkrétní fakta (cena, lokalita, otevírací doba).

## Strukturovaná data (JSON-LD)
`Organization`/`LocalBusiness` (adresa, IČO jako `identifier`, `areaServed`), `WebSite`, `Service`, `FAQPage`, `BreadcrumbList`,
`Review` jen pro skutečné ověřené recenze. Validovat Rich Results Test / Schema.org validator v CI.

## Lokální SEO (CZ)
Firmy.cz, Google profil firmy, Bing Places, jednotné NAP údaje (název, adresa, telefon) všude.

## Měsíční report
Pozice klíčových frází, prokliky a zobrazení (Search Console), indexace, chyby, a test „zeptej se AI“: 5 otázek, na které
by měl web odpovídat, a zda ho AI vyhledávače citují.
