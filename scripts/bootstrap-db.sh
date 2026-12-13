#!/usr/bin/env bash
# Jednorázové založení databáze `bestweby` v existující instanci pokerprize-staging-db (ADR 0002, 0 $ navíc).
# Spusť v Render Shellu služby pokerprize-staging (má interní přístup k DB a proměnnou DATABASE_URL):
#   bash <(curl -fsSL https://raw.githubusercontent.com/...)  NEBO zkopíruj obsah skriptu do Shellu.
# Skript: vytvoří roli a databázi s vlastním heslem, zakáže cizí přístup a vypíše DATABASE_URL pro bestweby-api.
# Data Pokerprize se nemění; jediná úprava je, že role PUBLIC už se nemůže připojit k databázi Pokerprize.
set -euo pipefail
ADMIN_URL="${ADMIN_DATABASE_URL:-${DATABASE_URL:?Nastav DATABASE_URL (interní URL instance pokerprize-staging-db)}}"
PW="$(openssl rand -base64 36 | tr -dc 'A-Za-z0-9' | head -c 40)"
PP_DB="$(psql "$ADMIN_URL" -Atc 'select current_database()')"

psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bestweby') THEN
    CREATE ROLE bestweby LOGIN PASSWORD '$PW' NOSUPERUSER NOCREATEDB NOCREATEROLE CONNECTION LIMIT 6;
  ELSE
    ALTER ROLE bestweby PASSWORD '$PW';
  END IF;
END \$\$;
SQL
if ! psql "$ADMIN_URL" -Atc "select 1 from pg_database where datname='bestweby'" | grep -q 1; then
  # PG16: vlastníka lze nastavit jen s členstvím v roli; dočasně si ho přidělíme a hned odebereme.
  psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -q -c 'GRANT bestweby TO CURRENT_USER' -c 'CREATE DATABASE bestweby OWNER bestweby' -c 'REVOKE bestweby FROM CURRENT_USER'
fi
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -q <<SQL
REVOKE CONNECT ON DATABASE "$PP_DB" FROM PUBLIC;
GRANT CONNECT ON DATABASE "$PP_DB" TO CURRENT_USER;
SQL

HOSTPORT="$(echo "$ADMIN_URL" | sed -E 's#^postgres(ql)?://[^@]+@([^/]+)/.*#\2#')"
# Práva k databázi bestweby smí měnit jen její vlastník: provedeme jako bestweby.
psql "postgres://bestweby:${PW}@${HOSTPORT}/bestweby" -v ON_ERROR_STOP=1 -q -c 'REVOKE ALL ON DATABASE bestweby FROM PUBLIC' -c 'REVOKE ALL ON SCHEMA public FROM PUBLIC'
echo
echo "Hotovo. Do Render → bestweby-api → Environment vlož (heslo se nikde neukládá, zkopíruj ho teď):"
echo "DATABASE_URL=postgres://bestweby:${PW}@${HOSTPORT}/bestweby"
echo "Schéma vytvoří API samo při prvním startu (migrace)."
