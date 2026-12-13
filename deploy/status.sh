#!/usr/bin/env bash
# Production status of the Capella store: deployed commit, containers, public health checks.
#   bash deploy/status.sh
set -euo pipefail
. "$(dirname "$0")/lib.sh"
remote "cd '$DEPLOY_DIR' && echo \"commit: \$(git log --oneline -1)\" && docker compose --env-file .env.production ps --format '{{.Name}}  {{.Status}}' && uptime"
for u in "$API_URL/health" "$STOREFRONT_URL/ar/shop" "$ERP_URL/api/health"; do
  echo "$(curl -s -o /dev/null -m 20 -w '%{http_code} %{time_total}s' "$u")  $u"
done
