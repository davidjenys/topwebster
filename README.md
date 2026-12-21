# TopWebster

Výroba webů na míru pro střední Evropu a celou EU: prezentační weby a webové systémy
s precizním SEO a optimalizací pro AI vyhledávače (GEO). Cena typicky kolem 1 000 €, dodání v řádu týdnů.

Provozovatel: **Ing. David Jenyš**, OSVČ, IČO 05168791 (ověřit v ARES, viz `docs/OQ.md`).
Doména: **topwebster.com** (Cloudflare, registrována 21. 12. 2026). Hosting: Google Cloud Run + Firebase Hosting + Neon, 0 € (ADR 0012, `docs/deployment.md`).

## Cíl projektu

Majitel řeší jen **zadání a rozhodnutí**. Vše ostatní běží automaticky a zajišťují to Claude agenti:

```
Poptávka (chat 25 jazyků) → brief → nabídka → [G1 schválení] → smlouva (e-podpis) → záloha (faktura)
→ design → review klienta ↺ → vývoj + SEO + i18n → QA + security → review klienta ↺
→ [G2 spuštění] → finální faktura → recenze → podpora dle domluvy
```

`[Gx]` jsou lidské brány (human-in-the-loop) popsané v `docs/adr/0008-human-gates.md`.

## Struktura repozitáře

| Cesta | Obsah |
|---|---|
| `apps/web` | Marketingový web TopWebster (Astro, statický, 25 jazyků, chat widget) |
| `apps/api` | API: chatbot (Claude), objednávky, smlouvy, recenze, webhooky, alerty |
| `apps/api/db/migrations` | Datové schéma (Postgres 16), migrace spouští API při startu |
| `apps/api/src/pricing.data.json` | Ceník: jediný zdroj pro API, chatbota i web |
| `docs/api.md` | Přehled endpointů pro agenty a web |
| `.claude/agents` | Definice agentů (PO, finance, dev, QA, designer, sales, security, ops, orchestrátor) |
| `.claude/skills` | Skilly = opakovatelné postupy pipeline |
| `.github/workflows` | CI, agentní pipeline, denní/týdenní reporty |
| `docs/adr` | Architektonická rozhodnutí (ADR) |
| `docs/OQ.md` | Otevřené otázky k rozhodnutí majitelem |
| `docs/pipeline.md` | Stavový automat zakázky, SLA, automatizace |
| `docs/deployment.md` | Nasazení: Google Cloud Run + Firebase Hosting + Neon, 0 € |
| `docs/operations` | Runbook, matice závažnosti, šablony reportů |
| `docs/legal` | Šablony právních dokumentů (k revizi právníkem) |
| `docs/design` | Tři designové směry, design tokeny |
| `deploy/gcp.env`, `scripts/bootstrap-gcp.sh` | Identifikátory GCP projektu a jeho opakovatelné nastavení |

## Rychlý start

```bash
# web
cd apps/web && npm install && npm run dev        # http://localhost:4321
# api (Postgres 16 lokálně; migrace proběhnou při startu)
cd apps/api && cp .env.example .env && npm install && npm run dev   # http://localhost:8787/health
# testy: jednotkové + integrační proti skutečnému Postgresu (vlastní dočasná DB)
TEST_DATABASE_URL=postgres://postgres@localhost:5432/postgres npm test
# web proti lokálnímu API
cd apps/web && PUBLIC_API_URL=http://localhost:8787 npm run build && npx astro preview
```

Nasazení: `docs/deployment.md`.

## Pravidla pro práci (lidé i agenti)

1. Každé netriviální rozhodnutí = ADR v `docs/adr` (šablona `0000-template.md`).
2. Co neumíme rozhodnout = záznam v `docs/OQ.md` s doporučením a výchozí volbou.
3. Žádné tajné údaje v repu. Klíče jen v Google Secret Manageru (GitHub Actions se přihlašují bez klíčů).
4. Každá změna prochází CI: build, lint, Lighthouse (cíl 95+), kontrola odkazů, kontrola i18n klíčů.
5. Agenti se nezastavují kvůli drobnostem: rozhodnou dle ADR, zapíší předpoklad a pokračují.
   Zastavují se jen na lidských branách G1–G5.

## Náklady provozu (cíl: 0 € v této fázi)

Viz `docs/adr/0012-hosting-google-cloud-neon.md`. Jediný proměnlivý náklad je Claude API pro chatbota
(levný model, měsíční strop `CLAUDE_MONTHLY_BUDGET_EUR`).
