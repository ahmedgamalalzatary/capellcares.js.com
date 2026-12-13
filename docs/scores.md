# Capella load-test scores

[Production retest](#production-retest) · [Chosen fixes](#chosen-fixes) · [Analysis and expected gains](#analysis-and-expected-gains)

Measured on 2026-12-11, 19:50–21:45 Cairo time, on the live production server: 2 vCPU, 7.8 GB RAM, shared with Capella HR/POS, Capella Factory and Falta Toy. Code at commit `1b66c74e`.

- **Load generator:** k6 v2.4.0 on a separate VPS, about 9 ms away.
- **Browser metrics:** real Google Chrome from an office PC in Egypt.
- **Server metrics:** per-second CPU, load, RAM and swap from `sar`, plus per-container CPU and memory from cgroups.
- **Raw data:** HTTP timings for every request, the nginx timing log, and the MySQL slow-query log (>50 ms).

**Safety:**
- Public traffic was read-only.
- Orders, cart pricing, shipping, customer accounts and the ERP API ran against a temporary copy of the API and the database, on the same server and the same MySQL. Paymob, Bosta, WhatsApp and the AI were switched off, so nothing was sent to them, no real stock moved, and no real orders were created.
- A watchdog stopped tests if load went over 6, free RAM under 700 MB, free swap under 400 MB, or any neighbour site failed. It never tripped.
- Every test also aborted itself once errors passed 15% or p95 passed 6 s.

All test setup has been removed: the copy API, the copy database, the temporary admin, the nginx timing log, the slow-query setting and k6.

**Glossary:**
- **p50** is a typical request.
- **p95** means 95% of requests were faster than this.
- **req/s** is requests per second.
- A "shopper" is one visit: home → browse → product → images, then a cart check on 25% of visits and an order on 5%. That's about 9–10 requests.

---

## 1. Headline numbers

| Question | Answer |
|---|---|
| **Shoppers the site can take, healthy (p95 < 0.25 s)** | **~4 new shoppers per second ≈ 14,000 visits/hour ≈ ~800 people browsing at once** (assuming ~3 min per visit) |
| Where it bends | 5–6 shoppers/s (55–60 req/s): p95 0.4–0.8 s |
| Hard ceiling | ~60 req/s mixed. Beyond that, requests queue (p95 climbs to 8 s+), but **no errors** |
| Today's real traffic (all 4 sites together) | ~0.4 req/s average, 728 requests in the busiest minute seen (~12 req/s) → **roughly 100× headroom on average, ~5× over the busiest minute** |
| What limits it | **The storefront container: one Node.js process, so it uses about one core** (peaked at 120–125% CPU while the server was only 53–70% busy) |
| Spike (8 shoppers/s for 60 s) | p50 2.3 s, p95 up to 5.7 s, **0 errors**, back to normal **15–30 s** after the burst |
| Soak (15 min at 2 shoppers/s) | Steady: p95 150–310 ms in every 3-minute block, no drift. Storefront memory +106 MiB (608 → 714 MiB) |
| RAM | Never below **3.5 GB available**. No active swapping (swap-out = 0 in every test) |
| Disk | Never a bottleneck (max 15% busy from Capella; the 53–87% peaks came from Capella HR's database, see §7) |
| Network | Production sends 1.2 Gbit/s locally and downloads at 758 Mbit/s. The ~160 Mbit/s cap in the asset tests was the **test machine's** limit, not production's |

---

## 2. Scores by area (no load: 1 user, every spot, 12 rounds)

| Area | Spot | p50 ms | p95 ms |
|---|---|---:|---:|
| **Pages** (Next.js) | products list | 193 | 588 |
| | home → `/ar/shop` (with redirect) | 124 | 282 |
| | shop | 106 | 256 |
| | bestsellers | 92 | 260 |
| | checkout / cart / login / about | 40–55 | 186–210 |
| | product detail | 66 | 184 |
| | search | 82 | 165 |
| | collections, offers, collection/offer detail, new | 60–72 | 93–149 |
| **Images** | resized image (`/_next/image`), cold cache | **1,588** | **4,166** |
| | original upload (served by the API) | 144 | 228 |
| | JS/CSS chunk | 32 | 56 |
| **Public API** | products (full list, 192 KB, no pagination) | 83 | 185 |
| | every other catalog endpoint | 17–34 | 27–98 |
| **Checkout** (copy API) | place order (COD) | 39 | 128 |
| | cart price | 18 | 68 |
| | shipping options | 14 | 21 |
| **Accounts** (copy API) | signup / login (password hashing) | 97 | 187–200 |
| | my orders | 15 | 24 |
| **ERP API** (copy API) | products (ERP) | 108 | 223 |
| | orders list | 33 | 129 |
| | everything else | 17–38 | 38–98 |
| **ERP pages** | login, dashboard, orders shells | 15–18 | 40–74 |

---

## 3. Scores under load (ramps)

Each ramp raised the rate step by step until p95 went over 6 s, errors went over 15%, or the plan ran out.

| # | Area | Healthy up to (p95 < 1 s) | Breaks at | Errors | What hit the limit |
|---|---|---|---|---|---|
| 02 | Storefront pages | **~22 pages/s** | ~30 pages/s (p95 6 s) | 0% | Storefront Node process (124% CPU, server only 53% busy) |
| 03 | Images, **cold cache** | **< 3 req/s** | ~3 req/s (p95 11.5 s) | 0% | Image resizing pinned **both cores** (storefront 202% CPU, server 100%) |
| 03c | Images, **warm cache** | **~30 req/s** (p95 0.7–1 s) | network of the test machine | 2–4% timeouts on 2 MB originals (test-side bandwidth) | Bandwidth, not CPU (storefront 22% CPU) |
| 04 | Public API | **150 req/s** (p95 ~0.2 s) | not reached | 0% | API 73% CPU, MySQL 32%. Probable ceiling ~200 req/s |
| 05 | Cart price + shipping + orders | **~60 req/s** (p95 < 0.17 s) | 70–86 req/s (p95 1.2 s) | 0.6% (deadlocks, see §5) | Copy API thread |
| 06 | Orders only | **~40 orders/s** (p95 ~0.1 s) | 40 orders/s spikes (p95 1.3 s) | 0.3% (deadlocks) | Stock-row locks |
| 07 | Signup + login + my orders | **~4–5 flows/s** (~9 hashes/s) | 5+ flows/s (p95 6 s) | 0% | **Password hashing blocks the API thread** (`bcryptjs`, 114% CPU) |
| 08 | ERP pages + ERP API | **~20 req/s** | ~30 req/s (p95 4–13 s) | 0% | API thread (127% CPU). Far above real staff use |
| 09 | Mixed shopper journey | **~4 shoppers/s (40 req/s)** | 6 shoppers/s (60 req/s) | 0% | Storefront Node process (122% CPU) |
| 10 | Spike to 8 shoppers/s | (overload by design) | p95 5.7 s at peak | 0% | Storefront. Recovered in 15–30 s |
| 11 | Soak, 15 min at 2 shoppers/s | stable, p95 ~200 ms | — | 0% pages, 0.5% cart price | — |

**Effect on the other three projects:** their home pages, checked once per second during every test, stayed between 60 and 300 ms at p95 most of the time, with short peaks of 1–1.7 s at Capella's saturation points (one 4.6 s p99 blip on Falta Toy during the image test). None of them returned an error.

---

## 4. Browser scores (what customers feel)

Real Chrome. Mobile is emulated "fast 4G" (9 Mbit/s, 60 ms) on a 4× slower CPU. Desktop is unthrottled. A cold visit is the first one (new connection, nothing cached); a warm visit is a repeat.

| Page | Device | TTFB cold / warm | LCP cold / warm | Layout shift | Page weight |
|---|---|---|---|---|---|
| Shop (home) | mobile | 1.30 s / 0.17 s | **5.98 s** / 1.84 s | **0.41 (poor)** | **8.2 MB** (6.5 MB images) |
| Product detail | mobile | 1.33 s / 0.17 s | 3.16 s / 0.86 s | 0.00 | 6.9 MB |
| Products list | mobile | 1.32 s / 0.25 s | 2.92 s / 0.73 s | 0.18 | 8.6 MB, **1.1–1.3 s blocking JS** |
| Offers / offer / search | mobile | 1.21–1.26 s / 0.16–0.19 s | 2.5–2.7 s / 0.76–0.92 s | 0.00–0.18 | 6.8–7.1 MB |
| Cart / checkout | mobile | 1.21–1.27 s / 0.16 s | 1.84–1.99 s / 0.38–0.53 s | 0.00–0.18 | 6.7–6.8 MB |
| ERP login | mobile | 1.20 s / 0.07 s | 1.66 s / 0.17 s | 0.00 | 0.7 MB |
| All storefront pages | desktop | 1.2–1.4 s / 0.15–0.4 s | 1.5–2.3 s / 0.26–0.54 s | 0.11–0.13 | 6.8–7.9 MB |

Google's "good" targets are LCP < 2.5 s and layout shift < 0.1. One desktop cold load of the shop page timed out at 60 s (a single occurrence).

- **Cold TTFB (~1.2 s on every page)** is the cost of a first connection from Egypt to the server (DNS, TCP, TLS) plus rendering. Warm TTFB is 0.15–0.25 s.
- **Every page downloads ~5 MB of the same three full-size PNGs**, even when nothing on screen shows them (see §5, #1).
- JS per page is about 830 KB.

---

## 5. Problems found, ranked by impact

| # | Problem | Evidence | Fix |
|---|---|---|---|
| 1 | **Every page downloads ~5 MB of full-size PNGs** (2.4 + 1.4 + 1.2 MB) | They come from the header's mobile menu, `components/layout/header/mobile-drawer.tsx:332`, a plain `<img>`. It's in the page even when the menu is closed, isn't resized or lazy-loaded, and the pictures aren't visible | Use `next/image` (or `loading="lazy"` plus sized images) and render the cards only when the drawer opens. Pages drop from ~7–8 MB to ~2–3 MB |
| 2 | **Image cache wiped on every deploy** | `.next/cache/images` lives inside the storefront container with no volume. A cold cache pins both CPUs at ~3 image req/s, and images take 1.6–11 s | Mount a named volume on `/app/apps/storefront/.next/cache`. Optionally warm the main images after a deploy |
| 3 | **The storefront uses only one core** | Every page ramp hit its limit with the storefront at ~120% CPU while the server was 53–70% busy | Run 2 storefront processes (a second container behind nginx, or a Node cluster). That roughly doubles page capacity on the **same** server. A bigger VPS alone gives little |
| 4 | **Password hashing blocks the whole API** | During a login burst, "my orders" (normally 25 ms) waited 6 s. Ceiling ~9 hashes/s | Switch `bcryptjs` to native `bcrypt` or argon2 (hashes off the main thread) with the same cost factor |
| 5 | **Order deadlocks under concurrent checkouts, and the error leaks SQL** | MySQL deadlock report: 3 orders updating `product_variants.stock_qty` in different orders. The customer gets **400 with the raw SQL text**. 0.3–0.6% of orders at 40/s | Lock or update variants in sorted id order, retry once on `ER_LOCK_DEADLOCK`, and return a clean "please try again" (409/503) without SQL |
| 6 | **The ERP sales report loads every order and item into memory** | `orders/order/read.ts:116` selects all orders and all items, then sums in JS. 31 ms with 27 orders, **637 ms with 6,173**. At ~100k orders it risks running the 768 MB API container out of memory | Do the sums in SQL (`SUM … GROUP BY`) and return totals only |
| 7 | **`auth_sessions` is never cleaned** | 10,883 rows, **99% expired or revoked**. The biggest table in the database | Nightly delete of expired/revoked sessions (keep ~30 days) |
| 8 | **Promo checks scan the whole `orders` table** | `orders.phone` has no index. Promo checks match past orders by phone (`promo-checkout.ts:126`) | Add an index on `orders.phone` |
| 9 | Shop page jumps while loading | Layout shift 0.41 on mobile (target < 0.1) | Give hero/banner images and sections fixed sizes |
| 10 | Product list API returns everything | `/api/v1/products` = 192 KB, every product. The cart page fetches it too | Paginate, or fetch only the ids the cart needs |
| 11 | Duplicate category slugs | 62 of 156 bare `/category/<slug>` URLs return 404 without `?categoryId=` (slugs like `oily-skin` repeat under different parents). Site links work; shared or indexed bare links don't | Make slugs unique, or resolve a duplicate slug to its first match |
| 12 | Storefront memory grows | +106 MiB in a 15-minute soak (608 → 714 MiB of a 1,280 MiB cap) | Watch it over days. If it keeps climbing it's a leak; if it levels off it's the cache |

---

## 6. Database (MySQL)

- **Size:** the Capella store database is **6.3 MB** across 50 tables. The buffer pool hit rate is 99.996% (1,927 disk reads out of 51.7M).
- **Connections:** at most 18 used out of 151, even at peak load.
- **Slow queries (>50 ms) during all tests**, worst first:

| Query | Count | Max time | Rows examined |
|---|---:|---:|---:|
| Stock decrement (`UPDATE product_variants SET stock_qty …`), waiting on row locks | 289 | 0.55 s | 1 |
| All `order_items` (sales report) | 155 | 0.76 s | **28,422 (all)** |
| All `orders` (sales report) | 109 | 0.77 s | **12,346 (all)** |
| Payment summary sums | 16 | 0.11 s | 6,173 |
| Shipping overview count | 10 | 0.08 s | — |

- **Indexed:** order items by order, a customer's orders, and orders by date.
- **Not indexed:** orders by phone, and expired sessions.
- **Full scans by design:** the ERP order search (`LIKE '%…%'` on 4 columns). Fine up to roughly 100k orders.
- **Counters since the last restart:** 13% of queries were full table scans (`Select_scan`) and 1.4% were joins without an index (`Select_full_join`). Harmless at today's sizes; they grow with data.

---

## 7. The shared server

During the tests, **Capella HR's database (`capellahr-db-1`) spiked by itself several times**:
- 104–190% CPU (up to ~2 cores);
- disk up to 87% busy;
- Capella HR's API up to 101%, and its attendance AI up to 78%.

That happened during the checkout, orders, accounts and soak tests, with no link to Capella's load. It looks like a recurring HR job. **The biggest neighbour effect on this server comes from HR, not from Capella.**

- **Free RAM:** 3.5–4.4 GB throughout.
- **Swap:** 2.8 GB was already in use before the tests (old idle pages). It was never actively swapped out during them.

---

## 8. What this means for scaling (from the data)

| Option | Verdict now | Why |
|---|---|---|
| Fix #1, #2, #4, #5 (code and config) | **Do first** | Cheap. They remove the worst customer-facing slowness and the only errors found |
| 2 storefront processes on the same VPS | **Best capacity move** | The limit is one Node process on one core, while the server still has a free core and 3.5 GB RAM |
| Build images in CI instead of on the server | **Do soon** | See §9: a deploy build competes with live traffic on the same 2 cores |
| Bigger VPS (vertical) | **Not yet** | CPU averaged 53–70% even at Capella's breaking point, and RAM was never short. Revisit after the storefront runs 2 processes and the host CPU becomes the limit |
| Cloudflare CDN for images and static files | **Useful** | Would take image and JS traffic (most of the page weight) off the server entirely |
| Separate DB / app servers | **No** | MySQL never went above 44% CPU, and the database is 6 MB |
| Load balancer, replicas, sharding | **No** | No measured need |
| Move Capella HR off this server | **Consider** | Its own spikes (up to 2 cores) are the main source of contention here |

---

## 9. Build impact (deploy while customers shop)

The test rebuilt the storefront image on production the way a deploy does: cached dependencies, with Next.js compiling again from scratch. It used a throwaway image tag (deleted afterwards), while a light load of 1 shopper/s browsed the site.

- **Build time:** 122 s (exit 0).
- **The build alone crossed the safety line.** The watchdog stopped the test traffic after 40 s because server load reached 6.6–7.3.

| Metric | Normal (soak, 2 shoppers/s) | During the build (1 shopper/s) |
|---|---|---|
| CPU busy | ~53% avg | **99% avg, 100% for 38 of 40 s** |
| Load / run queue | ~2.3 / 17 | **7.3 / 23** |
| Free RAM | ~3.7 GB | **2.7 GB, with active swapping (13,251 pages out)** |
| Disk busy | ≤15% (Capella) | **121%, saturated** |
| Shopper p95 | ~0.15 s | **0.64–0.96 s (4–6× slower at half the traffic)** |

**What this shows:**
- Every deploy currently gives all four projects about 2 minutes of a fully loaded server, and the storefront, API and ERP are built one after another.
- A deploy during a busy hour would stack on top of real traffic, and the server has no CPU left over.
- Building images in CI (for example GitHub Actions) and only pulling them on the server would remove this completely.

---

## Appendix: how it was run

- 14 tests:
  1. baseline
  2. pages
  3. images, cold and warm (03, 03b, 03c)
  4. API
  5. checkout
  6. orders
  7. accounts
  8. ERP
  9. shopper journey
  10. spike
  11. soak
  12. browser
  13. database
  14. build
- **Ramps:** k6 `ramping-arrival-rate`, so the rate is fixed regardless of how slowly the server answers. Steps were 30–45 s each.
- **Fake client IPs** on the copy API, so per-IP rate limits behaved like many customers.
- Public API rate limits were left untouched (catalog endpoints have none).
- **The copy database ended with 6,173 test orders.** It was dropped afterwards. The real database never received a test row.

---

## Analysis and expected gains

The [chosen fixes](#chosen-fixes) refer to the numbering in this analysis. The earlier ranking uses a separate numbering system.

Each finding includes
- the evidence;
- the cause in the code or the server;
- the fix;
- the effort;
- an **approximate** gain.

The gains are estimates from the test numbers, not promises. Each one names the number it comes from, so it can be re-measured after the fix with the same k6 scripts.

**Two areas, one CPU.** Capacity is limited by **CPU work in the storefront's single Node.js process**. What customers feel is driven by **bytes sent to the phone**. Most fixes below hit one of those two.

---

## Production retest

On 2026-12-11, release `7a0b884d` replaced the API, ERP and storefront containers. MySQL and OpenWA stayed up. No schema migration was needed. The deployment also supplied the revalidation secret to the running storefront and corrected the Express lockfile reference exposed by a clean image build.

### Mobile Chrome

One fresh browser context per Arabic page before and after the switch, with a 390 × 844 viewport, 2× pixel ratio, 9 Mbit/s download, 60 ms network latency and 4× CPU slowdown. Transfer includes the first 2.2 seconds after the load event. LCP is the last observed largest contentful paint in that window. The baseline ran while the server was building and API gzip was already enabled. These spot checks do not isolate the benefit of each change.

| Page | Load before → after | LCP before → after | Transferred before → after |
|---|---|---|---|
| Shop | 7.68 → 3.34 s | 6.20 → 4.88 s | 6.69 → 1.59 MB |
| Products | 8.13 → 3.09 s | 4.88 → 3.06 s | 6.44 → 0.91 MB |

Neither page downloaded the three original menu PNGs after deployment. Opening the shop drawer fetched three 256px images successfully. Two separate storefront containers returned MISS then HIT for the same 5,022-byte WebP using the persistent volume.

### Public traffic and cache checks

- A 20-second HTTPS check from the VPS sent six page requests per second after warming the routes. It covered Arabic and English product listings, two product details, shop and About. All 120 succeeded. Median 20 ms, p95 59 ms, maximum 162 ms. Next reported 113 HIT and 7 STALE responses during background regeneration. This does not measure maximum shoppers per second.
- Product JSON went from 196,330 bytes to 31,113 bytes with gzip (84.2% smaller). The decompressed and identity responses had matching SHA-256 digests. The nginx snippet is active only in the store API server block.
- An unauthorized refresh returned 401. An authorized product refresh returned 200, followed by MISS then HIT with catalogue content present. Filtered listings, cart and checkout returned 200 without a page-cache hit.
- All five services were healthy after the run. The sales order endpoint rejected an anonymous request with 401. No live orders, payment attempts or login bursts were generated. Authenticated sales, checkout concurrency and password timings remain covered by local checks below.

## Chosen fixes

Selected on 2026-12-11 before implementation.

The owner picked these to be built. The others (#4, #10–#17) are on hold.

| # | Fix | Notes from the owner |
|---|---|---|
| 1 | Serve storefront pages from cache (ISR) instead of rendering every request | — |
| 2 | Resize and lazy-load the 3 hidden menu photos (`mobile-drawer.tsx:332`) | — |
| 3 | Keep the storefront image cache across deploys (volume on `.next/cache`) | — |
| 5 | Password hashing | **Must be both faster and asynchronous: it must not block the rest of the API.** |
| 6 | Fix checkout deadlocks (sorted stock locking, retry on 1213) and hide SQL text from errors | — |
| 7 | ERP sales report totals computed in SQL instead of loading every order | — |
| 8 | Compress API JSON (nginx `gzip_proxied`/`gzip_types`, Capella server blocks only; optionally move HTML compression from Next to nginx) | — |
| 9 | Stop sending the full product list in every page (lean header/menu data) | — |

### Local implementation and verification

The sections below preserve the original investigation and projections. The following checks used a local machine and synthetic data. The production spot checks above cover only a subset of the original workloads.

| # | Implementation and evidence |
|---|---|
| 1, 9 | Public pages use on-demand ISR with a 10-second revalidation interval. Product edits invalidate the shared locale layout. Local Arabic and English listing requests returned MISS then HIT. A simulated ERP edit produced fresh data then a HIT. Filtered listings, search, cart, account and checkout routes stay dynamic. About made no catalogue request. Opening search requests up to 10 bestsellers. |
| 2, 3 | The closed drawer omits the photos. Opening it requests lazy optimized images with 128px and 256px candidates. Only `.next/cache/images` is persisted, so deploys do not carry over page or fetch caches. Verify persistence across container replacement during deployment. |
| 5 | Native asynchronous bcrypt at cost 10 accepts existing hashes. One hash and eight concurrent checks took 181 ms locally, compared with 654 ms using bcryptjs. The longest timer gap was 16 ms versus 569 ms. This single run does not establish VPS throughput. |
| 6 | COD and online reservations combine quantities and lock variants by numeric ID. MySQL deadlock 1213 retries the database transaction once. A second deadlock returns a safe 503. Failure injection verified the retry count and response. With 110 concurrent local COD attempts alternating the order of two variants with 100 units each, 100 orders committed, 10 correctly failed for insufficient stock, and both stock counts reached zero. |
| 7 | MySQL groups revenue and units, with 62 days of hourly dashboard data. The report returns 20 detail rows initially. Further pages and sorts use `/api/erp/sales/orders`. A local fixture with two standalone lines per accepted order took 182 ms for 6,173 orders and 2,371 ms for 100,000. Bundle and refund workloads require additional measurement. |
| 8 | [API gzip snippet](../deploy/nginx/capellastore-api-gzip.conf) enabled for the store API only. The configuration passed `nginx -t` before reload. HTML compression stays in Next.js. |

---

## Summary table

| # | Problem | Effort | Main gain (approx.) |
|---|---|---|---|
| 1 | Every page rendered from scratch (no page cache) | Medium–high | **Page capacity 3–5×** (4 → ~12–20 shoppers/s); warm page response 0.15–0.25 s → ~0.03–0.06 s |
| 2 | ~5 MB of hidden full-size PNGs on every page | **Tiny** | **Page weight −60–75%** (6.8–8.6 MB → ~1.8–3.6 MB); mobile first load **~7–8 s → ~3–4 s** |
| 3 | Image cache wiped on every deploy | **Tiny** | No 2-core CPU spike after deploys; post-deploy images **1.6–11 s → ~0.1 s** |
| 4 | Storefront uses one core | Small | **+40–60% page capacity** alone (less needed after #1) |
| 5 | Password hashing blocks the API | Small | Login capacity **~9 → ~25–35 hashes/s**; other API calls during a login burst **6 s → ~0.03 s** |
| 6 | Checkout deadlocks, and SQL text in the error | Small | Deadlock failures **0.3–0.6% → ~0%** at peak; SQL leak closed |
| 7 | ERP sales report loads every order into memory | Small–medium | At 100k orders: **~10 s and an OOM risk → ~50–150 ms**, flat memory |
| 8 | API JSON never compressed | **Tiny** | API transfer **−80–85%** (product list 192 KB → 30 KB) |
| 9 | Every page carries the full product list | Medium | HTML **−30–60%**, less render CPU, mobile blocking JS (TBT) **−0.3–0.8 s** |
| 10 | Deploy builds run on the live server | Medium | Removes **~4–5 min of a 100% CPU, swapping server per deploy** for all 4 projects |
| 11 | Uploads sent with `max-age=0` | **Tiny** | Repeat visits skip image re-checks; CDN-ready |
| 12 | `orders.phone` not indexed | **Tiny** | Promo checks at 100k orders **~30–80 ms → <1 ms** |
| 13 | `auth_sessions` never cleaned | **Tiny** | Table 10.9k rows → ~100. Mostly hygiene and security |
| 14 | Shop page layout shift 0.41 | Small | Layout shift **0.41 → <0.1** ("good") |
| 15 | Duplicate category slugs → 404 on bare links | Small | 62 broken bare links → 0 |
| 16 | Storefront memory creeps | Watch | Unknown until measured over days |
| 17 | Capella HR's database spikes (neighbour) | Outside Capella | Removes up to ~2 cores of random contention |

**Suggested order:**

| Batch | Effort | Fixes | What it gets you |
|---|---|---|---|
| A, quick wins | about a day | #2, #3, #8, #11, #12, #13, #6 | Lighter, faster pages and no checkout errors |
| B | a few days | #5, #7, #14, #15 | Logins, the sales report, layout shift and the broken links |
| C, the big lever | a week | #1, #9 | Page capacity 3–5× |
| D, infrastructure | separate | #10 (CI builds), #4 only if #1 isn't done | Deploys stop loading the server |

---

## 1. Every storefront page is rendered from scratch, on every request

**Evidence:**
- Every page answers `Cache-Control: private, no-cache, no-store` with no `x-nextjs-cache` header, including the static About page.
- The page ramp topped out at **~22 pages/s**, with the storefront at **120–125% CPU** while the server was only 53% busy. That's about **45–55 ms of CPU per page**.
- The shopper journey topped out at **~4 shoppers/s** for the same reason.

**Cause:**
- `apps/storefront/src/app/[lang]/layout.tsx:20` sets `export const dynamic = "force-dynamic"`.
- The root layout (`app/layout.tsx:11`) reads `headers()` to get `x-capella-locale` for `<html lang/dir>`, which also forces dynamic rendering.
- The `[lang]` layout loads categories, **all products**, offers, collections and announcements on every request (`layout.tsx:40`).
- The API data itself is cached for 10 s (`getJSON` uses `next: { revalidate: 10 }`), so the cost isn't the API. It's **React rendering, RSC serialization and gzip of a 200 KB–1.3 MB page in Node, every time**.
- The ERP → storefront revalidation hook already exists (`app/api/revalidate/route.ts`, `revalidatePath`), but it has no effect while pages are forced dynamic.

**Fix:**
- Render catalog pages statically, with ISR: shop, products, product detail, offers, collections, categories, bestsellers, new, about, policies.
  - Remove `force-dynamic`.
  - Take the language from the `[lang]` route param instead of `headers()`. For example, let the `[lang]` layout own `<html lang dir>`, or set `lang`/`dir` from the route.
  - Add `export const revalidate = 60` (or longer), and keep the existing ERP `revalidatePath` calls for instant updates on edits.
- Keep the personal parts client-side, as they already are (`AuthProvider`, `CartProvider`, wishlist).
- **Search** stays dynamic.
- Cart and checkout pages can be static shells, since their data is fetched in the browser.

**Expected gain:**
- A cached page costs Next roughly 2–8 ms of CPU (read from cache plus compression) instead of ~45–55 ms, so **~6–10× fewer CPU ms per page**.
- Images and JS still go through the same process, so the shopper capacity gain is smaller: **~3–5×, from ~4 to ~12–20 shoppers/s**. After that the next limits are the API (~150–200 req/s measured), network, and nginx.
- **Warm page response:** 0.15–0.25 s → ~0.03–0.06 s.
- **Cold page response:** ~1.2 s → ~0.9–1.0 s. Most of the cold cost is the first connection and TLS from Egypt.
- The 8-shoppers/s spike that took pages to 2–6 s would stay **under ~0.3 s**.

**Risks:**
- Content can be up to `revalidate` seconds stale if an ERP edit's revalidate call fails.
- Prices and stock shown on the page can lag. Checkout already re-prices on the server, so a wrong charge isn't possible.
- Needs care that nothing per-user is rendered on the server.

**Effort:** medium–high, the biggest single change. **Gain: the biggest capacity win available, bigger than any server upgrade.**

---

## 2. ~5 MB of hidden, full-size PNGs on every page

**Evidence:**
- Chrome shows every page, cart and checkout included, downloading `body-oil001…png` (2.4 MB), `dry-oil001…png` (1.4 MB) and `lotion001…png` (1.2 MB).
- Pages weigh 6.7–8.6 MB, of which 5.2–6.5 MB are images.

**Cause:**
- `components/layout/header/mobile-drawer.tsx:332`: the `CategoryCard` in the mobile menu uses a plain `<img src={imagePath}>`.
- The menu is always rendered (it's only clipped with `max-height`), so the browser downloads the originals immediately, even on desktop and even while the menu is closed.

**Fix:**
- Use `next/image` with `sizes` matching the card (about 100–200 px) and `loading="lazy"`.
- Better still, only render the image list once the drawer has been opened.

**Measured sizes through Next's resizer:**

| Image | Original | webp at 256 px | webp at 384 px |
|---|---:|---:|---:|
| body-oil001 | 2,388 KB | 4 KB | 9 KB |
| dry-oil001 | 1,416 KB | 6 KB | 12 KB |
| lotion001 | 1,193 KB | 4 KB | 8 KB |

**Expected gain:**
- **−5.0 MB per page view.** Page weight 6.7–8.6 MB → **~1.8–3.6 MB (−60–75%)**.
- **Mobile, first visit:** 5 MB at a "fast 4G" 9 Mbit/s is about **4.4 s of download** competing with the real content. Expected load time **~7–8 s → ~3–4 s**, and shop page LCP **~6.0 s → ~3 s**.
- On real Egyptian mobile networks, which are often slower than this test's emulation, the gain is bigger.
- **Server bandwidth:** about −5 MB per page view. At the measured capacity of ~4 shoppers/s with ~2–3 page views each, that's **~40–60 MB/s less**. That alone would have saturated a typical VPS uplink long before the CPU.
- It also cuts visitors' mobile data use.

**Effort:** tiny, a few lines. **The best gain-per-minute item in this list.**

---

## 3. Image cache wiped on every deploy

**Evidence:**
- The storefront container has **no volume**, so `.next/cache/images` (11 MB) lives in the container and dies on every deploy.
- Cold cache: **~3 image req/s pinned both cores** (storefront 202%, server 100%), with images at p50 5.5 s and p95 11.5 s. A single user already saw p50 1.6 s and p95 4.2 s.
- Warm cache: **~30 req/s, p95 0.7–1 s, storefront 22% CPU**.

**Fix:** add a named volume in `docker-compose.yml` for the storefront's `/app/apps/storefront/.next/cache` (check that the container user owns it). Optionally, after a deploy, request the top ~40 image URLs once to pre-warm new ones.

**Expected gain:**
- Removes the post-deploy period where the first visitors' images take **1.6–11 s** and both cores sit at 100%. That period lasts minutes to tens of minutes depending on traffic, and slows all four projects.
- After the fix, post-deploy image times match warm ones, **~0.1 s p50**.
- Steady-state capacity doesn't change; this is about deploy-time pain.

**Effort:** tiny (compose change plus one deploy).

---

## 4. The storefront uses only one CPU core

**Evidence:**
- At every page ceiling the storefront sat at 120–125% CPU, while the server had idle CPU (average 53–70% busy).
- Node renders on one thread; the extra ~20% is compression and image threads.

**Fix (if #1 is not done):**
- Run two storefront processes, either as a second container behind nginx `upstream` (round robin) or as a Node cluster.
- Memory cost is about +600–750 MB; there's 3.5 GB free.
- The image cache must be shared (see #3: the same volume works).

**Expected gain:**
- About **+40–60% page capacity** (22 → ~30–35 pages/s; ~4 → ~6 shoppers/s).
- It doesn't double, because the second core is also shared with the API, MySQL and the three other projects. The server becomes the limit right after.
- **Once #1 is done this is mostly unnecessary.** With cached pages, one process isn't the bottleneck anymore.

**Effort:** small (compose plus nginx upstream, with `nginx -t`).

---

## 5. Password hashing blocks the whole API

**Evidence:**
- The signup/login ramp topped out at **~4–5 flows/s** (about 9 hashes/s), with the API at 114% CPU.
- During that burst, **"my orders" (normally 25 ms) waited 6 s**: every request queued behind hashing.

**Cause:** `apps/api` uses **`bcryptjs` (pure JavaScript)** at cost 10, so each hash blocks the API's only thread for ~70–100 ms.

**Fix:**
- Switch to the native `bcrypt` package. Its hashes are compatible (`$2a$`/`$2b$`), so no user has to reset a password.
- Native bcrypt hashes on libuv's thread pool, off the main thread.
- If a native module is unwanted, run `bcryptjs` inside a small `worker_threads` pool instead.

**Expected gain:**
- **Hash rate ~9/s → ~25–35/s.** Native code is ~1.5–2× faster per hash and runs on both cores.
- **Most important:** other API requests stay at normal speed during a login burst, **6 s → ~0.03 s**. Today a burst of logins (after an SMS campaign, say) slows the catalog and checkout for everyone.

**Effort:** small. Check that the native module builds or installs in the Docker image (Node 24, bookworm-slim).

---

## 6. Checkout deadlocks, and the error leaks SQL

**Evidence:**
- MySQL's deadlock report showed 3 transactions decrementing `product_variants.stock_qty` in different orders.
- **0.6% of orders failed at ~60 req/s mixed, and 0.3% at 40 orders/s.**
- The customer received **HTTP 400 with the raw query text** (`Failed query: update product_variants set stock_qty …`).
- 289 slow (>50 ms) stock updates came from lock waiting.

**Cause:**
- Stock is reserved in the order the cart lists items (`orders.service.ts:358` builds `reservations` from a `Map` in insertion order).
- Two carts holding the same two products in opposite orders lock them in opposite orders, which is the classic deadlock.
- The same pattern exists in three places: `orders/order/write.ts:75`, `checkout/checkout-reservation.repository.ts:75` and `payments/paymob/paymob-transaction.service.ts:382`.
- There is no retry for MySQL error 1213 (`ER_LOCK_DEADLOCK`), and unknown errors are passed to the client with `error.message`.

**Fix:**
- **Sort reservations by `variantId`** before updating, in all three places.
- Retry the whole transaction once or twice on 1213.
- Map unexpected errors to a generic 500/503 ("please try again") and **never send the database message**.

**Expected gain:**
- **Deadlock failures → ~0%.** Sorting makes deadlocks between stock updates impossible. Plain lock waits remain but are short (p95 ~0.1 s).
- **Security:** no more SQL or table names shown to clients.
- Real impact today is small (low traffic), but it shows up exactly during a sale on a hot product, when lost orders hurt most.

**Effort:** small.

---

## 7. The ERP sales report loads every order into memory

**Evidence:**
- `modules/orders/order/read.ts:116` runs `select * from orders` (all rows, all columns), then `select * from order_items` (all rows), and sums in JavaScript.
- The slow log shows it examining **28,422** item rows and **12,346** order rows.

**Measured:**

| Orders | Sales report (single user) |
|---|---|
| 27 (real) | 31 ms |
| 6,173 (copy DB) | **637 ms** |

**Projection (linear, ~0.1 ms per order):**
- ~10k orders → ~1 s;
- ~100k orders → **~10 s per call**.

Memory grows the same way. During the ERP ramp, the copy API went from ~120 MB to **317 MB** with 6k orders and parallel report calls. At a few tens of thousands of orders, a few staff opening the report together can push the **768 MB API container toward an out-of-memory restart**, which takes the storefront API down with it.

**Fix:** compute the totals in SQL (`SUM … GROUP BY` day or month, status filters in `WHERE`), select only the needed columns, and add a composite index such as `(payment_status, created_at)` if the plan needs it.

**Expected gain:**
- At 100k orders: **~10 s → ~50–150 ms**.
- **Memory flat** (a few KB of totals instead of every row).
- Today, with 27 orders, nobody notices. This is about preventing a cliff later.

**Effort:** small–medium. Needs tests that the totals match the current output exactly.

---

## 8. API JSON is never compressed

**Evidence:**
- `/api/v1/products` sends **196 KB uncompressed** even when the browser asks for gzip. It would be **30 KB gzipped (−85%)**.
- In `/etc/nginx/nginx.conf`, `gzip_proxied` and `gzip_types` are commented out, so nginx doesn't compress anything it proxies.
- The API (Express) has no compression either.
- HTML is compressed only because Next does it itself, inside the single storefront process: about 14 ms of CPU for the 1.3 MB `/ar/products` page.

**Fix:**
- Enable `gzip_proxied any;` and `gzip_types` (JSON, JS, CSS, SVG) with `gzip_comp_level 5`.
- Preferably do it only in Capella's `server` blocks, because `nginx.conf` is shared by all four projects. Run `nginx -t` before reloading.
- Optionally set `compress: false` in `next.config` and let nginx compress HTML. nginx runs separate worker processes, which moves that CPU off the storefront's single thread.

**Expected gain:**
- **API transfer −80–85%** for every JSON call: product list, categories, offers, cart pricing, ERP lists.
- The cart page and checkout fetch products, offers and collections in the browser (`cart-provider.tsx:235`, `cart-view.tsx:47`, `use-checkout.ts:77`). That's about 250 KB today, **~40 KB after**, roughly **0.2 s less per fetch on 4G**.
- If HTML compression moves to nginx: storefront CPU **−5–15% per page** (up to ~30% on the products page), so **page capacity +5–15%**.

**Effort:** tiny (config). The risk is low but the file is shared, so test all sites after.

---

## 9. The shared layout loads the product catalogue

**Evidence:**
- HTML (before gzip) is 206 KB for cart, 280 KB for product detail, 540 KB for shop and **1.3 MB for `/ar/products`**.
- Mobile Chrome measured **1.1–1.3 s of blocking JavaScript** (TBT) on the products list.

**Cause:** the original `[lang]` layout fetched all products, then passed menu links and up to ten full bestseller records to the header. The original measurements do not establish that the whole catalogue was serialized on every page. The products grid still requires its own product data.

**Fix:** give the header and menu only what they show: names, slugs and one small image for a few items. Load search suggestions when the search opens.

**Expected gain:**
- HTML **−30–60%**, and render, serialize and gzip CPU down by a similar share (which helps #1 and #4).
- Mobile TBT **−0.3–0.8 s**, so pages respond to taps sooner.

**Effort:** medium (menu data shape plus tests).

---

## 10. Deploy builds run on the live server

**Evidence:** one storefront build on production (cached dependencies, fresh Next.js build) took 122 s, with:
- CPU at 100% for 38 of 40 measured seconds, and load 7.3;
- free RAM down to 2.7 GB, with **active swapping** (13,251 pages out);
- **disk 121% busy**;
- light shopper traffic **4–6× slower** (p95 0.64–0.96 s at 1 shopper/s).

A full deploy builds storefront, ERP and API, so expect **~4–5 minutes** of this per deploy, felt by all four projects.

**Fix:** build the images in GitHub Actions, push them to a registry (GHCR), and have the server only `pull` and `up`. The build-time values (`NEXT_PUBLIC_API_URL`, `STOREFRONT_BUILD_API_URL`, `STOREFRONT_REVALIDATE_SECRET`) become repository secrets.

**Expected gain:**
- **Removes ~4–5 minutes of a saturated, swapping server per deploy.**
- The server-side deploy drops to about **20–40 s** (pull plus restart).
- Safe to deploy during the day.

**Effort:** medium (workflow, registry access, deploy script).

---

## 11. Uploads are sent with `max-age=0`

**Evidence:** `/uploads/*` answers `Cache-Control: public, max-age=0`, so browsers re-check every image on every visit. The filenames carry a unique id (`…-3d9e590c-….png`), so a file never changes.

**Fix:** serve `/uploads` with `Cache-Control: public, max-age=31536000, immutable`, either in Express static options or in nginx.

**Expected gain:**
- Repeat visitors skip the re-check round trips (~0.05–0.2 s each on mobile, many per page).
- It lets a CDN (Cloudflare) cache uploads at the edge later, which takes that traffic off the server entirely.

**Effort:** tiny.

---

## 12. `orders.phone` has no index

**Evidence:**
- `EXPLAIN` on `orders` by phone gives a **full table scan**.
- Promo checks use it (`promos/promo-checkout.ts:126`, `promo-report.repository.ts:45`).

**Fix:** a migration adding `index(orders.phone)`.

**Expected gain:**
- Today, with 27 orders: none you'd notice.
- At 100k orders: each promo price check **~30–80 ms → <1 ms**, and no table-wide reads during a promo campaign.

**Effort:** tiny.

---

## 13. `auth_sessions` is never cleaned up

**Evidence:**
- 10,883 rows, **9,190 expired and 10,804 revoked**.
- It's the biggest table in the store database (3.5 MB of 6.3 MB).
- No code deletes from it.

**Fix:** a daily job (an API worker or a MySQL event) that deletes sessions that are revoked or expired for more than ~30 days.

**Expected gain:**
- Small for speed (session lookups by token are indexed).
- Mainly it stops unbounded growth (~10k rows in ~6 months, growing with users), keeps backups smaller, and removes stale refresh tokens (**security hygiene**).

**Effort:** tiny.

---

## 14. The shop page jumps while loading (layout shift 0.41)

**Evidence:** mobile layout shift is **0.41** on shop and 0.18 on products and offers lists. Google's "good" is under 0.1.

**Fix:** give hero/banner images and lazy-loaded sections fixed sizes or `aspect-ratio`, and reserve space for fonts and announcements.

**Expected gain:** layout shift **0.41 → under 0.1**. It stops mis-taps while loading, and it counts as a Google page-experience signal.

**Effort:** small (styling).

---

## 15. Duplicate category slugs (404 on bare links)

**Evidence:**
- **62 of 156** `/ar/category/<slug>` URLs return 404 without `?categoryId=`, 24 of them for categories with products.
- Slugs such as `oily-skin`, `body-lotion` and `curly-hair` repeat under different parents.

**Fix:** make slugs unique (for example `skin-oily-skin`), or have the category page fall back to the first slug match.

**Expected gain:** 62 broken shareable or indexable links → 0. That's an SEO and sharing issue, not a speed one.

**Effort:** small.

---

## 16. Storefront memory creeps

**Evidence:** +106 MiB in a 15-minute soak (608 → 714 MiB, cap 1,280 MiB).

**Next step:** watch the container's memory over a few days, for example in the nightly backup log or a simple cron. If it levels off, it's the cache. If it keeps climbing, it's a leak, and it would hit the cap and restart in days or weeks.

**Gain:** unknown until measured.

---

## 17. Capella HR's database spikes (neighbour, not Capella)

**Evidence:** during four unrelated tests, `capellahr-db-1` used **104–190% CPU** (up to ~2 cores) and the disk hit 53–87% busy, along with HR's API and attendance AI.

**Fix:** investigate in the Capella HR project (likely a scheduled job or attendance sync), or move HR to its own server.

**Gain:** removes random contention of up to ~2 cores that slows Capella and the others whenever it runs.

---

## Combined projection

| Stage | Healthy shoppers/s | Mobile first load | Page weight | Errors at peak | Deploy impact |
|---|---|---|---|---|---|
| **Today** (measured) | ~4 | ~7–8 s | 6.7–8.6 MB | 0.3–0.6% of orders | ~4–5 min saturated server |
| After A (quick wins) | ~4–5 | **~3–4 s** | **~1.8–3.6 MB** | **~0%** | Images no longer cold after deploys |
| After A+B | ~4–5, with logins no longer stalling the API | ~3–4 s | ~1.5–3 MB | ~0% | — |
| After A+B+C (static pages, lean HTML) | **~12–20** | **~2.5–3.5 s** | ~1–2 MB | ~0% | — |
| After D (CI builds) | same | same | same | same | **~20–40 s, light** |

Per stage, compared with today's:
- **About 3–5× the capacity, on the same 2-core server**, with no bigger VPS.
- Mobile first loads about 2× faster.
- No order errors at peak.
- Deploys that no longer slow all four projects.
