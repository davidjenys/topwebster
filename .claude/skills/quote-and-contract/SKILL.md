---
name: quote-and-contract
description: Sestaví nabídku s pevnou cenou z ceníku a spec.json, vygeneruje smlouvu o dílo z šablony a připraví odkaz k elektronickému přijetí. Použij ve stavech QUOTE_DRAFT a QUOTE_SENT.
---

# Nabídka a smlouva

1. Kalkulace: `node apps/api/scripts/quote.mjs orders/<ID>/spec.json` → položky, cena, termín (pravidla v `apps/api/src/pricing.ts`).
2. Kontrola pravidel auto-schválení G1 (ADR 0008, OQ-08). Nesplněno → `POST /admin/gates` s doporučením a skonči.
3. Vygeneruj nabídku `orders/<ID>/quote.md` v jazyce klienta: shrnutí cíle, rozsah, co není v ceně, cena, platební podmínky
   (50/50), termín, 2 kola připomínek, platnost 14 dní, odkaz na VOP.
4. Smlouva: šablona `docs/legal/smlouva-o-dilo.md`, doplň proměnné `{{client.*}}`, `{{order.*}}`. Neměň právní text,
   jen proměnné. Chybějící IČO klienta (B2B) dohledej v ARES (`https://ares.gov.cz`), u spotřebitele použij B2C variantu.
5. `POST /admin/orders/<ID>/quote` (API vytvoří PDF, hash a podepsaný odkaz `/{lang}/nabidka/<token>`).
6. Předej `sales-manager` k odeslání.

Přijetí (ACCEPTED) proběhne automaticky po potvrzení klientem a OTP (ADR 0005), nic dalšího nedělej.
