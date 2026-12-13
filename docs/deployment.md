# Nasazení na Render: 0 $ navíc

Stávající Render workspace („My Workspace“) má placené služby a instanci Postgres `pokerprize-staging-db` (Basic 256 MB, Frankfurt).
BestWeby se do něj vejde bez nových placených zdrojů (ADR 0002).

| Zdroj | Typ na Renderu | Cena | Poznámka |
|---|---|---|---|
| `bestweby-web` | Static Site | 0 $ | Astro build, CDN, vlastní doména, TLS zdarma |
| `bestweby-api` | Web Service **Free**, Frankfurt | 0 $ | volné instance-hodiny workspace; migrace DB při startu |
| DB `bestweby` | databáze uvnitř `pokerprize-staging-db` | 0 $ | vlastní role a heslo, k datům Pokerprize nemá přístup (ověřeno testem) |

## Kroky (jednorázově, cca 30 minut; Claude zvládne body 2, 3 a 6 sám, jakmile existuje repozitář)
1. **GitHub:** prázdné privátní repo `davidjenys/bestweby` (bez README). Kód do něj nahraje Claude.
2. **Databáze:** Render → `pokerprize-staging` → Shell → vlož obsah `scripts/bootstrap-db.sh` → zkopíruj vypsané `DATABASE_URL`.
3. **Blueprint:** Render → New → Blueprint → repo `bestweby` (`render.yaml`). Vytvoří `bestweby-web` a `bestweby-api` (Free).
4. **Env `bestweby-api`** (Render → Environment, nikdy do gitu): `DATABASE_URL` (z kroku 2), `OWNER_EMAIL`,
   `MAIL_API_KEY` (Resend), `ANTHROPIC_API_KEY`, `NTFY_TOPIC`, `FAKTUROID_SLUG/CLIENT_ID/CLIENT_SECRET`, `GITHUB_DISPATCH_TOKEN`.
   `SIGNING_SECRET`, `ADMIN_TOKEN`, `WEBHOOK_SECRET_FAKTUROID` vygeneruje Render. Chybějící integrace API nevypne, jen danou funkci
   (chat → formulář, e-maily → log), a hlásí je v `/admin/metrics`.
5. **Domény:** `bestweby.cz` + `www` → `bestweby-web`, `api.bestweby.cz` → `bestweby-api`. DNS: CNAME/ALIAS dle Renderu.
   E-mail: Resend → ověřit doménu (SPF, DKIM, DMARC `p=quarantine`).
6. **Fakturoid:** Nastavení → Webhooky → URL `https://api.bestweby.cz/webhooks/fakturoid`, autorizační hlavička
   `Bearer <WEBHOOK_SECRET_FAKTUROID>`, události „faktura zaplacena“ a „proforma zaplacena“.
7. **Probouzení:** web volá `GET /health` při načtení; externí uptime monitor (zdarma, interval 5 min) na `https://api.bestweby.cz/health`
   drží API vzhůru kvůli webhookům a slouží pro alert SEV1. Spotřeba ~744 h z 750 volných hodin.
8. **GitHub Secrets** pro agenty: `ANTHROPIC_API_KEY`, `API_ADMIN_TOKEN` (= `ADMIN_TOKEN` z Renderu), `RENDER_API_KEY` (jen čtení).
9. **Před spuštěním webu (G2):** `npm run legal:check` v `apps/web` musí hlásit 0 míst `[DOPLNIT]` (sídlo, datum VOP, DPA).
   Bez toho API odmítne vystavit nabídku (`contract_has_placeholders`), takže se nic nepodepíše s neúplnou smlouvou.

## Rizika a kdy přejít na placené
| Riziko | Dopad | Spouštěč přechodu |
|---|---|---|
| Free služba se uspí / restartuje | probuzení ~1 min, chat mezitím ukáže formulář | > 3 výpadky SEV2 za měsíc → Starter (7 $) |
| DB sdílí výkon s Pokerprize staging | zpomalení při zátěži | p95 dotazu > 300 ms |
| Zrušení `pokerprize-staging-db` | ztráta dat BestWeby | **před zrušením instance vždy export databáze `bestweby`** (runbook) |
| Volné hodiny spotřebuje jiná free služba | API usne | alert z uptime monitoru |

Zálohy: placené instance Postgres mají na Renderu obnovu k bodu v čase (PITR; ověř v Dashboardu → databáze → Recovery). Volitelná šifrovaná záloha navíc: job `backup`
v `ops-report.yml` (zapnout proměnnou `BACKUP_ENABLED=true`; vyžaduje externí přístup k DB z GitHub Actions).
