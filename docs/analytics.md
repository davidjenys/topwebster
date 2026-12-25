# Měření návštěvnosti a heatmapa

- **Google Analytics 4:** návštěvnost, zdroje, události `generate_lead` (odeslaná poptávka, `method`: form/chat), `quote_click`, `chat_open`.
- **Microsoft Clarity:** mapy kliknutí a posouvání, záznamy návštěv (obdoba Hotjaru, zdarma bez limitu návštěv).

Obojí běží jen po souhlasu (`apps/web/public/consent.js`). ID nejsou tajná, vyplňují se v `apps/web/src/analytics.mjs`.
Prázdná ID = měření vypnuté: bez lišty, bez skriptů a právní texty (úseky `[[měření]]` v `docs/legal`) říkají, že neměříme.

## Zapnutí
1. GA4: účet na analytics.google.com, datový stream „Web“ pro https://topwebster.com, zkopírovat ID `G-…`.
   Uchovávání dat nechat na 2 měsících (tak to uvádíme v GDPR), signály Google nezapínat. `generate_lead` označit jako klíčovou událost.
2. Clarity: projekt na clarity.microsoft.com, zkopírovat ID projektu. Maskování nechat na „Balanced“ nebo „Strict“.
3. ID zapsat do `analytics.mjs` a nasadit. Po nasazení ověřit přehled v reálném čase a v konzoli prohlížeče, že CSP nic neblokuje.

Měří se jen návštěvníci, kteří souhlasili, čísla proto budou nižší než skutečnost.
