# ADR 0006: Automatická fakturace

- **Stav:** navrženo (OQ-02, OQ-03, OQ-06) · **Datum:** 2026-12-13

## Rozhodnutí
- Faktury vystavuje **Fakturoid API v3** (OAuth client credentials) jménem OSVČ Ing. David Jenyš. Fakturoid hlídá číselné
  řady, náležitosti, QR Platbu, upomínky a párování plateb s bankou.
- Tok: `ACCEPTED` → zálohová faktura 50 % → webhook „paid“ → `DEPOSIT_PAID`; `LAUNCHED` → doúčtování 50 % → `PAID`.
- Měna: EUR (EU klienti), CZK pro CZ klienty dle přání (kurz ČNB ke dni vystavení).
- DPH dle OQ-02/03: CZ klienti „Nejsem plátce DPH“. **EU B2B klienti (rozhodnuto 13. 12. 2026):** Dave jako identifikovaná osoba,
  faktura s DIČ obou stran a textem „Daň odvede zákazník / Reverse charge“, DIČ klienta ověřené ve VIES před vystavením,
  podklady pro souhrnné hlášení měsíčně. EU spotřebitel (B2C) nebo klient bez platného DIČ → brána G4.
- Idempotence: každý požadavek nese `order_id + typ`, opakované volání nevytvoří duplicitu.
- Měsíční export pro účetnictví (CSV + PDF) do e-mailu majitele 1. den v měsíci.

## Alternativy
iDoklad (API, podobné), vlastní generátor PDF (riziko chyb v náležitostech, číselné řady). Volba dle nástroje, který Dave už platí.
