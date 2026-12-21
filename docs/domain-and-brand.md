# Doména, značka a e-mail

> **Stav 21. 12. 2026:** hlavní doména je **topwebster.com** (Cloudflare Registrar, DNS only, Firebase Hosting). Rozbor níže je historický
> (z doby, kdy .com vycházela jako obsazená). Schránky mají být v Seznam Email Profi, transakční e-maily přes Resend na `mail.topwebster.com`.

## Doporučení: **TopWebster**
- **topwebster.cz** (primární pro CZ), **topwebster.com** (mezinárodní), volitelně **topwebster.eu** a **topwebster.sk**.
- „Best“ zná a správně vysloví většina české veřejnosti i bez angličtiny, „weby“ je běžná česká množná forma.
  Název funguje i ve slovenštině a polštině; v angličtině a němčině se čte jako „best web(s)“.
- Krátké (8 znaků), bez diakritiky a pomlček, dobře se diktuje do telefonu („best weby tečka cé zet“).
- Na českém trhu je vzor „…weby“ zavedený (např. WebyPro, PekneWeby, VizeWeby), takže zákazník hned ví, o co jde.

### Alternativy (pokud topwebster nebude volná)
| Doména | Výhoda | Nevýhoda |
|---|---|---|
| topweby.cz / .com | „top“ je stejně známé | Častěji obsazené, generické |
| bestdesign.cz / bestwebdesign.eu | Slovo „design“ zná každý | Delší, slabší SEO pro „weby“ |
| webexpres.cz / webexpress.eu | Zdůrazňuje rychlost dodání | Dvojí pravopis CZ/EN |
| designweby.cz | Spojuje dvě známá slova | Méně výrazné |

## Ověření dostupnosti (RDAP registrů, 13. 12. 2026)
| Doména | Stav |
|---|---|
| topwebs.com | obsazená (od 2003), zaparkovaná a nabízená k prodeji přes BuyDomains, expirace 14. 1. 2027 |
| topweby.cz | obsazená (od 2006, Web4U), aktivní, expirace 2032 |
| topweby.com | obsazená (od 2015), zaparkovaná na tržišti domén |
| topwebster.com | obsazená (od 2017, Namecheap), zaparkovaná |
| **topwebs.cz** | registr CZ.NIC ji nenašel → pravděpodobně volná |
| **topwebster.cz** | registr CZ.NIC ji nenašel → pravděpodobně volná |
| topwebs.eu, topwebster.eu | neověřeno (EURid nemá veřejné RDAP); ověřit na whois.eurid.eu |
| maxweby.cz, upweby.cz | registr CZ.NIC je nenašel → pravděpodobně volné |
| superweby.cz, okweby.cz, smartweby.cz, webexpres.cz | obsazené |
| superwebs.com, okwebs.com, maxwebs.com, upwebs.com, webexpres.com, topwebsite.com | obsazené (krátká dvouslovná .com s „web“ jsou prakticky vyčerpaná) |

**Doporučení po ověření:** značka **TopWebs** s doménami **topwebs.cz + topwebs.eu** (pokud je .eu volná) jako jednotný název
pro CZ i EU. Případně TopWebster s doménami **topwebster.cz + topwebster.eu**. Volné .com pro žádnou z variant není
(topwebs.com lze zkusit odkoupit, cena bývá stovky až tisíce USD). Registrovat ihned po rozhodnutí, všechny koncovky najednou.
V repozitáři se zatím používá pracovní název TopWebster. Přejmenování udělá skript `scripts/rebrand.sh <nazev> <domena>`.

## E-mail na doméně za 0 Kč
- **Příjem:** Cloudflare Email Routing (zdarma) → přeposílání `info@`, `objednavky@`, `faktury@`, `podpora@` do tvého Gmailu.
  DNS domény převést na Cloudflare (zdarma, registrátor zůstává).
- **Odesílání z aplikace:** transakční e-maily přes poskytovatele s bezplatným tarifem (Resend / Brevo), doména ověřena SPF + DKIM.
- **Odesílání z Gmailu jako info@topwebster.com:** Gmail → „Odesílat poštu jako“ přes SMTP transakčního poskytovatele.
- **DMARC:** `v=DMARC1; p=quarantine; rua=mailto:dmarc@topwebster.com` (po 2 týdnech monitoringu `p=reject`).
- Pokud budeš chtít plnohodnotné schránky: Google Workspace nebo Zoho Mail (placené). Viz OQ.

## Adresy
| Adresa | Účel | Kdo zpracovává |
|---|---|---|
| info@topwebster.com | veřejný kontakt | sales agent (třídění), Dave (kopie) |
| objednavky@mail.topwebster.com | potvrzení nabídek, smluv | orchestrátor |
| faktury@topwebster.com | odchozí faktury, upomínky | financial agent |
| podpora@topwebster.com | podpora po spuštění | dev + QA agent |
| security@topwebster.com | hlášení zranitelností (security.txt) | security agent → SEV2 alert |
