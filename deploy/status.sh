#!/usr/bin/env bash
# Production status of the Capella store: server checkout, containers, the release each service runs and
# the one deploy/rollback.sh would go back to, public health checks.
#   bash deploy/status.sh
set -euo pipefail
. "$(dirname "$0")/lib.sh"
remote "cd '$DEPLOY_DIR' && echo \"checkout: \$(git log --oneline -1)\" && docker compose --env-file .env.production ps --format '{{.Name}}  {{.Status}}' && uptime"
remote 'R=/root/capellastore-releases; for s in api storefront erp; do
  [ -f $R/$s.current ] && echo "$s live: $(cat $R/$s.current)   rollback to: $(cat $R/$s.previous 2>/dev/null || echo none)"
done; true'
for u in "$API_URL/health" "$STOREFRONT_URL/ar/shop" "$ERP_URL/api/health"; do
  echo "$(curl -s -o /dev/null -m 20 -w '%{http_code} %{time_total}s' "$u")  $u"
done
