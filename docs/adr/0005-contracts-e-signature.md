# ADR 0005: Uzavírání smluv elektronicky

- **Stav:** navrženo (k ověření právníkem) · **Datum:** 2026-12-13

## Kontext
Smlouva o dílo (§ 2586 a násl. OZ) nevyžaduje písemnou formu; lze ji uzavřít přijetím nabídky. U B2B zakázek ~1 000 €
je rozumné jednoduché elektronické jednání bez placené podpisové služby.

## Rozhodnutí
- Nabídka = návrh smlouvy (PDF generované ze šablony `docs/legal/smlouva-o-dilo.md` + VOP).
- Klient přijme na stránce nabídky: zaškrtnutí souhlasu s VOP a smlouvou → jednorázový 6místný kód na e-mail → potvrzení.
  Uložíme: PDF, SHA-256 hash, čas, IP, user-agent, e-mail, ID nabídky (**jednoduchý elektronický podpis**, eIDAS).
- Kopie PDF jde automaticky oběma stranám. Smlouva je uzavřena přijetím (§ 1740 OZ).
- Pro zakázky > 3 000 € nebo na přání klienta: placená podpisová služba (např. Signi) přes webhook, rozhodnutí G1.
- Spotřebitelé (B2C): VOP obsahují poučení o odstoupení do 14 dnů a souhlas se zahájením plnění před uplynutím lhůty.

## Důsledky
0 Kč za podpisy, plně automatické. Riziko důkazní síly je přijatelné vzhledem k výši plnění a záloze 50 %.
