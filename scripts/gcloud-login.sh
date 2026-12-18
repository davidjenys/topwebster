#!/usr/bin/env bash
# Přihlášení gcloud v cloudovém sezení bez prohlížeče, odolné vůči restartu procesu (PKCE ověřovač se drží v souboru).
#   scripts/gcloud-login.sh link        → vypíše odkaz pro Davea (otevře na mobilu, povolí, pošle kód 4/…)
#   scripts/gcloud-login.sh code <kód>  → vymění kód za přihlášení a aktivuje ho v gcloud
# Vyžaduje povolené domény accounts.google.com (jen Dave v prohlížeči) a googleapis.com (sezení).
# Klient je veřejný OAuth klient Google Cloud SDK (stejný, jaký používá `gcloud auth login`).
set -euo pipefail
STATE_DIR="${HOME}/.secrets"; STATE="$STATE_DIR/gc_pkce.json"
CLIENT_ID=32555940559.apps.googleusercontent.com
CLIENT_SECRET=ZmssLNjJy2998hD4CTg2ejr2
REDIRECT=https://sdk.cloud.google.com/authcode.html
umask 077; mkdir -p "$STATE_DIR"
case "${1:-}" in
  link)
    python3 - "$STATE" "$CLIENT_ID" "$REDIRECT" <<'PY'
import secrets, hashlib, base64, urllib.parse, json, sys
state_file, cid, redirect = sys.argv[1:4]
v = base64.urlsafe_b64encode(secrets.token_bytes(48)).rstrip(b'=').decode()
c = base64.urlsafe_b64encode(hashlib.sha256(v.encode()).digest()).rstrip(b'=').decode()
json.dump({'verifier': v}, open(state_file, 'w'))
q = {'response_type': 'code', 'client_id': cid, 'redirect_uri': redirect, 'access_type': 'offline', 'prompt': 'consent',
     'scope': 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/cloud-platform',
     'state': secrets.token_urlsafe(12), 'code_challenge': c, 'code_challenge_method': 'S256'}
print('https://accounts.google.com/o/oauth2/auth?' + urllib.parse.urlencode(q))
PY
    ;;
  code)
    CODE="${2:?chybí kód}"
    V=$(python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['verifier'])" "$STATE")
    R=$(curl -fsS https://oauth2.googleapis.com/token --data-urlencode "code=$CODE" --data-urlencode "code_verifier=$V" \
      --data-urlencode "client_id=$CLIENT_ID" --data-urlencode "client_secret=$CLIENT_SECRET" \
      --data-urlencode "redirect_uri=$REDIRECT" --data-urlencode "grant_type=authorization_code")
    RT=$(echo "$R" | python3 -c "import json,sys;print(json.load(sys.stdin)['refresh_token'])")
    AT=$(echo "$R" | python3 -c "import json,sys;print(json.load(sys.stdin)['access_token'])")
    EMAIL=$(curl -fsS -H "Authorization: Bearer $AT" https://openidconnect.googleapis.com/v1/userinfo | python3 -c "import json,sys;print(json.load(sys.stdin)['email'])")
    gcloud auth activate-refresh-token "$EMAIL" "$RT" >/dev/null 2>&1
    gcloud config set account "$EMAIL" >/dev/null 2>&1
    echo "přihlášen: $EMAIL"
    ;;
  *) echo "použití: $0 link | code <kód>"; exit 1 ;;
esac
