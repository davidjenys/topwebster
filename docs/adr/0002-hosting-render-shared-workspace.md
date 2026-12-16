> **Nahrazeno ADR 0012 (Google Cloud + Neon).**

# ADR 0002: Hosting ve stávajícím Render workspace bez navýšení nákladů

- **Stav:** přijato · **Datum:** 2026-12-13 · **Rozhodl:** Dave

## Kontext
Dave platí Render (workspace s Pokerprize). Požadavek: **nedělit fakturaci a nepřidávat náklady**. Jinak by dával smysl jiný hosting.
Ve workspace běží dvě služby Starter (placené) a dvě Postgres Basic 256 MB. 750 volných instance-hodin měsíčně je nevyužito.

## Rozhodnutí
1. Vše ve **stejném workspace**, seskupené do Render Project „TopWebster“ (organizace, jedna faktura).
2. Web = **Static Site** (zdarma). API = **Free Web Service** ve Frankfurtu (volné hodiny).
3. Data = samostatná **databáze `topwebster`** s vlastní rolí uvnitř instance `pokerprize-staging-db` (Frankfurt, stejný region jako API).
4. Orchestrace agentů **ne** přes Render Workflows (min. poplatek), ale přes Claude naplánované úlohy a GitHub Actions.
5. Weby klientů hostujeme na jejich účtech (OQ-14), aby nečerpaly bandwidth Daveova workspace.

## Alternativy
| Varianta | Měsíčně navíc | Proč ne (zatím) |
|---|---|---|
| Nový workspace | 0 $ + služby | Dave nechce dělit fakturaci |
| API na Starter + vlastní Postgres | ~13–14 $ | porušuje cíl „0 navíc“; spouštěč viz Důsledky |
| Render Workflows pro agenty | ≥ 1 $ + compute | GitHub Actions + Claude stačí |
| Cloudflare Pages + Workers + D1 | 0 $ | další účet a platforma; Dave preferuje Render |

## Důsledky
- Studený start free API řeší web (probouzení při načtení stránky, chat začíná lokálními volbami) a uptime monitor.
- Závislost na instanci `pokerprize-staging-db`: před jejím zrušením nebo upgradem **vždy** `pg_dump topwebster` (runbook).
- Přechod na placené zdroje navrhne ops-monitor automaticky, když nastane: > 3 výpadky SEV2/měsíc, p95 DB > 300 ms,
  nebo první zaplacená zakázka typu „Webový systém“ s SLA. Rozhodnutí = brána G5 (Dave).
