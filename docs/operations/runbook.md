# Runbook

## API nedostupné (SEV1)
1. `curl -s $API_URL/health` a `$API_URL/health/db`; logy: `gcloud run services logs read topwebster-api --region europe-west1 --limit 100`.
2. Free instance usnula / restart: počkej 60 s a zkontroluj znovu. Uptime monitor ji probouzí každých 5 min.
3. Chyba po deployi: `gcloud run services update-traffic topwebster-api --region europe-west1 --to-revisions <předchozí>=100` (seznam: `gcloud run revisions list`). Web: Firebase konzole → Hosting → Rollback.
4. Vyčerpané volné instance hodiny: dočasně přepni plán na Starter (7 $) a pošli G5 s návrhem trvalého řešení.
5. Web mezitím funguje (statický), chat automaticky přepne na formulář s odesláním e-mailem (fallback `mailto:`).

## DB problém
- Připojení: ověř `DATABASE_URL` (externí URL instance `pokerprize-staging-db`, databáze `topwebster`, SSL).
- **Před jakoukoli změnou instance `pokerprize-staging-db` (upgrade, smazání, migrace Pokerprize):**
  `pg_dump "$TOPWEBSTER_DB_URL" -Fc -f topwebster-$(date +%F).dump` a ověř obnovu do lokálního Postgresu.
- Obnova: `pg_restore -d "$NEW_URL" --no-owner topwebster-<datum>.dump`.

## Kompromitovaný klíč (SEV1)
1. Revokuj klíč u poskytovatele (Anthropic, Fakturoid, mail, Neon, GitHub).
2. Vygeneruj nový, přidej novou verzi secretu (`gcloud secrets versions add topwebster-app-env --data-file=-`), starou zniči a spusť nasazení (nová revize načte secret).
3. Projdi logy za období (neobvyklé volání, náklady Claude).
4. Pokud mohlo dojít k úniku osobních údajů: G5, posouzení ohlášení ÚOOÚ do 72 h, informování dotčených.

## Claude strop vyčerpán (SEV2)
Chat jede ve formulářovém režimu automaticky. Rozhodni: navýšit `CLAUDE_MONTHLY_BUDGET_EUR`, nebo nechat do konce měsíce.

## Žádost o výmaz / přístup k údajům (GDPR)
`POST /admin/privacy {email, kind: "access"|"erase"}`. Smlouvy a faktury se nemažou (zákonná archivace), vše ostatní ano. Lhůta 30 dní.
