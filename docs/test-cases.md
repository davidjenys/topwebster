# Testovací případy webu a AI asistenta

Vznikly z chyb nahlášených 23.–24. 12. 2026. Běží v CI při každé změně (`apps/web`, `npm run e2e`) na třech zařízeních:
počítač (Chromium 1280 × 900), Android (Pixel 7, Chromium) a iPhone 15 (WebKit). Když některý selže, web se nenasadí.

**Pravidlo:** každá nově nahlášená chyba dostane nejdřív test, který na ní selže, a až potom opravu.

| ID | Co se ověřuje | Původní chyba |
|---|---|---|
| WEB-01 | Cena a termín v úvodu odpovídají ceníku | Úvod sliboval jinou cenu a termín |
| WEB-02 | Strojový překlad je označený v jazyce stránky, čeština štítek nemá | „Přeloženo pomocí AI“ jen česky |
| WEB-03 | Ukázka „Člověk“ zobrazuje obrázek kuchyně | Chyběl obrázek |
| WEB-04 | Kontrola kvality: Výkon, Funkčnost, SEO, bez bodů a zmínky o testech | „95 bodů ze 100“, „Přístupnost“ |
| WEB-05 | Ikony webu existují a mají verzi v adrese | Prohlížeč držel starou ikonu |
| WEB-06 | Měna podle jazyka prohlížeče, bez přepínače | S přepínačem zmizel i převod |
| WEB-07 | Poptávkový formulář je zarovnaný | Popisky, políčka a okraje nelícovaly |
| WEB-08 | Srovnávací tabulka má souvislé sloupce a odsazenou poznámku | Přerušený sloupec |
| WEB-09 | Čára procesu končí u 5. kroku | Čára přesahovala |
| WEB-10 | Patička a její text lícují s obsahem | Posunutá patička |
| WEB-11 | V rohu přilepeného záhlaví tabulky neprosvítá text | Text v rohu |
| WEB-12 | Hodnocení 1–5 hvězd vyplní i vybranou hvězdu (myš i dotyk) | Šlo vybrat jen 0–4 |
| WEB-13 | Žádný jazyk ani právní stránka nejde posouvat do strany (320, 360, 390, 1280 px) | Přetékající právní stránky; test pak našel i úvodní stránky většiny jazyků |
| WEB-14 | Právní tabulky mají na mobilu u hodnot název sloupce | Nečitelné tabulky GDPR a cookies |
| WEB-15 | Pole mají písmo aspoň 16 px a zoom prsty zůstává povolený | iPhone při psaní přibližoval |
| WEB-16 | Formulář odešle poptávku s jazykem stránky | Potvrzení napůl anglicky |
| WEB-17 | Žádné slovo na webu se nedělí na dva řádky ani nepřesahuje buňku tabulky (všechny jazyky a právní stránky, 320–1280 px). Zalomit se smí jen dlouhé webové a e-mailové adresy | „rozu-mí“ v hlavním nadpisu na iPhonu |
| WEB-18 | Každý jazyk používá písmo webu, ne náhradní systémové (jen Chromium) | Bulharština, ukrajinština a řečtina neměly naše písmo |
| WEB-19 | Ve výběru jazyků je vidět všech 25 jazyků bez posouvání, na výšku i na šířku | Ukrajinština byla schovaná pod okrajem, posouvání nebylo poznat |
| WEB-20 | Ilustrační ukázka je na konci stránky a při střídání záložek nemění výšku (všechny jazyky) | Web poskakoval podle délky záložky |
| CHAT-01 | Na mobilu je asistent přes celou obrazovku a web pod ním není vidět | Pod chatem se posouval web |
| CHAT-02 | Otázka je v každém kroku celá vidět | Chat byl špatně posunutý |
| CHAT-03 | Klepnutí na odpověď vrátí průvodce k otázce, tlačítko Zpět neexistuje | Zbytečné tlačítko Zpět |
| CHAT-04 | Souhlas a tlačítko jsou vidět bez posouvání | Neviditelné tlačítko; test našel totéž i na počítači |
| CHAT-05 | Shrnutí nejde posouvat do strany ani s dlouhou adresou | Široké shrnutí |
| CHAT-06 | Poptávka odchází s jazykem stránky | Potvrzení ve dvou jazycích |
| CHAT-07 | S otevřenou klávesnicí je panel jen ve viditelné části a web neprosvítá | Pod asistentem byl vidět web |
| CHAT-08 | Každé pole kontaktu zůstane při psaní nad klávesnicí | Nalezeno testem CHAT-07 |
| ANA-01 | Bez souhlasu se nenačte nic od Googlu ani Microsoftu | Nová funkce |
| ANA-02 | Po souhlasu běží Google Analytics i Clarity, reklamní funkce vypnuté | Nová funkce |
| ANA-03 | Souhlas jde odvolat v patičce, cookies měření zmizí | Nová funkce |
| ANA-04 | Odeslaná poptávka se započítá bez osobních údajů, formulář a asistent jsou v záznamu skryté | Nová funkce |
| ANA-05 | Stránka s nabídkou a smlouvou se neměří nikdy | Nová funkce |
| ANA-06 | Lišta se vejde ve všech jazycích, tlačítka jsou stejně velká | Nová funkce |
| ANA-07 | Stránky Cookies a Ochrana údajů odpovídají tomu, jestli se měří | Nová funkce |

Texty hlídá `npm test`: velké „Vám/Vás“ v češtině, texty potvrzení pro všechny jazyky, úplný seznam úložiště v cookies.
Jazyk a obsah potvrzovacích e-mailů hlídají testy v `apps/api`.

## Co testy neověří
- **Skutečnou klávesnici iPhonu.** WebKit v CI ji neumí otevřít, test jen napodobí údaje, které iPhone stránce hlásí. Po změně chatu zkusit jednou ručně.
- **Skutečné doručení e-mailu.** API je v testech nahrazené, nic se neodesílá.
- **Vzhled jako celek a kvalitu překladů.**

## Spuštění
`npm run build && npm run e2e` v `apps/web`; s nainstalovaným Chrome `PW_CHROME=/usr/bin/google-chrome npm run e2e -- --project=pocitac --project=android`.
Jiné sestavení se otestuje přes `E2E_DIST=cesta/k/dist`.
