#!/usr/bin/env bash
# Přejmenování pracovní značky po rozhodnutí OQ-04.
# Použití: scripts/rebrand.sh TopWebs topwebs.cz [topwebs.eu]
set -euo pipefail
NAME="$1"; DOMAIN="$2"; INTL="${3:-$2}"
LOWER="$(echo "$NAME" | tr '[:upper:]' '[:lower:]')"
FILES=$(git ls-files | grep -Ev '\.(png|jpg|svg|woff2?)$|package-lock\.json')
for f in $FILES; do
  sed -i \
    -e "s/topwebster\.com/${INTL}/g" \
    -e "s/topwebster\.cz/${DOMAIN}/g" \
    -e "s/TopWebster/${NAME}/g" \
    -e "s/topwebster/${LOWER}/g" "$f"
done
echo "Hotovo. Zkontroluj diff (git diff), hlavně e-mailové adresy, CSP v apps/web/firebase.json, ALLOWED_ORIGINS v .github/workflows/ci.yml a apps/web/src/site.mjs."
