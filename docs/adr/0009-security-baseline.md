# ADR 0009: Bezpečnostní základ

- **Stav:** přijato · **Datum:** 2026-12-13

## Rozhodnutí
**Web (statický):** CSP bez `unsafe-inline` pro skripty (hash/nonce), HSTS (preload po ověření), `X-Content-Type-Options: nosniff`,
`Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` minimální, `frame-ancestors 'none'`, SRI pro vše externí
(cíl: nic externího), `/.well-known/security.txt`.

**API:** TLS only; CORS jen pro `ALLOWED_ORIGINS`; validace všech vstupů (zod); parametrizované SQL; rate limiting;
podpisy webhooků ověřovány (HMAC, časové okno 5 min, idempotence); admin endpointy jen s tokenem + IP allowlist GitHub Actions;
žádné stack traces navenek; logy bez osobních údajů (e-mail hash).

**Data:** minimalizace (jen co je potřeba pro nabídku a smlouvu), retence: leady bez zakázky 90 dní, smlouvy a faktury 10 let
(zákonné), DB role s minimem práv, šifrované zálohy (age), oddělená DB od Pokerprize.

**Supply chain:** lockfile, Dependabot, `npm audit --omit=dev` v CI (High/Critical = fail), GitHub secret scanning, CodeQL.

**AI:** obsah od klientů = nedůvěryhodná data; agenti nemají přístup k produkčním tajemstvím mimo potřebné; chatbot bez
nástrojů se zápisem mimo `submit_brief`; žádné spouštění kódu z obsahu klienta.

**Účty:** 2FA na Google účtu, Neonu, GitHubu, Fakturoid, registrátoru, Cloudflare, e-mailu; tajemství jen v Google Secret Manageru, CI bez klíčů (Workload Identity); rotace 1× ročně.

## Důsledky
Security agent kontroluje každý release (skill `security-hardening`) a měsíčně celý stack; nálezy = alerty dle matice závažnosti.

**Ochrana formulářů proti robotům (19. 12. 2026):** poptávka, recenze a založení chatu vyžadují řešení úlohy
proof-of-work (`apps/api/src/lib/pow.ts`, `apps/web/public/pow.js`, princip ALTCHA). Bez třetích stran a cookies, takže
bez souhlasu a bez změny CSP. Úloha je podepsaná HMAC, platí 10 min, jde použít jednou a nejde vyřešit dřív než za 2 s
(časová past). Doplňuje skryté pole (honeypot) a limity na IP. Číslo poptávky API nevrací, je jen v potvrzovacím e-mailu
(po sobě jdoucí čísla by prozradila počet poptávek). Kdyby roboti úlohy hromadně řešili, zvýšit `MAX_NUMBER`.
