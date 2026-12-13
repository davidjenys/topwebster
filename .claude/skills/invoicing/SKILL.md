---
name: invoicing
description: Vystavení zálohové a konečné faktury přes Fakturoid API, odeslání klientovi, párování plateb a upomínky. Použij ve stavech ACCEPTED, DEPOSIT_INVOICED, LAUNCHED a FINAL_INVOICED.
---

# Fakturace

API pro faktury běží přes `apps/api/src/lib/fakturoid.ts`. Agent volá jen naše admin endpointy:

| Akce | Endpoint | Poznámka |
|---|---|---|
| Zálohová faktura 50 % | `POST /admin/orders/<ID>/invoice {kind:"deposit"}` | idempotentní, VS = číslo zakázky |
| Konečná faktura | `POST /admin/orders/<ID>/invoice {kind:"final"}` | doplatek = cena − záloha, jen ve stavu LAUNCHED |
| Stav plateb | `GET /admin/invoices?status=open` | |
| Upomínka | `POST /admin/invoices/<id>/remind` | po splatnosti, max. 3, odstup ≥ 6 dní; odpověď `recommend: "G4"` po 21 dnech |

Kontroly před vystavením:
- Klient má fakturační údaje (název, adresa, IČO/DIČ u firmy). Chybí → sales-manager si je vyžádá.
- Klient z jiného státu EU: musí mít DIČ platné ve VIES (jinak G4). Faktura v režimu reverse charge (ADR 0006).
- Částka odpovídá schválené nabídce (`quote.json`). Rozdíl → STOP a G4.

Po zaplacení přijde webhook `invoice.paid` a API samo provede přechod stavu. Nic nevolej ručně.
