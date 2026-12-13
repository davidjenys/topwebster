# ADR 0007: Ověřené recenze

- **Stav:** přijato · **Datum:** 2026-12-13

## Kontext
Zákon o ochraně spotřebitele (novela 2023, směrnice Omnibus) vyžaduje u zpřístupněných recenzí informovat, zda a jak
jsou ověřovány, a zakazuje falešné recenze. Důvěryhodnost je hlavní konverzní faktor.

## Rozhodnutí
- Recenzi může odeslat jen klient s **kódem zakázky** ve stavu `PAID`/`CLOSED` (kód přijde e-mailem D+14 po spuštění).
- Moderace: automaticky zamítnout jen spam/vulgarity/osobní údaje třetích osob; **negativní recenze se nemažou**.
  Spornou recenzi řeší Dave (G4). Na recenzi lze veřejně odpovědět.
- Zobrazujeme: hvězdičky, text, jméno/firmu dle souhlasu, typ zakázky, datum, štítek „Ověřená zakázka“.
- Stránka „Zásady recenzí“ (`docs/legal/zasady-recenzi.md`) je v patičce.
- **Nikdy** negenerovat ani neupravovat obsah recenzí. Prototypy používají jen zjevné placeholdery.
- schema.org `Review` na stránkách referencí. Hvězdičky ve výsledcích Google u vlastních recenzí firmy nečekáme (self-serving).

## Důsledky
Dokud nejsou recenze, sekce ukazuje proces ověřování a formulář; nic se nepředstírá.
