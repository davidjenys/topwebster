---
name: client-communication
description: Psaní e-mailů a zpráv klientům v jejich jazyce podle šablon TopWebster, tedy potvrzení poptávky, nabídka, follow-up, review, předání, žádost o recenzi a upomínka. Použij vždy, když se posílá cokoli klientovi.
---

# Komunikace s klientem

Struktura každé zprávy:
1. Oslovení a jedna věta kontextu („K vaší poptávce firemního webu…“)
2. Co se stalo / co posíláme (max. 3 odrážky)
3. **Jeden další krok** s termínem a odkazem
4. Podpis „Tým TopWebster · info@topwebster.cz“ + AI patička (CLAUDE.md)

Pravidla: vykání, bez žargonu (místo „deploy“ „zveřejnění“), max. 120 slov, předmět ≤ 60 znaků s číslem zakázky `[TW-2027-0007]`.
Odeslání: `POST /admin/messages {orderId, subject, text, idemKey}` (idemKey povinně, např. `<ID>-brief-q1`, brání dvojímu odeslání při opakovaném běhu). API doplní adresu, podpis a označení AI a uloží kopii. E-mailovou adresu klienta nepotřebuješ a neznáš.

Šablony: `templates/emails/<lang>/<template>.md`. Nové šablony vznikají v češtině a překládají se skillem `i18n-translation`.
Citlivé situace (spor, reklamace, omluva za zpoždění) nepiš sám: připrav návrh a otevři G4.
