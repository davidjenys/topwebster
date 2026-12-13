---
name: qa-release-gate
description: Kompletní QA brána před předáním klientovi a před spuštěním, tedy Lighthouse, přístupnost, odkazy, i18n, formuláře, responzivita a akceptační kritéria, s verdiktem PASS/FAIL. Použij ve stavu QA.
---

# QA brána

```bash
npm ci && npm run build
npx lhci autorun --config=.lighthouserc.json        # assert: perf/a11y/bp/seo ≥ 0.95
npx @axe-core/cli http://localhost:4321 --exit      # 0 critical/serious
npx linkinator dist --recurse --skip "^mailto:"
npm run i18n:check && npm run hreflang:check
npx playwright test                                 # formuláře, chat, přepínač jazyků, 4 viewporty + screenshoty
```

Pak projdi akceptační kritéria ze `spec.md` jedno po druhém a ke každému dej důkaz (screenshot, výstup testu, URL).

Výstup `orders/<ID>/qa-report.md`:
```
Verdikt: PASS | FAIL
| Kontrola | Výsledek | Důkaz |
Chyby: [P1/P2/P3] popis → navržená oprava
```
P1 = blokuje předání. P2 = opravit před spuštěním. P3 = může jít do backlogu se souhlasem PO.
