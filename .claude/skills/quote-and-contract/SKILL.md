---
name: quote-and-contract
description: Sestaví nabídku s pevnou cenou z ceníku, nechá API složit smlouvu o dílo ze šablony a odešle klientovi odkaz k elektronickému přijetí. Použij ve stavech QUOTE_DRAFT a QUOTE_SENT.
---

# Nabídka a smlouva

1. Fakturační adresa klienta: pokud chybí, zjisti ji (zpráva přes `POST /admin/messages`) a ulož
   `PATCH /admin/orders/<ID> {"billing":{"street","city","zip"}}`. U firem z EU navíc `vat_no` a po ověření ve VIES `vat_verified_at`.
2. `POST /admin/orders/<ID>/quote {"pkg","pages","langs","languages":["cs","en"],"rush":false,"deadline"?:"RRRR-MM-DD","specialTerms"?}`.
   Cenu počítá API z `apps/api/src/pricing.data.json`, smlouvu skládá ze šablony `docs/legal/smlouva-o-dilo.md`.
   **Právní text nikdy nepíšeš ani neupravuješ.** Cokoli mimo šablonu patří do `specialTerms` a vždy jde přes G1.
3. Odpověď `autoApproved: true` → krok 5. Jinak `POST /admin/gates` (G1: shrnutí, doporučení, rizika, cena) a skonči.
4. Po rozhodnutí G1: `approve` → krok 5; `modify` → uprav podle `decided_note` a znovu krok 2; `reject` → zpráva klientovi a `CANCELLED`.
   Rozhodnutí, které nevede k přechodu stavu, převezmi `POST /admin/gates/<id>/consume`.
5. `POST /admin/orders/<ID>/quote/send {"intro"?: "2–3 věty v jazyce klienta"}`. API posune stav na `QUOTE_SENT` a pošle e-mail
   s odkazem. Odkaz nikdy nevidíš a nevkládáš do zpráv.

Chyby: `billing_required` → krok 1; `contract_has_placeholders` → alert SEV2 „doplnit docs/legal“ (blokuje všechny nabídky).
Přijetí (ACCEPTED) proběhne automaticky po potvrzení klientem kódem (ADR 0005), nic dalšího nedělej.
Follow-up: nepřijatá nabídka D+3 a D+10 (`POST /admin/messages` s `idemKey` `<ID>-quote-fu-3` / `-10`).
