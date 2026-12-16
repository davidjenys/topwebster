#!/usr/bin/env bash
# Tenký klient admin API pro agenty: scripts/api.sh GET /admin/orders?needs_action=true
#                                     scripts/api.sh POST /admin/gates '{"gate":"G1",...}'
# Free API může spát (probuzení až ~60 s): GET opakuje při jakékoli chybě, zápisy jen při přechodných chybách
# (timeout, 5xx). Zápisové endpointy jsou idempotentní; u /admin/messages vždy posílej idemKey.
set -euo pipefail
METHOD="$1"; PATH_="$2"; BODY="${3:-}"
API="${TOPWEBSTER_API:?TOPWEBSTER_API není nastaveno}"
TOKEN="${TOPWEBSTER_ADMIN_TOKEN:?TOPWEBSTER_ADMIN_TOKEN není nastaveno}"
RETRY=(--retry 3 --retry-delay 20 --max-time 90)
[[ "$METHOD" == "GET" ]] && RETRY+=(--retry-all-errors)
if [[ -n "$BODY" ]]; then
  curl -fsS "${RETRY[@]}" -X "$METHOD" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" --data "$BODY" "$API$PATH_"
else
  curl -fsS "${RETRY[@]}" -X "$METHOD" -H "Authorization: Bearer $TOKEN" "$API$PATH_"
fi
