# ADR 0008: Lidské brány a autonomie agentů

- **Stav:** přijato · **Datum:** 2026-12-13 · **Rozhodl:** Dave

## Rozhodnutí
Agenti pracují autonomně a zastavují se jen na branách:

| Brána | Kdy | Auto-schválení |
|---|---|---|
| G1 | nabídka | standardní balíček, cena dle ceníku, termín ≥ 2 týdny, klient CZ/SK (OQ-08) |
| G2 | spuštění webu | balíček Vizitka + QA 100 % prošlo |
| G3 | změna rozsahu / vícepráce | nikdy |
| G4 | spor, reklamace, dluh > 21 dní, EU faktura bez vyřešené DPH | nikdy |
| G5 | právní/bezpečnostní riziko, SEV1/SEV2, výmaz dat, podezřelá zakázka | nikdy |

- Rozhodnutí Dave dělá **jedním klikem** (Schválit / Upravit / Zamítnout) v e-mailu nebo v denním reportu.
  Odkaz je podepsaný HMAC (`SIGNING_SECRET`), jednorázový, platí 72 h.
- Každá brána obsahuje: shrnutí na 5 řádků, doporučení agenta s odůvodněním, rizika, dopad na termín a cenu.
- Když Dave nerozhodne do 24 h → připomínka; do 72 h → zakázka `ON_HOLD` a klient dostane zdvořilou informaci.

## Důsledky
Většina zakázek proběhne bez zásahu (cíl ≥ 70 % bez G1/G2). Metrika „podíl auto-schválených“ je v týdenním reportu.
