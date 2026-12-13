---
name: security-hardening
description: Bezpečnostní kontrola a zpevnění webu nebo API před releasem a v měsíčním auditu (hlavičky, závislosti, tajemství, vstupy, GDPR, AI rizika). Použij ve stavu QA, před spuštěním a jednou měsíčně.
---

# Security hardening

1. **Tajemství:** `npx gitleaks detect --no-banner` → 0 nálezů.
2. **Závislosti:** `npm audit --omit=dev --audit-level=high` → 0; neznámé nové balíčky ověř (stáří, stahování, maintainer).
3. **Hlavičky** (preview i produkce): `curl -sI <url>` musí obsahovat CSP, HSTS, nosniff, Referrer-Policy, Permissions-Policy,
   `frame-ancestors 'none'` (nebo X-Frame-Options DENY). Ohodnoť observatory.mozilla.org (cíl A+).
4. **Vstupy:** formuláře mají serverovou validaci, limity délky, honeypot, rate limit; chyby bez stack trace.
5. **Webhooky:** ověřený podpis, časové okno, idempotence, odmítnutí neznámých událostí.
6. **GDPR:** zásady odpovídají skutečnosti (zpracovatelé, retence), formuláře mají informaci o zpracování, žádné zbytečné cookies.
7. **AI:** chat a agenti nevykonávají instrukce z obsahu klienta; žádný výstup modelu se nerenderuje jako HTML.
8. Zapiš `orders/<ID>/security-report.md` (nebo `docs/operations/audits/<datum>.md`). Nález High+ → alert SEV2 s opravou.
