# Matice závažnosti a reakce

| SEV | Definice | Příklady | Kanál | Reakce | Kdo rozhoduje |
|---|---|---|---|---|---|
| **SEV1** | Klienti nemohou objednat/platit, nebo bezpečnostní incident / únik dat | web nebo API nedostupné > 5 min, kompromitovaný klíč, únik osobních údajů, web klienta nefunkční po našem nasazení | push (ntfy) + e-mail, okamžitě | agent udělá bezpečné kroky (rollback, revokace klíče, maintenance mode), Dave rozhodne o dalším | Dave (G5) |
| **SEV2** | Funkce degradovaná, peníze nebo termín v ohrožení | chyby Fakturoid/mail API po 3 pokusech, chatbot error rate > 10 %, strop Claude vyčerpán, SLA porušeno u spuštění, High CVE | push + e-mail do 15 min | agent navrhne a připraví opravu (PR), aplikuje, pokud je vratná | agent, Dave informován |
| **SEV3** | Menší problém, bez okamžitého dopadu | 2× QA FAIL, Claude náklady 80 %, pomalé DB dotazy, klient nereaguje > SLA | denní report | agent řeší v běžném běhu | agent |
| **SEV4** | Informace, zlepšení | doporučení SEO, aktualizace závislostí, nápad na optimalizaci | týdenní report | backlog | PO agent |

## Formát alertu
```
[SEV2] Fakturoid API: zálohová faktura TW-2027-0007 se nevystavila
Dopad: klient čeká na fakturu, start projektu se posouvá (termín v riziku za 2 dny)
Příčina (pravděpodobná): vypršel OAuth token / změna API (HTTP 401 ve 3 pokusech)
Navržené řešení: 1) obnovit FAKTUROID_CLIENT_SECRET v secretu topwebster-app-env 2) spustit /admin/orders/TW-2027-0007/invoice znovu
Už uděláno: 3 pokusy s backoffem, zakázka označena „čeká na fakturu“, klient informován o drobném zpoždění
Čeká se na: nic, pokud do 2 h neopravím sám, eskaluji na SEV1
[Otevřít detail] [Potvrdit] [Ztišit 24 h]
```

## Eskalace a deduplikace
Stejný klíč alertu max. 1× za 30 min. SEV2 bez vyřešení 2 h → SEV1, pokud trvá dopad na klienty. Vyřešení = zpráva „resolved“ + zápis do `docs/operations/incidents/`.
