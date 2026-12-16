# ADR 0012: Hosting na Google Cloud Run + Firebase Hosting, databáze Neon

- Stav: přijato (17. 12. 2026), nahrazuje hostingovou část ADR 0002
- Rozhodl: Dave

## Kontext
Render účtuje každou službu zvlášť a workspace už platí BatteryMatch. Dave má účty Google Cloud a Neon (BatteryMatch)
a chce mít projekty na stejném místě, s nulovými náklady v této fázi a s minimem ruční práce (spravuje z mobilu).

## Rozhodnutí
| Část | Služba | Bezplatný limit |
|---|---|---|
| Web | Firebase Hosting (stejný GCP projekt) | 10 GB úložiště |
| API | Cloud Run, europe-west1, 0–1 instance, CPU jen během požadavku | 180 000 vCPU-s, 360 000 GiB-s, 2 mil. požadavků měsíčně (sdíleno přes platební účet) |
| DB | Neon projekt `TopWebster` (Frankfurt, PG 16, max 0,25 CU) | 100 CU-h a 1 GB na projekt, uspání po 5 min |
| Tajné hodnoty | Secret Manager, 3 secrets (soubor KEY=VALUE) | 6 aktivních verzí |
| CI/CD, agenti | GitHub Actions + Workload Identity Federation (bez klíčů) | 2 000 min/měsíc |

## Bezpečnost
- Runtime API používá roli `bestweby_app` (interní název z doby před přejmenováním; čtení/zápis dat, bez DDL). Migrace dělá CI rolí vlastníka těsně před nasazením.
- Každý servisní účet vidí jen svůj secret; GitHub Actions se přihlašují bez klíčů a jen z repa `davidjenys/topwebster`, větve `main`.
- `/health` nedotazuje DB (Neon by se neuspal); hloubková kontrola `/health/db`.
- Max. 1 instance Cloud Run: strop nákladů i konzistentní rate limit v paměti. Rozpočet 1 € s upozorněním od prvního centu.

## Důsledky
- Studený start API 1–2 s (dříve ~60 s na Render Free); web volá `/health` při načtení stránky.
- Neon Free: obnova jen 6 h zpět → volitelná šifrovaná záloha v `ops-report.yml`.
- Po vyčerpání limitu Neon se DB zastaví do konce měsíce → spotřeba v denním reportu (`/admin/metrics`).
