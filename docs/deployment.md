# Nasazení na Render: 0 $ navíc

Stávající Render workspace („My Workspace“) obsahuje dvě placené služby Starter a dvě instance Postgres Basic 256 MB.
BestWeby se do něj vejde bez nových placených zdrojů (viz ADR 0002).

| Zdroj | Typ na Renderu | Cena | Poznámka |
|---|---|---|---|
| `bestweby-web` | Static Site | 0 $ | Astro build, CDN, vlastní doména, TLS zdarma |
| `bestweby-api` | Web Service, plán **Free**, Frankfurt | 0 $ | Využívá 750 volných instance-hodin workspace (nyní nevyužité) |
| DB `bestweby` | nová **databáze** uvnitř stávající instance `pokerprize-staging-db` (Frankfurt) | 0 $ | Vlastní role a heslo, žádný přístup k datům Pokerprize |
| Projekt „BestWeby“ | Render Project | 0 $ | Jen organizační složka v témže workspace, fakturace zůstává jedna |

## Kroky (jednorázově, cca 30 minut)
1. **Projekt:** Render Dashboard → New → Project „BestWeby“, prostředí `production`.
2. **Databáze** (v Shellu instance `pokerprize-staging-db` nebo přes `psql` s externím URL):
   ```sql
   CREATE ROLE bestweby LOGIN PASSWORD '<silné-heslo>';
   CREATE DATABASE bestweby OWNER bestweby;
   REVOKE ALL ON DATABASE bestweby FROM PUBLIC;
   REVOKE CONNECT ON DATABASE pokerprize_staging FROM bestweby;
   ```
   Pak `psql "<url-na-db-bestweby>" -f apps/api/db/schema.sql`.
3. **Blueprint:** New → Blueprint → tento repozitář (`render.yaml`). Vytvoří `bestweby-web` a `bestweby-api` (Free).
4. **Env proměnné** `bestweby-api` (Render → Environment, nikdy do gitu):
   `DATABASE_URL`, `ANTHROPIC_API_KEY`, `CLAUDE_MONTHLY_BUDGET_EUR=20`, `FAKTUROID_CLIENT_ID`, `FAKTUROID_CLIENT_SECRET`,
   `FAKTUROID_SLUG`, `MAIL_API_KEY`, `MAIL_FROM=objednavky@bestweby.cz`, `OWNER_EMAIL`, `NTFY_TOPIC`,
   `SIGNING_SECRET` (32+ náhodných bajtů), `ALLOWED_ORIGINS=https://bestweby.cz,https://bestweby.com`.
5. **Domény:** `bestweby.cz` a `bestweby.com` → `bestweby-web`, `api.bestweby.cz` → `bestweby-api`. DNS na Cloudflare (bez proxy pro Render TLS).
6. **Probouzení free API:** web při načtení stránky zavolá `GET /health` (`navigator.sendBeacon` / `fetch` keepalive)
   a chat začíná volbami v prohlížeči, takže studený start (~1 min) uživatel nevidí. Externí uptime monitor
   (bezplatný tarif, interval 5 min) drží službu vzhůru i v noci kvůli webhookům a zároveň slouží pro alerty SEV1.
   Spotřeba ~744 h z 750 volných hodin.
7. **GitHub Secrets** pro agentní workflow: `ANTHROPIC_API_KEY`, `RENDER_API_KEY` (jen čtení metrik/logů), `API_ADMIN_TOKEN`.

## Rizika a kdy přejít na placené
| Riziko | Dopad | Spouštěč přechodu |
|---|---|---|
| Free služba může být kdykoli restartována | krátký výpadek chatu | > 3 výpadky SEV2 za měsíc → Starter (7 $) |
| DB sdílí výkon s Pokerprize staging | zpomalení při zátěži | p95 dotazu > 300 ms |
| Zrušení `pokerprize-staging-db` | ztráta dat BestWeby | **před zrušením instance vždy `pg_dump bestweby`** (runbook) |
| Volné hodiny spotřebuje jiná free služba | API usne | alert z uptime monitoru |

Zálohy: GitHub Action `backup.yml` jednou denně spustí `pg_dump` databáze `bestweby`, zašifruje ho (age) a uloží jako artefakt na 30 dní (zdarma).
