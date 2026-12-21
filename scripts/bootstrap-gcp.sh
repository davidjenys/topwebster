#!/usr/bin/env bash
# Jednorázové (a opakovatelné) nastavení Google Cloud pro TopWebster. Spouští Claude nebo Dave s gcloud přihlášeným jako vlastník.
#   scripts/bootstrap-gcp.sh <PROJECT_ID>
# Vytvoří: API, Artifact Registry (s úklidem starých image), 3 servisní účty s minimálními právy, přihlášení GitHub Actions
# bez klíčů (Workload Identity, jen repo davidjenys/topwebster a větev main), 3 secrets, Firebase Hosting, rozpočet s upozorněním.
# Tajné hodnoty: DATABASE_URL a MIGRATE_DATABASE_URL se čtou z prostředí (nebo ze souboru $SECRETS_IN), nikdy se nevypisují.
set -euo pipefail
PROJECT="${1:?Použití: bootstrap-gcp.sh <PROJECT_ID>}"
REGION="${GCP_REGION:-europe-west1}"
REPO="${GITHUB_REPO:-davidjenys/topwebster}"
BUDGET="${BUDGET_AMOUNT:-}"   # prázdné = 1 € v měně platebního účtu (CZK → 25)
[ -n "${SECRETS_IN:-}" ] && set -a && . "$SECRETS_IN" && set +a
g() { gcloud --project "$PROJECT" --quiet "$@"; }
say() { echo "▸ $*"; }

PN="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
say "projekt $PROJECT ($PN), region $REGION"

say "zapínám API"
g services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com iam.googleapis.com \
  iamcredentials.googleapis.com sts.googleapis.com cloudresourcemanager.googleapis.com firebase.googleapis.com \
  firebasehosting.googleapis.com billingbudgets.googleapis.com serviceusage.googleapis.com cloudbilling.googleapis.com

say "Artifact Registry (drží jen 3 poslední image, vejde se do 0,5 GB zdarma)"
g artifacts repositories describe topwebster --location "$REGION" >/dev/null 2>&1 || \
  g artifacts repositories create topwebster --location "$REGION" --repository-format docker --description "TopWebster API"
cat > /tmp/ar-cleanup.json <<'JSON'
[{"name":"keep-3","action":{"type":"Keep"},"mostRecentVersions":{"keepCount":3}},
 {"name":"delete-old","action":{"type":"Delete"},"condition":{"tagState":"any","olderThan":"86400s"}}]
JSON
g artifacts repositories set-cleanup-policies topwebster --location "$REGION" --policy /tmp/ar-cleanup.json --no-dry-run >/dev/null

say "servisní účty"
for sa in topwebster-run:"TopWebster API (běh)" topwebster-deploy:"TopWebster nasazení z GitHubu" topwebster-agents:"TopWebster agenti v GitHub Actions"; do
  id="${sa%%:*}"; name="${sa#*:}"
  g iam service-accounts describe "$id@$PROJECT.iam.gserviceaccount.com" >/dev/null 2>&1 || \
    g iam service-accounts create "$id" --display-name "$name"
done
RUN_SA="topwebster-run@$PROJECT.iam.gserviceaccount.com"
DEPLOY_SA="topwebster-deploy@$PROJECT.iam.gserviceaccount.com"
AGENTS_SA="topwebster-agents@$PROJECT.iam.gserviceaccount.com"

say "secrets (vytvoří se jen chybějící, existující se nepřepisují)"
rand() { openssl rand -hex 32; }
mk_secret() { # název, obsah ze stdin
  if g secrets describe "$1" >/dev/null 2>&1; then echo "  $1 existuje"; cat >/dev/null; else
    g secrets create "$1" --replication-policy automatic --data-file=- >/dev/null; echo "  $1 vytvořen"; fi
}
if ! g secrets describe topwebster-app-env >/dev/null 2>&1; then
  : "${DATABASE_URL:?DATABASE_URL chybí (role bestweby_app)}"
  ADMIN_TOKEN_NEW="$(rand)"
  printf 'DATABASE_URL=%s\nSIGNING_SECRET=%s\nADMIN_TOKEN=%s\nWEBHOOK_SECRET_FAKTUROID=%s\n' \
    "$DATABASE_URL" "$(rand)" "$ADMIN_TOKEN_NEW" "$(rand)" | mk_secret topwebster-app-env
  printf 'ADMIN_TOKEN=%s\n' "$ADMIN_TOKEN_NEW" | mk_secret topwebster-agents-env
else
  echo "  topwebster-app-env existuje"
fi
# Klíč Anthropic zvlášť, ať ho majitel vloží jedním krokem (nová verze secretu). Do té doby zástupná hodnota:
# API ani agenti ji za klíč nepovažují (chybí prefix sk-ant-) a průvodce v chatu běží bez AI.
printf 'NOT_SET' | mk_secret topwebster-anthropic-key
if ! g secrets describe topwebster-migrate-url >/dev/null 2>&1; then
  : "${MIGRATE_DATABASE_URL:?MIGRATE_DATABASE_URL chybí (role vlastníka)}"
  printf '%s' "$MIGRATE_DATABASE_URL" | mk_secret topwebster-migrate-url
fi

say "oprávnění (každý účet vidí jen svůj secret)"
g secrets add-iam-policy-binding topwebster-app-env --member "serviceAccount:$RUN_SA" --role roles/secretmanager.secretAccessor >/dev/null
g secrets add-iam-policy-binding topwebster-migrate-url --member "serviceAccount:$DEPLOY_SA" --role roles/secretmanager.secretAccessor >/dev/null
g secrets add-iam-policy-binding topwebster-agents-env --member "serviceAccount:$AGENTS_SA" --role roles/secretmanager.secretAccessor >/dev/null
for sa in "$RUN_SA" "$AGENTS_SA"; do
  g secrets add-iam-policy-binding topwebster-anthropic-key --member "serviceAccount:$sa" --role roles/secretmanager.secretAccessor >/dev/null
done
for role in roles/run.admin roles/firebasehosting.admin; do
  g projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$DEPLOY_SA" --role "$role" --condition=None >/dev/null
done
g artifacts repositories add-iam-policy-binding topwebster --location "$REGION" --member "serviceAccount:$DEPLOY_SA" --role roles/artifactregistry.writer >/dev/null
g iam service-accounts add-iam-policy-binding "$RUN_SA" --member "serviceAccount:$DEPLOY_SA" --role roles/iam.serviceAccountUser >/dev/null
# Agenti (provozní report): jen čtení logů a stavu služeb.
for role in roles/logging.viewer roles/run.viewer; do
  g projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$AGENTS_SA" --role "$role" --condition=None >/dev/null
done

say "Workload Identity pro GitHub Actions (jen $REPO, větev main)"
g iam workload-identity-pools describe github --location global >/dev/null 2>&1 || \
  g iam workload-identity-pools create github --location global --display-name "GitHub Actions"
g iam workload-identity-pools providers describe github --location global --workload-identity-pool github >/dev/null 2>&1 || \
  g iam workload-identity-pools providers create-oidc github --location global --workload-identity-pool github \
    --display-name "GitHub $REPO" --issuer-uri "https://token.actions.githubusercontent.com" \
    --attribute-mapping "google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition "assertion.repository=='$REPO' && assertion.ref=='refs/heads/main'"
POOL="projects/$PN/locations/global/workloadIdentityPools/github"
for sa in "$DEPLOY_SA" "$AGENTS_SA"; do
  g iam service-accounts add-iam-policy-binding "$sa" --role roles/iam.workloadIdentityUser \
    --member "principalSet://iam.googleapis.com/$POOL/attribute.repository/$REPO" >/dev/null
done

say "Firebase Hosting"
TOKEN="$(gcloud auth print-access-token)"
api() { curl -fsS -H "Authorization: Bearer $TOKEN" -H "X-Goog-User-Project: $PROJECT" -H "Content-Type: application/json" "$@"; }
if ! api "https://firebase.googleapis.com/v1beta1/projects/$PROJECT" >/dev/null 2>&1; then
  api -X POST "https://firebase.googleapis.com/v1beta1/projects/$PROJECT:addFirebase" -d '{}' >/dev/null || {
    echo "  ! Firebase nejde přidat přes API (nejspíš nepřijaté podmínky Firebase). Otevři jednou console.firebase.google.com,"
    echo "    vyber projekt $PROJECT a pak skript spusť znovu."; exit 2; }
  sleep 20
fi
api "https://firebasehosting.googleapis.com/v1beta1/projects/$PROJECT/sites/$PROJECT" >/dev/null 2>&1 || \
  api -X POST "https://firebasehosting.googleapis.com/v1beta1/projects/$PROJECT/sites?siteId=$PROJECT" -d '{}' >/dev/null || \
  echo "  ! výchozí web Firebase Hosting se nepodařilo vytvořit (zkontrolovat v konzoli Firebase → Hosting)"

say "rozpočet s upozorněním e-mailem"
BA="$(gcloud billing projects describe "$PROJECT" --format='value(billingAccountName)' | sed 's#billingAccounts/##')"
if [ -n "$BA" ]; then
  if ! gcloud billing budgets list --billing-account "$BA" --format='value(displayName)' 2>/dev/null | grep -qx "TopWebster"; then
    CUR="$(gcloud billing accounts describe "$BA" --format='value(currencyCode)')"
    [ -z "$BUDGET" ] && { [ "$CUR" = CZK ] && BUDGET=25 || BUDGET=1; }
    gcloud billing budgets create --billing-account "$BA" --display-name "TopWebster" --budget-amount "${BUDGET}${CUR}" \
      --filter-projects "projects/$PROJECT" --threshold-rule percent=0.01 --threshold-rule percent=0.5 --threshold-rule percent=1.0 >/dev/null
    echo "  rozpočet ${BUDGET} ${CUR}/měsíc, upozornění při první útratě, 50 % a 100 %"
  fi
else
  echo "  ! projekt nemá platební účet: Cloud Run ho vyžaduje (platí se jen nad bezplatný limit)"
fi

API_URL="https://topwebster-api-$PN.$REGION.run.app"
WEB_URL="https://$PROJECT.web.app"
cat > deploy/gcp.env <<ENV
# Nejsou tajné: jen identifikátory projektu. Vyplnil scripts/bootstrap-gcp.sh, tajné hodnoty jsou v Secret Manageru.
GCP_PROJECT=$PROJECT
GCP_PROJECT_NUMBER=$PN
GCP_REGION=$REGION
GCP_WIF_PROVIDER=$POOL/providers/github
GCP_DEPLOY_SA=$DEPLOY_SA
GCP_RUNTIME_SA=$RUN_SA
GCP_AGENTS_SA=$AGENTS_SA
API_URL=$API_URL
WEB_URL=$WEB_URL
ENV
say "hotovo → deploy/gcp.env (API $API_URL, web $WEB_URL)"
