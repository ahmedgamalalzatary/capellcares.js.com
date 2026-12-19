# Capella Project Contract

This file describes what the Capella store, ERP, API and mobile app actually do today. It is mapped from the code (2026-12-19). When code and this file disagree, one of them is wrong: fix the code or update this file in the same change.

## 1. Stack and layout

- **Storefront:** Next.js (App Router), Arabic and English.
- **ERP:** Next.js (App Router), Arabic only.
- **API:** Express.js, one API for the storefront, the ERP and the mobile app.
- **Database:** MySQL 8, Drizzle ORM (schema, migrations, seeds). Migrations run in their own container before the API starts.
- **Mobile:** Expo / React Native. Early stage, not published (see section 17).
- **Monorepo:** pnpm workspaces and Turborepo.

```text
capellastore/
├─ apps/
│  ├─ storefront/   # customer site; routes under /[lang]
│  ├─ erp/          # staff app; Arabic only
│  ├─ api/          # Express API: /api/v1 (storefront, mobile) and /api/erp (ERP)
│  └─ mobile/       # Expo app
├─ packages/
│  ├─ shared/       # DTOs, Zod schemas, constants, i18n, pagination, shared UI and HTTP client
│  └─ database/     # Drizzle schema, migrations, seeds, DB client, test-database guard
├─ deploy/          # deploy, rollback, status, logs, cache warm-up, nginx files
├─ docker/          # API runtime image files
├─ loadtest/        # k6 load tests
└─ docs/            # this contract, scaling plan, Docker notes
```

### Boundaries

- The storefront and the ERP read and write data only through the API. Neither touches MySQL.
- The storefront has no ERP pages; the ERP has no customer pages.
- `apps/api` is organised by domain module: `addons`, `admin`, `ai-assistant`, `announcements`, `app-policy`, `auth`, `cart`, `catalog`, `checkout`, `collections`, `inventory`, `offers`, `orders`, `payments`, `promos`, `reviews`, `shared`, `shipping`, `shop-media`, `uploads`, `wishlist`. Shared services sit in `src/services`.
- The ERP is organised by feature (`src/features/<feature>`), with `shell`, `shared` and `infrastructure` folders. Features do not import each other. Offers and collections share one bundle editor (`features/bundles`).
- The storefront follows the same shape: `features`, `shell`, `shared`, `infrastructure`, `server`.
- Shared contracts (DTOs, Zod schemas, i18n dictionaries, pagination) live in `packages/shared`. The database package does not depend on it.
- Tests live outside `src`: API `tests/{unit,routes,services,modules,contracts}`; frontends `tests/{app,components,features,hooks,lib}`; mobile `__tests__` and `e2e`. The storefront also has Playwright browser checks against a stub API.
- Never merge `storefront`, `erp` and `api` into fewer apps without an explicit product decision.

## 2. API surface

The root router serves `GET /health` (checks MySQL with a 3-second timeout, `no-store`), `GET /app-config`, `/api/v1` and `/api/erp`. The Bosta webhook is mounted before the JSON body parser. Uploaded files are served from `/uploads`. Unknown paths answer 404 JSON.

### Storefront and mobile: `/api/v1`

Every route passes the locale middleware (`x-lang`) and the app feature-compatibility gate.

| Path | What it does |
| --- | --- |
| `POST /auth/signup`, `/login`, `/refresh`, `/logout` | Customer accounts and sessions |
| `GET /products`, `/products/:slug` | Product list (with `q` search) and product page |
| `GET /categories` | Category tree |
| `GET /offers`, `/offers/:slug` | Visible offers |
| `GET /collections`, `/collections/:slug` | Visible collections |
| `GET /addons?productId=\|offerId=\|collectionId=` | Live free add-ons of one item |
| `GET`, `PUT /cart` | Signed-in customer's saved cart |
| `GET`, `POST /wishlist`, `DELETE /wishlist/:entityType/:entityId` | Wishlist (login required) |
| `GET /orders`, `/orders/:id`, `POST /orders/:id/cancel` | Customer's own orders |
| `POST /checkout` | Place an order (needs `Idempotency-Key`) |
| `POST /checkout/price` | Price the cart on the server, with a promo code if given |
| `GET /checkout/shipping`, `POST /checkout/shipping/quote` | Delivery availability and quote |
| `GET /checkout/:checkoutId/status`, `POST /checkout/:checkoutId/retry` | Online payment status and retry |
| `GET /payments/paymob/methods`, `POST /payments/paymob/webhook` | Paymob methods and callbacks |
| `GET /reviews/:entityType/:entityId`, `POST /reviews`, `POST /reviews/prompt/claim` | Reviews |
| `GET /advices`, `/announcements`, `/shop-layout`, `/shop-media-sections` | Shop page content |
| `POST /ai-chat` | Ask Capella AI assistant (section 11) |

### ERP: `/api/erp`

- `/auth/login`, `/auth/refresh`, `/auth/logout` are public. Everything else needs a staff session.
- Each route needs one permission key (section 4). Staff management needs the `admin` role.
- Resources: `products`, `categories`, `offers`, `collections`, `discounts/bulk`, `promo-codes`, `addons`, `advices`, `announcements`, `shop-layout`, `orders` (list, detail, payment status, review flags, payment summary, reconciliation), `shipping` (overview, actions, bulk), `sales`, `reviews`, `staff`, `uploads`.

### App policy

`GET /app-config` returns the mobile release registry: current and previous release per platform, the recommended update and the minimum features a client must have. It comes from `APP_RELEASE_POLICY_JSON`, with a built-in prelaunch default. A client below the required release gets the reduced feature set instead of a broken one.

## 3. Security

- **Headers:** HSTS, a deny-all CSP for API responses, `X-Frame-Options: DENY`, `nosniff`; `x-powered-by` off.
- **CORS:** an allowlist (`CORS_ALLOWED_ORIGINS`), required in production; preflight cached for 24 hours.
- **Body size:** JSON up to 10 MB. Uploads parse their larger body only after admin auth and the upload permission pass.
- **Secrets:** JWT and revalidation secrets fall back to development values only outside production; production refuses to start without them.
- **Rate limits** (in memory, per IP unless noted):

| Action | Limit |
| --- | --- |
| Customer login, signup | 10 per 15 min per account key; signup also 40 per 15 min per IP |
| Staff login | 10 per 15 min |
| Refresh (customer and staff) | 30 per minute |
| Checkout | 20 per 10 min |
| Checkout status | 120 per minute |
| Checkout retry | 10 per 10 min |
| Shipping quote | 30 per minute |
| Cart pricing | 60 per minute |
| Promo code guesses | 30 per 10 min per IP, 20 per 10 min per account |
| AI chat | 20 per 10 min |
| Paymob and Bosta webhooks | 300 per minute each |

- **Passwords:** bcrypt, hashed and checked one at a time so a login flood cannot take both server cores.
- **Webhooks:** Paymob callbacks are HMAC-SHA512 checked with a timing-safe compare; Bosta callbacks need the `X-Bosta-Webhook-Secret` header.

## 4. Authentication and staff

### Customers

- Signup (name, email, password), login, and logged in straight after signup.
- No email verification, no forgot or reset password, no account deletion.
- A short-lived JWT access token (default 15 minutes, `JWT_ACCESS_TTL`) sent as `Authorization: Bearer`, plus a rotating refresh session (default 30 days, `JWT_REFRESH_TTL`) stored hashed in `auth_sessions`.
- Browsers get the refresh token as an httpOnly cookie (`capella_refresh`, `sameSite=lax`, secure in production). Mobile clients get it in the response body.
- Logout revokes the session at once.

### Staff (ERP)

- Staff accounts live in `admin_users`, each with a role (`admin` or `staff`), an active flag and its own permission set.
- The first admin is created at startup from `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME`. There are no built-in test logins.
- The staff refresh cookie is `capella_admin_refresh`.
- **Staff management** (admin role only): list, create, edit, deactivate, hard delete, and assign permissions. The admin can look up a staff member's password: it is kept AES-256-GCM encrypted (`password_encrypted`, key derived from the JWT access secret) next to the bcrypt hash; it is empty until the password is next set.
- **Permission keys:** `dashboard.read`; `products.{read,create,update,discount,soft_delete,restore,permanent_delete,toggle_status,stock_update}`; `categories.{read,create,update,soft_delete,restore,permanent_delete}`; `offers.*` and `collections.*` (read, create, update, soft_delete, restore, permanent_delete, toggle_status); `discounts.manage`; `promos.{read,create,update_status}`; `advices.{read,create,update,delete,toggle_status}`; `shop_media.{read,update}`; `orders.{read,update_payment_status}`; `shipping.{read,update_state}`; `reviews.{read,toggle_status,soft_delete,restore,permanent_delete}`; `sales.read`; `trash.read`.
- Keys carry their dependencies (for example `products.update` also grants `products.read`; `promos.create` needs read on products, categories, offers and collections). The catalog is synced to the database at startup.
- Free add-ons and uploads have no keys of their own: they use the owning page's permission (for example a product add-on needs `products.update`).
- No general audit log. Only promo code status changes are recorded (`promo_code_events`).

## 5. Languages

- Storefront: `ar` and `en`, every page under `/[lang]`. `/` and any path without a language go to the default language, **English** (`defaultLanguage = "en"`).
- Static text: `packages/shared/src/i18n`. Dynamic content is stored in both languages and the API picks one by `x-lang`. Missing English may fall back to Arabic.
- ERP DTOs keep both languages; the ERP UI is Arabic only (Latin digits).
- Search follows the language of the query, not the page: Arabic letters search the Arabic name, anything else the English name, and both always search the keywords.

## 6. Catalog

### Categories

- A tree of any depth (`categories` plus a closure table `category_paths`). Slug made once from the English name, unique among siblings, never changed.
- Each category may have an image. Main (root) categories also have an Arabic and an English shop picture for the shop page's category tiles.
- Manual order, saved. Soft delete, restore, permanent delete.
- A category with products (in it or below it) or with live child categories cannot be deleted; the ERP says to move them first.
- An empty category (no visible product in it or below) is hidden from menus, and its page shows "coming soon".
- `All`, `New` and `Bestseller` are not categories.
- Category pages use `/[lang]/category/<slug>-<id>`. Old links with `?categoryId=` or `?id=` get a 308 redirect to the new form.
- The starting tree is seeded by `packages/database/src/seeds` (section 19).

### Products

- One product is one item family, in exactly one category. Variants are sizes only.
- Fields: SKU (required, unique), slug (made once from the English name, never changed), Arabic and English name, buying price (never sent to the storefront), keywords (multi-line box), Arabic and English description, ingredients, how to use and precautions (labelled "Precautions / احتياطات"), YouTube link, main image, Arabic and English hover image, ordered media list (images per language, or a video), `isNew` and `isBestseller` flags, status `active` / `inactive`, soft delete.
- **Going live:** a product can only be made active with an Arabic name, an English name, a category, at least one image, at least one keyword and at least one size. Incomplete products are saved as inactive.
- The main image is the first image in the media list.
- Manual order within a scope (root, category).
- A product cannot be soft- or hard-deleted while one of its sizes is in an offer or collection, or after it has been sold.
- Empty info tabs are hidden on the product page.

### Sizes (variants)

- Each size has its own selling price, stock (whole number, never negative) and optional sort order.
- Stock is edited as a number. No stock history.
- A size at 0 cannot be added to the cart. An active product whose sizes are all sold out stays visible and is marked out of stock.
- A size can carry one timed sale (percentage or fixed, start and end, on or off). The sale is copied onto order lines when bought.
- Removing a size that is in an offer is blocked. A removed size that was sold is soft deleted (kept for order history); one never sold and in no offer is deleted.

### Offers and collections (bundles)

- Both are fixed-price bundles of specific sizes with quantities, bought as their own items, each with its own page, slug, image, hover images, media list, YouTube link, rating and reviews.
- Each belongs to exactly one root category. Offers made before categories existed were turned off and never reach the storefront.
- Status (`active` / `inactive`) and visibility (`visible` / `hidden`). Only active, visible, non-deleted bundles show, including when out of stock (shown as sold out, not buyable).
- **The bundle price must be below the sum of its parts.** It can only go live with names, category, image and a price above 0.
- Optional timed bundle sale (percentage or fixed).
- Buyable only when every size has enough stock; buying takes each size's quantity times the number bought.
- Manual order, soft delete, restore, permanent delete (refused while orders or links still point at it).

### Related items

Products, offers and collections can be linked to each other in a set order. The ERP manages the links; the storefront shows them on item pages.

### Sales (ERP "Discounts")

- Per size: a sale on the product's discount page (`products.discount`).
- Bulk: apply one sale to many sizes, offers and collections at once, chosen by category, product, offer or collection, in a step-by-step page (`discounts.manage`).

### Free add-ons

- Buying a trigger (a whole product, one size, an offer or a collection) adds a free product size at 0.
- Each add-on has a quantity, a mode (`per_unit`: that many for each unit bought; `per_order`: once), start and end dates, and on/off.
- Managed on the product, offer or collection page in the ERP (with live product search). An add-on stays with the page it was made on.
- The item page shows "Free gift with this item" and until when.
- At checkout the server adds earned add-ons as their own 0-priced lines (`is_addon`) when in stock beyond what the cart takes. An add-on that is out of stock is named but not given.
- **A promo code and add-ons never combine:** applying a code replaces all add-ons, and the storefront asks before it does.
- Add-ons stay with the customer on returns.

## 7. Storefront

### Pages

| Route | Page |
| --- | --- |
| `/[lang]` → `/[lang]/shop` | Shop page (home) |
| `/[lang]/products` | All products. Search and category in the URL are applied in the browser, so every filtered URL is the same cached page |
| `/[lang]/products/[slug]` | Product page |
| `/[lang]/new`, `/[lang]/bestsellers` | Curated lists from the product flags |
| `/[lang]/search` | Search results |
| `/[lang]/category/[slug]` | Category, including everything below it |
| `/[lang]/offers`, `/[lang]/offers/[slug]` | Offers |
| `/[lang]/collections`, `/[lang]/collections/[slug]` | Collections |
| `/[lang]/cart`, `/[lang]/checkout`, `/[lang]/checkout/payment-result` | Buying |
| `/[lang]/orders`, `/[lang]/orders/[id]` | Customer orders (login) |
| `/[lang]/wishlist` | Wishlist (login) |
| `/[lang]/login`, `/[lang]/signup` | Accounts |
| `/[lang]/about`, `/[lang]/contact` | About, contact |
| `/[lang]/privacy-policy`, `/terms-conditions`, `/terms-of-sale`, `/returns-refunds`, `/shipping-handling` | Legal pages |
| `/[lang]/get-app` | "App coming soon" (not indexed), where the footer's store badges lead |
| `/checkout/payment-result` | Paymob return; sends the customer to the page in their checkout language |
| `/robots.txt`, `/sitemap.xml` | Built from catalog data |
| `/api/health`, `/api/revalidate`, `/api/suggestions` | Health, cache refresh from the API, bestseller suggestions (top 10) for the search box |

### Shop page

- From under the header down to the advices, the page is one ordered list set in the ERP (section 13). The announcement bar, header and advices stay fixed.
- Section types: built-in (main category tiles, offers, collections, bestsellers, new), a category row (the newest 12 live products of a category and everything below it, titled and linked to the category page), and picture sections.
- A shop that never set a layout shows the built-in sections in their usual order. The first picture section loads its image first.

### Browsing and cards

- Product cards: image slider with arrows, swipe only on touch and small screens (never inside sideways-scrolling rows), hover image, price range when sizes differ, gold sale ribbon with inline sale price, offer badges.
- Product page: breadcrumb, media gallery with lightbox, arrows and an endless loop (galleries scroll with the page), video, sizes, offer badges, free add-on note, "complete the set", related items, reviews.
- **Complete the set:** on a product page, a collection that includes this size is offered with its saving. Ticking its other items turns the matching cart units into one collection line; unticking restores the single items.
- Filters: category (with everything below it) and price range. Sorting: default, newest, price up, price down, name. Both run in the browser while the catalog is small.
- Search: server search by `q`, plus the same match in the browser so the header search and the grid agree. Results as a grid with a columns toggle. Category chips in the search screen.
- Accepted payment logos and a cash-on-delivery icon in the footer.
- Favicon and branded home title.

### Ask Capella panel

- One panel with two tabs: **Search** (catalog keyword search shown as a chat) and **Ask AI** (section 11). Ask AI is the default tab; the last tab is remembered.
- Full screen on phones, a floating panel from small screens, and a resizable column docked beside the page on wide screens (the page narrows). It stays open across page refreshes.

### Cart

- Works for guests and signed-in customers. Always kept in local storage.
- Signed-in customers also sync to the server cart (`PUT/GET /api/v1/cart`), one upload at a time. On sign-in, only local additions the server has not seen are merged. Lines from a different account on the same browser are never merged.
- Cart items use size IDs, offer IDs and collection IDs. Lines are pruned against the live catalog.
- Limits: at most 999 of one line and 200 lines.
- The cart is cleared after a successful online payment.

### Wishlist

Signed-in customers only; stored in the database; holds products, offers and collections. A guest who taps it gets a note and a link to login.

### Contact

The contact page has a form with image attachments, **but there is no contact API yet**: sending only shows a success message. Nothing reaches the store.

### Caching

- Public pages are cached by Next.js (rebuilt at most once a minute) and by nginx (pages for 20 seconds, plus an image cache).
- ERP catalog changes call the storefront's `/api/revalidate` (with `STOREFRONT_REVALIDATE_SECRET`) and drop the AI catalog cache.
- Cart, checkout, orders, wishlist, login and signup page frames are also cached; their data loads in the browser.
- Only search, payment result and the health route are always rendered fresh.
- Links in menus, tiles, cart and search chips do not prefetch category or product pages.

## 8. Checkout

### Inputs and rules

- **Payment:** cash on delivery or Paymob (cards and Egyptian mobile wallets). No saved cards, no other gateways.
- **Customers:** guest or registered. Guests may check out even with an email that has an account; no account is made.
- **Required:** full name, phone (Egyptian format; stored as `+20…`), email, governorate, city/area, address line, building/apartment, payment method, items. **Optional:** notes. When carrier delivery is on, the address is picked as city, zone and district from Bosta's list.
- Currency is EGP only. No tax or VAT.
- The server prices everything from the database and ignores prices sent by the browser.
- Every checkout needs an `Idempotency-Key`; repeating it returns the same result. The same key with another code or another total is refused, not replayed.
- Items: sizes, offers and collections; at most 999 of a line and 200 lines.

### Pricing flow

1. The storefront asks `POST /checkout/price` for the cart total (with any code) and shows exactly that.
2. When delivery is on, it gets a quote (`POST /checkout/shipping/quote`). The quote's price, ID and parcel size are saved on the order and never changed later. The server works the quote out again on submit and refuses a mismatch.
3. Submit creates the order (cash) or a checkout session (online).

### Cash on delivery

- The order is created straight away with payment status `pending`.
- A registered checkout is linked to the customer.
- Stock is checked and taken in the same transaction (deadlocks are retried in stock order).

### Online payment (Paymob)

- A checkout session snapshots the cart, reserves stock and moves `open → payment_pending → completed / failed / expired`.
- Each session allows up to 3 payment attempts; the Paymob link lasts 30 minutes.
- The storefront polls `GET /checkout/:id/status`. An unpaid session can be retried while its stock is still reserved. Retry is refused while an earlier attempt still has an unresolved payment, so a customer is never charged twice.
- Paymob's smallest payment is EGP 10; a cheaper non-free total must use cash on delivery.
- An order whose total is 0 (because of a code) is created straight away, without Paymob.
- Expired sessions give their stock back, in small batches, each checked under its own lock. A session with payment evidence that arrived but is not yet processed keeps its stock.

### After the order

- Staff get a WhatsApp message for every new website order (order code, customer, items, delivery, total, how it is paid, ERP link), through the store's OpenWA container. It is sent after the order is saved and can never fail or slow checkout. It is skipped until `OPENWA_URL`, `OPENWA_API_KEY`, `OPENWA_SESSION_ID` and `STAFF_WHATSAPP_NUMBER` are set.
- Every order gets a readable code `ABCD-123` (four letters from the order ID plus the ID). A temporary `PEND-…` code exists only inside the creating transaction.

## 9. Promo codes

- **Who:** signed-in customers only. A guest's code is kept and applied after login. One code per order.
- **Benefits, combinable in one code:** percentage off (with an optional cap), a fixed amount off the eligible total once, free delivery (the store pays the carrier), and a free gift (a size, offer or collection, with quantity).
- **Eligibility:** the whole store, or chosen categories (sub-categories included), products, sizes, offers and collections, with exclusions. A product inside an offer or collection is not eligible through it.
- **Rules:** schedule (Cairo time in the ERP), status (`active`, `paused`, `stopped`), order amount range on the cart as shown, minimum eligible pieces, maximum discounted pieces (most expensive first), total uses and uses per customer (by account or phone), first order only, and a private customer list.
- **First order only** means no earlier order by that account or that phone, cancelled, denied and expired ones included, across every first-order code.
- The code applies to the original price and replaces a sale on the pieces it discounts. The customer confirms the exact new line prices before the code counts, and again whenever they change.
- **Money:** each line keeps `unit_price` = original price, `line_total` = what is paid and `promo_discount_amount` = the code's share, so every total, Paymob, Bosta and cash check stays the same. Worked in piastres so the line shares add up exactly. The gift is its own line at 0 (`is_promo_gift`) and never counts toward any rule.
- **Free delivery:** the quote keeps the carrier fee and charges the customer 0; the absorbed fee is saved on the order (`promo_shipping_waived_cents`). It only applies while carrier delivery is on.
- **Counting uses:** under a row lock on the code. Cash orders count when placed. An online checkout holds a use while the customer pays (a second checkout is told the code is "in use", not "used up"). A use goes back when the order is denied, expires or finishes cancelling, and when an online payment fails, expires or is fully refunded before the order exists. A late online payment is honoured when its stock is still free.
- A code that makes the order 0 is accepted, but delivery waits for staff review (`promo_free_review` flag).
- **Codes are never edited or deleted.** Staff can pause, resume, stop or duplicate as new. Each status change is recorded.
- **ERP:** list, create (with a customer picker for private codes), detail with a report (uses, money, customers, orders, health), and dashboard items (free orders waiting for review, codes ending within a week).
- Guessing is rate-limited (section 3). Re-checking the same saved code is not counted as a new guess.

## 10. Payments (Paymob)

- Card and wallet integrations, test or live mode (`PAYMOB_MODE`). An integration is only used once its "confirmed" flag is set.
- Callbacks are HMAC-checked, written to a durable inbox (`paymob_callback_inbox`) before any processing, and processed once even when Paymob sends them again. Only signed fields are trusted; the transaction ID is a hint until checked by an inquiry call.
- A background worker processes the inbox; a reconciliation worker asks Paymob about attempts whose callback never arrived (up to 8 tries with back-off). Staff can requeue a callback from the ERP reconciliation page.
- Two separate statuses per order: the staff-facing `payment_status` (`pending`, `accepted`, `denied`) and the provider's `provider_payment_status` (`pending`, `succeeded`, `failed`, `partially_refunded`, `refunded`, `voided`).
- Paymob payment status is managed by Paymob. Staff may only move such an order to `denied`, which cancels it and returns stock. A paid Paymob order cannot be denied unless it has been refunded at Paymob.
- Refunds from Paymob are recorded on the order (`refunded_amount_cents`).

## 11. Ask Capella AI assistant

- `POST /api/v1/ai-chat` with the conversation (up to 20 messages; only the last 10 go to the model; a question is at most 1,000 characters, a reply at most 2,000).
- Uses any OpenAI-compatible provider set by `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, `AI_THINKING`, `AI_TIMEOUT_MS`. Without them it answers 503 "not available".
- The model can call four tools: `search_catalog`, `get_item`, `list_categories`, and `get_cart` (only for a signed-in customer).
- The catalog it searches is cached for 60 seconds and dropped on every ERP catalog change. Search handles Arabic prefixes and suffixes, ranks names above categories above text, and knows sale prices.
- Each question has a 55-second budget, with the last 25 seconds kept for the answer.
- Replies come with product cards (add to bag from the card), up to 3 follow-up suggestions and, when relevant, customer-service buttons. Offers come first. It does not guess how to use a product.
- When the browser asks for a stream (`application/x-ndjson`), it gets live progress lines, then the answer.
- The panel has a "New chat" button.

## 12. Orders, shipping and reviews

### ERP orders

- List, paged 20 rows at a time on the server, newest first; search by email, name, phone or order code; filters by status and dates.
- Detail: customer and account, full address, notes, items with snapshots and sizes, original and sale prices, code savings, totals, refunds and net after refunds (in piastres), Cairo times, the 96-hour deadline.
- Paymob detail: transaction and order references, method, test or live, integration and merchant references, the linked attempt. Payment keys are never sent.
- Cash orders: staff with `orders.update_payment_status` change payment status. When carrier delivery handles the order, the delivery flow manages it instead.
- **Review flags** (`address_review`, `expiry_review`, `refund_review`, `amount_mismatch`, `custody_review`, `cancellation_pending`, `untouched_paid`, `promo_free_review`) show as alerts for every staff member; closing one marks it resolved for everyone without changing the order.
- **96-hour rule:** an order nobody touched within 96 hours of creation raises a flag (paid) or expires (unpaid cash). The deadline is fixed and never extended.

### Customer orders

- List and detail, with delivery progress, returns and exchanges, and refund status.
- A registered customer can ask to cancel their own order while it is still possible (not already cancelling, not denied, not partly refunded, no pending edit, and the carrier allows it). Delivery and payment status are read only.

### Shipping (Bosta)

- Turned on with `BOSTA_ENABLED`; sending, syncing, cancelling and editing each have their own switch and settings. The API refuses to start with an invalid active setup.
- **Before any write:** cash to collect is at most EGP 30,000 (prepaid orders collect 0, so they are never refused), and the address line must be longer than 6 characters.
- **Parcel size:** small, medium above EGP 7,000, large above EGP 20,000 (value of the cart before the code, plus any gift).
- Orders with delivery are queued as shipping work items; a worker sends them to Bosta (up to 8 tries). Other workers sync states and process cancellations.
- States are normalised (`created`, `picked_up`, `in_transit`, `delivered`, `returned`, `cancelled`, `exception`) and kept next to the staff `manual_state` history (`preparing`, `ready_for_pickup`, `printed`, `delivered`, `returned`). "Returned" comes from the carrier, not from staff.
- Each parcel is bound to its Bosta account, environment and tracking number; returns and exchanges are proven to belong to the original.
- Finished parcels get one follow-up check after 24 hours and then stop being polled.
- **ERP shipping page** (paged, searched, filtered and sorted on the server): create, retry, reconcile, edit a shipment, record a manual state, request cancellation, resolve flags, bulk actions.
- Cancelling returns stock once and handles refunds; only a completed cancellation gives the promo code use back.

### Reviews

- A customer can review a product, offer or collection from their own registered order once its payment is accepted (and it is not cancelled). One review per customer per item.
- Rating 1 to 5; comment 3 to 1,000 characters (checked by the database).
- The storefront lists active reviews and ratings, and asks eligible customers to review (each prompt shown once per customer and order).
- ERP: list (paged on the server), turn on/off, soft delete, restore, permanent delete.

## 13. Shop content (ERP → Shop media)

- **Page layout:** the ordered list of shop sections, saved as a whole (`GET`/`PUT /api/erp/shop-layout`, at most 100 rows). Built-in sections and categories at most once each; picture sections any number. No on/off switch: a removed built-in section can be added back. At least one section. A category in the trash is flagged and blocks saving until changed.
- **Picture sections:** on/off, items with Arabic and English desktop and mobile pictures, and a target (shop, new, bestsellers, products, a product, offers, an offer, collections, a collection, or a category).
- **Announcement bar:** ordered Arabic and English lines, each on/off, plus an on/off for the whole bar.
- **Advices:** video tips with Arabic and English title and description, on/off and manual order, shown at the bottom of the shop page.
- Recipes, socials and branches: not built.

## 14. ERP modules

| Module | What it covers |
| --- | --- |
| Dashboard | Daily overview: attention strip (everything waiting on staff), sales pulse (revenue, trend, chart, how orders were paid), top 5 sellers and in-stock products with no sales in 30 days, stock alerts (sold out or 5 or fewer left, best sellers first), sales ending within a week, catalog completeness score, promo items, a "new" menu |
| Products | Create, edit, on/off, sizes, stock, sale per size, flags, media, hover images, related items, free add-ons, order, delete / restore / permanent delete |
| Categories | Tree with folding, create, edit, order, images and shop pictures, delete rules |
| Offers, Collections | Shared bundle editor: sizes and quantities, price, bundle sale, media, related items, free add-ons, order, on/off, visibility, delete |
| Discounts | Bulk sales wizard |
| Promo codes | Section 9 |
| Orders | List, detail, payment status, review flags, Paymob reconciliation |
| Shipping | Section 12 |
| Sales | Sales totals and sold-items list, worked out in MySQL; bundles counted by what was sold |
| Reviews | Moderation |
| Shop media | Page layout, picture sections, announcements |
| Advices | Video tips |
| Staff | Admin only (section 4) |
| Trash | Deleted products, categories, offers, collections and reviews; restore or delete for good |

- Lists are paged 20 rows at a time, with a pagination bar that remembers the page in the address and the session.
- Light theme by default, with a theme menu. Toasts sit at the bottom corner.
- A page the person has no permission for shows one shared "no permission" screen.

## 15. Media uploads

- The ERP sends files as base64 to `POST /api/erp/uploads`; the API stores them in its uploads folder (a Docker volume) and serves them from `/uploads`. `HOSTINGER_PUBLIC_BASE_URL` can override the public base URL.
- Up to 20 MB by default (`UPLOAD_MAX_BYTES`). PNG, JPG, WEBP images and MP4, WEBM video (`UPLOAD_ALLOWED_MIME_TYPES`).
- The upload needs the permission of the page it is for (sent as `x-capella-upload-context`).
- Replacing an image changes the reference; old files are removed when the owning record is permanently deleted. The storefront keeps optimised images in its own volume.

## 16. Deletion and visibility

- Soft delete for products, categories, offers, collections and reviews. Deleted items leave the default lists and appear in Trash, where they can be restored or deleted for good. Permanent delete is refused while orders, offers or collections still point at the item.
- Size removal: section 6.
- The storefront shows only active, visible, non-deleted items. Visible bundles still show when sold out.

## 17. Mobile app

- Expo app "Capella Care" (`com.capellacare.app`, version 1.0.0), using the same API and shared contracts.
- Built so far: the foundation (API client, token store with native refresh token, cart and cart lines, language, media, saved storage, release policy and update prompts) and a home screen listing products with a language switch. Checked in a browser preview with Playwright.
- **Not published.** The storefront's `/get-app` page says it is coming soon.

## 18. Running it

- **Containers** (Docker Compose): `capella-mysql` (768 MB), `capella-migrate` (runs migrations, then stops), `capella-api` (768 MB), `capella-storefront` (1,536 MB), `capella-erp` (384 MB), `capella-openwa` (512 MB, WhatsApp gateway). Volumes for MySQL data, uploads, storefront images and the WhatsApp session.
- **API background workers:** Paymob callbacks, Paymob reconciliation, checkout expiry, shipping dispatch, shipping sync, shipping cancellation. On shutdown the API stops them and finishes within 25 seconds.
- **Deploy** (`deploy/`): `deploy.sh` builds and replaces the chosen services and keeps the previous image of each; `rollback.sh` switches back to it without rebuilding; also `status.sh`, `logs.sh`, `warm-cache.sh` (fills the page cache after a deploy) and the nginx files with `nginx-apply.sh`. Server details live in the git-ignored `deploy/deploy.env`.
- **Load tests:** k6 scripts in `loadtest/`.
- Settings are listed in `.env.example`.

## 19. Starting category tree

Seeded by `packages/database/src/seeds`.

- **Body Care:** Body Lotion, Body Mist, Body Oils, Body Cream, Body Butter, Hand Care, Foot Care, Body Scrub, Bubble Bath, Body Wash & Shower Gel
- **Skin Care:** Skin Serum, Skin Oils, Skin Cream, Barrier Cream, Exfoliators & Peels, Cleansers & Toners, Face Masks, Eye Care, Lip Care, Skin Treatments, Skincare Routines, By Skin Type (Oily, Dry, Combination, Sensitive, Normal)
- **Hair Care:** Hair Serum, Hair Oils, Hair Masks, Hair Tonic, Shampoo, Conditioner, Hair Treatments, Hair Routines, By Hair Type (Dry, Oily, Frizzy, Damaged)
- **Makeup:** Foundations & Concealers, Lips, Eyeliners & Eyebrows, Cheeks, Bronzing
- **Fragrances:** For Her, For Him
- **Accessories & Tools:** Body, Skin, Hair
- **No sub-categories:** Men's, Kid's, Organic Oils, Soap, Candles, Fresheners

## 20. Not built (on purpose or not yet)

- Forgot or reset password, email verification, account deletion.
- A working contact form (the page only shows success).
- General audit log (only promo code events are recorded).
- Supplier management, purchase orders, accounting, reports beyond the dashboard, sales and promo report.
- Tax / VAT, barcodes, buying-price history, stock movement history.
- Variants other than size.
- Saved customer addresses.
- Delivery time estimates (quotes give price and size only).
- Recipes, socials, physical branches.
- Published mobile apps.

## 21. Open questions

- Whether delivery time estimates should be added to shipping quotes.
- Whether the contact form should send messages (and where).
