# API pro agenty a web

Základ: `https://api.topwebster.com`. Admin endpointy vyžadují `Authorization: Bearer $TOPWEBSTER_ADMIN_TOKEN` (klient `scripts/api.sh`).
Chyby: `400 bad_request` (s `fields`), `401`, `404`, `409` (stav/brána: `invalid_transition A→B`, `gate_required G2`, `wrong_state …`), `422` (chybí data), `429`.

## Veřejné (web)
| Metoda a cesta | Účel |
|---|---|
| `GET /health` | probuzení free instance, uptime monitor |
| `POST /chat` | AI asistent (Haiku, jediný nástroj `submit_brief`); bez klíče/rozpočtu vrací `{mode:"form"}` |
| `POST /public/leads` | poptávka formulářem (honeypot `website`, rate limit) |
| `POST /public/quotes/view` `{token}` | detail nabídky a přesný text smlouvy pro stránku `/{lang}/nabidka/#token` |
| `POST /public/quotes/accept` `{token, agreeTerms, agreeContract}` | pošle klientovi 6místný kód (max. 5 kódů na smlouvu) |
| `POST /public/quotes/confirm` `{token, code}` | uzavře smlouvu (max. 5 pokusů na kód) a atomicky posune zakázku do `ACCEPTED` |
| `GET/POST /public/reviews` | zveřejněné recenze / odeslání recenze s kódem zakázky (ADR 0007) |
| `GET /public/gates/:token` → `POST` | rozhodnutí brány majitelem: GET jen zobrazí shrnutí, rozhoduje až tlačítko (ochrana proti skenerům odkazů) |
| `POST /webhooks/fakturoid` | platby; autentizace hlavičkou `Authorization: Bearer <WEBHOOK_SECRET_FAKTUROID>` |

## Admin (agenti)
| Metoda a cesta | Účel |
|---|---|
| `GET /admin/orders?needs_action=true&status=…` | fronta orchestrátora (`decided_gates` = rozhodnuté brány k převzetí) |
| `GET /admin/orders/:id` | detail: zadání, události, brány, faktury, smlouvy, zprávy; e-mail klienta je maskovaný |
| `PATCH /admin/orders/:id` | `needsAction`, `deadline`, `tokenBudget`, `tokensUsedAdd`, `billing{street,city,zip,vat_no,vat_verified_at}` |
| `POST /admin/orders/:id/transition` `{to, actor, note}` | změna stavu dle `pipeline.ts`; gated stavy spotřebují schválenou bránu |
| `POST /admin/orders/:id/quote` `{pkg, pages, langs, languages?, rush?, deadline?, specialTerms?}` | cena z ceníku, smlouvu skládá API ze šablony; vyžaduje `billing`; zvláštní ujednání = vždy G1 |
| `POST /admin/orders/:id/quote/send` `{intro?}` | po schválené G1: stav `QUOTE_SENT` + e-mail s odkazem (odkaz agent nikdy nevidí) |
| `POST /admin/orders/:id/invoice` `{kind: deposit\|final}` | Fakturoid; doplatek = cena − záloha; mimo CZ jen s ověřeným DIČ (jinak `gate_G4_vat_required`) |
| `GET /admin/invoices?status=open` · `POST /admin/invoices/:id/remind` | upomínky: po splatnosti, max. 3, odstup ≥ 6 dní; po 21 dnech doporučí G4 |
| `POST /admin/messages` `{orderId, subject, text, kind?, idemKey}` | e-mail klientovi; API doplní adresu, podpis a označení AI, uloží kopii |
| `POST /admin/gates` · `GET /admin/gates?state=open\|decided\|expired` · `POST /admin/gates/:id/consume` | lidské brány (duplicitní otevřená brána se nezakládá) |
| `GET /admin/reviews?status=pending` · `POST /admin/reviews/:id {action: publish\|reject\|reply}` | moderace; zamítnutí jen s důvodem `spam\|vulgarity\|third_party_personal_data` |
| `POST /admin/privacy {email, action: export\|delete, gateId}` | GDPR; výmaz jen se schválenou G5, při zákonné archivaci anonymizace zbytku |
| `POST /admin/retention` | denní retence (chaty 90 dní, nečinné leady 90 dní) |
| `POST /admin/alerts` · `POST /admin/alerts/:id/resolve` · `GET /admin/metrics?period=24h\|7d\|30d` · `POST /admin/reports` | provoz a reporty |
