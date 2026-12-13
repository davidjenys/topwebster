#!/usr/bin/env bash
# Tenký klient admin API pro agenty: scripts/api.sh GET /admin/orders?needs_action=true
#                                     scripts/api.sh POST /admin/gates '{"gate":"G1",...}'
set -euo pipefail
METHOD="$1"; PATH_="$2"; BODY="${3:-}"
API="${BESTWEBY_API:?BESTWEBY_API není nastaveno}"
TOKEN="${BESTWEBY_ADMIN_TOKEN:?BESTWEBY_ADMIN_TOKEN není nastaveno}"
if [[ -n "$BODY" ]]; then
  curl -fsS -X "$METHOD" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" --data "$BODY" "$API$PATH_"
else
  curl -fsS -X "$METHOD" -H "Authorization: Bearer $TOKEN" "$API$PATH_"
fi
