---
name: ops-report
description: Sestaví denní nebo týdenní provozní report pro majitele a vyhodnotí alerty podle matice závažnosti s návrhy řešení. Použij v naplánovaných bězích (ops-report.yml) a při ručním dotazu na stav provozu.
---

# Provozní report

## Data
```bash
scripts/api.sh GET /admin/metrics?period=24h        # zakázky, brány, faktury, chyby, latence, Claude náklady
gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="topwebster-api" AND severity>=ERROR' \
  --project "$GCP_PROJECT" --freshness 1d --limit 50 --format 'value(timestamp,textPayload)'   # chyby API (jen čtení)
curl -fsS "$TOPWEBSTER_API/health" && curl -fsS "$TOPWEBSTER_API/health/db"                     # dostupnost API a DB
curl -fsSI "$WEB_URL/cs/" | head -1                                                            # dostupnost webu
```

## Formát (e-mail HTML + text, předmět „TopWebster · denní report · <datum> · <n> rozhodnutí“)
1. **Čeká na tebe** (brány: 1 řádek + tlačítka Schválit / Upravit / Zamítnout)
2. **Incidenty** (SEV, stav, navržené řešení)
3. **Zakázky** (tabulka: ID, klient, stav, termín, riziko)
4. **Peníze** (vyfakturováno, zaplaceno, po splatnosti)
5. **Provoz** (dostupnost, chyby API, Claude €/strop, `missingIntegrations` z metrik; 1× týdně připomenout kontrolu spotřeby Neonu a Cloud Run)
6. **Doporučení** (max. 3, každé s dopadem a náklady)

Týdenní navíc: konverze, průměrná doba dodání, podíl auto-schválení, Lighthouse webů klientů, recenze, SEO/AI viditelnost.

Odeslat: `POST /admin/reports {kind, html, text}` → e-mail majiteli. Nic jiného report nemění.
