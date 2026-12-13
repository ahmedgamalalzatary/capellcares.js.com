# Docker Deploy Guide

This guide is ordered by the normal flow of commands: prepare env, build/start, create or update schema, seed if needed, then verify.

**For a normal production deploy, use the scripts in `deploy/`** (next section). The manual flows further down stay for a fresh database, recovery and local Docker.

## Production deploy scripts

Run from the repository root on your PC (Git Bash). They build whatever is on `origin/main`, so push first.

One-time setup: copy `deploy/deploy.env.example` to `deploy/.env.deploy` (git-ignored) and fill in the server, SSH key and folder. Never commit the real file.

| Command | What it does |
| --- | --- |
| `bash deploy/deploy.sh` | Full deploy: API + storefront + ERP. Runs migrations (the `migrate` service) first |
| `bash deploy/deploy.sh storefront` | Storefront only. Uses `--no-deps`, so the API keeps running |
| `bash deploy/deploy.sh erp` | ERP only, also `--no-deps` |
| `bash deploy/deploy.sh api` | API only (runs migrations first) |
| `bash deploy/deploy.sh api storefront` | Any combination |
| `bash deploy/deploy.sh storefront --no-cache` | Rebuild without Docker's layer cache (recovery only, see Cache Policy) |
| `bash deploy/deploy.sh storefront --no-warm` | Skip the cache warm-up |
| `bash deploy/rollback.sh storefront` | Undo the last deploy of a service (`api`, `storefront`, `erp`, any combination, or `all`): switches back to the image it ran before, no rebuild. Run again to go forward |
| `bash deploy/status.sh` | Server checkout, containers, the release each service runs and the one rollback goes back to, public health checks |
| `bash deploy/logs.sh api [LINES]` | Recent logs of one service (`api`, `storefront`, `erp`, `mysql`, `migrate`, `openwa`) |
| `bash deploy/warm-cache.sh` | Visit every sitemap page once (about 70 s); also a smoke test |
| `bash deploy/nginx-apply.sh` | Install `deploy/nginx/*.conf` on the server, `nginx -t`, reload; restores the previous files if the check fails |

What `deploy.sh` does, in order:
1. Refuses if you have commits that are not on `origin/main`.
2. Takes a server lock, so only one deploy runs at a time.
3. Refuses if the server checkout has local changes.
4. `git pull --ff-only`.
5. Database backup to `/root/db-backups/capellastore_predeploy_<time>.sql.gz`, checked for "Dump completed".
6. `docker compose build` for the chosen services, then keeps the image each container is running as `<image>:previous` for rollback (skipped when the new image is identical, so the older rollback image stays).
7. `docker compose up --detach`. Storefront/ERP-only deploys use `--no-deps`: without it, Compose re-runs the `migrate` service the storefront depends on through the API, which recreates the API and drops it for a few seconds.
8. Waits up to 3 minutes for each container to report healthy.
9. Checks the public API health, storefront and ERP health URLs.
10. When the storefront was deployed, warms its page cache (`warm-cache.sh`): a new storefront container starts with an empty page cache, and under load its first visitors waited seconds for each page (load test, 2026-12-13).
11. Deletes the backup. On any failure the backup is kept and its path printed.

### Rollback

`bash deploy/rollback.sh SERVICE...` switches each service back to the image it ran before the last deploy that changed it (about 10 seconds plus the health wait, no rebuild), then runs the public checks and, for the storefront, the cache warm-up. Running it again switches forward.

- Each saved image is `<image>:previous`, held by a stopped container `capella-<service>-previous` (created, never started: no memory or CPU). Without it the server's nightly `docker image prune -af --filter until=24h` would delete the image after a day. That cron is shared with other projects, so leave it as it is.
- Only the code goes back. The database stays as it is (migrations that ran stay), so an API rollback relies on migrations being additive.
- The server checkout stays on the newer commit, so the next `deploy.sh` builds it again: revert or fix it on `main` first.
- `bash deploy/status.sh` shows, per service, the live commit and the one rollback goes back to (kept in `/root/capellastore-releases/`).
- The first deploy of a service after this was added saves its first rollback image. Until then `rollback.sh` says there is none.

### Storefront nginx cache

nginx keeps storefront pages for 20 seconds and `/_next/image` results for a day (per URL and image format), and never stores pages the storefront marks `no-store` or `private` (search, payment result) or responses that set a cookie. The storefront itself refreshes cached pages every 60 seconds, and ERP edits refresh it at once through `/api/revalidate`, so an edit shows on the site within 20 seconds. The response header `X-Cache` shows `HIT`, `MISS`, `STALE`, `UPDATING` or `BYPASS`. Files: `deploy/nginx/`; install with `bash deploy/nginx-apply.sh`.

## Environment Files

- `.env`: local non-Docker development.
- `.env.docker`: local Docker Compose on your PC.
- `.env.production`: production Docker Compose on the VPS.

Production uses:

```bash
docker compose --env-file .env.production ...
```

On the production VPS, the repository is at `~/capellastore`. Its
`.env.production` pins `COMPOSE_PROJECT_NAME=capellcaresjscom` so Compose keeps
using the existing MySQL and API uploads volumes after the directory rename.
Keep that setting when updating the production environment file.

Local Docker uses:

```cmd
docker compose --env-file .env.docker ...
```

## Container resources and lifecycle

Compose sets runtime memory limits directly in `docker-compose.yml`:

| Service | Recorded peak | Limit |
| --- | --- | --- |
| MySQL | 466 MiB | 768 MiB |
| API | 414 MiB | 768 MiB |
| Storefront | 1,122 MiB (15-min soak, 2026-12-13) | 1536 MiB |
| ERP | 79 MiB | 384 MiB |
| Migrations | Not measured | 768 MiB (provisional) |

No new environment settings are required. Recheck peaks after
representative traffic and on the next migration run; peaks reset on container
restart. These limits apply to running containers, not Docker image builds.

Logging inherits the production Docker daemon settings verified on the VPS:
`json-file`, `max-size=10m`, `max-file=3`. Compose intentionally does not override
them. Other hosts must configure equivalent rotation. Daemon defaults apply when
containers are created; existing containers keep their creation-time settings.
To verify the effective settings for a container:

```bash
docker inspect --format '{{json .HostConfig.LogConfig}}' capella-api
```

The API's `/health` runs a database query and returns 503 if it fails. Storefront
and ERP expose uncached `/api/health` endpoints that check their own HTTP servers;
API/database readiness is checked separately by the API probe. A container marked
unhealthy is not automatically restarted by `restart: unless-stopped`.

Application containers and migrations use Docker's init process. API, storefront
and ERP receive a 30-second stop grace period. On SIGTERM/SIGINT, the API stops
accepting requests, stops scheduling worker sweeps, drains active requests and
worker work, then closes MySQL. It exits with failure if shutdown exceeds 25 seconds.
The frontends use Next.js's built-in signal handlers.

The API runtime's external `mysql2` dependency and its transitive dependencies are
installed with `npm ci` from `docker/api-runtime/package-lock.json`. Its manifest
pins the same `mysql2` version currently used by the workspace lockfile. When
updating `mysql2`, update this runtime manifest and lockfile together. Rebuilds
install locked versions rather than resolving dependencies with `npm install`.

## Paymob (API container only)

The API container receives the `PAYMOB_*` values from the Compose env file. Store real keys only in the VPS `.env.production` (or the local untracked `.env.docker`), never in Git or `NEXT_PUBLIC_*` variables. The storefront and ERP containers do not receive these secrets.

```env
PAYMOB_MODE=test
PAYMOB_SECRET_KEY=your-test-secret-key
PAYMOB_PUBLIC_KEY=your-test-public-key
PAYMOB_API_KEY=your-test-api-key
PAYMOB_HMAC_SECRET=your-test-hmac-secret
PAYMOB_CARD_INTEGRATION_ID=5885253
PAYMOB_CARD_INTEGRATION_CONFIRMED=true
PAYMOB_WALLET_INTEGRATION_ID=5915379
PAYMOB_WALLET_INTEGRATION_CONFIRMED=true
PAYMOB_NOTIFICATION_URL=https://api.capellacares.com/api/v1/payments/paymob/webhook
PAYMOB_REDIRECTION_URL=https://capellacares.com/checkout/payment-result
```

Paymob confirmed card integration `5885253` for card/3DS and wallet integration `5915379` for Egyptian mobile wallets. Test and live credentials/IDs must never be mixed. `PAYMOB_REDIRECTION_URL` is a locale-neutral base URL; the API adds the opaque checkout reference to each intention, then the storefront redirects to the shopper's saved language. Every Intention request includes the processed callback URL, and the same URL must also be configured on both integrations in the Paymob dashboard.

After deploying the confirmed test configuration, verify `/api/v1/payments/paymob/methods` reports `{ "available": true, "methods": ["card", "wallet"] }`. Complete the remaining sandbox and release checks in `docs/paymob-integration-status.md` before enabling live payments.

## Bosta shipping

Compose injects the server-only `BOSTA_*` settings into the API, including the separate sending, synchronization, cancellation and edit gates. All gates default to false. Keep account evidence and credentials in the chosen untracked environment file; the storefront and ERP receive none of them.

Before enabling shipping, follow [the shipping release guide](bosta-shipping-release.md) for merchant verification, migrations 0050–0058, the exact webhook header, the redacted configuration check, workers and disable/recovery. The API bundle includes `dist/scripts/check-shipping.mjs`, which can validate the injected configuration without starting workers or calling the provider/database.

## Required Auth Env

Production and Docker auth require server-only ERP admin bootstrap values:

```env
ADMIN_NAME=Capella Admin
ADMIN_EMAIL=your-admin-email
ADMIN_PASSWORD=your-strong-admin-password
```

`ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` are the source of truth for the
single admin account. The API reconciles the admin row to these values **at
startup** (`ensureBootstrapAdmin`), not during login. Changing them takes effect
on the next API restart/redeploy, not on the next login.

### Fail-closed secrets and CORS (production)

When `NODE_ENV=production`, the API refuses to boot if any of these is missing —
there is no public dev-default fallback:

```env
JWT_ACCESS_SECRET=your-long-random-access-secret
STOREFRONT_REVALIDATE_SECRET=your-long-random-revalidate-secret
# Comma-separated allowlist of browser origins permitted to send credentialed
# requests. No arbitrary-origin reflection in production.
CORS_ALLOWED_ORIGINS=https://erp.example.com,https://shop.example.com
```

Outside production these fall back to dev defaults / `localhost:3000,localhost:3001`.

Remove old ERP dev fallback variables from production and Docker env files:

```env
ALLOW_DEV_ADMIN_FALLBACK
DEV_ADMIN_EMAIL
DEV_ADMIN_PASSWORD
NEXT_PUBLIC_DEV_ADMIN_EMAIL
NEXT_PUBLIC_DEV_ADMIN_PASSWORD
```

## Production Fresh DB Flow

Use this only when the VPS database has no valuable data. `down -v` deletes the MySQL volume.

> `docker compose up -d` now includes a one-shot `migrate` service. It waits for
> MySQL, runs `db:migrate`, exits successfully, and only then allows the API to
> start. An exited `migrate` container is the expected healthy state.

Start on the VPS:

```bash
cd ~/capellastore
git pull
```

Verify repo state before touching Docker:

```bash
git status --short
git log -1 --oneline
docker compose --env-file .env.production config >/tmp/capella-compose.yml
```

Build and start from a clean database:

```bash
docker compose --env-file .env.production pull mysql
docker compose --env-file .env.production down -v
docker compose --env-file .env.production build
docker compose --env-file .env.production up -d
```

Verify containers are created and healthy enough to run commands:

```bash
docker compose --env-file .env.production ps
docker compose --env-file .env.production logs migrate --tail 80
docker compose --env-file .env.production logs api --tail 80
```

Verify auth tables exist:

```bash
docker compose --env-file .env.production exec mysql sh -lc 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -e "SHOW TABLES LIKE '\''admin_users'\''; SHOW TABLES LIKE '\''auth_sessions'\'';"'
```

Optional seed data:

```bash
docker compose --env-file .env.production run --rm --no-deps migrate pnpm db:seed
```

Verify seed data if you ran seed:

```bash
docker compose --env-file .env.production exec mysql sh -lc 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -e "SHOW TABLES LIKE '\''categories'\''; SELECT COUNT(*) AS categories FROM categories;"'
```

Verify public services:

```bash
docker compose --env-file .env.production ps
curl https://api.capellacares.com/health
curl -I https://capellacares.com
curl -I https://erp.capellacares.com
```

## Production Existing DB Flow

Use this once production may contain valuable data. Do not use `down -v`.

Start on the VPS:

```bash
cd ~/capellastore
git pull
```

Verify repo state before touching Docker:

```bash
git status --short
git log -1 --oneline
docker compose --env-file .env.production config >/tmp/capella-compose.yml
```

Build and start:

```bash
docker compose --env-file .env.production pull mysql
docker compose --env-file .env.production build
docker compose --env-file .env.production up -d
```

Verify containers are created and the API container can run commands:

```bash
docker compose --env-file .env.production ps
docker compose --env-file .env.production logs migrate --tail 80
docker compose --env-file .env.production logs api --tail 80
```

Verify schema after the migrate service completes:

```bash
docker compose --env-file .env.production exec mysql sh -lc 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -e "SHOW TABLES LIKE '\''admin_users'\''; SHOW TABLES LIKE '\''auth_sessions'\'';"'
```

Restart app services after schema changes:

```bash
docker compose --env-file .env.production restart api storefront erp
```

Verify public services:

```bash
docker compose --env-file .env.production ps
curl https://api.capellacares.com/health
curl -I https://capellacares.com
curl -I https://erp.capellacares.com
```

## Local Docker Fresh DB Flow

Use this when your local Docker database has no valuable data.

Run from the repo root on Windows.

Verify local Compose config:

```cmd
docker compose --env-file .env.docker config > nul
```

Build and start from a clean database:

```cmd
docker compose --env-file .env.docker pull mysql
docker compose --env-file .env.docker down -v
docker compose --env-file .env.docker build
docker compose --env-file .env.docker up -d
```

Verify containers are running:

```cmd
docker compose --env-file .env.docker ps
docker compose --env-file .env.docker logs migrate --tail 80
docker compose --env-file .env.docker logs api --tail 80
```

Verify auth tables exist:

```cmd
docker compose --env-file .env.docker exec mysql sh -lc "mysql -u\"$MYSQL_USER\" -p\"$MYSQL_PASSWORD\" \"$MYSQL_DATABASE\" -e \"SHOW TABLES LIKE 'admin_users'; SHOW TABLES LIKE 'auth_sessions';\""
```

Optional seed data:

```cmd
docker compose --env-file .env.docker run --rm --no-deps migrate pnpm db:seed
```

Verify seed data if you ran seed:

```cmd
docker compose --env-file .env.docker exec mysql sh -lc "mysql -u\"$MYSQL_USER\" -p\"$MYSQL_PASSWORD\" \"$MYSQL_DATABASE\" -e \"SHOW TABLES LIKE 'categories'; SELECT COUNT(*) AS categories FROM categories;\""
```

Verify local services:

```cmd
docker compose --env-file .env.docker ps
curl http://localhost:4000/health
```

## Local Docker Existing DB Flow

Use this when you want to keep your local Docker database volume and it was already bootstrapped with `db:migrate`.

```cmd
docker compose --env-file .env.docker config > nul
docker compose --env-file .env.docker pull mysql
docker compose --env-file .env.docker build
docker compose --env-file .env.docker up -d
docker compose --env-file .env.docker ps
docker compose --env-file .env.docker logs migrate --tail 80
docker compose --env-file .env.docker exec mysql sh -lc "mysql -u\"$MYSQL_USER\" -p\"$MYSQL_PASSWORD\" \"$MYSQL_DATABASE\" -e \"SHOW TABLES LIKE 'admin_users'; SHOW TABLES LIKE 'auth_sessions';\""
docker compose --env-file .env.docker ps
curl http://localhost:4000/health
```

If this local DB was ever bootstrapped with `drizzle-kit push`, reset it once before adopting migrate-only:

```cmd
docker compose --env-file .env.docker down -v
docker compose --env-file .env.docker up -d
```

## Local Non-Docker Fresh DB

Use this when MySQL is running on your host machine and `.env` points to it.

```cmd
pnpm --filter @capella/database db:migrate
pnpm --filter @capella/database db:seed
pnpm dev
```

For schema changes, generate a migration first:

```cmd
pnpm --filter @capella/database db:generate
pnpm --filter @capella/database db:migrate
```

Verify local non-Docker services:

```cmd
curl http://localhost:4000/health
```

## Common Commands

Build one service:

```bash
docker compose --env-file .env.production build api
docker compose --env-file .env.production build storefront
docker compose --env-file .env.production build erp
```

Restart only the changed service after a targeted rebuild:

```bash
docker compose --env-file .env.production up -d api
docker compose --env-file .env.production up -d --no-deps storefront
docker compose --env-file .env.production up -d --no-deps erp
```

Use `--no-deps` for the storefront and ERP. Without it, Compose also re-runs their dependency chain (`migrate`, then the API), and the API restarts for a few seconds.

If API code or schema changed and storefront / ERP depend on that new behavior:

```bash
docker compose --env-file .env.production up -d api storefront erp
```

Stop without deleting data:

```bash
docker compose --env-file .env.production down
```

Stop and delete Docker volumes:

```bash
docker compose --env-file .env.production down -v
```

Restart services:

```bash
docker compose --env-file .env.production restart api storefront erp
docker compose --env-file .env.production restart api
docker compose --env-file .env.production restart erp
```

Show running containers:

```bash
docker compose --env-file .env.production ps
```

For local Docker, replace `.env.production` with `.env.docker`.

## Logs

All logs:

```bash
docker compose --env-file .env.production logs
```

Tail all logs:

```bash
docker compose --env-file .env.production logs --tail 100
```

Service logs:

```bash
docker compose --env-file .env.production logs migrate --tail 80
docker compose --env-file .env.production logs api --tail 80
docker compose --env-file .env.production logs storefront --tail 80
docker compose --env-file .env.production logs erp --tail 80
docker compose --env-file .env.production logs mysql --tail 80
```

For local Docker, replace `.env.production` with `.env.docker`.

## Database Checks

Open MySQL with the app user:

```bash
docker compose --env-file .env.production exec mysql sh -lc 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"'
```

Check whether a table exists:

```bash
docker compose --env-file .env.production exec mysql sh -lc 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -e "SHOW TABLES LIKE '\''auth_sessions'\'';"'
```

Describe a table:

```bash
docker compose --env-file .env.production exec mysql sh -lc 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -e "DESCRIBE admin_users;"'
```

List migration files inside the API container:

```bash
docker compose --env-file .env.production run --rm --no-deps migrate sh -lc "ls -1 /app/packages/database/drizzle/migrations"
```

For local Docker, replace `.env.production` with `.env.docker`.

## URLs

Production:

- Storefront: `https://capellacares.com`
- ERP: `https://erp.capellacares.com`
- API: `https://api.capellacares.com`
- API health: `https://api.capellacares.com/health`

Local Docker:

- Storefront: `http://localhost:3000`
- ERP: `http://localhost:3001`
- API: `http://localhost:4000`
- API health: `http://localhost:4000/health`

## Rules

- Use `db:migrate` everywhere: local non-Docker, local Docker, staging, and production.
- `docker compose up -d` runs the one-shot `migrate` service automatically before `api`.
- Schema change workflow: edit `drizzle/schema.ts` → `db:generate` (commit the new migration file) → `db:migrate`.
- If a local DB was ever bootstrapped with `drizzle-kit push`, reset it once with `down -v` before adopting migrate-only.
- `down -v` deletes Docker volumes, including MySQL data.
- `docker-compose.yml` reads deployment values from the `--env-file` argument.
- Inside Docker, services talk to each other by service name such as `mysql` and `api`, not `localhost`.

## Legacy Push Reset Warning

Older local databases that were created with `drizzle-kit push` do **not** have a usable `__drizzle_migrations` history. If you point `db:migrate` at one of those DBs, Drizzle can try to replay the initial migrations into tables that already exist and fail.

Reset any old local push-bootstrapped DB once:

```cmd
docker compose --env-file .env.docker down -v
docker compose --env-file .env.docker build --no-cache
docker compose --env-file .env.docker up -d
```

To debug a silent migrate failure, query the tracking table directly:

```bash
docker compose --env-file .env.docker exec mysql sh -lc 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -e "SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at;"'
```

If the table is empty but business tables (e.g. `admin_users`, `products`) exist, the DB was bootstrapped with `push` and cannot be switched to `migrate` without manual hash backfill or a `down -v` reset.

## Cache Policy

Use cached builds as the normal path. The Dockerfiles are structured so
dependency installation can stay cached when only application source changes.

Normal rebuild:

```bash
docker compose --env-file .env.production build
docker compose --env-file .env.production up -d
```

Targeted rebuild:

```bash
docker compose --env-file .env.production build storefront
docker compose --env-file .env.production up -d --no-deps storefront
```

Use `--no-cache` only as a recovery tool, not as the default. Typical reasons:

- you changed a Dockerfile layer ordering or base image
- you suspect a stale dependency-install layer
- you changed package-manager behavior or the lockfile in a way that cached
  layers are not reflecting correctly

Forced clean rebuild for one service:

```bash
docker compose --env-file .env.production build --no-cache api
docker compose --env-file .env.production up -d api
```

Forced clean rebuild for the full stack:

```bash
docker compose --env-file .env.production build --no-cache
docker compose --env-file .env.production up -d
```
