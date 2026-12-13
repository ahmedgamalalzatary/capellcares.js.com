#!/bin/sh
# Warm the storefront page cache after a deploy: visit every sitemap page once, 4 at a time, through
# the public site, so nginx and the storefront both hold a copy before customers arrive. A new
# storefront container starts with an empty page cache; under load its first visitors waited
# seconds (2026-12-13 load test v4).
# usage: sh deploy/warm-cache.sh [BASE_URL]   (default https://capellacares.com)
# Exits non-zero if any page answers with an error (anything but 2xx or 3xx), so it doubles as a smoke test.
BASE=${1:-https://capellacares.com}
URLS=$(curl -fsS "$BASE/sitemap.xml" | grep -o '<loc>[^<]*</loc>' | sed -e 's#<loc>##' -e 's#</loc>##')
[ -z "$URLS" ] && { echo "warm-cache: could not read $BASE/sitemap.xml"; exit 1; }
START=$(date +%s)
RESULTS=$(echo "$URLS" | xargs -P 4 -n 1 curl -s -o /dev/null -m 30 -w "%{http_code} %{url_effective}\n")
TOTAL=$(echo "$RESULTS" | wc -l | tr -d ' ')
BAD=$(echo "$RESULTS" | grep -v '^[23][0-9][0-9] ')
echo "warm-cache: $TOTAL pages in $(( $(date +%s) - START ))s"
if [ -n "$BAD" ]; then
  echo "warm-cache: pages answering with an error:"
  echo "$BAD"
  exit 1
fi
