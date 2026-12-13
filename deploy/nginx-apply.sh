#!/usr/bin/env bash
# Install the store's nginx files from deploy/nginx/ on the server, check them with nginx -t, then reload.
# If the check fails, the previous files are put back and nginx is not reloaded.
#   bash deploy/nginx-apply.sh
# It only replaces these files (they are included by the store's site file, which this script does not edit):
#   /etc/nginx/conf.d/capellastore-storefront-cache.conf  <- capellastore-storefront-cache-http.conf
#   /etc/nginx/snippets/capellastore-storefront-cache.conf
#   /etc/nginx/snippets/capellastore-api-gzip.conf
set -euo pipefail
. "$(dirname "$0")/lib.sh"
N="$ROOT/deploy/nginx"
STAGE=/root/nginx-stage-$(date +%Y%m%d%H%M%S)
remote "mkdir -p $STAGE"
scp -q -i "$DEPLOY_KEY" -o IdentitiesOnly=yes "$N/capellastore-storefront-cache-http.conf" "$N/capellastore-storefront-cache.conf" "$N/capellastore-api-gzip.conf" "$DEPLOY_HOST:$STAGE/"
remote "STAGE=$STAGE bash -s" <<'EOF'
set -euo pipefail
mkdir -p /var/cache/nginx/capella-storefront && chown www-data:www-data /var/cache/nginx/capella-storefront
mkdir -p $STAGE/previous
cp -a /etc/nginx/conf.d/capellastore-storefront-cache.conf $STAGE/previous/conf.d-capellastore-storefront-cache.conf 2>/dev/null || true
cp -a /etc/nginx/snippets/capellastore-storefront-cache.conf /etc/nginx/snippets/capellastore-api-gzip.conf $STAGE/previous/ 2>/dev/null || true
install -m 644 $STAGE/capellastore-storefront-cache-http.conf /etc/nginx/conf.d/capellastore-storefront-cache.conf
install -m 644 $STAGE/capellastore-storefront-cache.conf $STAGE/capellastore-api-gzip.conf /etc/nginx/snippets/
if nginx -t 2>&1; then
  systemctl reload nginx && echo "nginx reloaded"
  rm -rf $STAGE
else
  echo "nginx -t failed: putting the previous files back, nginx NOT reloaded"
  [ -f $STAGE/previous/conf.d-capellastore-storefront-cache.conf ] && cp -a $STAGE/previous/conf.d-capellastore-storefront-cache.conf /etc/nginx/conf.d/capellastore-storefront-cache.conf
  for f in capellastore-storefront-cache.conf capellastore-api-gzip.conf; do
    [ -f $STAGE/previous/$f ] && cp -a $STAGE/previous/$f /etc/nginx/snippets/ || true
  done
  nginx -t && echo "previous files restored"
  exit 1
fi
EOF
