---
name: ops-report
description: Sestaví denní nebo týdenní provozní report pro majitele a vyhodnotí alerty podle matice závažnosti s návrhy řešení. Použij v naplánovaných bězích (ops-report.yml) a při ručním dotazu na stav provozu.
---

# Provozní report

## Data
```bash
scripts/api.sh GET /admin/metrics?period=24h        # zakázky, brány, faktury, chyby, latence, Claude náklady
scripts/render.sh logs bestweby-api --level error --since 24h
scripts/render.sh metrics bestweby-api              # restarty, paměť
scripts/uptime.sh status                            # dostupnost web/API
```

## Formát (e-mail HTML + text, předmět „BestWeby · denní report · <datum> · <n> rozhodnutí“)
1. **Čeká na tebe** (brány: 1 řádek + tlačítka Schválit / Upravit / Zamítnout)
2. **Incidenty** (SEV, stav, navržené řešení)
3. **Zakázky** (tabulka: ID, klient, stav, termín, riziko)
4. **Peníze** (vyfakturováno, zaplaceno, po splatnosti)
5. **Provoz** (uptime %, chyby API, p95 latence, Claude €/strop, volné instance hodiny)
6. **Doporučení** (max. 3, každé s dopadem a náklady)

Týdenní navíc: konverze, průměrná doba dodání, podíl auto-schválení, Lighthouse webů klientů, recenze, SEO/AI viditelnost.

Odeslat: `POST /admin/reports {kind, html, text}` → e-mail majiteli. Nic jiného report nemění.
