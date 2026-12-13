#!/usr/bin/env bash
# Undo the last deploy of one or more services: switch each back to the image it ran before (no rebuild,
# about 10 seconds per service plus the health wait). Running it again switches forward again.
#
#   bash deploy/rollback.sh storefront          one service
#   bash deploy/rollback.sh api erp             any combination
#   bash deploy/rollback.sh all                 api + storefront + erp
#   bash deploy/rollback.sh storefront --no-warm   skip the cache warm-up
#
# deploy.sh keeps each running image as <image>:previous before it starts the new one. Only the code goes
# back: the database stays as it is (migrations that ran stay), and the server checkout stays on the newer
# commit, so the next deploy.sh builds that commit again: revert or fix it on main first.
# See which commits are live and which are kept for rollback with: bash deploy/status.sh
set -euo pipefail
. "$(dirname "$0")/lib.sh"

SERVICES=""; WARM=1
for arg in "$@"; do
  case $arg in
    all) SERVICES="api storefront erp" ;;
    api|storefront|erp) SERVICES="$SERVICES $arg" ;;
    --no-warm) WARM=0 ;;
    -h|--help) sed -n '2,13p' "$0"; exit 0 ;;
    *) die "unknown argument: $arg (try --help)" ;;
  esac
done
[ -n "$SERVICES" ] || die "name the services to roll back: api, storefront, erp or all (try --help)"
SERVICES=$(echo "$SERVICES" | xargs -n1 | sort -u | xargs)
echo "rollback: $SERVICES"

remote "SERVICES='$SERVICES' DIR='$DEPLOY_DIR' bash -s" <<'EOF'
set -euo pipefail
exec 9>/root/capellastore-deploy.lock
flock -n 9 || { echo "a deploy or rollback is running"; exit 1; }
cd "$DIR"
R=/root/capellastore-releases
# Compared by platform manifest digest, tagged by name (see deploy.sh: containerd image store).
P=$(docker version -f '{{.Server.Os}}/{{.Server.Arch}}')
mf() { docker image inspect --platform "$P" -f '{{.Descriptor.Digest}}' "$1" 2>/dev/null; }
cmf() { docker container inspect -f '{{.ImageManifestDescriptor.Digest}}' "$1" 2>/dev/null; }

# Check every service before changing any.
for s in $SERVICES; do
  n=capella-$s
  repo=$(docker inspect -f '{{.Config.Image}}' "$n" 2>/dev/null) || { echo "$n is not there"; exit 1; }
  repo=${repo%:latest}
  [ -n "$(mf "$repo:previous")" ] || { echo "$s: no previous image kept (no changed deploy since rollback support was added)"; exit 1; }
  [ "$(cmf "$n")" = "$(mf "$repo:latest")" ] || { echo "$s: the running image is not $repo:latest (a deploy failed half-way?); fix by hand"; exit 1; }
  [ "$(mf "$repo:previous")" != "$(mf "$repo:latest")" ] || { echo "$s: previous and running images are the same"; exit 1; }
done

# Swap: previous becomes latest, the running image becomes previous (so a second rollback goes forward).
for s in $SERVICES; do
  n=capella-$s
  repo=$(docker inspect -f '{{.Config.Image}}' "$n"); repo=${repo%:latest}
  docker tag "$repo:latest" "$repo:swap"
  docker tag "$repo:previous" "$repo:latest"
  docker tag "$repo:swap" "$repo:previous"
  docker rmi "$repo:swap" >/dev/null
  docker rm -fv "$n-previous" >/dev/null 2>&1 || true
  docker create --network none --name "$n-previous" "$repo:previous" >/dev/null
  cur=$(cat "$R/$s.current" 2>/dev/null || echo unknown); old=$(cat "$R/$s.previous" 2>/dev/null || echo unknown)
  echo "$old" > "$R/$s.current"; echo "$cur" > "$R/$s.previous"
  echo "$s: $cur  ->  $old"
done

# --no-deps: never re-run migrations or restart the API for a front-end rollback.
docker compose --env-file .env.production up --detach --no-deps --no-build $SERVICES

for s in $SERVICES; do
  n=capella-$s; i=0
  until [ "$(docker inspect -f '{{.State.Health.Status}}' "$n" 2>/dev/null)" = healthy ]; do
    i=$((i + 1)); [ $i -gt 90 ] && { echo "$n is not healthy after 3 minutes"; docker logs --tail 40 "$n"; exit 1; }
    sleep 2
  done
  echo "$n healthy"
done
EOF

fail=0
for u in "$API_URL/health" "$STOREFRONT_URL/ar/shop" "$ERP_URL/api/health"; do
  code=$(curl -s -o /dev/null -m 20 -w '%{http_code}' "$u")
  echo "$code $u"; [ "$code" = 200 ] || fail=1
done
[ $fail = 0 ] || die "a public check failed (see above)"

case " $SERVICES " in
  *" storefront "*) [ $WARM = 1 ] && { bash "$ROOT/deploy/warm-cache.sh" "$STOREFRONT_URL" || die "cache warm-up found failing pages"; } ;;
esac
case " $SERVICES " in
  *" api "*) echo "note: the database was not rolled back; the older API runs on the current schema" ;;
esac
echo "rollback: done"
