# ADR 0011: Orchestrace agentů

- **Stav:** přijato · **Datum:** 2026-12-13

## Kontext
Cíl: zakázky běží od poptávky po fakturu bez zastavování. Dave nechce platit další infrastrukturu.

## Rozhodnutí
- **Událostmi řízený orchestrátor:** API zapisuje události (`order_events`). Každých 15 min (a ihned po webhooku přes
  `repository_dispatch`) běží GitHub Action `agent-pipeline.yml`, která spustí Claude Code (headless) s agentem **orchestrator**.
- Orchestrátor načte zakázky, které čekají na akci, a deleguje na specializované agenty (subagenti v `.claude/agents`).
  Každý agent pracuje jen se svou zakázkou (`orders/<ID>/`) a skilly z `.claude/skills`.
- **Repozitář klienta:** každá zakázka = vlastní privátní repo `bw-<ID>-<slug>` ze šablony; dev agent v něm otevírá PR,
  QA agent je reviewuje, merge do `main` nasadí preview / produkci.
- Stav a komunikace jdou výhradně přes API (`/admin/orders/...`), agenti nepíší přímo do DB.
- Limity: max. 3 zakázky paralelně, timeout 30 min na běh, rozpočet tokenů na zakázku (alert při 150 % odhadu).
- Model: Haiku (třídění, e-maily), Sonnet (vývoj, QA, design), Opus (architektura u Webových systémů, bezpečnostní review).

## Alternativy
Render Workflows (placené min.), vlastní worker (na free službě nespolehlivý), n8n/Make (další SaaS a náklady).

## Důsledky
GitHub Actions minuty v rámci bezplatného limitu pro privátní repa; při překročení alert SEV3 a návrh (self-hosted runner nebo placené minuty).
