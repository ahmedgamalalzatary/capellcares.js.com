#!/usr/bin/env bash
# Deploy the Capella store from this PC. It builds whatever is on origin/main, so push first.
#
#   bash deploy/deploy.sh                    api + storefront + erp (runs migrations)
#   bash deploy/deploy.sh storefront         one service; storefront/erp alone never restart the API
#   bash deploy/deploy.sh api erp            any combination
#   bash deploy/deploy.sh storefront --no-cache   rebuild without Docker's layer cache (recovery only)
#   bash deploy/deploy.sh storefront --no-warm    skip the cache warm-up
#
# Steps: refuse if local commits are unpushed -> one deploy at a time (server lock) -> server checkout
# must be clean -> git pull -> database backup -> build -> keep the running images for rollback -> start
# -> wait until healthy -> public checks -> warm the storefront cache -> delete the backup. On any failure
# the backup is kept and its path printed. Undo a deploy with: bash deploy/rollback.sh SERVICE...
set -euo pipefail
. "$(dirname "$0")/lib.sh"

SERVICES=""; NOCACHE=""; WARM=1
for arg in "$@"; do
  case $arg in
    all) SERVICES="api storefront erp" ;;
    api|storefront|erp) SERVICES="$SERVICES $arg" ;;
    --no-cache) NOCACHE="--no-cache" ;;
    --no-warm) WARM=0 ;;
    -h|--help) sed -n '2,13p' "$0"; exit 0 ;;
    *) die "unknown argument: $arg (try --help)" ;;
  esac
done
SERVICES=$(echo "${SERVICES:-api storefront erp}" | xargs -n1 | sort -u | xargs)

git -C "$ROOT" fetch -q origin
[ -z "$(git -C "$ROOT" rev-list origin/main..HEAD 2>/dev/null)" ] || die "you have commits that are not on origin/main: push them first"
echo "deploy: $SERVICES at $(git -C "$ROOT" log --oneline -1 origin/main)"

LOG=$(mktemp)
set +e
remote "SERVICES='$SERVICES' NOCACHE='$NOCACHE' DIR='$DEPLOY_DIR' bash -s" <<'EOF' 2>&1 | tee "$LOG"
set -euo pipefail
exec 9>/root/capellastore-deploy.lock
flock -n 9 || { echo "another deploy is running"; exit 1; }
cd "$DIR"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "the server checkout has local changes:"; git status --short; exit 1
fi
git pull -q --ff-only
echo "server at: $(git log --oneline -1)"

B=/root/db-backups/capellastore_predeploy_$(date +%Y%m%d%H%M%S).sql.gz
docker exec capella-mysql sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction --routines --triggers "$MYSQL_DATABASE" 2>/dev/null' | gzip > "$B"
gzip -dc "$B" | tail -1 | grep -q "Dump completed" || { echo "database backup failed: $B"; exit 1; }
echo "BACKUP=$B"

C="docker compose --env-file .env.production"
# Images are compared by platform manifest digest: with Docker's containerd image store a container's
# .Image is the config digest, which `docker tag` does not accept, so images are tagged by name.
P=$(docker version -f '{{.Server.Os}}/{{.Server.Arch}}')
mf() { docker image inspect --platform "$P" -f '{{.Descriptor.Digest}}' "$1" 2>/dev/null; }
cmf() { docker container inspect -f '{{.ImageManifestDescriptor.Digest}}' "$1" 2>/dev/null; }

# Before the build moves :latest, name the image each container runs <image>:pre-deploy.
for s in $SERVICES; do
  n=capella-$s; repo=$(docker inspect -f '{{.Config.Image}}' "$n" 2>/dev/null) || continue; repo=${repo%:latest}
  docker rmi "$repo:pre-deploy" >/dev/null 2>&1 || true # left over by a deploy that failed in the build
  if [ -n "$(cmf "$n")" ] && [ "$(cmf "$n")" = "$(mf "$repo:latest")" ]; then docker tag "$repo:latest" "$repo:pre-deploy"; fi
done

$C build $NOCACHE $SERVICES

# Keep the image each container ran as <image>:previous, for deploy/rollback.sh. A stopped holder
# container (capella-<service>-previous, never started) keeps the nightly image prune from deleting
# it. An unchanged image keeps the older rollback image instead.
R=/root/capellastore-releases; mkdir -p "$R"
NEW="$(git log --oneline -1)"
for s in $SERVICES; do
  n=capella-$s; repo=$(docker inspect -f '{{.Config.Image}}' "$n" 2>/dev/null) || { echo "$s: no container, nothing kept for rollback"; continue; }
  repo=${repo%:latest}
  if [ -z "$(mf "$repo:pre-deploy")" ]; then echo "$s: running image has no name, nothing kept for rollback"; continue; fi
  if [ "$(mf "$repo:pre-deploy")" = "$(mf "$repo:latest")" ]; then
    docker rmi "$repo:pre-deploy" >/dev/null; echo "$s: image unchanged, the rollback image stays as it was"; continue
  fi
  docker tag "$repo:pre-deploy" "$repo:previous"; docker rmi "$repo:pre-deploy" >/dev/null
  docker rm -fv "$n-previous" >/dev/null 2>&1 || true
  docker create --network none --name "$n-previous" "$repo:previous" >/dev/null
  if [ -f "$R/$s.current" ]; then cp "$R/$s.current" "$R/$s.previous"; else echo "unknown (deployed before rollback support)" > "$R/$s.previous"; fi
  echo "$s: kept the running image for rollback ($(cat "$R/$s.previous"))"
done

case " $SERVICES " in
  *" api "*) $C up --detach $SERVICES ;;          # runs the migrate service first
  *)         $C up --detach --no-deps $SERVICES ;; # front ends only: leave the API running
esac
for s in $SERVICES; do echo "$NEW" > "$R/$s.current"; done

for s in $SERVICES; do
  n=capella-$s; i=0
  until [ "$(docker inspect -f '{{.State.Health.Status}}' "$n" 2>/dev/null)" = healthy ]; do
    i=$((i + 1)); [ $i -gt 90 ] && { echo "$n is not healthy after 3 minutes"; docker logs --tail 40 "$n"; exit 1; }
    sleep 2
  done
  echo "$n healthy"
done
EOF
RC=${PIPESTATUS[0]}
set -e
BACKUP=$(grep -o 'BACKUP=.*' "$LOG" | head -1 | cut -d= -f2-); rm -f "$LOG"
keep() { die "$1. Database backup kept on the server: ${BACKUP:-none made}"; }
[ "$RC" = 0 ] || keep "the server step failed (see above)"

check() { code=$(curl -s -o /dev/null -m 20 -w '%{http_code}' "$1"); [ "$code" = 200 ] || keep "$1 answered $code"; echo "ok $1"; }
check "$API_URL/health"
check "$STOREFRONT_URL/ar/shop"
check "$ERP_URL/api/health"

case " $SERVICES " in
  *" storefront "*) [ $WARM = 1 ] && { bash "$ROOT/deploy/warm-cache.sh" "$STOREFRONT_URL" || keep "cache warm-up found failing pages"; } ;;
esac

[ -n "$BACKUP" ] && remote "rm -f '$BACKUP'" && echo "deleted the pre-deploy backup"
echo "deploy: done"
