---
name: design-review-cycle
description: Návrh vizuálu webu klienta ve variantách, publikace náhledu k připomínkování a zapracování připomínek (max. 2 kola v ceně). Použij ve stavech DESIGN a DESIGN_REVIEW.
---

# Design a review zadavatelem

1. Vstupy: `spec.md`, logo/barvy klienta, 3 weby, které se klientovi líbí (pokud je uvedl).
2. Moodboard v jedné větě pro každou variantu (např. „tmavý technický“, „editorial“, „přátelský bento“) podle vzoru
   `docs/design/directions.md`.
3. Pro každou variantu: homepage desktop + mobil jako statické HTML (`design/variant-a/index.html`) se skutečnými texty.
   Tokeny `design/tokens.json`. Kontrast AA ověř skriptem `npm run design:contrast`.
4. Nasaď na preview (`preview-<ID>.topwebster.com`, noindex, basic auth) a vytvoř odkaz pro klienta.
5. Připomínky: klient komentuje přímo na náhledu (komentářový widget) nebo e-mailem. Shrň je do `design/feedback-<kolo>.md`
   jako seznam změn a zapracuj. Kolo 3+ → brána G3.
6. Schváleno → `design/APPROVED.md` (datum, kdo, kterou variantu) → přechod do BUILD.
