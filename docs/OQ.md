# Otevřené otázky (OQ)

Každá otázka má **výchozí volbu**, se kterou agenti pracují, dokud ji majitel nezmění. Po rozhodnutí přesuň do „Rozhodnuto“ a případně vytvoř ADR.

| ID | Otázka | Výchozí volba (platí do rozhodnutí) | Dopad | Vlastník |
|---|---|---|---|---|
| OQ-01 | Je IČO **05168791** opravdu tvoje (David Jenyš)? Jaké je přesné sídlo dle ARES a máš titul Ing. zapsaný v RŽP? | Používáme IČO 05168791, sídlo `[DOPLNIT]` | Patička webu, smlouvy, faktury (§ 435 OZ) | Dave |
| OQ-04 | Značka a doména: **TopWebs (topwebs.cz + topwebs.eu)**, nebo **TopWebster (topwebster.cz + topwebster.eu)**? Obě .cz pravděpodobně volné, .com u obou obsazené, .eu neověřeno (viz docs/domain-and-brand.md). | Pracovní název TopWebster; po rozhodnutí spustit scripts/rebrand.sh | Značka, e-mail, všechny texty | Dave |
| OQ-05 | Ceny balíčků: Vizitka 590 €, Firemní web 990 €, Webový systém od 1 490 €. Platí? Ceny v CZK pro CZ klienty? | Ano. CZ klienti vidí i CZK (kurz ČNB, zaokrouhleno na 100 Kč) | Web, nabídky | Dave |
| OQ-06 | Které fakturační nástroje už používáš (Fakturoid / iDoklad / jiný)? Má tvůj tarif API? | Fakturoid API v3 | Automatická fakturace | Dave |
| OQ-07 | Platby: jen bankovní převod (QR Platba), nebo i karta (Stripe, poplatek)? | Převod + QR Platba (0 Kč) | Cash-flow | Dave |
| OQ-08 | Jaké zakázky smí agent **automaticky schválit** bez tebe (brána G1)? | Standardní balíček bez úprav, cena dle ceníku, termín ≥ 2 týdny, klient z CZ/SK | Míra automatizace | Dave |
| OQ-09 | Portfolio: uvádět vlastní projekty (JeToRozbity.cz, sijueshop.com)? | **Rozhodnuto 19. 12. 2026: ne.** Zobrazují se jen reference dodaných webů klientů se souhlasem (docs/pipeline.md), řazené od webových systémů k vizitkám | Web | Dave |
| OQ-10 | Který ze 3 designů (A Noc / B Editorial / C Bento)? | C Bento pro širokou CZ veřejnost, prvky A pro sekci SEO | Vývoj webu | Dave |
| OQ-11 | Měsíční strop na Claude API pro chatbota? | 20 € / měsíc, při 80 % alert SEV3 | Náklady | Dave |
| OQ-12 | Kanál pro urgentní alerty (SEV1/SEV2)? | E-mail + push přes ntfy.sh (zdarma) do mobilu | Reakční doba | Dave |
| OQ-13 | Pracovní smlouva u zaměstnavatele: nebrání vedlejší činnosti OSVČ (konkurenční doložka, souhlas)? | Předpoklad: nebrání | Právní riziko | Dave |
| OQ-14 | Kde budou hostované weby klientů? Na tvém Render účtu (bandwidth ze sdíleného limitu), nebo vždy na účtu klienta? | Statické weby klientů na **účtu klienta** (Render/Cloudflare free), my jen nasazujeme. Bez vazby nákladů na tebe | Náklady, odpovědnost | Dave |
| OQ-15 | Rozsah jazyků: přepínač nabízí 24 úředních jazyků EU + ukrajinštinu. Ruční kontrola překladů rodilým mluvčím jen pro CS/SK/EN/DE/PL? | Ano, ostatní jazyky strojově (Claude) + označení „překlad pomocí AI“ | Kvalita, náklady | Dave |
| OQ-18 | GitHub repo `davidjenys/topwebster` (privátní) + nahrání kódu. Claude repo založit nemůže. | Po založení prázdného repa ho Claude nahraje | Nasazení | Dave |
| OQ-16 | Garance a podpora po spuštění: kolik dní bezplatných oprav? Paušál správy? | 30 dní oprav zdarma; správa 29 €/měs. volitelně | VOP, smlouva | Dave |

## Rozhodnuto
| ID | Rozhodnutí | Datum | ADR |
|---|---|---|---|
| OQ-18 | Ceny na webu v měně podle jazyka prohlížeče (kurz ECB, cenové zaokrouhlení), ale bez ručního přepínače měny (přepínáním a zaokrouhlením by šlo cenu „optimalizovat“). Potvrzení poptávky chodí v jazyce stránky (25 jazyků). Rozhodl majitel | 2026-12-23 | – |
| OQ-17 | Právní dokumenty doplněny: datum účinnosti VOP 23. 12. 2026, ověřené DPA (Neon, Anthropic, Resend jsou součástí jejich podmínek se standardními smluvními doložkami), doplněn Seznam.cz jako poskytovatel schránky. Doporučeno nechat VOP a smlouvu zkontrolovat advokátem | 2026-12-23 | – |
| OQ-02 | Dave není plátce DPH, je identifikovaná osoba k dani. Ceny jsou konečné; EU B2B reverse charge. DIČ jen na fakturách do EU, ne na webu | 2026-12-21 | 0006 |
| OQ-19 | Hlavní doména **topwebster.com** (registrována u Cloudflare). Schránky: Seznam Email Profi (doporučeno), transakční e-maily přes Resend na `mail.topwebster.com` | 2026-12-21 | – |
| OQ-00 | Hosting: stávající Render workspace, bez navýšení nákladů | 2026-12-13 | 0002 |
| OQ-03 | EU zakázky ano: Dave se registruje jako identifikovaná osoba; B2B služby do EU v režimu přenesení daňové povinnosti (DIČ klienta ověřené ve VIES), souhrnné hlášení měsíčně | 2026-12-13 | 0006 |
| OQ-20 | Souhlas klienta s uvedením webu v referencích: stačí dobrovolné zaškrtávací pole při přijetí nabídky (+ dodatečně e-mailem)? Doplnit větu do zásad ochrany osobních údajů (zpracování na základě souhlasu, odvolání e-mailem) – zkontrolovat právníkem. | Ano, zaškrtávací pole je nezaškrtnuté, souhlas lze odvolat | Právní | Dave |
