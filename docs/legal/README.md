# Právní dokumenty: šablony

> **Upozornění:** šablony připravil AI agent podle obecně známé právní úpravy ČR a EU. Nejsou právní radou.
> Před zveřejněním je nech zkontrolovat advokátem (jednorázově, ideálně s paušálem na změny). Proměnné `[DOPLNIT]` vyplň podle ARES.

| Dokument | Soubor | Kde na webu |
|---|---|---|
| Identifikace provozovatele (§ 435 OZ) | `identifikace.md` | `/cs/provozovatel/` + patička |
| Všeobecné obchodní podmínky (B2B + B2C) | `vop.md` | `/cs/obchodni-podminky/` |
| Smlouva o dílo (šablona pro nabídky) | `smlouva-o-dilo.md` | API ji skládá pro každou nabídku (`src/lib/contract.ts`), klient ji čte na stránce nabídky |
| Zásady ochrany osobních údajů (GDPR) | `gdpr.md` | `/cs/ochrana-udaju/` |
| Cookies | `cookies.md` | `/cs/cookies/` |
| Zásady recenzí | `zasady-recenzi.md` | `/cs/zasady-recenzi/` |
| AI asistent (transparentnost, AI Act čl. 50) | `ai-asistent.md` | `/cs/ai-asistent/` + odkaz v chatu |

Překlady: CS je závazné znění. Ostatní jazyky jsou informativní překlady (uvedeno v patičce dokumentu).

Kontrola nevyplněných míst: `cd apps/web && npm run legal:check`. Web je vykresluje zvýrazněně, API s nimi nevystaví nabídku.
