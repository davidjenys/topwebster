---
name: build-static-site
description: Implementace webu klienta v Astro ze šablony podle spec.md a schváleného designu, včetně obsahu, formulářů a nasazení. Použij ve stavu BUILD.
---

# Stavba statického webu

1. `gh repo create bw-<ID>-<slug> --private --template topwebster/client-site-template`
2. Tokeny z `design/tokens.json` → `src/styles/tokens.css`. Komponenty z design systému šablony, nic nekopíruj z cizích webů.
3. Stránky podle sitemapy ze `spec.md` (`src/content/pages/<lang>/*.md`). Zdrojový jazyk podle klienta, ostatní přes `i18n-translation`.
4. Formuláře posílej na `POST https://api.topwebster.com/forms/<siteId>` (antispam honeypot + časová značka, bez reCAPTCHA).
5. Obrázky: `astro:assets`, AVIF/WebP, `width`/`height`, lazy kromě LCP obrázku. Fonty self-hosted, `font-display: swap`, subset.
6. Analytika bez cookies (Plausible/umami self-host nebo Cloudflare Web Analytics), takže není potřeba cookie lišta.
7. `npm run check` musí projít: `astro check`, eslint, `i18n:check`, `links:check`, `lhci autorun`.
8. PR s popisem: co je hotovo, předpoklady, screenshoty. Přiřaď `qa`.
