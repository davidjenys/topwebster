# ADR 0004: AI chatbot pro příjem objednávek

- **Stav:** přijato · **Datum:** 2026-12-13

## Rozhodnutí
- Widget na webu (vanilla JS, < 15 kB) + endpoint `POST /chat` v API, model **Claude Haiku** (nejlevnější vhodný),
  odpovídá v jazyce klienta.
- **Hybridní tok:** první 3 kroky (typ webu, podklady, termín) jsou lokální rychlé volby v prohlížeči, takže se nečeká
  na studený start free API. Teprve volný text jde na Claude.
- Claude má jediný nástroj `submit_brief` (JSON schéma: typ, rozsah, jazyky, termín, rozpočet, kontakt, souhlas).
  Server ho validuje (zod) a vytvoří lead. Ceny bere **jen z ceníku v kódu**, nikdy si je nevymýšlí.
- **AI Act čl. 50:** první zpráva i hlavička widgetu uvádí, že jde o AI asistenta a že poptávku kontroluje člověk.
- **GDPR:** před odesláním kontaktu souhlas s odkazem na zásady; přepisy chatu se mažou po 90 dnech, pokud nevznikne zakázka.
- **Bezpečnost:** rate limit (IP + session, 20 zpráv/10 min), max. 2 000 znaků na zprávu, systémový prompt s pravidly proti
  prompt injection, žádné nástroje se zápisem kromě `submit_brief`, odpovědi bez HTML (render jako text).
- **Rozpočet:** počítadlo tokenů v DB; při 80 % `CLAUDE_MONTHLY_BUDGET_EUR` alert SEV3, při 100 % widget přepne na
  formulář (bez AI) a pošle SEV2.

## Alternativy
Klasický formulář (spolehlivý, ale horší konverze a vícejazyčnost), SaaS chatbot (měsíční poplatek, data mimo EU).

**Změna 21. 12. 2026:** chat je průvodce poptávkou se stromem otázek podle typu webu (public/chat.js), který funguje
i bez AI. Na konci klient vidí shrnutí, každý řádek může upravit a jedním tlačítkem poptávku odešle (POST /public/leads,
kanál „chat“); shrnutí mu přijde v potvrzovacím e-mailu. Claude se zapojí jen při upřesnění popisu (nejvýš 3 otázky,
nástroj `finish`, POST /chat) a nedostává kontaktní údaje. Chat poptávku sám nezakládá. Zdůvodnění: klient nemá psát
totéž dvakrát a bez API klíče nebo po vyčerpání rozpočtu nesmí chat ztratit smysl.
