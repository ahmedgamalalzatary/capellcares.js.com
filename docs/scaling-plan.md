# Capella scaling plan

Written 2026-12-13, after two full load-test runs on production: v1 on 2026-12-11, before the performance fixes, and v2 on 2026-12-12, after the fixes `c80d4e38..d09255e1`. The per-test numbers are in `docs/scores.md`. This document covers what to do next and why: Cloudflare, backups, alerts, monitoring, caching and the server.

Numbers marked *measured* come from the load tests. Numbers marked *estimate* are reasoning and need a new run (v3) to confirm.

---

## 1. Where we are

### 1.1 Gain from the fixes (measured, v1 → v2)

| Area | v1 | v2 | Gain |
|---|---|---|---|
| People browsing at once, fast (p95 < 0.25 s) | ~720 | ~1,100 | 1.5× |
| People at once, still good (p95 < 0.5 s) | ~900 | ~1,450 | 1.6× |
| People at once, slow but no errors | ~1,100 | ~2,150 | 2× |
| Breaking point (new shoppers per second) | ~8/s | ~16/s | 2× |
| Most traffic handled | ~60 req/s | ~120 req/s | 2× |
| Sudden burst of ~1,400 people: p95 | 1.9–5.7 s | 0.25–0.65 s | ~8× |
| Recovery after a burst | 15–30 s | immediate | |
| Mobile first visit, fully loaded | 7–8 s | 2.2–3 s | ~3× |
| Page weight | 6.8–8.6 MB | 2.6–3.7 MB | −55–60% |
| Place order p95 | 872 ms | 123 ms | 7× |
| Failed orders at peak | 26 (deadlocks) | 0 | fixed |
| Login/signup capacity | ~4 flows/s | ~8 flows/s | 2× |
| ERP sales report p95 | 11.7 s | 0.23 s | 51× |
| ERP capacity | broke at ~34 req/s | >80 req/s, healthy | >2.3× |
| CPU for the same normal traffic | 53% | 38% | −28% |
| Shoppers' p95 during a deploy build | 0.64–0.96 s | 0.09–0.24 s | |

"At once" assumes a visit lasts about 3 minutes. Longer visits raise all the "at once" numbers by the same ratio.

**Got worse:**
- The public API is 2–4× slower at p95 at 100–150 req/s, with 0 errors. The likely cause is gzip at level 5.
- Mobile shop layout shift went from 0.41 to 0.60.

### 1.2 What limits us now (measured)
At the breaking point in the v2 journey test:

| Container | Peak CPU |
|---|---|
| storefront | **119%** (one Node thread maxed) |
| API | 30% |
| MySQL | 14% |
| Whole server | 60% average |

**The storefront is one Node process, and one Node process can use only about one core.** It hits its own limit while the server still has a free core. Two things make it work hard:

- 10 storefront pages are marked `export const dynamic = "force-dynamic"`, so they're rebuilt on every visit (see 6.2).
- Any image request without webp support triggers a fresh image conversion, which takes up to both cores. A bot can do this.

### 1.3 Other open issues
- **Login/signup floods:** native bcrypt now uses both cores. A flood reached 198% CPU, with the server ≥ 90% for 86 s. Needs a rate limit and a cap on hashing threads.
- **Storefront memory:** reached 1,097 MB of its 1,250 MB limit in the 15-minute soak.
- **Deploy builds:** still fill both cores for about a minute. Shoppers don't feel it now, but the other projects do.
- **Checkout:** "Payment attempt limit reached" is not on the checkout error allowlist, so it shows a generic error. "Paymob checkout is not configured" should be a 503, not a 500.
- **Prefetching:** the cart page prefetches the full products list page (464 KB).

### 1.4 What the load tests did not cover
- Paymob, Bosta and WhatsApp (they were switched off in the test copy)
- ERP writes: edits, uploads, and the storefront refreshing after an edit
- Real Egyptian mobile networks (the load came from a server in Europe)
- Multi-day memory growth
- A database much bigger than ~6,000 orders
- Failure and recovery: reboot, MySQL restart, full disk, restoring a backup
- Search suggestions and Ask Capella AI

---

## 2. Recommended order

| # | Item | Cost | Why |
|---|---|---|---|
| 1 | Uptime monitor | free, 5 min | Nothing tells us today when the site is down |
| 2 | Off-server backup of uploads + DB dumps to R2, with a restore test (section 4) | free at our size | 3.3 GB of uploads exist only on the server; Hostinger's snapshot is weekly |
| 3 | Remove `force-dynamic` from the shell pages; category ids in the path (section 6) | free (code) | Removes most of the per-visit work from the single Node process |
| 4 | nginx page and image cache (section 7) | free (config) | Repeat requests never reach Node; fixes the bot image-conversion problem |
| 5 | Protection quick fixes: login rate limit + hashing thread cap, API gzip level 1–2, storefront memory limit | free | Each closes a way a burst or bot can freeze all projects on the server |
| 6 | Beszel (section 5) | free | Shows when the next step is needed |
| 7 | Cloudflare on the storefront (section 3) | free | Protection, speed for customers in Egypt, image traffic off the server |
| 8 | Run load-test v3 | — | Confirms the estimates below |
| 9 | Own server for the Capella store (section 9) | paid | Isolation from HR & POS; only when Beszel or v3 shows the need |
| — | PM2 cluster mode (section 8) | free | Only if, after 3 and 4, the storefront is still the bottleneck |
| — | CI builds | — | Not needed if we move to a bigger or own server; builds on the server stay |
| — | Worker containers | — | Not needed: checkout and orders had 0 failures at 40–80/s |

### Capacity ceiling by stage (estimates)

| Stage | Comfortable at once | Next limit |
|---|---|---|
| Now (*measured*) | ~1,100–1,450 | storefront single process |
| + items 3, 4, 5 | ~2,500–3,500 | API/MySQL CPU and image work |
| + Cloudflare | ~3,000–5,000 | API/MySQL CPU |
| + 4-core server | ~5,000–8,000 (rough) | — |

**Bandwidth is not a near-term limit.** Hostinger KVM 2 and KVM 4 both have a 1 Gbps port (~125 MB/s). That's about 35–48 brand-new visitors per second at 2.6–3.7 MB per first visit, far above the CPU limits. The port is shared with the other sites on the server, and "up to 1 Gbps" is not guaranteed.

---

## 3. Cloudflare

### 3.1 What Cloudflare adds to the caching we already have
Our caching (Next.js ISR) saves the server from **building** pages again. Every request still reaches our server, and the server still **sends** every byte. Cloudflare keeps copies at its own locations near customers, so cached requests never reach us. It also blocks floods and bad bots before they arrive.

### 3.2 Orange cloud vs grey cloud
Each Cloudflare DNS record has a cloud icon:
- **Orange (proxied):** visitors connect to Cloudflare, and Cloudflare connects to our server. Caching, firewall, DDoS protection and IP hiding all work.
- **Grey (DNS only):** Cloudflare only answers "what's the IP?", and visitors connect straight to the server. None of the features apply.

Plan: the storefront domain orange. `api.` and `erp.` stay grey, so payment webhooks, the ERP and the mobile app are not affected. A real-IP setup is needed in nginx so logs and rate limits see the customer's IP, not Cloudflare's.

### 3.3 Services, ranked (free first)

**Use:**

| Service | Plan | What it does for us |
|---|---|---|
| DNS + proxy on the storefront | Free | Required for everything below |
| CDN + Cache Rules | Free | Caches images, `/_next/static`, uploads and page HTML near customers |
| DDoS protection | Free | Automatic, unlimited |
| Free managed WAF ruleset + custom rules | Free | Blocks known attacks; custom rules can block or challenge countries, paths or bots |
| Rate limiting (1 rule on Free) | Free | On login and signup (the 198% CPU flood) |
| Turnstile | Free | A captcha replacement for signup, login and contact forms |
| R2 storage | Free up to 10 GB | Off-server backups (section 4) |
| Universal SSL | Free | Certificate at the edge |
| Usage / billing notifications | Free | Warns if R2 or anything else passes the free tier |

**Maybe later:**

| Service | Plan | Why later |
|---|---|---|
| Zero Trust Access | Free up to 50 users | A Cloudflare login in front of the ERP admin. Needs `erp.` to be orange; a separate decision |
| Web Analytics | Free | Privacy-friendly visitor stats |
| Email Routing | Free | Forwarding addresses on our domains |
| Bot Fight Mode | Free | Storefront only, and test first. It can't be skipped per path on Free |
| Tunnel | Free | Hides the server completely, but adds moving parts we don't need now |

**Skip:**

| Service | Why |
|---|---|
| Pro plan (~$20+/month) | Its main extras (image Polish, more WAF rules) aren't needed; Next.js already optimises images |
| Cloudflare Images | Next.js already does this |
| APO | Built for WordPress |
| Argo Smart Routing | Paid; small gain for us |
| Load Balancing | Paid; we have one server |
| Waiting Room | Business plan and above |
| Cache Reserve | Paid; not needed at our size |

### 3.4 The risk: caching vs cookies vs per-person pages
**Today the storefront server never builds a page differently for different people.**
- No server code in the storefront reads cookies or headers (checked 2026-12-13).
- Language comes from the URL (`/ar`, `/en`).
- Cart, wishlist, orders and the logged-in state are filled in by the browser after the page loads.
- The login cookie is sent only to the API (`credentials: "include"` in `lib/auth-provider.api.ts`).

**Why that's good:**
- Every page can be cached and shared by nginx or Cloudflare, so a page is built once, not once per visitor.
- A cached page can never contain one customer's data, because the server never puts personal data into HTML.

**The small cost:** for a split second the page shows the empty version (no cart count, a "Login" button) before the browser fills in the personal parts.

**The real risk is a future change.** If someone later adds server-side personalisation while HTML caching is on, one customer's page could be shown to others. Features that would need it:
- a name or cart count already in the HTML
- customer-specific or B2B prices
- prices or currency by country
- A/B tests
- server-rendered recommendations

Guards to keep in place:
1. Cache rules (Cloudflare and nginx) skip any response that has `Set-Cookie`.
2. Never cache cart, checkout, orders, wishlist, login, signup or payment-result at the edge, even though they're safe today.
3. Never cache anything on `api.` or `erp.` (they stay grey).
4. Any new personal feature is built in the browser, or its page is excluded from caching.

### 3.5 Clearing the cache after an ERP edit
The ERP already tells the storefront to refresh after edits (`apps/storefront/src/app/api/revalidate/route.ts`). With Cloudflare HTML caching, that route should also call Cloudflare's purge API for the same URLs. The alternative is a short edge cache time (10–60 s).

---

## 4. Backups

### 4.1 What's covered today
A cron job runs `backup-db.sh` every night at 03:00. It dumps the databases of all four projects and pushes them to a private GitHub repo.

| Data | Size | Backed up? |
|---|---|---|
| Databases (4 projects) | ~15 MB per run, compressed | nightly, on the server + GitHub |
| **Store uploads** (product photos, everything uploaded in the ERP) | **3.2 GB, 2,459 files** | **no** |
| **HR employee uploads** | **117 MB** | **no** |
| Storefront image cache | 198 MB | not needed; it rebuilds itself |
| `.env.production` files | small | no; keep copies in a password manager, never in git |
| Hostinger VPS snapshot | whole server | weekly, so up to 7 days lost |

**Problem with the GitHub repo:** dumps older than 5 days are deleted on the server, but git keeps them in history forever. The repo's `.git` was already 952 MB after 208 commits on 2026-12-13. GitHub warns above 1 GB and limits repos around 5 GB.

### 4.2 Storage options

| | Free tier | Storage price | Download / restore | Notes |
|---|---|---|---|---|
| **Cloudflare R2** | 10 GB, ongoing | $0.015/GB-month (~$15/TB) | **always free** | S3-compatible; 1M write/list + 10M read operations free per month |
| **Backblaze B2** | 10 GB, ongoing | **$6.95/TB-month** | free up to 3× stored data per month, then $0.01/GB | Cheapest per TB; most operations free |
| **Amazon S3** | new accounts: $200 credit for 6 months, no lasting free storage | ~$0.023/GB (~$23/TB) | 100 GB/month free, then $0.09/GB | Most expensive, especially for restores |
| **Hetzner Storage Box BX11** | none | €3.20/month flat for 1 TB | unlimited, free | SFTP/rsync, not S3; built-in snapshots |
| Hostinger object storage | — | — | — | Could not confirm Hostinger sells it |

Prices checked 2026-12-13; confirm on the providers' pages before buying.

**Pick: Cloudflare R2.**
- Free at our size (~3.3 GB of uploads + dumps).
- Restores are free.
- Same account as Cloudflare.

If we pass 10 GB, Backblaze B2 becomes cheaper per TB.

### 4.3 How it would work
1. Install `rclone` on the server (one apt package).
2. Create one R2 bucket and an API token limited to that bucket. The token lives only in root's rclone config on the server, readable only by root.
3. After each DB dump:
   - copy the dumps to `r2:…/db/`;
   - `rclone sync` the store and HR upload volumes to `r2:…/uploads/`. Only new or changed files are sent.
   - `--backup-dir` keeps any photo that was deleted or replaced in a dated folder, so a photo deleted in the ERP can still be restored.
4. An R2 lifecycle rule deletes dumps and dated folders older than 30 days.
5. Stop pushing dumps to GitHub once R2 has worked for a while. Or keep the push but start a fresh repo, so the history stops growing.
6. When the job succeeds, it pings a heartbeat check (4.5).
7. Hostinger's weekly snapshot stays as the whole-server fallback.

### 4.4 How often: 6, 12 or 24 hours

| Every | Most data lost | Dumps kept (30 days) | Total in R2 | Write/list ops per month |
|---|---|---|---|---|
| 24 h | 1 day | ~0.45 GB | ~3.8 GB | a few hundred |
| 12 h | 12 hours | ~0.9 GB | ~4.3 GB | ~1,000 |
| **6 h** | **6 hours** | **~1.8 GB** | **~5.2 GB** | **~2,000** |

All three stay under the free 10 GB and far under 1 million operations. The uploads copy doesn't multiply: `sync` sends only changes (234 photos changed in the 30 days before 2026-12-13).

Each run is a dump plus a sync, which takes seconds to about a minute. Run at quiet hours: 03:00, 09:00, 15:00, 21:00 for 6 h.

**Recommended: every 6 hours.** It loses the least data, costs nothing extra, and keeps room to grow.

### 4.5 Alerts
R2 only stores files; it doesn't know whether a backup failed. Alerts come from outside:

| Tool | What it watches | Free plan | Use for |
|---|---|---|---|
| **UptimeRobot** | Pings our sites from outside every few minutes | 50 monitors, 5-minute checks | "Is the shop up?" for storefront, API health and ERP. Alerts by email or mobile app. Its heartbeat checks may not be on the free plan |
| **Healthchecks.io** | Waits for our script to ping it; alerts if the ping is late | 20 checks | "Did the backup run?" The backup script pings it after a successful run. Email, Telegram, WhatsApp and more |
| **Beszel alerts** | Server and container resources | free (self-hosted) | CPU, RAM or disk above a threshold; server stopped reporting |
| **Cloudflare usage notifications** | Billing usage | free | R2 or other usage going past the free tier |
| Better Stack | Uptime + status page | limited free plan | An alternative to UptimeRobot |

### 4.6 Restore test
A backup isn't proven until it has been restored. Once now, then every few months:
1. Download the latest dump from R2 and load it into a throwaway MySQL container.
2. Count rows in key tables (orders, products, customers) and compare with production.
3. Run `rclone check` between the server's uploads and R2.
4. Write down the date and how long it took.

---

## 5. Monitoring

### 5.1 Questions each tool answers

**Uptime monitor:**
- Is the shop reachable from the outside right now?
- When did it go down, and for how long?

**Beszel (the server and its containers):**
- Is CPU, RAM or disk running out, and when does it usually peak?
- Which container is using it: storefront, API, MySQL, HR, Falta or Factory?
- Is memory creeping up day after day (a leak)? Is the storefront near its memory limit?
- Is the disk filling up (images, logs, backups)?
- Did the 14:00 deploy or build cause the slowdown?
- Is it time to upgrade (CPU above 75% for 20+ minutes at busy times, or RAM low with constant swapping)?

**Grafana (requests and logs):**
- Which page or API endpoint is slow (p95), and since when?
- How many errors (500s), and on which URLs?
- How many requests and visitors per minute, and what are the peak hours?
- Is a bot hammering us (top IPs and user agents)?
- What happened with that customer's failed checkout at 14:32? (log search)
- Which MySQL queries are slow?

In short: Beszel = "is the server OK and who's using it"; Grafana = "what are customers experiencing, and why".

### 5.2 The Grafana pieces

| Piece | Job |
|---|---|
| Grafana | Dashboards and alerts |
| Prometheus / Mimir | Stores metrics (numbers over time) |
| Loki | Stores logs |
| Alloy | The agent on the server; collects metrics (server, containers, MySQL) and logs (nginx) and ships them |
| Tempo | Traces (not needed for us) |

### 5.3 Options compared

| Option | Runs on our server | Gives | Limits |
|---|---|---|---|
| **Self-hosted Grafana stack** | Grafana + Prometheus + Loki + Alloy, ~1 GB RAM + disk | Everything, kept as long as we like | Heavy for a 2-core shared server, and it **goes down with the server**, so it can't show the crash itself |
| **Grafana Cloud free + Alloy** | Only Alloy (~100–200 MB RAM) | Request p95 and errors per page (from nginx logs), containers, MySQL, log search | 10k metric series, 50 GB logs/month, **14 days of history** |
| **Beszel** | Agent only (~10 MB); the hub can run anywhere | CPU/RAM/disk/network for the server and each container, long history, alerts (Telegram, email and others) | No logs, no request speeds |

### 5.4 Recommendation
- **Now: Beszel.** It answers the upgrade question, and its months of history let us compare a busy season with a quiet one. The hub ideally runs somewhere other than the server it watches, so it can report that server going down.
- **Later, if we want request-level dashboards: Grafana Cloud free + Alloy.** Only the agent runs on our server.
- **Never self-host the full Grafana stack** on the shared server.
- Beszel and Grafana Cloud can run together; they overlap very little.

---

## 6. Storefront caching (code)

### 6.1 Why pages are rebuilt
Data from the API is already cached for 10 s (`revalidate: 10` in `lib/api/client/http.ts`). What costs CPU is React building the whole page, header included, on every visit, for the pages marked `force-dynamic`.

### 6.2 `force-dynamic` is set per page, not globally
It's in 10 page files under `apps/storefront/src/app/[lang]/`. The shared layout uses `revalidate = 10`, which is normal caching.

| Page | What it renders on the server | Action |
|---|---|---|
| cart, checkout, orders, wishlist, login, signup | only an empty frame; all personal data loads in the browser (`"use client"` views) | **remove the line**; they become cached at once |
| category | the same for every visitor, but reads `?categoryId=` from the URL | put the id in the path first (6.3), then remove the line |
| filtered-products | the same for every visitor; the grid already filters in the browser | load the full list once and let the browser filter; remove the line |
| search | the same for everyone with the same query, but queries are endless | keep dynamic, or a cached frame that fetches results from the API in the browser |
| checkout/payment-result | reads the payment result from the URL | **keep dynamic** |

The login page reads `?next=` in the browser under `Suspense`, which still works when the page is cached.

### 6.3 Category slugs are not unique
On the live database (2026-12-13), there are 156 categories but only 117 different slugs. Examples: `dry-skin` ×5, `normal-skin` ×5, `oily-skin` ×5, `combination-skin` ×5, `sensitive-skin` ×4.

The API only blocks a duplicate slug under the same parent (`apps/api/src/services/category.service.ts`), which is why links carry `?categoryId=` (`lib/category-links.ts`).

**Fix:** put the id in the path, for example `/category/dry-skin-42`. Redirect the old `?categoryId=` links, then cache the page like product pages.

### 6.4 Raising the API data cache from 10 s to 60 s
- **Small help for capacity.** It only cuts background refreshes; the per-visit cost is page building, not data.
- **Safe:** the ERP already triggers a refresh after edits, so the timer only matters for changes the ERP doesn't announce.
- Optional; not the fix.

---

## 7. nginx cache vs Cloudflare cache

nginx has a built-in cache (`proxy_cache`). It saves Node's reply on the server's disk and answers repeat requests itself. nginx is written in C and serves thousands of cached responses per second for very little CPU.

| | nginx cache | Cloudflare cache |
|---|---|---|
| Where | our server | Cloudflare locations near customers |
| Server CPU per cached hit | tiny | zero (never reaches us) |
| Bandwidth | our server sends it | Cloudflare sends it |
| Floods and bots | still reach our server | stopped before they reach us |
| Clearing after an ERP edit | free nginx can't clear on demand, so use a short timer (10–60 s) | purge API call, which the revalidate route can make |
| Control and logs | full | less visible |
| Cost | free | free |

They stack: **customer → Cloudflare → nginx cache → Node.**

What nginx should cache:
- `/_next/image` responses. This also stops a bot from forcing repeated image conversion.
- Storefront HTML for the cacheable pages, for 10–60 s.

Details to get right:
- **The cache key must include the `RSC` request header** (Next.js in-page navigation), or a browser may get the wrong kind of response.
- Skip responses with `Set-Cookie`.
- Never cache `api.` or `erp.`.
- `nginx -t` before every reload.

---

## 8. PM2 cluster mode (a second Node process without a load balancer)

**PM2** is a process manager for Node apps. In **cluster mode** it starts several copies of the same app **inside one container**, all sharing port 3000. Node's built-in `cluster` module hands each new connection to the next free copy.

- **What changes:** the storefront container's start command, from `node server.js` to `pm2-runtime server.js -i 2`.
- **Not changing:** nginx, the ports, Docker Compose services. There's no load balancer product; nginx still sees one address.
- **Gain:** two copies can use two cores. One Node process uses about one core, which is the limit we measured.
- **Costs:**
  - about +400–600 MB of RAM;
  - each copy keeps its own in-memory page cache, so after an ERP edit one copy can show the old version for up to 10 s;
  - Next.js doesn't officially document this setup, though it's widely used.
- **When:** only if, after sections 6 and 7, the storefront process is still the bottleneck in v3. It may never be needed.

An nginx `upstream` with two storefront containers does the same job. That's technically load balancing, though it's just a few lines in the existing nginx.

---

## 9. Bigger server vs own server

### 9.1 A bigger plan on its own adds little capacity
At the breaking point, the storefront maxed one thread while the server still had a free core (1.2). Doubling the cores doesn't raise that limit: **KVM 4 alone ≈ +0–15% more people** (estimate). Cores only help once the storefront can use them (section 8) or once page work moves into caches (sections 6, 7). After that, a 4-core server helps the API and MySQL too.

KVM 4 (Hostinger): 4 vCPU, 16 GB RAM, 200 GB NVMe, 1 Gbps port. Prices change often; check hPanel.

### 9.2 What a bigger or own server does give
- **Builds on the server stay fine:** a build takes ~2 cores and the shop keeps the rest, so CI builds aren't needed.
- RAM for PM2 cluster mode, Beszel and growth.
- **Isolation (the real reason).** HR & POS runs at the shop counters on the same CPU as the storefront. In the load tests, storefront floods slowed the neighbour sites.

### 9.3 Recommendation
1. Do the free work first (section 2, items 1–7), then run v3.
2. Use Beszel to see when real traffic approaches the limit.
3. **When we buy, move the Capella store to its own server rather than upgrading the shared one.** The move is the same kind of job as the Just4Kids move: database, ~3.3 GB of uploads, the OpenWA session, DNS and certificates.

---

## Sources
- Cloudflare WAF: https://developers.cloudflare.com/waf/
- Cloudflare cache plans: https://developers.cloudflare.com/cache/plans/
- Cloudflare free plan: https://www.cloudflare.com/en-ca/plans/free
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/
- Backblaze B2 pricing: https://www.backblaze.com/cloud-storage/pricing
- Amazon S3 pricing: https://aws.amazon.com/s3/pricing/
- Hetzner Storage Box BX11: https://www.hetzner.com/storage/storage-box/bx11/
- Grafana Cloud free tier: https://grafana.com/products/cloud/free-tier/
- Hostinger VPS pricing: https://www.hostinger.com/uk/pricing/vps-hosting
