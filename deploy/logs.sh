#!/usr/bin/env bash
# Recent logs of one service on production.
#   bash deploy/logs.sh api            last 100 lines
#   bash deploy/logs.sh storefront 300 last 300 lines
# Services: api, storefront, erp, mysql, migrate, openwa.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
SERVICE=${1:?usage: bash deploy/logs.sh SERVICE [LINES]}
LINES=${2:-100}
case $SERVICE in api|storefront|erp|mysql|migrate|openwa) ;; *) die "unknown service: $SERVICE" ;; esac
remote "cd '$DEPLOY_DIR' && docker compose --env-file .env.production logs --tail $LINES $SERVICE"
