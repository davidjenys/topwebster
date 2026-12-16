# ADR 0010: Reporty a alerty

- **Stav:** přijato · **Datum:** 2026-12-13

## Rozhodnutí
- **Denní report** (7:30, e-mail): nové poptávky, zakázky podle stavu, čekající brány (s tlačítky), faktury po splatnosti,
  incidenty za 24 h, uptime, náklady Claude API vs. strop, top 3 doporučení.
- **Týdenní report** (pondělí 7:30): pipeline v €, konverze lead → zakázka, průměrná doba dodání, podíl auto-schválení,
  Lighthouse skóre webů klientů, recenze, SEO/AI viditelnost (Search Console, Bing), návrhy zlepšení.
- **Alerty** dle `docs/operations/severity-matrix.md`: SEV1 okamžitě (push ntfy + e-mail), SEV2 do 15 min, SEV3/SEV4 jen v reportu.
  Každý alert obsahuje: co se stalo, dopad, pravděpodobná příčina, **navrhované řešení** (kroky), jestli už agent něco udělal
  a jaké rozhodnutí se čeká.
- Zdroje dat: API `/admin/metrics`, Cloud Run logy a metriky (gcloud, jen čtení), spotřeba Neonu, uptime monitor, Fakturoid, Search Console.
- Generování: GitHub Actions (`ops-report.yml`) spouští ops-monitor agenta (Claude). Záložně Claude naplánovaná úloha.
- Deduplikace: stejný alert max 1× za 30 min, eskalace po 2 h bez vyřešení (SEV2 → SEV1, pokud trvá dopad na klienty).
