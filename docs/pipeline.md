# Pipeline zakázky: stavový automat a automatizace

Stav je v tabulce `orders.status` (API) a každý přechod se zapisuje do `order_events` (audit). Přechody spouští API
(webhooky, akce klienta) nebo orchestrátor (naplánovaný běh). Lidské brány (G1 až G5) čekají na Daveovo rozhodnutí,
které udělá jedním klikem v e-mailu nebo reportu (podepsaný odkaz, platnost 72 h).

```
NEW_LEAD ──► BRIEFING ──► QUOTE_DRAFT ──[G1]──► QUOTE_SENT ──► ACCEPTED ──► DEPOSIT_INVOICED ──► DEPOSIT_PAID
                                                                                                   │
   ┌───────────────────────────────────────────────────────────────────────────────────────────────┘
   ▼
DESIGN ──► DESIGN_REVIEW ──(připomínky, max 2 kola v ceně)──► DESIGN
   │ schváleno klientem
   ▼
BUILD ──► QA ──(fail)──► BUILD
   │ pass
   ▼
CLIENT_REVIEW ──(připomínky)──► BUILD
   │ schváleno
   ▼
[G2 spuštění] ──► LAUNCHED ──► FINAL_INVOICED ──► PAID ──► REVIEW_REQUESTED ──► SUPPORT / CLOSED
```

Vedlejší stavy: `ON_HOLD` (čeká na klienta > SLA), `CHANGE_REQUEST` (mimo rozsah → G3), `CANCELLED`, `DISPUTE` (G4).

## Kroky, odpovědní agenti, SLA

| Stav | Agent | Automatická akce | SLA | Eskalace |
|---|---|---|---|---|
| NEW_LEAD | sales-manager | Chat/formulář vytvoří lead, potvrzovací e-mail v jazyce klienta | 5 min | SEV3 |
| BRIEFING | product-owner | Doplňující otázky (max 1 kolo), brief → `spec.md` | 24 h | upomínka klientovi po 48 h |
| QUOTE_DRAFT | financial-specialist + PO | Kalkulace z ceníku, rizika, termín | 4 h | SEV3 |
| G1 | **Dave** | Automaticky schváleno, pokud splňuje pravidla OQ-08; jinak čeká | 24 h | připomínka v reportu |
| QUOTE_SENT | sales-manager | Nabídka (PDF + odkaz na přijetí), platnost 14 dní | – | follow-up D+3, D+10 |
| ACCEPTED | orchestrátor | Klient potvrdí VOP + smlouvu + jednorázový kód z e-mailu = el. podpis; PDF se SHA-256 hashem uloženo | okamžitě | – |
| DEPOSIT_INVOICED | financial-specialist | Zálohová faktura 50 % (Fakturoid API), QR Platba | 5 min | SEV2 při chybě API |
| DEPOSIT_PAID | financial-specialist | Webhook „uhrazeno“ → start projektu | – | upomínka D+7, D+14; G4 po D+21 |
| DESIGN | designer | 1–2 varianty homepage + design tokeny, náhled na preview URL | 3 prac. dny | SEV3 |
| DESIGN_REVIEW | sales-manager (komunikace) | Odkaz k připomínkování (komentáře u prvků) | klient 5 dní | ON_HOLD |
| BUILD | developer | Implementace, obsah, i18n, SEO, nasazení na preview | dle balíčku | SEV3 |
| QA | qa + security-specialist | Lighthouse, axe, odkazy, formuláře, i18n, hlavičky, závislosti | 1 den | SEV2 při opakovaném failu |
| CLIENT_REVIEW | sales-manager | Odkaz na preview, checklist k převzetí | klient 5 dní | ON_HOLD |
| G2 | **Dave** | Shrnutí QA + rozdíl proti zadání; auto-schválení u balíčku Vizitka, pokud QA prošlo 100 % | 24 h | – |
| LAUNCHED | developer + ops-monitor | DNS, TLS, Search Console/Seznam/Bing, monitoring uptime, koncept reference (`POST /admin/references`) | 1 den | SEV2 |
| FINAL_INVOICED | financial-specialist | Doplatek 50 %, předávací protokol | 5 min | – |
| REVIEW_REQUESTED | sales-manager | Žádost o recenzi s kódem zakázky (D+14 po spuštění) | – | – |

## Brány (human-in-the-loop)
- **G1** nabídka mimo standard (cena, rozsah, termín, země klienta).
- **G2** spuštění webu (kromě auto-pravidla výše).
- **G3** změnový požadavek mimo rozsah (vícepráce, nový termín).
- **G4** spor, reklamace, vratka, nezaplacená faktura > 21 dní.
- **G5** cokoli s právním nebo bezpečnostním rizikem (SEV1/SEV2 incident, žádost o výmaz dat, podezřelá zakázka).

## Co se automatizuje a co ne
| Automaticky | Vždy člověk |
|---|---|
| Příjem poptávky 24/7 ve 25 jazycích | Schválení nestandardní ceny / rozsahu |
| Doplňující otázky, brief, specifikace | Spor, reklamace, právní nejasnosti |
| Nabídka ze šablony a ceníku | Odpověď na bezpečnostní incident SEV1 |
| E-podpis smlouvy (akceptace + OTP) | Změna VOP a ceníku |
| Faktury, upomínky, párování plateb | |
| Design → vývoj → QA → preview | |
| Reporty, alerty, návrhy řešení | |

## Reference dodaných webů
- Po spuštění (LAUNCHED) developer založí koncept reference: `POST /admin/references` s `orderId`, `url` (https), `title`
  (název klienta nebo webu, max. 80 znaků) a `summary` – jedna věta v cs, sk a en, **jen podle spec.md** (co web umí), bez
  hodnocení, čísel a výsledků, které neznáme. Balíček se vezme ze zakázky.
- Zveřejní se sama, když klient souhlasil: zaškrtnutím při přijetí nabídky, nebo později – sales-manager se v předávacím
  e-mailu zeptá a kladnou odpověď zapíše `POST /admin/references/<ID>/consent`. Bez souhlasu zůstane koncept.
- Odvolání souhlasu (e-mail klienta) → `POST /admin/references/<ID>/withdraw`. GDPR výmaz klienta stáhne i jeho reference.
- Zveřejnění i stažení spustí obnovu webu (`web-refresh.yml`); pojistka: web se obnovuje každý pracovní den.
- Na webu se řadí: webové systémy → firemní weby → vizitky, uvnitř od nejnovějšího. Bez referencí se sekce nezobrazí.
