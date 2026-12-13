#!/usr/bin/env bash
# Shared by the deploy scripts: loads deploy/.env.deploy (git-ignored) and defines `remote`.
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
ENV_FILE="$ROOT/deploy/.env.deploy"
if [ ! -f "$ENV_FILE" ]; then
  echo "Missing deploy/.env.deploy. Copy deploy/deploy.env.example to deploy/.env.deploy and fill it in." >&2
  exit 1
fi
# shellcheck disable=SC1090
. "$ENV_FILE"
: "${DEPLOY_HOST:?set DEPLOY_HOST in deploy/.env.deploy}"
: "${DEPLOY_KEY:?set DEPLOY_KEY in deploy/.env.deploy}"
: "${DEPLOY_DIR:?set DEPLOY_DIR in deploy/.env.deploy}"
STOREFRONT_URL=${STOREFRONT_URL:-https://capellacares.com}
API_URL=${API_URL:-https://api.capellacares.com}
ERP_URL=${ERP_URL:-https://erp.capellacares.com}

remote() { ssh -i "$DEPLOY_KEY" -o IdentitiesOnly=yes "$DEPLOY_HOST" "$@"; }
die() { echo "deploy: $*" >&2; exit 1; }
