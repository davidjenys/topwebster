# Smlouva o dílo č. {{order.id}}

uzavřená dle § 2586 a násl. zákona č. 89/2012 Sb., občanský zákoník

**Zhotovitel:** Ing. David Jenyš, IČO 05168791, se sídlem Dědická 1014/21, Slatina, 627 00 Brno, zapsaný v živnostenském rejstříku, e-mail info@topwebster.com
**Objednatel:** {{client.name}}{{#client.company}}, {{client.company}}, IČO {{client.ico}}{{/client.company}}, {{client.address}}, e-mail {{client.email}}

## 1. Předmět díla
Zhotovitel se zavazuje pro objednatele vytvořit dílo: **{{order.packageName}}** v rozsahu dle Specifikace (příloha 1),
v jazycích: {{order.languages}}. Objednatel se zavazuje dílo převzít a zaplatit cenu.

## 2. Termín
Dílo bude předáno do **{{order.weeks}} týdnů** od připsání zálohy a dodání podkladů dle Specifikace,
nejpozději však {{order.deadline}} při splnění součinnosti objednatele.

## 3. Cena
Cena díla je **{{order.price}} {{order.currency}}** ({{order.vatNote}}). Záloha 50 % je splatná do 14 dní od uzavření smlouvy,
doplatek 50 % do 14 dní od předání díla. Položky ceny jsou uvedeny v Nabídce (příloha 2).

## 4. Připomínky a předání
V ceně jsou 2 kola připomínek k návrhu designu a 2 kola k hotovému dílu. Předání proběhne dle čl. 5 VOP.

## 5. Ostatní ujednání
{{order.specialTerms}}

## 6. Závěrečná ustanovení
Nedílnou součástí smlouvy jsou Všeobecné obchodní podmínky ve znění ze dne {{terms.version}} (příloha 3).
Smlouva je uzavřena elektronicky potvrzením jednorázovým kódem (čl. 2.2 VOP) dne {{contract.acceptedAt}}.

Přílohy: 1. Specifikace (spec.md) · 2. Nabídka · 3. VOP
Otisk dokumentu (SHA-256): {{contract.sha256}}
