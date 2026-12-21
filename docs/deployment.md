# Nasazení: Google Cloud + Neon, 0 € měsíčně (ADR 0012)

| Část | Kde | Stav |
|---|---|---|
| Databáze | Neon projekt `TopWebster` (`withered-fog-99661528`), Frankfurt, PG 16, DB `bestweby` (interní název) | **hotovo**: schéma nahrané, role `bestweby_app` (bez DDL) ověřena |
| API | Cloud Run `topwebster-api`, europe-west1 | po spuštění bootstrapu a prvním pushi |
| Web | Firebase Hosting `<projekt>.web.app` → později topwebster.com | po prvním pushi |
| Agenti, retence, reporty | GitHub Actions | po prvním pushi |

## Jednorázové kroky
1. **Dave:** prázdné privátní repo `davidjenys/topwebster` (bez README).
2. **Dave:** přihlášení gcloud: Claude spustí `scripts/gcloud-login.sh link`, Dave otevře odkaz a pošle kód `4/…`,
   Claude `scripts/gcloud-login.sh code <kód>`. Sezení musí mít povolenou doménu `googleapis.com`; nastavení sítě se
   načítá při startu sezení, takže po jeho změně je potřeba nový chat.
   **Hesla k Neonu** nejsou v repu: nové sezení si je vytvoří samo přes Neon konektor (reset hesel rolí `bestweby_app`
   a `bestweby_owner` v projektu `withered-fog-99661528`) a předá je skriptu v souboru `SECRETS_IN` (mimo repo).
3. **Claude:** `SECRETS_IN=<soubor s DB URL> scripts/bootstrap-gcp.sh <PROJECT_ID>` → API, registry, servisní účty, Workload Identity,
   secrets, Firebase Hosting, rozpočet; zapíše `deploy/gcp.env`.
4. **Claude:** push do `main` → CI: testy → migrace → image → Cloud Run → Firebase Hosting → smoke test.
5. **Doplnit integrace** (kdykoli, bez nového nasazení stačí nová revize): klíč Anthropic jako novou verzi secretu
   `topwebster-anthropic-key` (jen hodnota `sk-ant-…`; používá ho API i agenti, API ho načte při dalším startu instance);
   do secretu `topwebster-app-env` přidat `MAIL_API_KEY`, `OWNER_EMAIL`, `NTFY_TOPIC`, `FAKTUROID_*`, `GITHUB_DISPATCH_TOKEN`. Starou verzi secretu zničit (limit 6 aktivních verzí zdarma).
6. **Doména topwebster.com:** Firebase Hosting → Add custom domain (A/TXT záznamy u registrátora); `api.topwebster.com` → Cloud Run
   domain mapping (CNAME `ghs.googlehosted.com`). Pak v `deploy/gcp.env` přepnout `API_URL`/`WEB_URL` a pushnout.
7. **Fakturoid webhook:** `<API_URL>/webhooks/fakturoid`, hlavička `Authorization: Bearer <WEBHOOK_SECRET_FAKTUROID>`.
8. **Před spuštěním webu (G2):** `npm run legal:check` v `apps/web` = 0 nevyplněných míst.

## Hlídání limitů
| Limit | Kde vidět | Ochrana |
|---|---|---|
| Neon 100 CU-h/měsíc | `/admin/metrics`, Neon konzole | `/health` bez DB, max 0,25 CU, agenti každých 30 min |
| Cloud Run free tier (sdílený s BatteryMatch na stejném platebním účtu) | Billing → Reports | max. 1 instance, rozpočet 1 € s e-mailem |
| Secret Manager 6 verzí | Secret Manager | 3 secrets, staré verze ničit |
| GitHub Actions 2 000 min | Settings → Billing | pipeline jen při události / 30 min |
