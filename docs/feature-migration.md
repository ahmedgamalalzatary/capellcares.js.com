# ERP and storefront feature migration

Both apps will use feature folders for business behavior, thin Next.js route adapters, an application shell and a small infrastructure layer. App-specific reusable code stays in each app’s shared directory. Cross-workspace contracts remain in `packages/shared`.

| Workspace | Architecture | Implementation | File map | Proposed moves |
|---|---|---|---|---:|
| [ERP](#erp-migration-plan) | [Target structure](#erp-target-model) | [E0–E11](#erp-implementation-sequence) | [270 paths](#erp-file-map) | 128 |
| [Storefront](#storefront-migration-plan) | [Target structure](#storefront-target-model) | [S0–S13](#storefront-implementation-sequence) | [318 paths](#storefront-file-map) | 225 |

Start with ERP. Verify its published data against the existing storefront before migrating storefront. Each file map is anchored to commit `fd71af73`; the baseline section records the counts and checks at that commit. The final enforcement phases E11 and S13 have no additional original files to move.

## Inside a feature

Create only the folders the feature uses. Keep a simple feature flat until grouping files makes it easier to navigate.

```text
src/features/<feature>/
  screens/       feature-level views used by route adapters
  components/    UI owned by this feature
  hooks/         state and interaction logic
  api/           feature-specific requests using shared transport
  state/         providers and persistent state when needed
  lib/           calculations, transformations and validation
  types.ts       feature-local contracts
  tests/         focused behavioral tests
```

Keep route and cross-feature tests at workspace level. Use named imports across features and keep server-only loaders out of client imports.

## Baseline (E0/S0) · `fd71af73`

Recorded before any move. This replaces the `47697f45` figures quoted in the review sections below; import-site totals will be recomputed by the migration tool at E1/S1.

| Check | ERP | Storefront |
|---|---|---|
| Tracked paths | 270 (174 `src`, 85 under `tests` incl. setup) | 318 (181 `src`, 109 under `tests` incl. setup/helpers) |
| Route files | 35 (34 pages, 1 route handler) | 34 (31 pages, 3 route handlers) |
| Vitest | 84 files · 573 tests, 0 failed | 106 files · 800 tests, 0 failed |
| Typecheck | exit 0 | exit 0 |
| Lint | exit 0 | exit 0 |
| Production build | exit 0 | exit 0 |
| Browser | no checked-in project | 13 Playwright cases passed |
| `@/*` alias | `./src/*` in `tsconfig.json` and Vitest | same |

Commands: `pnpm --filter @capella/<app> run test|typecheck|lint|build`; browser: `pnpm --filter @capella/storefront run test:e2e`.

Known baseline noise: Vitest logs expected stderr from failure-path tests (trash, products, shop page, media gallery, search overlay) and jsdom logs `Not implemented: navigation to another Document`. Neither is a failing test.

**ERP access matrix — automated evidence**

| Case | Evidence at baseline |
|---|---|
| Admin | `tests/components/admin/permission-gate.test.tsx` (shell nav), `tests/components/providers/admin-auth.test.tsx` (refresh) |
| Staff read-only | `tests/lib/store/core.test.ts` — preloads only permitted datasets; `tests/features/orders/orders-page.test.tsx` |
| Staff without read | `tests/features/orders/orders-page.test.tsx` — 403 state, no orders request; `permission-gate` forbidden message |
| Expired session | `tests/components/providers/admin-auth.test.tsx` — signs out when refresh fails |
| Permission change | `tests/lib/store/core.test.ts` — applies changes on the next protected interaction without re-login |
| Failed preload | `tests/lib/store/core.test.ts` — keeps unrelated authorized datasets when one request fails |
| Login redirect | **Gap** — no dedicated test; verify during E3 |

**Browser baseline and gaps**

Storefront Playwright covers shop navigation, row scrolling, touch gestures and overlays (13 cases) against the production build and stub API on ports 3005/4100. Category, product, search and checkout are covered by Vitest but **not** by checked-in browser specs in both locales; record manual en/ar checks when those features move in S7/S8/S11. ERP has no checked-in Playwright project (E3 scope).

## ERP migration plan

**Finish the feature structure already in place.** Keep the 16 existing feature owners. Move route orchestration into feature screens, isolate the session and store, and give the alert shown throughout ERP its own small owner. Start with categories as the first full route migration. It exercises permissions, tree ordering, uploads and persistence without first having to redesign checkout or fulfillment.

[Open the complete ERP file map](#erp-file-map) · [Compare storefront](#storefront-migration-plan)

### ERP Review and scope

Snapshot `fd71af73` under `apps/erp`. The map covers all 270 tracked paths, including 174 source files, 84 test files, setup, configuration, design references and the public logo. The proposed 128 path changes comprise 72 source moves and 56 test moves. New files below are additional. The map counts the initial move of a file even if a later phase splits it.

I traced literal local imports, exports, dynamic imports and Vitest references with the TypeScript parser. There are 1,196 sites including 147 Vitest mock/helper sites. The counts include types. I inspected representative runtime paths and ran Vitest directly. **84 files and 573 tests passed** in the local baseline. This is an architecture review. It does not certify production behavior, every rendering branch, browser interaction or build output.

#### What drives the sequence

| Observed source | Problem and decision |
|---|---|
| [Store access](../apps/erp/src/lib/store/index.ts) and [store core](../apps/erp/src/lib/store/core.ts) | 33 source files and 36 test files directly reference the access module. Its lazy singleton, useSyncExternalStore subscription and ensureLoaded behavior must survive. The 503-line core coordinates permission-filtered preload, auth changes, focus refresh and writes. Split responsibilities behind the same object. |
| [API client](../apps/erp/src/lib/api/client.ts) | 30 source and 32 test files refer to one client that also holds admin tokens, user state and listeners. Duplicating the state during a move can make a successful login invisible to requests. |
| [Admin shell](../apps/erp/src/components/shell/admin-shell.tsx) and [forbidden page](../apps/erp/src/components/admin/permission-gate.tsx) | The shell already renders order alerts. Order details and the forbidden page render the shell. A broad orders export imported by the shell would create a dependency back into screens. Extract the alert surface first. |
| [Bulk discounts](../apps/erp/src/app/discounts/page.tsx), [categories](../apps/erp/src/app/categories/page.tsx) and [product discount](../apps/erp/src/app/products/%5Bid%5D/discount/page.tsx) | About 340, 282 and 253 lines respectively. URL ownership and business ownership diverge. Both discount flows belong to discounts. |
| [Products list hook](../apps/erp/src/features/products/hooks/use-products-page.ts) and [dashboard promo card](../apps/erp/src/features/dashboard/components/promo-attention.tsx) | A hook imports sort definitions from a table. Dashboard imports a formatter from a promo screen. Move those values into small model modules so a nonvisual caller need not import a view. |
| [Pagination](../apps/erp/src/hooks/use-paginated-list.ts) and [sales](../apps/erp/src/app/sales/page.tsx) | Local sorting, persisted list state and server page fetching have different responsibilities. Sales uses both store totals and remote order pages. Preserve both data sources. |

### ERP Target model

All paths below are relative to the ERP workspace, or relative to `src/` when starting with a source directory. A folder is created only with its first real file.

```text
src/
  app/                    URL adapters, root layout, redirects, health, global CSS
  shell/                  AdminShell, forbidden page, toaster, theme menu
  features/
    auth/                 provider and login screen
    order-alerts/         global review flag notification and titles
    categories/ advices/ products/ discounts/ addons/
    bundles/ offers/ collections/ promos/ shop-media/
    dashboard/ sales/ orders/ shipping/ reviews/ staff/ trash/
  shared/
    components/           ui, admin, forms
    catalog/              reusable category, stock, slug and related-option helpers
    hooks/ lib/ theme/
  infrastructure/
    api/ session/ store/
tests/                    route, integration, configuration and shared tests
```

- Route modules own Next exports, params, redirects, invalid-ID handling and metadata. Client state stays inside a client screen or hook. Keep an existing client route wrapper until the extracted child works. Changing the server/client boundary is a separate decision.
- A screen may compose the shell, permission gate, feature modules and approved public siblings. A form, table or pure helper must not import a route. Shell may consume auth and order-alerts only. Keep the provider above the shell. Do not wrap an already wrapped denied screen twice.
- Keep `shared/lib` and `shared/catalog` independent of features. Infrastructure may import pure shared functions and the existing error adapter. Shared UI may use narrowly scoped infrastructure adapters for media and remote lists. Never let those adapters depend on the UI that uses them. Split the toast adapter from error parsing if extracting lower-level transport.
- Cross-feature contracts are named modules. Offers and collections consume bundle form, list hook and config types. Addons consumes discount math. Dashboard consumes promo reporting and order-alert titles. Orders consumes shipping actions and labels. Extraction of screens will also expose edit-page use of addons. Other new edges require a named consumer and a cycle check. Never re-export a whole feature through an index.
- Keep domain DTOs, validation, price helpers and API-base resolution in `@capella/shared`. Keep admin permission checks, toast handling, session state, table state and ERP labels local. Do not copy shared package code into either web app.
- Tests live only under `apps/erp/tests`, mirroring the source path under `src` exactly: `src/features/products/lib/product-sort.ts` → `tests/features/products/lib/product-sort.test.ts`, `src/app/products/page.tsx` → `tests/app/products/page.test.tsx`. Never place a test under `src`. Keep route tests importing real page adapters in `tests/features`, even if similarly named unit tests move. Preserve `tests/setup.ts`, shared package smoke tests and config tests. When a page test exercises both wrapper and screen, retain a route case before adding a focused screen test. Avoid tests that merely inspect import paths.

### ERP Implementation sequence

Use the matching section in the file map for each phase. Original locations identify the files. Each numbered slice can be checked separately. Move imports and mocks with the producer, including callers assigned to later phases. Split behavior changes from renames. Finish one phase and verify it before starting the next.

#### E0 · Establish the baseline

[Files for E0](#e0)

1. Refresh the map against the implementation commit. Record tracked and newly added files, routes, test discovery, existing warnings and current builds. Confirm `@/*` maps to `src/*` in TypeScript and Vitest.
2. Record the access matrix for admin, staff with read only, staff without read and expired session. Capture login redirect, orders list, forbidden screen, failed preload and permission change. Use disposable accounts and local data.
3. Keep health, root CSS, fonts, public URLs, design documents, Next and PostCSS settings at their current paths. Keep the root redirect in `app/page.tsx`. No dependency or workspace changes are required for file moves.

**Exit** · Every currently discovered test has a home and the baseline identifies any pre-existing failures.

#### E1 · Shared presentation and pure helpers

[Files for E1](#e1)

1. Move utils, formatting, arrays, errors, theme and theme boot code first. Move category-tree, slug, stock and related-options into shared catalog. Preserve error status, body and duplicate-toast behavior. Keep theme boot usable before hydration.
2. Move UI primitives together with the direct callers in the map. Then admin list controls, stepper, pagination, sorting, reorder and wizard helpers. Leave the network-bound thumb, field uploads, permission gate and shipping actions for their assigned phases.
3. Update `components.json` aliases to `@/shared/components`, `@/shared/components/ui` and `@/shared/lib/utils`. Retain the CSS path and RTL setting. Check tests/shared-ui and generated-component imports.

**Exit** · Table sort, list pagination, keyboard controls, format, theme and shared UI tests pass. No stale primitive imports. Keep the existing Arabic text and rendering.

#### E2 · Session, transport, store and connected shared UI

[Files for E2](#e2)

1. Move the API client and permissions as one dependency group. Extract `infrastructure/session/admin-session.ts` for token, user, hydration and subscriptions, and `session/types.ts` for AdminAuthUser. Keep exactly one mutable source. Put request and refresh orchestration in `infrastructure/api/client.ts`. Move upload context and transport to `api/uploads.ts` only after verifying the permission-specific request data.
2. Move store core, normalizers, types and access module together. Preserve the same class, instance and hook signatures. If an old import must survive one slice, re-export the canonical module only. Rewrite Vitest mocks to the path consumers actually load. Remove the bridge before closing the phase.
3. Move media helpers, upload hooks, thumb and form controls. Preserve Arabic/English image pairing, hover images, failed upload recovery and per-action permission contexts. Split `useServerPage` into `shared/hooks/use-server-page.ts` after relocation. Keep list URL parsing, saved session keys and local ordering independent of fetching.
4. Verify simultaneous expired requests trigger the existing refresh behavior, logout clears old data, and stale fetches cannot repaint a new session. Verify remote page disabled/null path, retry and out-of-order completion. Keep local sort before pagination.

**Exit** · One session, one store and one set of listeners. Existing auth, client, core, upload and pagination suites pass. A failed dataset must not erase unrelated authorized results.

#### E3 · Auth, navigation and order alerts

[Files for E3](#e3)

1. Move admin-auth to features/auth and create `auth/screens/login-screen.tsx` from the login UI. Keep root navigation in app. Preserve the layout's theme script, font setup, provider and toaster ordering.
2. Move the alert component, title lookup and dedicated test to order-alerts. Let dashboard read titles directly. Preserve permission checks, duplicate suppression, reappearance and acknowledgment semantics. Keep order detail independent from the alert module's UI.
3. Move AdminShell, ThemeMenu, toaster and permission gate to shell. Retain the current shell mount points. Verify the forbidden paths do not start unauthorized loads and navigation still reflects effective permissions.

**Exit** · Check login, logout, staff navigation and dismissal. No dependency from shell to an order screen and no dependency from alerts back to shell.

#### E4 · Category and advice pilot

[Files for E4](#e4)

1. Create `features/categories/screens/categories-screen.tsx`, `hooks/use-categories-page.ts` and dedicated new/edit screen adapters only when they own state. Use existing category-order, tree, form and collapse hook. Extract tree selection, filtering and move handling before extracting dialogs.
2. Preserve reorder restrictions during filtering, root and child images, missing pictures, invalid parents, collapsed state, navigation after save and failure recovery. Keep generic category helpers usable by bundles and shop-media.
3. Apply the pattern to `advices/screens/advices-screen.tsx` and `hooks/use-advices-page.ts`. Reuse AdviceForm and AdvicesTable for list/new/edit. Keep toggle, delete and reorder operations attached to the existing store.

**Exit** · Verify both edit routes, save failure, permission denial, reorder and a refresh. Review the pilot before repeating the pattern. A route that merely passes an ID to an existing feature can stay that small.

#### E5 · Products, discounts and addons

[Files for E5](#e5)

1. Create `products/lib/product-sort.ts` for columns, accessors and sort key types. Both the table and use-products-page consume it. Move list rendering and confirmation state to `products/screens/products-screen.tsx`. Reuse existing form and hook. Extract edit data loading into `products/hooks/use-product-editor.ts` when separating related items and add-ons.
2. Create `discounts/screens/bulk-discounts-screen.tsx` and `product-discount-screen.tsx`. Keep the product discount URL unchanged. Lift target construction, selection and preview into `discounts/lib/targets.ts` and draft state into `hooks/use-discount-draft.ts`. Keep bulk and single save payloads distinct.
3. Keep the addon panel with addons. Expose only the discount calculation it needs. Preserve selection across searches, variant bounds, media upload contexts and disabled writes on incomplete catalog data.

**Exit** · Check product page restoration, search and reorder, keyword splitting, saved variants, discount removal and failed writes. A failure loading related items must not silently replace them with an empty set.

#### E6 · Bundle family

[Files for E6](#e6)

1. Retain bundles as the reusable implementation. Keep BundleForm, BundlesTable, useBundleForm, useBundlesList and common types there. Keep offer and collection configuration, validation and save adapters in their own features. Neither sibling imports the other.
2. Create `offers/screens/offers-screen.tsx` and `collections/screens/collections-screen.tsx`. Extract edit loaders into their respective hooks. If the loaders share identical behavior, introduce `bundles/hooks/use-bundle-editor-data.ts` taking typed loader functions. Do not turn entity differences into a long list of boolean props.
3. Keep per-entity related links, category restrictions, persistent row IDs, hover image language and reorder payloads. Continue mounting addons at the owning edit screen.

**Exit** · Exercise both new and edit routes, failed related-data reads, item reorder, list reorder and a subsequent load. Compare payloads separately.

#### E7 · Promos and shop media

[Files for E7](#e7)

1. Keep the internal name promos and the public URL promo-codes. Move use-promo-catalog into hooks. Extract `promos/lib/format-promo-date-time.ts` from promo-code-detail. Change the report, table and dashboard imports together. Keep PromoAttention as a type-only dependency.
2. Build `promos/screens/{promo-list,promo-editor,promo-detail}-screen.tsx` from the routes. Keep form calculations, catalog choices and reporting separate. Preserve private-code selection, duplication and usage reporting.
3. Build `shop-media/screens/shop-media-screen.tsx` and `hooks/use-shop-media-page.ts`. Keep editable-section, collapse hooks and the three existing editors as owners of their current concerns. Distinguish a rejected write from ShopLayoutReloadError after a successful write.

**Exit** · Verify duplicate promo initialization, report totals, bilingual media order, section visibility, read-only behavior and failure after save. Avoid resubmitting a successful layout change just because refresh failed.

#### E8 · Dashboard and sales

[Files for E8](#e8)

1. Compose existing dashboard cards in `dashboard/screens/dashboard-screen.tsx`. Keep metrics pure and move dashboard request orchestration to `hooks/use-dashboard-data.ts`. Isolate payment summary, alerts and promo errors.
2. Create `sales/screens/sales-screen.tsx` and `hooks/use-sales-page.ts`. Keep aggregate sales and local tables separate from remote orders. Preserve filters, time windows and independent page state.
3. Retain the dashboard's ability to present partial results. Neither screen should import the other.

**Exit** · Compare local totals against a fixture larger than one page, then change filters and fail one remote request. Verify accessible data and retry remain available.

#### E9 · Shipping, orders and reconciliation

[Files for E9](#e9)

1. Move shipping-actions from admin to shipping. Keep shipment labels there. Create `shipping/screens/shipping-screen.tsx` and `hooks/use-shipping-page.ts`. Keep selection, bulk action eligibility and refresh behavior scoped to the active list.
2. Build `orders/screens/orders-screen.tsx` with `use-orders-page.ts` and `orders/screens/reconciliation-screen.tsx` with `use-reconciliation.ts`. Preserve response ownership, actor permissions, retry and partial errors.
3. Keep `app/orders/[id]/page.tsx` handling parameter parsing and notFound. It already delegates to OrderDetailsView. Split the 480-line view by payment changes, fulfillment information and line items only after verifying the existing view. Reuse shipping labels and action components directly through named exports.

**Exit** · Verify stale results, denied actions, retry of a parked callback, successful payment refresh, order fetch failure and mixed bulk results. Use test data and stub external effects. Do not trigger live payment or carrier actions.

#### E10 · Reviews, staff and trash

[Files for E10](#e10)

1. Extract `reviews/screens/reviews-screen.tsx` and its moderation request controller. Verify a stale response cannot overwrite newer results.
2. Extract `staff/screens/staff-screen.tsx` and `staff-editor-screen.tsx`. Keep form state and permission catalog together. Preserve differences between create, edit and permission catalog failure. Avoid logging staff credentials in tests and traces.
3. Extract `trash/screens/trash-screen.tsx` around useTrashPage and DeletedList. Keep restore and permanent deletion distinct. Preserve the item and confirmation state on failed deletion.

**Exit** · Test restricted staff, no write on denied access, a failed restore/delete and visible recovery. No feature may reach into a different feature's private form state.

#### E11 · Store internals and enforcement

This phase creates files inside the E2 destinations. No additional original file moves are counted.

1. Extract pure preload definitions into `infrastructure/store/preloads.ts`, grouped operations into `store/operations/{catalog,content,orders,shipping}.ts` and browser/auth subscriptions into `store/subscriptions.ts`. Pass the minimal request and update functions into operations. Do not import the store singleton from its own operations. Keep existing methods on ErpStore as delegates until the call sites are stable.
2. Preserve permission filtering before requests, Promise.allSettled behavior, latestRefetchId, the user key, the 60-second focus threshold and one-time binding. Preserve awaited mutation refresh versus immediate local hard-delete followed by background refresh. Confirm the reload-specific error still reaches the editor. Prefer keeping a small coherent class over creating separate stores per page.
3. Add a workspace boundary check, for example `scripts/check-imports.mjs` using the existing TypeScript parser. Resolve aliases, relative paths, re-exports, dynamic imports and type-only edges. Reject forbidden directions, cycles in runtime modules, route imports from features, imports of test files from production, and references to obsolete roots. Permit tests to import the implementation under test. Check a valid sample and a deliberately invalid import in memory before enabling the script.
4. Remove remaining temporary re-exports once all consumers and test mocks use the new names. Review generated component aliases, configs, docs and case-sensitive paths. Avoid deleting parallel work in old folders.

**Exit** · All pages accounted for, zero unapproved runtime cycles, no duplicated singleton and a clean build. Store split may be deferred if it adds risk without reducing responsibility. Report that separately from path completion.

### ERP Cross-workspace acceptance

Keep [the shared package exports](../packages/shared/package.json) stable, including the optional UI entry and test contracts. Reuse the existing DTOs and schemas. Keep ERP-specific permissions, authentication and form interaction local. A new cross-app abstraction requires equivalent behavior in actual consumers, independent tests and a separate review of the mobile dependency graph.

For each catalog, promo, media and order phase, compare ERP requests against the previous method, path, query, field omissions, permission context and response handling. Use disposable local data to exercise the [storefront acceptance matrix](#storefront-cross-workspace-acceptance) against the unchanged storefront before migrating that app. Recheck after both migrations. Do not require simultaneous deployment.

### ERP Verification and rollback

- Run focused Vitest files after each slice and compare discovery before and after moving tests. Use `pnpm --filter @capella/erp exec vitest run <relative-test-path>`. A passing suite that lost tests is a blocker.
- After each phase run `pnpm --filter @capella/erp run test`, `pnpm --filter @capella/erp run typecheck`, `pnpm --filter @capella/erp run lint` and `pnpm --filter @capella/erp run build`. Both typecheck and lint currently call tsc. Count them as one kind of evidence. Use the explicit boundary check once available.
- ERP has no checked-in Playwright project at the snapshot. Verify key navigation with the local app on port 3001 and disposable data. For repeatable browser-only assertions, first scope a local authenticated fixture, dedicated port, browser dependency and teardown. Do not make storefront's stub a dependency of ERP or drop existing checks before replacement is proven.
- Record phase, test names, counts, build result, manual checks, remaining exceptions and any skipped checks in the change description. Keep each phase independently reversible. Roll back its imports, mocks, configs and paths together if behavior changes. Keep unrelated work and database state untouched.

## Storefront migration plan

**Adopt feature ownership incrementally.** Start with shared primitives and session boundaries, then migrate one customer flow at a time. Keep URLs, localized server rendering, storage and payment behavior stable. The largest gains come from moving related behavior together and giving shared dependencies one owner.

[Complete storefront file map](#storefront-file-map) · [Separate ERP plan](#erp-migration-plan)

### Storefront Review and scope

At `fd71af73`, `apps/storefront` has 318 tracked paths. The file map accounts for 181 source files, 109 files under tests, seven e2e paths, twelve public assets and nine root files. Of these, 138 source files and 87 test/support files have proposed new locations. The map gives the first destination for each existing file. Extra modules and retirement of temporary facades appear below.

The TypeScript syntax review identified 854 local reference sites including 153 Vitest mock/helper sites. This includes type imports. I examined dependencies, route composition and selected runtime paths. Fresh Vitest baseline **106 files and 800 tests passed**. The runner logged a jsdom navigation limitation. Browser, build and production behavior require their own verification. The stub server, fixtures and browser specs added during the audit are committed at the baseline; the map includes them.

#### Why the current boundaries cost time

| Evidence | Consequence and recommendation |
|---|---|
| [Central API module](../apps/storefront/src/lib/api/client.ts) | 27 direct source consumers and 30 test consumers. Catalog reads, authenticated writes, checkout and payments share one module. Separate transport from endpoint ownership in stages. Changing the module path alone would leave the coupling intact. |
| [HTTP](../apps/storefront/src/lib/api/client/http.ts) and [session API](../apps/storefront/src/lib/auth-provider.api.ts) | Public reads and authenticated retries share a module importing session state. Protect the public server graph from session-dependent code. Keep revision and in-flight refresh in one module. |
| [Checkout hook](../apps/storefront/src/hooks/use-checkout.ts) | The 368-line hook coordinates catalog, addresses, promotions, payment and submission. Extract independent calculations before effects. Preserve one owner for request ordering and submission. |
| [Cart provider](../apps/storefront/src/components/providers/cart-provider.tsx) and [set helper](../apps/storefront/src/lib/complete-set.ts) | Cart state, persisted snapshots and set conversion have different owners. Cart owns atomic changes. Product detail decides which set to offer. Checkout reads the resulting lines. |
| [Wishlist page content](../apps/storefront/src/components/wishlist/wishlist-view.tsx) and [product card](../apps/storefront/src/components/products/product-card.tsx) | Cards depend on wishlist state. The wishlist page renders cards. Keep the composed screen above both so neither feature imports the other in both directions. |
| [SEO](../apps/storefront/src/lib/seo.ts) and [page context](../apps/storefront/src/lib/storefront-page-context.ts) | 29 and 25 direct source consumers respectively. Preserve the server entry points during feature migration. Split metadata, JSON-LD and sitemap building last. |
| [Localized layout](../apps/storefront/src/app/%5Blang%5D/layout.tsx) | Header, providers, structured data and global controls meet here. Moving providers into individual routes risks resetting state on navigation. Preserve the existing mount order. |

### Storefront Target model

Paths below are relative to this workspace. Source subdirectories are relative to `src/`.

```text
src/
  app/                    URL adapters, route handlers, layout, redirects and metadata exports
  proxy.ts                existing request entry
  shell/                  header, drawer, footer, navigation and language switching
  screens/wishlist/       composition of wishlist state and catalog cards
  server/                 locale context, metadata, page loaders and sitemap
  infrastructure/
    api/                  public reads, authenticated transport, DTO normalization
    session/              one token revision, refresh and persistence adapter
  shared/
    components/           generic controls, media and breadcrumb
    constants/ hooks/ lib/
  features/
    auth/ reviews/ promotions/ addons/ cart/ wishlist/
    catalog/ products/ offers/ collections/ shop/ search/
    ask-capella/ contact/ content/ orders/ payments/ checkout/
tests/                    setup, helpers, shared, contract, route and integration tests
e2e/                      Playwright and isolated fixtures
```

#### Ownership rules

- A route keeps Next exports, locale and ID validation, redirects, notFound and cache declarations. A server loader prepares serializable data. A client component owns interaction. Keep use-client directives on existing entry modules. Do not add one to a layout, entire feature or general exports file to solve an import error.
- State and provider implementations live with their features. Keep provider composition in the localized layout. The current order is Document → AuthProvider → ReviewPromptProvider → WishlistProvider → CartProvider → shell. Preserve server children, Suspense, language direction and the existing parallel menu loads.
- Keep `@capella/shared` as the existing source of API shapes, schemas, translations, shared price behavior and language utilities. Storefront-only state, browser keys, product selection, rendering and metadata remain local. Do not extract React or Next components into the cross-workspace package simply because ERP has a similar name.
- Keep visual controls free of feature dependencies. AddToCartControl belongs to cart, WishlistButton to wishlist, CardRating to reviews, generic gallery to shared. Catalog owns reusable cards, row scrolling and filter controls. Product-specific set selection stays in products.
- Tests live only under `apps/storefront/tests`, mirroring the source path under `src` exactly. A moved module carries its test to the mirrored path in the same phase; do not create new tests under `src`. The existing `tests/unit`, `tests/components`, `tests/contracts` and `tests/helpers` layout is migrated to the mirror as each S phase touches those files.
- Imports follow the table below. Use small named public modules. Do not create a feature index that exports server code, browser hooks and React views together. Keep type imports explicit.

| Consumer | Allowed feature dependencies |
|---|---|
| Auth | Session infrastructure only |
| Reviews, wishlist, promotions | Auth where needed |
| Cart | Auth and promotions. Read product data through a neutral catalog data module |
| Catalog display | Cart controls, wishlist state, review rating and auth |
| Product, offer and collection detail | Catalog presentation, cart, wishlist, reviews and addons |
| Shop and search | Catalog presentation and read functions |
| Ask Capella | Search logic, auth, cart and its own service |
| Orders | Auth, review UI, promo presentation |
| Payments | Cart and session handling. Accept locale props independently of checkout |
| Checkout | Cart, auth, promotions, payments and catalog reads |
| Wishlist screen and shell | Compose the above. Features do not import the screen or shell |

### Storefront Implementation sequence

Use the corresponding file map section with each phase. Update imports and mocks in every listed consumer during the move. Consumer ownership can be scheduled later. Keep behavior-preserving renames separate from extractions and avoid unrelated redesign. Do not move a test until its target has one canonical import path.

#### S0 · Baseline and isolation

[Files for S0](#s0)

1. Refresh tracked and pending paths. Capture route lists, current redirects, test discovery, production build and existing warnings. Run en and ar checks for home, category, product, search and checkout. Use synthetic cart and account data.
2. Keep both PostCSS files, the Tailwind config, Next config, root aliases, public artwork, payment logos and global CSS in place. Investigate configuration duplication separately. The Tailwind content pattern already covers src. Check relocated tests do not introduce unintended content scanning or production imports.
3. Reuse `playwright.config.ts`, Chrome and the existing stub, with app port 3005 and API port 4100. Confirm what owns both ports first since the config may reuse servers outside CI. Never aim fixtures at live services. Keep browser discovery separate from Vitest. Run the current scroll scenarios and inventory new cases before counting coverage.

**Exit** · Baseline records test counts, browser cases, build and exceptions. A pre-existing warning is not evidence of a regression.

#### S1 · Shared foundation

[Files for S1](#s1)

1. Move brand, API, storage, socials and UI constants without changing values or public environment expressions. Move generic formatting, category links, inline links, advice video parsing and media/focus/scroll helpers.
2. Move breadcrumb, icons, gallery, carousel, navigation arrow, illustrations, tags and share controls. Preserve dynamic embed behavior, focus restoration, media fallback, pointer handling and language. Keep the provider-dependent buttons out of shared.
3. Set components.json aliases to `@/shared/components`, `@/shared/components/ui` and `@/shared/lib/utils`. Keep `@/*` pointing to src. Preserve setup and test helpers at root. Verify relative helper imports after moves.

**Exit** · Generic controls render without providers unless previously required. Verify keyboard, tap and drag distinctions. Retain existing gesture checks until a browser scenario establishes the replacement.

#### S2 · Stabilize network and session boundaries

[Files for S2](#s2)

1. Move the session API, storage and AuthUser types to infrastructure/session. Keep one access token, session revision, abort controller, shared refresh promise and listener set. Avoid a dependency from infrastructure to a React provider. Preserve legacy stored values and cross-tab behavior.
2. Move the existing client module and its sibling client directory as a unit. Preserve imports through the canonical new facade while migrating consumers. Extract `infrastructure/api/public-http.ts` for API base and public JSON reads, and `authenticated-http.ts` for authenticated reads and writes. Split `client/http.ts` last inside this slice. Keep media URL resolution independent of auth. Do not import a client-only context from code used by server pages.
3. Start `infrastructure/api/catalog-read.ts` for data used by cart hydration, navigation, search, server loaders and product features. Sharing these read functions below the features prevents cart → catalog cards → cart. Keep request DTOs, normalizers and selectors separate. Preserve locale headers, explicit failure mode, empty fallback, request URL encoding and the current 60-second revalidation for cacheable public reads.
4. Migrate endpoint groups with their owning phases below. During transition use explicit forwarding exports in `infrastructure/api/client.ts` for existing consumers. Do not make this facade import a feature that imports it back. First migrate feature callers and tests to direct modules, then delete the corresponding old export. Never maintain two implementations.

**Exit** · Existing client contract tests and auth refresh tests pass on direct and remaining facade paths. Server imports do not transitively initialize a browser provider. Verify expired credentials, request cancellation, media normalization and network failures.

#### S3 · Auth pilot

[Files for S3](#s3)

1. Move AuthProvider under `features/auth/state` and forms and safe redirect helpers into auth. Retain login and signup URL adapters. Preserve client-only access to browser APIs.
2. Expose useAuth through a single provider module. Update all consumers and mocks, including cart, search, checkout, reviews, wishlist and header, in this slice. Keep low-level token access under infrastructure.
3. Verify redirect target validation, locale switching, refresh while identity changes, logout and a failed restoration. Compare stored session values before and after.

**Exit** · A late response from an older session cannot clear or replace a newer account. Existing login and signup tests are still discovered.

#### S4 · Reviews, promotions and addons

[Files for S4](#s4)

1. Move review prompt state, rating display, review modal, summary and accessibility hook into reviews. Create `reviews/api/reviews.ts` for fetchPublicReviews, submitReview and claimReviewPrompt. Separate public reads from authenticated writes when importing on the server.
2. Move PromoCodeBox, PromoSavingsRows, useCartPromo and promo storage into promotions. Extract generic fillTemplate to `shared/lib/fill-template.ts` so addons, orders and payment copy do not import a stateful promo module for string formatting. Separate persisted acceptance, signatures and rejection messages from the React hook.
3. Move item-addons-note and fetchItemAddons to addons. Keep the server's entitlement decisions. Keep promo pricing in a dedicated `promotions/api/price.ts` with fetchCheckoutPrice. Avoid importing CheckoutView into cart.

**Exit** · Verify review claims and dismissal, localized rating labels, preserved promo acceptance, replacement-sale confirmation and addon descriptions. Both cart and checkout must use one promo state.

#### S5 · Cart and wishlist state

[Files for S5](#s5)

1. Move cart line math, labels, persistence, provider and add control to cart. First preserve provider behavior exactly. Then extract `cart/lib/line-operations.ts`, `cart/state/snapshots.ts` and `cart/api/cart.ts` from the current helper and provider where responsibilities are mixed. Keep synchronization orchestration in the provider until race tests pass.
2. Keep cart-view in cart, with a narrow public surface for lines, count, add, setQty, applySet and clear. Ensure product selection applies one coherent update. Never import product screens into cart.
3. Move wishlist state and button now. Keep the wishlist page composition for S7. Put network details in `wishlist/api/wishlist.ts`. Preserve ownership, anonymous behavior, optimistic removal and server refresh.
4. Test delayed sign-in, failed initial load, stale snapshots, changes during an active upload, retry, logout and checkout clear. Confirm storage keys, quantity constraints and server payloads match the baseline.

**Exit** · Switching accounts cannot merge unrelated lines. A later upload cannot silently restore cleared lines. Cart and wishlist controls must resolve the same provider instances as their pages.

#### S6 · Catalog presentation and filter model

[Files for S6](#s6)

1. Consolidate product-grid types, grid utilities, category pill, price input, filter drawer, grid children, URL parsing, product search, image selection and hover behavior under catalog. Keep URL parsing pure and the hook responsible for navigation effects.
2. Move ProductCard, RelatedItems, SectionCard and ShopCardRow into catalog. The latter two already have consumers outside shop. Separate shared card actions from the different entity presentations if their duplication is demonstrated. Leave type-specific renderers distinct.
3. Extract `catalog/lib/variant-price.ts` from product-grid utilities so the shop preview and filters use identical minimum-price rules. Preserve the sort and category ID behavior, sold-out states, fallback media and review counts. Keep the card-rating integration test spanning several card types above individual features.

**Exit** · Verify filter application, back navigation, duplicate category slugs, no matches and clear, minimum available variant pricing and RTL navigation. A catalog display module must not be reachable from cart initialization.

#### S7 · Detail pages, listings and wishlist composition

[Files for S7](#s7)

1. Move product detail, advice section, category content, set picker and complete-set logic to products. Create `products/lib/set-selection.ts` only for selection state separate from cart line conversion. Preserve existing quantities, individual pricing for partial sets, conversion to collection price, undo and Buy Now. Keep complete-set integration at root.
2. Keep /products, /category/[slug], /filtered-products, /new and /bestsellers as route adapters. Use `products/server/load-listing.ts` for shared input preparation only where equivalent. Preserve each page's filtering, metadata, links and result ordering. Keep the detail route responsible for framework-level notFound and metadata exports.
3. Move offer and collection grids and detail components into their respective features. Keep entity-specific data shapes and media. Lift common card or grid code into catalog only with verified equivalent inputs. Reuse the server detail helper. Maintain separate canonical links for all three entity types.
4. Move the wishlist view to `screens/wishlist/wishlist-view.tsx`. This screen imports catalog and wishlist. Wishlist state never imports cards. Keep its integration test outside either feature.

**Exit** · Exercise each entity in both languages, unavailable variants, partial and complete sets, existing separate lines, restored cart quantities and removal of unavailable wishlist entries. Compare product URLs and structured data before and after.

#### S8 · Shop, search and suggestions

[Files for S8](#s8)

1. Move shop row sections, shop category rows, media strip and category selection to shop. Create `shop/server/load-shop-page.ts` for loadShopPageData when splitting storefront-static-data. Retain its original entry as a forwarder until S12. Preserve merchant-configured block ordering, hidden sections, the twelve-item preview limit and first-image priority.
2. Move storefront-search logic to `search/lib`, SearchResults and the header search overlay to search components. Pass close and focus callbacks from header. Keep logic callable without rendering header or mounting an overlay. Ask Capella consumes the search logic only.
3. Keep `app/api/suggestions/route.ts` a route. Preserve language fallback, active and nondeleted bestseller filtering, maximum ten and the strict error path. The search page, suggestions and overlay have different result contracts.

**Exit** · Compare search kinds, empty and error states, overlay closing and focus, shop row scrolling, navigation and localized order. Use the existing pilot and add controlled fixture cases where the current suite does not cover the behavior.

#### S9 · Ask Capella, contact and content

[Files for S9](#s9)

1. Move the eight Ask components, the chat/search hooks, transcript hook, resizing hook, message types, reply parsing and AI client as a group. Fix relative references such as the search panel's old path through ../../hooks. Keep separate message histories, abort handling, active tabs, keyboard resizing, safe links and cart actions.
2. Keep AI network code in `ask-capella/api` using the neutral transport and normalizers. Use deterministic replies and interrupted streams in tests. No live model calls are needed.
3. Move static-page and contact-view into content and contact, respectively. Preserve the about, contact, privacy, returns, shipping, terms, terms-of-sale and get-app routes. Keep policy copy, link targets, language and indexing directives intact.

**Exit** · Test independent conversations, switching languages, keyboard close, stale replies, static links, app download target and contact actions. Avoid introducing a dependency on the shell from any of these features.

#### S10 · Customer orders

[Files for S10](#s10)

1. Move order list, detail, fulfillment and presentation helpers into orders. Create `orders/api/orders.ts` for fetchCustomerOrders, fetchCustomerOrderById and cancelCustomerOrder.
2. Keep the strict positive numeric ID, safe integer and upper bound checks in `app/[lang]/orders/[id]/page.tsx`. Preserve authentication return URLs, logged-out fallback, order code display, payment labels, shipping restrictions and order-level review state.
3. Use the reviews entry for review actions. Keep cancellation recovery distinct from refreshing an order. Preserve masked errors and state after denied or ambiguous outcomes.

**Exit** · Verify invalid IDs, another account's order, cancellation success and rejection, duplicate lines and updating review eligibility. Keep transport coverage for the authenticated cancellation request.

#### S11 · Checkout and payment return

[Files for S11](#s11)

Treat this phase as the highest-risk move. Run it after the cart, session, promo and catalog contracts are stable.

1. **Break the type dependency first.** PaymobResult imports CheckoutViewProps while checkout imports payment-session behavior. Define `payments/types.ts` with the result component's actual inputs or use a narrow shared locale prop type. Retain checkout form types in checkout. Remove the payments → checkout edge before exposing either feature.
2. Move payment-session helpers and PaymobResult into payments. Create `payments/api/paymob.ts` for fetchPaymobMethods, fetchCheckoutStatus, retryPaymobCheckout and payment status types. Keep the unlocalized return page outside the localized tree. Preserve remembered language, Arabic fallback, encoded checkout ID and replace navigation to the localized result.
3. Move form, summary, view, types and useCheckout to checkout. Create `checkout/api/checkout.ts` for submitCheckout, checkoutRequestToken, fetchCheckoutShipping and fetchCheckoutShippingQuote. Preserve revision validation during refresh, no automatic replay of checkout writes, idempotency-key reuse and explicit retry behavior.
4. Extract a pure line resolver and totals presentation first. Then isolate shipping eligibility and quote invalidation in `checkout/hooks/use-shipping-quote.ts` and submission in `use-submit-checkout.ts`. Keep one coordinator for pending submission, late results and redirect handoff. Server totals and shipping quotes remain authoritative.
5. Keep both Paymob route tests and checkout integrations. Simulate quote expiry, changed totals, replacement sales, missing method, delayed payment, failed polling, explicit retry and a successful return after the cart changes. Use synthetic payment responses only.

**Exit** · Repeated clicks cannot create duplicate submissions. Stale quotes are never submitted. Old callbacks cannot clear newer cart lines. Both return routes work in each language without real charges.

#### S12 · Shell, server helpers and public routes

[Files for S12](#s12)

1. Move header, announcement bar, drawer, mega menu, nav, menu builder, header types, language switch, footer, page shell and BackToTop to shell. Keep search overlay owned by search. Keep Suspense placement, lazy browser behavior and original server-rendered children. Verify the layout does not add a product catalog load.
2. Move locale context and detail page helper into server. Finish splitting storefront-static-data into the S8 shop loader and `server/load-sitemap-data.ts`. Keep server entry functions reachable without importing auth state or browser hooks.
3. Start with the existing SEO module in `server/seo.ts`. Extract `server/seo/metadata.ts`, `structured-data.ts`, `discovery.ts` and a pure URL helper. Keep JSON escaping, alternates, canonical paths, robots, review summaries and sitemap filtering. Preserve existing framework exports in app. Any genuinely client-used pure helper goes into shared, separate from server modules.
4. Keep proxy, default redirect, locale redirect, document, layouts, global CSS, not-found handling, robots, sitemap, health, suggestions and revalidation at existing paths. Keep secret verification server-only. Preserve current and previous slug invalidations, locale layouts and linked page invalidations. Maintain cache durations and response headers.

**Exit** · Compare the route manifest, HTML language and direction, metadata, structured data, cache response, invalid locale, default locale, health, sitemap and revalidation behavior. Check that storefront works with the ERP's unchanged published payloads.

#### S13 · Remove temporary paths and enforce rules

1. Reconcile every original path with the map. Retire the temporary API facade when no callers or mocks remain. Keep a deliberately small contract entry only if a package consumer still requires one. Verify remaining relative imports from tests, helpers and mocks and ensure no duplicate provider or module instance.
2. Add a boundary checker using TypeScript resolution for aliases, relative imports, re-exports, type-only edges and dynamic imports. Reject dependencies from shared to features, from infrastructure to screens, from features to app and from client entry points to server-only code. Fail runtime cycles. Include tests for the wishlist and payment edges above. Permit tests to import private implementation where they live with the feature.
3. Compare chunks and initial requests for shop, search, product and checkout under the same build settings. Investigate any new page-wide catalog fetch, duplicate session request, newly bundled server dependency or unexpectedly larger client chunk. Keep performance changes separate.
4. Remove obsolete directories only after checking all tracked and pending files. Keep browser fixtures, setup, contracts and integration tests at root. No API, database or mobile migration is implied.

### Storefront Cross-workspace acceptance

The ERP and storefront changes can ship independently while payloads remain stable. Keep the existing [shared package exports](../packages/shared/package.json), including the optional web UI entry and test contracts. No new shared package is needed. If a future extraction changes a shared contract, give it a separate review and run the API, mobile, shared and both web suites.

| Local fixture | What storefront must still show |
|---|---|
| ERP reorders a category, disables a product and changes localized media | The right sibling order, no disabled product in public listings and the correct image fallback in both locales |
| ERP publishes an offer and collection with overlapping variants | Effective price on the correct entity, correct set eligibility, independent quantities and reversible set selection |
| ERP changes shop sections or a slug | Updated ordering, correct canonical URL and invalidation of both old and new paths |
| ERP changes promo eligibility or delivery availability | Updated checkout price, visible reasons when eligibility changes and no stale shipping quote submission |
| Order status or review visibility changes | Correct account-scoped status, permitted actions and public rating after refresh |

Use matching API fixtures for fast tests and a disposable local integration run for the final check. A stub-only pass cannot establish real invalidation or persistence.

### Storefront Verification and rollback

Run focused files with `pnpm --filter @capella/storefront exec vitest run <relative-test-path>`. Compare test names and discovery counts after every move, including relative imports and mocks. Vitest excludes e2e. Keep test files discoverable under src and out of runtime exports.

At each phase boundary run `pnpm --filter @capella/storefront run test`, `pnpm --filter @capella/storefront run typecheck`, `pnpm --filter @capella/storefront run lint` and `pnpm --filter @capella/storefront run build`. Lint currently repeats tsc. Run the boundary checker separately once established. Run `pnpm --filter @capella/storefront run test:e2e` for affected browser flows and at final verification. Run dev-based browser tests separately from builds sharing the same .next output. Record missing coverage explicitly.

Keep phases independently reversible. If a move changes behavior, restore the previous import graph and mocks together, preserve the new failing example in isolation and diagnose before resuming. Never compensate for a bad move by altering public URLs, cache contracts, session keys or checkout payloads. Record intentional changes in a separate task.

## ERP file map

[Read the ERP plan first](#erp-migration-plan). Source snapshot `47697f45`. All paths are relative to `apps/erp/`. Each tracked path appears once. Source links point to the pre-migration paths. The numeric IDs remain useful after files move.

The phase assigns ownership of the original file. Change callers and mock paths as soon as a target moves, even if the caller belongs to a later phase. Keep means the path stays. The plan covers extractions, newly created files and eventual retirement of compatibility exports. A phase-zero entry can need a config edit later.

The last column lists direct consumers as file ID followed by original line number. A star marks a Vitest mock or mock helper, t marks a type-only statement, and d marks a dynamic import. Repeated sites in one file matter. Counts include only literal local specifiers resolved from TypeScript, TSX, MJS and CJS. Check computed paths, configuration, route discovery, assets and CSS separately.

| Phase | Tracked | Moves | Source moves | Test moves |
|---|---:|---:|---:|---:|
| E0 | 17 | 0 | 0 | 0 |
| E1 | 59 | 59 | 42 | 17 |
| E2 | 33 | 33 | 21 | 12 |
| E3 | 14 | 11 | 7 | 4 |
| E4 | 17 | 3 | 0 | 3 |
| E5 | 25 | 6 | 0 | 6 |
| E6 | 30 | 5 | 0 | 5 |
| E7 | 25 | 5 | 1 | 4 |
| E8 | 16 | 2 | 0 | 2 |
| E9 | 15 | 3 | 1 | 2 |
| E10 | 19 | 1 | 0 | 1 |

### E0

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| E013 | [`src/app/api/health/route.ts`](../apps/erp/src/app/api/health/route.ts) | Keep route | `E184:2` |
| E022 | [`src/app/globals.css`](../apps/erp/src/app/globals.css) | Keep CSS | `E023:4` |
| E001 | [`.impeccable/config.json`](../apps/erp/.impeccable/config.json) | Keep | — |
| E002 | [`.impeccable/surfaces/src-app.md`](../apps/erp/.impeccable/surfaces/src-app.md) | Keep | — |
| E003 | [`DESIGN.md`](../apps/erp/DESIGN.md) | Keep | — |
| E004 | [`PRODUCT.md`](../apps/erp/PRODUCT.md) | Keep | — |
| E005 | [`components.json`](../apps/erp/components.json) | Keep | — |
| E006 | [`next.config.ts`](../apps/erp/next.config.ts) | Keep | `E260:3` |
| E007 | [`package.json`](../apps/erp/package.json) | Keep | — |
| E008 | [`postcss.config.mjs`](../apps/erp/postcss.config.mjs) | Keep | — |
| E009 | [`public/brand/capella-logo.jpg`](../apps/erp/public/brand/capella-logo.jpg) | Keep | — |
| E184 | [`tests/app/api/health/route.test.ts`](../apps/erp/tests/app/api/health/route.test.ts) | Keep test path | — |
| E260 | [`tests/lib/next-config.test.ts`](../apps/erp/tests/lib/next-config.test.ts) | Keep test path | — |
| E267 | [`tests/setup.ts`](../apps/erp/tests/setup.ts) | Keep test path | — |
| E268 | [`tests/shared-ui.test.tsx`](../apps/erp/tests/shared-ui.test.tsx) | Keep test path | — |
| E269 | [`tsconfig.json`](../apps/erp/tsconfig.json) | Keep | — |
| E270 | [`vitest.config.ts`](../apps/erp/vitest.config.ts) | Keep | — |

### E1

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| E047 | [`src/components/admin/admin-confirm-modal.tsx`](../apps/erp/src/components/admin/admin-confirm-modal.tsx) | `src/shared/components/admin/admin-confirm-modal.tsx` | `E012:6 E016:8 E019:5 E021:7 E027:5 E035:4 E039:5 E045:7 E046:3 E130:7 E131:7` |
| E048 | [`src/components/admin/admin-list-header.tsx`](../apps/erp/src/components/admin/admin-list-header.tsx) | `src/shared/components/admin/admin-list-header.tsx` | `E012:7 E012:8 E016:9 E019:7 E019:8 E027:7 E027:8 E029:6 E035:7 E035:8 E039:6 E041:5 E058:2 E185:5` |
| E049 | [`src/components/admin/editor-layout.tsx`](../apps/erp/src/components/admin/editor-layout.tsx) | `src/shared/components/admin/editor-layout.tsx` | `E032:9` |
| E050 | [`src/components/admin/erp-forbidden-state.tsx`](../apps/erp/src/components/admin/erp-forbidden-state.tsx) | `src/shared/components/admin/erp-forbidden-state.tsx` | `E030:7 E054:2` |
| E051 | [`src/components/admin/fold-button.tsx`](../apps/erp/src/components/admin/fold-button.tsx) | `src/shared/components/admin/fold-button.tsx` | `E098:8 E141:4 E142:5 E186:3` |
| E052 | [`src/components/admin/form-save-bar.tsx`](../apps/erp/src/components/admin/form-save-bar.tsx) | `src/shared/components/admin/form-save-bar.tsx` | `E049:4` |
| E053 | [`src/components/admin/list-table.tsx`](../apps/erp/src/components/admin/list-table.tsx) | `src/shared/components/admin/list-table.tsx` | `E090:6 E093:11 E123:6 E126:12 E138:6 E139:6 E149:6 E187:3` |
| E055 | [`src/components/admin/reorder-buttons.tsx`](../apps/erp/src/components/admin/reorder-buttons.tsx) | `src/shared/components/admin/reorder-buttons.tsx` | `E062:7 E067:8 E090:7 E092:11 E093:5 E098:7 E126:7 E141:5 E142:6 E189:3` |
| E057 | [`src/components/admin/smart-pagination.tsx`](../apps/erp/src/components/admin/smart-pagination.tsx) | `src/shared/components/admin/smart-pagination.tsx` | `E012:21 E019:6 E027:6 E029:16 E030:18 E035:14 E039:10 E040:16 E041:14 E045:14 E046:4 E160:6 E190:3` |
| E058 | [`src/components/admin/status-badge.tsx`](../apps/erp/src/components/admin/status-badge.tsx) | `src/shared/components/admin/status-badge.tsx` | `E048:38 E090:8 E093:6 E126:8 E142:14 E149:7 E191:3` |
| E059 | [`src/components/admin/stepper.tsx`](../apps/erp/src/components/admin/stepper.tsx) | `src/shared/components/admin/stepper.tsx` | `E021:9 E089:7 E092:6 E097:7 E125:7` |
| E074 | [`src/components/ui/alert.tsx`](../apps/erp/src/components/ui/alert.tsx) | `src/shared/components/ui/alert.tsx` | `E014:9 E017:11 E021:13 E024:6 E025:12 E030:9 E032:11 E033:9 E042:8 E043:11 E046:8 E056:6 E062:6 E063:5 E088:6 E092:8 E097:9 E121:10 E125:9 E131:8 E143:7 E148:7` |
| E075 | [`src/components/ui/badge.tsx`](../apps/erp/src/components/ui/badge.tsx) | `src/shared/components/ui/badge.tsx` | `E032:12 E040:7 E058:1 E067:7 E069:3 E088:7 E089:9 E092:9 E111:6 E115:5 E121:11 E123:7 E125:10 E126:6 E130:8 E132:5 E133:4 E138:7 E139:7 E141:6 E142:7 E148:8 E172:2` |
| E076 | [`src/components/ui/button.tsx`](../apps/erp/src/components/ui/button.tsx) | `src/shared/components/ui/button.tsx` | `E012:12 E016:13 E019:12 E020:17 E021:14 E024:7 E027:12 E029:10 E030:10 E032:13 E035:11 E038:9 E041:9 E042:9 E045:11 E046:9 E047:3 E048:6 E051:5 E055:4 E056:7 E057:7 E062:8 E064:4 E067:9 E080:3 E083:7 E088:8 E089:11 E092:12 E097:10 E108:6 E109:5 E111:7 E121:12 E123:8 E125:12 E130:9 E131:9 E138:8 E139:8 E141:7 E142:8 E143:8 E148:9 E149:8` |
| E077 | [`src/components/ui/card.tsx`](../apps/erp/src/components/ui/card.tsx) | `src/shared/components/ui/card.tsx` | `E014:10 E016:14 E017:12 E021:15 E025:13 E030:11 E032:14 E038:10 E040:8 E041:10 E043:12 E044:8 E046:10 E050:4 E056:8 E057:6 E088:9 E089:12 E090:9 E092:13 E093:7 E097:11 E105:8 E106:6 E107:5 E109:6 E110:4 E111:8 E112:5 E121:13 E123:9 E125:13 E126:9 E130:10 E131:10 E132:6 E138:9 E139:9 E141:8 E142:9 E143:9 E149:9` |
| E078 | [`src/components/ui/empty-state.tsx`](../apps/erp/src/components/ui/empty-state.tsx) | `src/shared/components/ui/empty-state.tsx` | `E016:15 E030:12 E032:15 E040:9 E050:5 E053:2 E107:6 E109:7 E111:9 E121:14 E152:4` |
| E079 | [`src/components/ui/field.tsx`](../apps/erp/src/components/ui/field.tsx) | `src/shared/components/ui/field.tsx` | `E021:16 E024:8 E032:16 E038:11 E056:9 E061:4 E088:10 E089:13 E092:14 E097:12 E121:15 E125:14 E131:11 E141:9 E142:10 E143:10 E148:10` |
| E080 | [`src/components/ui/file-button.tsx`](../apps/erp/src/components/ui/file-button.tsx) | `src/shared/components/ui/file-button.tsx` | `E064:5` |
| E081 | [`src/components/ui/input.tsx`](../apps/erp/src/components/ui/input.tsx) | `src/shared/components/ui/input.tsx` | `E021:17 E024:9 E029:11 E032:17 E038:12 E041:11 E048:7 E056:10 E057:8 E060:6 E061:5 E067:10 E088:11 E089:14 E092:15 E097:13 E115:6 E121:16 E125:15 E131:12 E141:10 E142:11 E143:11 E148:11` |
| E082 | [`src/components/ui/modal.tsx`](../apps/erp/src/components/ui/modal.tsx) | `src/shared/components/ui/modal.tsx` | `E016:16 E047:4 E088:12` |
| E083 | [`src/components/ui/row-menu.tsx`](../apps/erp/src/components/ui/row-menu.tsx) | `src/shared/components/ui/row-menu.tsx` | `E090:10 E093:8 E098:9 E108:7 E126:10 E138:10 E152:5` |
| E084 | [`src/components/ui/skeleton.tsx`](../apps/erp/src/components/ui/skeleton.tsx) | `src/shared/components/ui/skeleton.tsx` | `E010:9 E014:11 E017:13 E021:18 E025:14 E030:13 E032:18 E033:10 E040:10 E041:12 E043:13 E046:11 E090:11 E093:9 E098:10 E105:9 E106:7 E107:7 E109:8 E110:5 E111:10 E112:6 E121:17 E123:10 E126:14 E138:11 E149:10` |
| E085 | [`src/components/ui/switch.tsx`](../apps/erp/src/components/ui/switch.tsx) | `src/shared/components/ui/switch.tsx` | `E032:19 E088:13 E125:16 E131:13 E141:11 E142:12 E148:12` |
| E086 | [`src/components/ui/table.tsx`](../apps/erp/src/components/ui/table.tsx) | `src/shared/components/ui/table.tsx` | `E030:14 E040:11 E053:3 E090:12 E093:10 E111:11 E121:18 E123:11 E126:11 E132:7 E133:5 E138:12 E139:10 E149:11 E152:6` |
| E155 | [`src/hooks/use-collapsed-set.ts`](../apps/erp/src/hooks/use-collapsed-set.ts) | `src/shared/hooks/use-collapsed-set.ts` | `E099:1 E144:1 E145:1` |
| E158 | [`src/hooks/use-list-reorder.ts`](../apps/erp/src/hooks/use-list-reorder.ts) | `src/shared/hooks/use-list-reorder.ts` | `E012:19 E095:5 E249:9` |
| E159 | [`src/hooks/use-media-query.ts`](../apps/erp/src/hooks/use-media-query.ts) | `src/shared/hooks/use-media-query.ts` | `E048:9 E057:10` |
| E161 | [`src/hooks/use-table-sort.ts`](../apps/erp/src/hooks/use-table-sort.ts) | `src/shared/hooks/use-table-sort.ts` | `E048:8 E090:13 E093:13 E123:14 E126:13 E139:13 E149:12 E252:3` |
| E162 | [`src/hooks/use-wizard-steps.ts`](../apps/erp/src/hooks/use-wizard-steps.ts) | `src/shared/hooks/use-wizard-steps.ts` | `E021:10 E089:8 E092:7 E097:8 E125:8 E253:3` |
| E164 | [`src/lib/array.ts`](../apps/erp/src/lib/array.ts) | `src/shared/lib/array.ts` | `E016:20 E062:12 E067:12 E094:5 E128:9 E141:12 E143:12 E158:6 E255:2` |
| E165 | [`src/lib/category-tree.ts`](../apps/erp/src/lib/category-tree.ts) | `src/shared/catalog/category-tree.ts` | `E021:20 E042:15 E092:16 E094:6 E095:9 E097:20 E128:8 E142:18 E143:13 E256:3` |
| E167 | [`src/lib/errors.ts`](../apps/erp/src/lib/errors.ts) | `src/shared/lib/errors.ts` | `E012:17 E016:17 E017:16 E021:21 E025:16 E032:23 E033:15 E036:16 E037:13 E038:17 E039:15 E042:10 E043:15 E062:11 E063:7 E088:15 E094:7 E095:10 E097:19 E097:21 E127:6 E128:7 E143:14 E148:6 E153:7 E157:5 E158:5 E163:2 E176:15 E197:4* E200:11* E238:14* E241:67* E242:88* E247:47* E249:7* E254:3* E257:3` |
| E168 | [`src/lib/format.ts`](../apps/erp/src/lib/format.ts) | `src/shared/lib/format.ts` | `E012:16 E016:19 E019:17 E021:22 E027:17 E029:14 E030:15 E032:20 E039:16 E040:13 E041:19 E046:13 E057:9 E059:4 E062:13 E088:16 E092:17 E093:14 E098:12 E105:10 E106:9 E110:7 E111:13 E112:7 E115:7 E121:20 E123:12 E125:17 E126:18 E130:11 E131:15 E132:8 E133:6 E135:7 E138:13 E139:11 E149:13 E153:8 E211:4 E224:4 E239:5 E258:12` |
| E171 | [`src/lib/pagination.ts`](../apps/erp/src/lib/pagination.ts) | `src/shared/lib/pagination.ts` | `E012:22 E029:18 E030:20 E039:12 E040:18 E041:20 E045:16 E057:11 E095:7 E128:11 E153:10 E160:7 E250:4 E261:11` |
| E172 | [`src/lib/payment-status.ts`](../apps/erp/src/lib/payment-status.ts) | `src/shared/lib/payment-status.ts` | `E029:15 E040:14 E121:21 E123:13 E139:12` |
| E173 | [`src/lib/related-options.ts`](../apps/erp/src/lib/related-options.ts) | `src/shared/catalog/related-options.ts` | `E017:10 E018:4 E025:11 E026:7 E033:13 E034:7 E067:11 E096:2 E129:2 E229:16` |
| E174 | [`src/lib/slug.ts`](../apps/erp/src/lib/slug.ts) | `src/shared/catalog/slug.ts` | `E094:8 E097:25 E127:7 E262:3` |
| E175 | [`src/lib/stock.ts`](../apps/erp/src/lib/stock.ts) | `src/shared/catalog/stock.ts` | `E114:2 E126:19` |
| E180 | [`src/lib/table-sort.ts`](../apps/erp/src/lib/table-sort.ts) | `src/shared/lib/table-sort.ts` | `E012:23 E045:17 E095:8 E128:10 E160:8 E161:4 E161:6t E171:2 E265:2` |
| E181 | [`src/lib/theme-script.ts`](../apps/erp/src/lib/theme-script.ts) | `src/shared/theme/theme-script.ts` | `E023:7 E182:4 E266:3` |
| E182 | [`src/lib/theme.ts`](../apps/erp/src/lib/theme.ts) | `src/shared/theme/theme.ts` | `E073:5 E266:4` |
| E183 | [`src/lib/utils.ts`](../apps/erp/src/lib/utils.ts) | `src/shared/lib/utils.ts` | `E021:25 E048:10 E051:6 E052:2 E055:5 E057:12 E059:5 E061:7 E062:14 E065:1 E069:4 E072:13 E074:3 E075:3 E076:4 E077:2 E078:2 E079:2 E080:4 E081:3 E082:6 E083:8 E084:1 E085:5 E086:3 E087:6 E089:16 E092:18 E097:23 E098:13 E105:12 E106:10 E108:9 E110:9 E121:23 E125:18 E148:13` |
| E185 | [`tests/components/admin/admin-list-header.test.tsx`](../apps/erp/tests/components/admin/admin-list-header.test.tsx) | `tests/shared/components/admin/admin-list-header.test.tsx` | — |
| E186 | [`tests/components/admin/fold-button.test.tsx`](../apps/erp/tests/components/admin/fold-button.test.tsx) | `tests/shared/components/admin/fold-button.test.tsx` | — |
| E187 | [`tests/components/admin/list-table.test.tsx`](../apps/erp/tests/components/admin/list-table.test.tsx) | `tests/shared/components/admin/list-table.test.tsx` | — |
| E189 | [`tests/components/admin/reorder-buttons.test.tsx`](../apps/erp/tests/components/admin/reorder-buttons.test.tsx) | `tests/shared/components/admin/reorder-buttons.test.tsx` | — |
| E190 | [`tests/components/admin/smart-pagination.test.tsx`](../apps/erp/tests/components/admin/smart-pagination.test.tsx) | `tests/shared/components/admin/smart-pagination.test.tsx` | — |
| E191 | [`tests/components/admin/status-badge.test.tsx`](../apps/erp/tests/components/admin/status-badge.test.tsx) | `tests/shared/components/admin/status-badge.test.tsx` | — |
| E249 | [`tests/hooks/use-list-reorder.test.tsx`](../apps/erp/tests/hooks/use-list-reorder.test.tsx) | `tests/shared/hooks/use-list-reorder.test.tsx` | — |
| E252 | [`tests/hooks/use-table-sort.test.tsx`](../apps/erp/tests/hooks/use-table-sort.test.tsx) | `tests/shared/hooks/use-table-sort.test.tsx` | — |
| E253 | [`tests/hooks/use-wizard-steps.test.tsx`](../apps/erp/tests/hooks/use-wizard-steps.test.tsx) | `tests/shared/hooks/use-wizard-steps.test.tsx` | — |
| E255 | [`tests/lib/array.test.ts`](../apps/erp/tests/lib/array.test.ts) | `tests/shared/lib/array.test.ts` | — |
| E256 | [`tests/lib/category-tree.test.ts`](../apps/erp/tests/lib/category-tree.test.ts) | `tests/shared/catalog/category-tree.test.ts` | — |
| E257 | [`tests/lib/errors.test.ts`](../apps/erp/tests/lib/errors.test.ts) | `tests/shared/lib/errors.test.ts` | — |
| E258 | [`tests/lib/format.test.ts`](../apps/erp/tests/lib/format.test.ts) | `tests/shared/lib/format.test.ts` | — |
| E261 | [`tests/lib/pagination.test.ts`](../apps/erp/tests/lib/pagination.test.ts) | `tests/shared/lib/pagination.test.ts` | — |
| E262 | [`tests/lib/slug.test.ts`](../apps/erp/tests/lib/slug.test.ts) | `tests/shared/catalog/slug.test.ts` | — |
| E265 | [`tests/lib/table-sort.test.ts`](../apps/erp/tests/lib/table-sort.test.ts) | `tests/shared/lib/table-sort.test.ts` | — |
| E266 | [`tests/lib/theme.test.ts`](../apps/erp/tests/lib/theme.test.ts) | `tests/shared/theme/theme.test.ts` | — |

### E2

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| E060 | [`src/components/forms/category-picker.tsx`](../apps/erp/src/components/forms/category-picker.tsx) | `src/shared/components/forms/category-picker.tsx` | `E092:23 E125:19 E226:30*` |
| E061 | [`src/components/forms/editor-form-parts.tsx`](../apps/erp/src/components/forms/editor-form-parts.tsx) | `src/shared/components/forms/editor-form-parts.tsx` | `E089:17 E092:24 E097:24 E125:20 E192:5 E192:6 E201:16* E209:19* E217:15* E226:15*` |
| E062 | [`src/components/forms/entity-media-upload.tsx`](../apps/erp/src/components/forms/entity-media-upload.tsx) | `src/shared/components/forms/entity-media-upload.tsx` | `E092:26 E125:22 E193:13 E201:21* E217:20* E218:23* E226:20*` |
| E063 | [`src/components/forms/hover-image-upload.tsx`](../apps/erp/src/components/forms/hover-image-upload.tsx) | `src/shared/components/forms/hover-image-upload.tsx` | `E092:25 E125:21 E194:9` |
| E064 | [`src/components/forms/image-actions.tsx`](../apps/erp/src/components/forms/image-actions.tsx) | `src/shared/components/forms/image-actions.tsx` | `E066:5 E068:4 E097:16 E195:3` |
| E065 | [`src/components/forms/lang-tag.tsx`](../apps/erp/src/components/forms/lang-tag.tsx) | `src/shared/components/forms/lang-tag.tsx` | `E061:6 E066:6` |
| E066 | [`src/components/forms/media-frame.tsx`](../apps/erp/src/components/forms/media-frame.tsx) | `src/shared/components/forms/media-frame.tsx` | `E062:15 E063:9 E097:17` |
| E067 | [`src/components/forms/related-items-field.tsx`](../apps/erp/src/components/forms/related-items-field.tsx) | `src/shared/components/forms/related-items-field.tsx` | `E092:27 E125:23 E201:25* E209:29* E217:24* E226:26*` |
| E068 | [`src/components/forms/single-image-field.tsx`](../apps/erp/src/components/forms/single-image-field.tsx) | `src/shared/components/forms/single-image-field.tsx` | `E142:15 E241:56* E242:69*` |
| E069 | [`src/components/forms/status-choice.tsx`](../apps/erp/src/components/forms/status-choice.tsx) | `src/shared/components/forms/status-choice.tsx` | `E089:10 E092:10 E125:11 E196:3` |
| E087 | [`src/components/ui/thumb.tsx`](../apps/erp/src/components/ui/thumb.tsx) | `src/shared/components/ui/thumb.tsx` | `E093:12 E098:11 E126:15 E142:16` |
| E156 | [`src/hooks/use-hover-image-fields.ts`](../apps/erp/src/hooks/use-hover-image-fields.ts) | `src/shared/hooks/use-hover-image-fields.ts` | `E094:9 E127:8` |
| E157 | [`src/hooks/use-image-upload.ts`](../apps/erp/src/hooks/use-image-upload.ts) | `src/shared/hooks/use-image-upload.ts` | `E068:5 E097:15 E248:10` |
| E160 | [`src/hooks/use-paginated-list.ts`](../apps/erp/src/hooks/use-paginated-list.ts) | `src/shared/hooks/use-paginated-list.ts` | `E012:20 E029:17 E030:19 E039:11 E040:17 E041:17 E045:15 E095:6 E128:12 E153:9 E250:3 E251:7` |
| E163 | [`src/lib/api/client.ts`](../apps/erp/src/lib/api/client.ts) | `src/infrastructure/api/client.ts` | `E017:15 E020:11 E021:19 E025:15 E032:22 E033:14 E036:14 E037:11 E038:15 E039:14 E043:14 E045:13 E062:9 E063:6 E068:7 E070:4 E072:15 E088:14 E092:19 E097:18 E113:4 E126:16 E131:14 E148:5 E153:6 E157:4 E160:5 E166:1 E169:1 E176:13 E193:6* E194:4* E194:10 E197:41d E197:72d E197:95d E199:13* E202:12* E205:22* E209:24* E210:11* E211:19* E213:5* E214:39* E216:69* E218:11* E219:11* E224:41* E227:21* E229:23* E233:31* E235:8* E238:13* E239:4 E239:7* E240:22* E243:6* E244:13* E245:29* E246:24* E246:25* E246:33 E247:46* E248:4* E248:9 E251:5* E254:25d E254:77d E254:101d E254:124d E254:166d E254:194d E254:214d E254:224d E259:2 E263:32*` |
| E166 | [`src/lib/erp-permissions.ts`](../apps/erp/src/lib/erp-permissions.ts) | `src/infrastructure/session/erp-permissions.ts` | `E010:10 E011:7 E012:15 E014:12 E015:7 E016:18 E017:17 E018:8 E019:16 E020:12 E020:28 E021:23 E025:17 E026:8 E027:16 E029:13 E030:16 E032:21 E033:16 E034:8 E035:12 E036:15 E037:12 E038:16 E039:17 E040:12 E041:18 E042:12 E046:12 E072:14 E095:11 E108:8 E121:19 E126:17 E176:16` |
| E169 | [`src/lib/media.ts`](../apps/erp/src/lib/media.ts) | `src/shared/lib/media.ts` | `E062:10 E063:8 E064:6 E068:6 E087:5 E097:14 E142:17 E157:6 E259:3` |
| E176 | [`src/lib/store/core.ts`](../apps/erp/src/lib/store/core.ts) | `src/infrastructure/store/core.ts` | `E177:6 E177:8` |
| E177 | [`src/lib/store/index.ts`](../apps/erp/src/lib/store/index.ts) | `src/infrastructure/store/index.ts` | `E010:11 E012:18 E014:13 E015:8 E016:21 E017:18 E018:9 E019:18 E020:29 E021:24 E025:18 E026:9 E027:18 E030:17 E032:24 E033:17 E034:9 E040:15 E042:11 E056:11 E088:17 E089:15 E097:22 E101:3 E105:11 E119:3 E121:22 E122:7 E127:5 E128:6 E137:4 E143:15 E153:5 E188:20* E198:15* E199:10* E200:45* E201:12* E202:20* E203:66* E204:50* E205:27* E208:46* E209:13* E210:95* E211:20* E214:35* E216:63* E217:9* E218:19* E219:90* E220:39* E221:29* E222:12* E225:12* E226:11* E227:33* E229:83* E230:6* E231:35* E232:67* E233:45* E239:20* E240:24* E241:60* E242:73* E245:20* E247:49* E263:109d E263:122d E263:135d E263:171d E263:218d E263:242d E263:282d E263:313d E263:337d E263:358d E263:398d E263:439d E263:476d E263:503d E263:557d` |
| E178 | [`src/lib/store/normalizers.ts`](../apps/erp/src/lib/store/normalizers.ts) | `src/infrastructure/store/normalizers.ts` | `E176:14 E205:34 E230:10 E264:3` |
| E179 | [`src/lib/store/types.ts`](../apps/erp/src/lib/store/types.ts) | `src/infrastructure/store/types.ts` | `E030:21 E040:19 E110:8 E114:3 E143:16 E176:26 E178:2` |
| E192 | [`tests/components/forms/editor-form-parts.test.tsx`](../apps/erp/tests/components/forms/editor-form-parts.test.tsx) | `tests/shared/components/forms/editor-form-parts.test.tsx` | — |
| E193 | [`tests/components/forms/entity-media-upload.test.tsx`](../apps/erp/tests/components/forms/entity-media-upload.test.tsx) | `tests/shared/components/forms/entity-media-upload.test.tsx` | — |
| E194 | [`tests/components/forms/hover-image-upload.test.tsx`](../apps/erp/tests/components/forms/hover-image-upload.test.tsx) | `tests/shared/components/forms/hover-image-upload.test.tsx` | — |
| E195 | [`tests/components/forms/image-actions.test.tsx`](../apps/erp/tests/components/forms/image-actions.test.tsx) | `tests/shared/components/forms/image-actions.test.tsx` | — |
| E196 | [`tests/components/forms/status-choice.test.tsx`](../apps/erp/tests/components/forms/status-choice.test.tsx) | `tests/shared/components/forms/status-choice.test.tsx` | — |
| E248 | [`tests/hooks/use-image-upload.test.tsx`](../apps/erp/tests/hooks/use-image-upload.test.tsx) | `tests/shared/hooks/use-image-upload.test.tsx` | — |
| E250 | [`tests/hooks/use-paginated-list.test.tsx`](../apps/erp/tests/hooks/use-paginated-list.test.tsx) | `tests/shared/hooks/use-paginated-list.test.tsx` | — |
| E251 | [`tests/hooks/use-server-page.test.tsx`](../apps/erp/tests/hooks/use-server-page.test.tsx) | `tests/shared/hooks/use-server-page.test.tsx` | — |
| E254 | [`tests/lib/api/client.test.ts`](../apps/erp/tests/lib/api/client.test.ts) | `tests/infrastructure/api/client.test.ts` | — |
| E259 | [`tests/lib/media.test.ts`](../apps/erp/tests/lib/media.test.ts) | `tests/shared/lib/media.test.ts` | — |
| E263 | [`tests/lib/store/core.test.ts`](../apps/erp/tests/lib/store/core.test.ts) | `tests/infrastructure/store/core.test.ts` | — |
| E264 | [`tests/lib/store/normalizers.test.ts`](../apps/erp/tests/lib/store/normalizers.test.ts) | `tests/infrastructure/store/normalizers.test.ts` | — |

### E3

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| E023 | [`src/app/layout.tsx`](../apps/erp/src/app/layout.tsx) | Keep route | — |
| E024 | [`src/app/login/page.tsx`](../apps/erp/src/app/login/page.tsx) | Keep route | — |
| E031 | [`src/app/page.tsx`](../apps/erp/src/app/page.tsx) | Keep route | — |
| E054 | [`src/components/admin/permission-gate.tsx`](../apps/erp/src/components/admin/permission-gate.tsx) | `src/shell/permission-gate.tsx` | `E010:5 E011:3 E012:9 E014:5 E015:3 E016:10 E017:6 E018:5 E019:9 E021:8 E025:6 E026:3 E027:9 E029:7 E032:7 E033:6 E034:3 E035:5 E036:6 E037:5 E038:6 E039:7 E040:4 E041:6 E042:7 E043:8 E044:5 E045:8 E046:5 E121:7 E188:27` |
| E070 | [`src/components/providers/admin-auth.tsx`](../apps/erp/src/components/providers/admin-auth.tsx) | `src/features/auth/admin-auth.tsx` | `E010:6 E011:4 E012:10 E014:6 E015:4 E016:11 E017:7 E018:6 E019:10 E020:4 E021:11 E023:5 E024:5 E025:7 E026:4 E027:10 E029:8 E030:8 E031:5 E032:8 E033:7 E034:4 E035:6 E036:7 E037:6 E038:7 E039:8 E040:5 E041:7 E042:6 E043:10 E044:7 E045:10 E046:6 E072:11 E108:5 E121:8 E122:6 E188:7* E197:42d E197:73d E197:96d E198:35* E200:13* E203:12* E204:11* E208:38* E210:25* E211:12* E214:29* E216:52* E219:25* E220:27* E221:18* E222:15* E224:43* E225:5* E229:31* E231:9* E232:11* E233:23* E238:15* E239:16* E240:13* E241:44* E242:52* E244:20* E245:7* E246:20* E247:42*` |
| E071 | [`src/components/providers/erp-toaster.tsx`](../apps/erp/src/components/providers/erp-toaster.tsx) | `src/shell/erp-toaster.tsx` | `E023:6` |
| E072 | [`src/components/shell/admin-shell.tsx`](../apps/erp/src/components/shell/admin-shell.tsx) | `src/shell/admin-shell.tsx` | `E010:7 E011:5 E012:11 E014:7 E015:5 E016:12 E017:14 E018:7 E019:11 E020:5 E021:12 E025:8 E026:5 E027:11 E029:9 E030:6 E032:10 E033:8 E034:5 E035:9 E036:8 E037:7 E038:8 E039:9 E040:6 E041:8 E042:5 E043:9 E044:6 E045:9 E046:7 E054:3 E121:9 E198:39 E200:21* E203:8* E204:7* E208:42* E210:15* E211:13* E214:26* E216:48* E219:15* E220:35* E221:14* E224:47* E225:8* E229:27* E231:5* E232:7* E233:19* E238:18* E239:9* E240:17* E241:52* E242:65* E244:24* E247:38*` |
| E073 | [`src/components/shell/theme-menu.tsx`](../apps/erp/src/components/shell/theme-menu.tsx) | `src/shell/theme-menu.tsx` | `E072:16` |
| E122 | [`src/features/orders/components/order-review-flag-alerts.tsx`](../apps/erp/src/features/orders/components/order-review-flag-alerts.tsx) | `src/features/order-alerts/components/order-review-flag-alerts.tsx` | `E072:12 E222:5` |
| E170 | [`src/lib/order-review-flags.ts`](../apps/erp/src/lib/order-review-flags.ts) | `src/features/order-alerts/lib/order-review-flags.ts` | `E105:7 E122:8` |
| E188 | [`tests/components/admin/permission-gate.test.tsx`](../apps/erp/tests/components/admin/permission-gate.test.tsx) | `tests/shell/permission-gate.test.tsx` | — |
| E197 | [`tests/components/providers/admin-auth.test.tsx`](../apps/erp/tests/components/providers/admin-auth.test.tsx) | `tests/features/auth/admin-auth.test.tsx` | — |
| E198 | [`tests/components/shell/admin-shell.test.tsx`](../apps/erp/tests/components/shell/admin-shell.test.tsx) | `tests/shell/admin-shell.test.tsx` | — |
| E222 | [`tests/features/orders/components/order-review-flag-alerts.test.tsx`](../apps/erp/tests/features/orders/components/order-review-flag-alerts.test.tsx) | `tests/features/order-alerts/components/order-review-flag-alerts.test.tsx` | — |

### E4

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| E010 | [`src/app/advices/[id]/edit/page.tsx`](../apps/erp/src/app/advices/%5Bid%5D/edit/page.tsx) | Keep route | — |
| E011 | [`src/app/advices/new/page.tsx`](../apps/erp/src/app/advices/new/page.tsx) | Keep route | — |
| E012 | [`src/app/advices/page.tsx`](../apps/erp/src/app/advices/page.tsx) | Keep route | `E200:55` |
| E014 | [`src/app/categories/[id]/edit/page.tsx`](../apps/erp/src/app/categories/%5Bid%5D/edit/page.tsx) | Keep route | — |
| E015 | [`src/app/categories/new/page.tsx`](../apps/erp/src/app/categories/new/page.tsx) | Keep route | — |
| E016 | [`src/app/categories/page.tsx`](../apps/erp/src/app/categories/page.tsx) | Keep route | `E204:58` |
| E089 | [`src/features/advices/components/advice-form.tsx`](../apps/erp/src/features/advices/components/advice-form.tsx) | Keep | `E010:8 E011:6` |
| E090 | [`src/features/advices/components/advices-table.tsx`](../apps/erp/src/features/advices/components/advices-table.tsx) | Keep | `E012:13` |
| E097 | [`src/features/categories/components/category-form.tsx`](../apps/erp/src/features/categories/components/category-form.tsx) | Keep | `E014:8 E015:6 E205:33` |
| E098 | [`src/features/categories/components/category-tree.tsx`](../apps/erp/src/features/categories/components/category-tree.tsx) | Keep | `E016:22 E206:5` |
| E099 | [`src/features/categories/hooks/use-collapsed-categories.ts`](../apps/erp/src/features/categories/hooks/use-collapsed-categories.ts) | Keep | `E016:23 E207:5` |
| E100 | [`src/features/categories/lib/category-order.ts`](../apps/erp/src/features/categories/lib/category-order.ts) | Keep | `E016:24` |
| E200 | [`tests/features/advices/advices-page.test.tsx`](../apps/erp/tests/features/advices/advices-page.test.tsx) | Keep test path | — |
| E204 | [`tests/features/categories/categories-page.test.tsx`](../apps/erp/tests/features/categories/categories-page.test.tsx) | Keep test path | — |
| E205 | [`tests/features/categories/components/category-form.test.tsx`](../apps/erp/tests/features/categories/components/category-form.test.tsx) | `tests/features/categories/components/category-form.test.tsx` | — |
| E206 | [`tests/features/categories/components/category-tree.test.tsx`](../apps/erp/tests/features/categories/components/category-tree.test.tsx) | `tests/features/categories/components/category-tree.test.tsx` | — |
| E207 | [`tests/features/categories/hooks/use-collapsed-categories.test.tsx`](../apps/erp/tests/features/categories/hooks/use-collapsed-categories.test.tsx) | `tests/features/categories/hooks/use-collapsed-categories.test.tsx` | — |

### E5

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| E021 | [`src/app/discounts/page.tsx`](../apps/erp/src/app/discounts/page.tsx) | Keep route | `E214:41` |
| E032 | [`src/app/products/[id]/discount/page.tsx`](../apps/erp/src/app/products/%5Bid%5D/discount/page.tsx) | Keep route | `E216:75` |
| E033 | [`src/app/products/[id]/edit/page.tsx`](../apps/erp/src/app/products/%5Bid%5D/edit/page.tsx) | Keep route | `E229:81` |
| E034 | [`src/app/products/new/page.tsx`](../apps/erp/src/app/products/new/page.tsx) | Keep route | — |
| E035 | [`src/app/products/page.tsx`](../apps/erp/src/app/products/page.tsx) | Keep route | `E231:44 E232:76 E233:79` |
| E088 | [`src/features/addons/components/item-addons-panel.tsx`](../apps/erp/src/features/addons/components/item-addons-panel.tsx) | Keep | `E017:9 E025:10 E033:12 E199:3 E210:10* E219:10* E229:22*` |
| E115 | [`src/features/discounts/components/selection-group.tsx`](../apps/erp/src/features/discounts/components/selection-group.tsx) | Keep | `E021:26` |
| E116 | [`src/features/discounts/lib/discount.ts`](../apps/erp/src/features/discounts/lib/discount.ts) | Keep | `E021:27 E032:25 E088:18 E215:10` |
| E125 | [`src/features/products/components/product-form.tsx`](../apps/erp/src/features/products/components/product-form.tsx) | Keep | `E033:11 E034:6 E226:36 E227:39 E229:42* E233:80` |
| E126 | [`src/features/products/components/products-table.tsx`](../apps/erp/src/features/products/components/products-table.tsx) | Keep | `E035:13 E128:13 E228:5` |
| E127 | [`src/features/products/hooks/use-product-form.ts`](../apps/erp/src/features/products/hooks/use-product-form.ts) | Keep | `E125:6 E230:11` |
| E128 | [`src/features/products/hooks/use-products-page.ts`](../apps/erp/src/features/products/hooks/use-products-page.ts) | Keep | `E035:15` |
| E129 | [`src/features/products/types.ts`](../apps/erp/src/features/products/types.ts) | Keep | `E125:24 E127:9` |
| E199 | [`tests/features/addons/item-addons-panel.test.tsx`](../apps/erp/tests/features/addons/item-addons-panel.test.tsx) | `tests/features/addons/components/item-addons-panel.test.tsx` | — |
| E214 | [`tests/features/discounts/bulk-discounts-page.test.tsx`](../apps/erp/tests/features/discounts/bulk-discounts-page.test.tsx) | Keep test path | — |
| E215 | [`tests/features/discounts/lib/discount.test.ts`](../apps/erp/tests/features/discounts/lib/discount.test.ts) | `tests/features/discounts/lib/discount.test.ts` | — |
| E216 | [`tests/features/discounts/product-discount-page.test.tsx`](../apps/erp/tests/features/discounts/product-discount-page.test.tsx) | Keep test path | — |
| E226 | [`tests/features/products/components/product-form.keywords.test.tsx`](../apps/erp/tests/features/products/components/product-form.keywords.test.tsx) | `tests/features/products/components/product-form.keywords.test.tsx` | — |
| E227 | [`tests/features/products/components/product-form.upload-permissions.test.tsx`](../apps/erp/tests/features/products/components/product-form.upload-permissions.test.tsx) | `tests/features/products/components/product-form.upload-permissions.test.tsx` | — |
| E228 | [`tests/features/products/components/products-table.test.tsx`](../apps/erp/tests/features/products/components/products-table.test.tsx) | `tests/features/products/components/products-table.test.tsx` | — |
| E229 | [`tests/features/products/edit-product-page.test.tsx`](../apps/erp/tests/features/products/edit-product-page.test.tsx) | Keep test path | — |
| E230 | [`tests/features/products/hooks/use-product-form.test.tsx`](../apps/erp/tests/features/products/hooks/use-product-form.test.tsx) | `tests/features/products/hooks/use-product-form.test.tsx` | — |
| E231 | [`tests/features/products/products-page.pagination.test.tsx`](../apps/erp/tests/features/products/products-page.pagination.test.tsx) | Keep test path | — |
| E232 | [`tests/features/products/products-page.reorder.test.tsx`](../apps/erp/tests/features/products/products-page.reorder.test.tsx) | Keep test path | — |
| E233 | [`tests/features/products/products-page.test.tsx`](../apps/erp/tests/features/products/products-page.test.tsx) | Keep test path | — |

### E6

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| E017 | [`src/app/collections/[id]/edit/page.tsx`](../apps/erp/src/app/collections/%5Bid%5D/edit/page.tsx) | Keep route | `E210:99` |
| E018 | [`src/app/collections/new/page.tsx`](../apps/erp/src/app/collections/new/page.tsx) | Keep route | `E208:55` |
| E019 | [`src/app/collections/page.tsx`](../apps/erp/src/app/collections/page.tsx) | Keep route | `E203:79 E208:54` |
| E025 | [`src/app/offers/[id]/edit/page.tsx`](../apps/erp/src/app/offers/%5Bid%5D/edit/page.tsx) | Keep route | `E219:94` |
| E026 | [`src/app/offers/new/page.tsx`](../apps/erp/src/app/offers/new/page.tsx) | Keep route | — |
| E027 | [`src/app/offers/page.tsx`](../apps/erp/src/app/offers/page.tsx) | Keep route | `E203:78 E220:48` |
| E091 | [`src/features/bundles/bundle-config.ts`](../apps/erp/src/features/bundles/bundle-config.ts) | Keep | `E092:22 E093:15 E094:10 E095:12 E101:2 E119:2` |
| E092 | [`src/features/bundles/components/bundle-form.tsx`](../apps/erp/src/features/bundles/components/bundle-form.tsx) | Keep | `E102:1 E117:1` |
| E093 | [`src/features/bundles/components/bundles-table.tsx`](../apps/erp/src/features/bundles/components/bundles-table.tsx) | Keep | `E019:13 E027:13` |
| E094 | [`src/features/bundles/hooks/use-bundle-form.ts`](../apps/erp/src/features/bundles/hooks/use-bundle-form.ts) | Keep | `E092:20 E103:3 E118:3` |
| E095 | [`src/features/bundles/hooks/use-bundles-list.ts`](../apps/erp/src/features/bundles/hooks/use-bundles-list.ts) | Keep | `E019:14 E027:14` |
| E096 | [`src/features/bundles/types.ts`](../apps/erp/src/features/bundles/types.ts) | Keep | `E091:2 E092:21 E093:16 E094:18 E095:13 E104:2 E120:2` |
| E101 | [`src/features/collections/collection-config.ts`](../apps/erp/src/features/collections/collection-config.ts) | Keep | `E019:15 E102:2 E103:4` |
| E102 | [`src/features/collections/components/collection-form.tsx`](../apps/erp/src/features/collections/components/collection-form.tsx) | Keep | `E017:8 E018:3 E202:25 E209:35 E210:36*` |
| E103 | [`src/features/collections/hooks/use-collection-form.ts`](../apps/erp/src/features/collections/hooks/use-collection-form.ts) | Keep | `E201:30 E209:36` |
| E104 | [`src/features/collections/types.ts`](../apps/erp/src/features/collections/types.ts) | Keep | `E102:3 E103:5` |
| E117 | [`src/features/offers/components/offer-form.tsx`](../apps/erp/src/features/offers/components/offer-form.tsx) | Keep | `E025:9 E026:6 E202:24 E217:28 E218:39 E219:36*` |
| E118 | [`src/features/offers/hooks/use-offer-form.ts`](../apps/erp/src/features/offers/hooks/use-offer-form.ts) | Keep | `E201:29 E217:29` |
| E119 | [`src/features/offers/offer-config.ts`](../apps/erp/src/features/offers/offer-config.ts) | Keep | `E027:15 E117:2 E118:4` |
| E120 | [`src/features/offers/types.ts`](../apps/erp/src/features/offers/types.ts) | Keep | `E117:3 E118:5` |
| E201 | [`tests/features/bundles/bundle-form-hover-image.test.tsx`](../apps/erp/tests/features/bundles/bundle-form-hover-image.test.tsx) | `tests/features/bundles/components/bundle-form-hover-image.test.tsx` | — |
| E202 | [`tests/features/bundles/bundle-form-item-reorder.test.tsx`](../apps/erp/tests/features/bundles/bundle-form-item-reorder.test.tsx) | `tests/features/bundles/components/bundle-form-item-reorder.test.tsx` | — |
| E203 | [`tests/features/bundles/bundles-reorder.test.tsx`](../apps/erp/tests/features/bundles/bundles-reorder.test.tsx) | Keep test path | — |
| E208 | [`tests/features/collections/collections-page.test.tsx`](../apps/erp/tests/features/collections/collections-page.test.tsx) | Keep test path | — |
| E209 | [`tests/features/collections/components/collection-form.test.tsx`](../apps/erp/tests/features/collections/components/collection-form.test.tsx) | `tests/features/collections/components/collection-form.test.tsx` | — |
| E210 | [`tests/features/collections/edit-collection-page.test.tsx`](../apps/erp/tests/features/collections/edit-collection-page.test.tsx) | Keep test path | — |
| E217 | [`tests/features/offers/components/offer-form.category.test.tsx`](../apps/erp/tests/features/offers/components/offer-form.category.test.tsx) | `tests/features/offers/components/offer-form.category.test.tsx` | — |
| E218 | [`tests/features/offers/components/offer-form.related.test.tsx`](../apps/erp/tests/features/offers/components/offer-form.related.test.tsx) | `tests/features/offers/components/offer-form.related.test.tsx` | — |
| E219 | [`tests/features/offers/edit-offer-page.test.tsx`](../apps/erp/tests/features/offers/edit-offer-page.test.tsx) | Keep test path | — |
| E220 | [`tests/features/offers/offers-page.test.tsx`](../apps/erp/tests/features/offers/offers-page.test.tsx) | Keep test path | — |

### E7

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| E036 | [`src/app/promo-codes/[id]/page.tsx`](../apps/erp/src/app/promo-codes/%5Bid%5D/page.tsx) | Keep route | — |
| E037 | [`src/app/promo-codes/new/page.tsx`](../apps/erp/src/app/promo-codes/new/page.tsx) | Keep route | — |
| E038 | [`src/app/promo-codes/page.tsx`](../apps/erp/src/app/promo-codes/page.tsx) | Keep route | — |
| E042 | [`src/app/shop-media/page.tsx`](../apps/erp/src/app/shop-media/page.tsx) | Keep route | `E241:69 E242:92` |
| E130 | [`src/features/promos/components/promo-code-detail.tsx`](../apps/erp/src/features/promos/components/promo-code-detail.tsx) | Keep | `E036:9 E109:10 E132:10 E133:8 E234:7` |
| E131 | [`src/features/promos/components/promo-code-form.tsx`](../apps/erp/src/features/promos/components/promo-code-form.tsx) | Keep | `E037:8 E235:13` |
| E132 | [`src/features/promos/components/promo-code-report.tsx`](../apps/erp/src/features/promos/components/promo-code-report.tsx) | Keep | `E036:10 E236:7` |
| E133 | [`src/features/promos/components/promo-codes-table.tsx`](../apps/erp/src/features/promos/components/promo-codes-table.tsx) | Keep | `E038:13` |
| E134 | [`src/features/promos/lib/promo-catalog.ts`](../apps/erp/src/features/promos/lib/promo-catalog.ts) | Keep | `E130:12 E131:16 E137:5 E234:8 E235:14` |
| E135 | [`src/features/promos/lib/promo-form.ts`](../apps/erp/src/features/promos/lib/promo-form.ts) | Keep | `E036:12 E037:9 E038:14 E130:19 E131:25 E133:7 E134:3 E234:9 E235:15 E237:11` |
| E136 | [`src/features/promos/lib/promo-report.ts`](../apps/erp/src/features/promos/lib/promo-report.ts) | Keep | `E020:10 E036:11 E109:9 E132:9 E236:9` |
| E137 | [`src/features/promos/lib/use-promo-catalog.ts`](../apps/erp/src/features/promos/lib/use-promo-catalog.ts) | `src/features/promos/hooks/use-promo-catalog.ts` | `E036:13 E037:10` |
| E141 | [`src/features/shop-media/components/announcements-editor.tsx`](../apps/erp/src/features/shop-media/components/announcements-editor.tsx) | Keep | `E042:19` |
| E142 | [`src/features/shop-media/components/section-editor.tsx`](../apps/erp/src/features/shop-media/components/section-editor.tsx) | Keep | `E143:17` |
| E143 | [`src/features/shop-media/components/shop-layout-editor.tsx`](../apps/erp/src/features/shop-media/components/shop-layout-editor.tsx) | Keep | `E042:20` |
| E144 | [`src/features/shop-media/hooks/use-collapsed-shop-media-items.ts`](../apps/erp/src/features/shop-media/hooks/use-collapsed-shop-media-items.ts) | Keep | `E042:14` |
| E145 | [`src/features/shop-media/hooks/use-collapsed-shop-media.ts`](../apps/erp/src/features/shop-media/hooks/use-collapsed-shop-media.ts) | Keep | `E042:13` |
| E146 | [`src/features/shop-media/lib/editable-section.ts`](../apps/erp/src/features/shop-media/lib/editable-section.ts) | Keep | `E042:18 E142:19 E143:23` |
| E147 | [`src/features/shop-media/types.ts`](../apps/erp/src/features/shop-media/types.ts) | Keep | `E042:17 E141:13 E142:20 E143:24 E146:2` |
| E234 | [`tests/features/promos/promo-code-detail.test.tsx`](../apps/erp/tests/features/promos/promo-code-detail.test.tsx) | `tests/features/promos/screens/promo-code-detail.test.tsx` | — |
| E235 | [`tests/features/promos/promo-code-form.test.tsx`](../apps/erp/tests/features/promos/promo-code-form.test.tsx) | `tests/features/promos/components/promo-code-form.test.tsx` | — |
| E236 | [`tests/features/promos/promo-code-report.test.tsx`](../apps/erp/tests/features/promos/promo-code-report.test.tsx) | `tests/features/promos/components/promo-code-report.test.tsx` | — |
| E237 | [`tests/features/promos/promo-form.test.ts`](../apps/erp/tests/features/promos/promo-form.test.ts) | `tests/features/promos/lib/promo-form.test.ts` | — |
| E241 | [`tests/features/shop-media/shop-layout-editor.test.tsx`](../apps/erp/tests/features/shop-media/shop-layout-editor.test.tsx) | Keep test path | — |
| E242 | [`tests/features/shop-media/shop-media-page.test.tsx`](../apps/erp/tests/features/shop-media/shop-media-page.test.tsx) | Keep test path | — |

### E8

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| E020 | [`src/app/dashboard/page.tsx`](../apps/erp/src/app/dashboard/page.tsx) | Keep route | `E211:25` |
| E040 | [`src/app/sales/page.tsx`](../apps/erp/src/app/sales/page.tsx) | Keep route | `E239:45` |
| E105 | [`src/features/dashboard/components/attention-strip.tsx`](../apps/erp/src/features/dashboard/components/attention-strip.tsx) | Keep | `E020:6` |
| E106 | [`src/features/dashboard/components/catalog-health.tsx`](../apps/erp/src/features/dashboard/components/catalog-health.tsx) | Keep | `E020:7` |
| E107 | [`src/features/dashboard/components/ending-discounts.tsx`](../apps/erp/src/features/dashboard/components/ending-discounts.tsx) | Keep | `E020:8` |
| E108 | [`src/features/dashboard/components/new-menu.tsx`](../apps/erp/src/features/dashboard/components/new-menu.tsx) | Keep | `E020:13` |
| E109 | [`src/features/dashboard/components/promo-attention.tsx`](../apps/erp/src/features/dashboard/components/promo-attention.tsx) | Keep | `E020:9 E236:8` |
| E110 | [`src/features/dashboard/components/sales-pulse.tsx`](../apps/erp/src/features/dashboard/components/sales-pulse.tsx) | Keep | `E020:14` |
| E111 | [`src/features/dashboard/components/stock-alerts.tsx`](../apps/erp/src/features/dashboard/components/stock-alerts.tsx) | Keep | `E020:15` |
| E112 | [`src/features/dashboard/components/top-sellers.tsx`](../apps/erp/src/features/dashboard/components/top-sellers.tsx) | Keep | `E020:16` |
| E113 | [`src/features/dashboard/hooks/use-payment-summary.ts`](../apps/erp/src/features/dashboard/hooks/use-payment-summary.ts) | Keep | `E020:27 E213:7` |
| E114 | [`src/features/dashboard/lib/metrics.ts`](../apps/erp/src/features/dashboard/lib/metrics.ts) | Keep | `E020:26 E106:8 E107:8 E110:6 E111:12 E212:3` |
| E211 | [`tests/features/dashboard/dashboard-page.test.tsx`](../apps/erp/tests/features/dashboard/dashboard-page.test.tsx) | Keep test path | — |
| E212 | [`tests/features/dashboard/lib/metrics.test.ts`](../apps/erp/tests/features/dashboard/lib/metrics.test.ts) | `tests/features/dashboard/lib/metrics.test.ts` | — |
| E213 | [`tests/features/dashboard/use-payment-summary.test.tsx`](../apps/erp/tests/features/dashboard/use-payment-summary.test.tsx) | `tests/features/dashboard/hooks/use-payment-summary.test.tsx` | — |
| E239 | [`tests/features/sales/sales-page.test.tsx`](../apps/erp/tests/features/sales/sales-page.test.tsx) | Keep test path | — |

### E9

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| E028 | [`src/app/orders/[id]/page.tsx`](../apps/erp/src/app/orders/%5Bid%5D/page.tsx) | Keep route | — |
| E029 | [`src/app/orders/page.tsx`](../apps/erp/src/app/orders/page.tsx) | Keep route | `E224:58` |
| E030 | [`src/app/orders/reconciliation/page.tsx`](../apps/erp/src/app/orders/reconciliation/page.tsx) | Keep route | `E225:31` |
| E041 | [`src/app/shipping/page.tsx`](../apps/erp/src/app/shipping/page.tsx) | Keep route | `E240:74d E240:94d E240:109d E240:119d E240:129d E240:140d E240:152d E240:163d E240:174d E240:182d E240:194d E240:203d E240:212d E240:225d E240:233d` |
| E056 | [`src/components/admin/shipping-actions.tsx`](../apps/erp/src/components/admin/shipping-actions.tsx) | `src/features/shipping/components/shipping-actions.tsx` | `E041:13 E121:24` |
| E121 | [`src/features/orders/components/order-details-view.tsx`](../apps/erp/src/features/orders/components/order-details-view.tsx) | Keep | `E028:2 E221:37` |
| E123 | [`src/features/orders/components/orders-table.tsx`](../apps/erp/src/features/orders/components/orders-table.tsx) | Keep | `E029:12 E029:19` |
| E124 | [`src/features/orders/lib/order-savings.ts`](../apps/erp/src/features/orders/lib/order-savings.ts) | Keep | `E121:26 E223:2` |
| E139 | [`src/features/shipping/components/shipments-table.tsx`](../apps/erp/src/features/shipping/components/shipments-table.tsx) | Keep | `E041:15` |
| E140 | [`src/features/shipping/lib/labels.ts`](../apps/erp/src/features/shipping/lib/labels.ts) | Keep | `E041:16 E121:25 E139:14 E240:35` |
| E221 | [`tests/features/orders/components/order-details-view.test.tsx`](../apps/erp/tests/features/orders/components/order-details-view.test.tsx) | `tests/features/orders/components/order-details-view.test.tsx` | — |
| E223 | [`tests/features/orders/lib/order-savings.test.ts`](../apps/erp/tests/features/orders/lib/order-savings.test.ts) | `tests/features/orders/lib/order-savings.test.ts` | — |
| E224 | [`tests/features/orders/orders-page.test.tsx`](../apps/erp/tests/features/orders/orders-page.test.tsx) | Keep test path | — |
| E225 | [`tests/features/orders/reconciliation-page.test.tsx`](../apps/erp/tests/features/orders/reconciliation-page.test.tsx) | Keep test path | — |
| E240 | [`tests/features/shipping/shipping-page.test.tsx`](../apps/erp/tests/features/shipping/shipping-page.test.tsx) | Keep test path | — |

### E10

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| E039 | [`src/app/reviews/page.tsx`](../apps/erp/src/app/reviews/page.tsx) | Keep route | `E238:22` |
| E043 | [`src/app/staff/[id]/edit/page.tsx`](../apps/erp/src/app/staff/%5Bid%5D/edit/page.tsx) | Keep route | `E244:35` |
| E044 | [`src/app/staff/new/page.tsx`](../apps/erp/src/app/staff/new/page.tsx) | Keep route | `E245:33` |
| E045 | [`src/app/staff/page.tsx`](../apps/erp/src/app/staff/page.tsx) | Keep route | `E246:32` |
| E046 | [`src/app/trash/page.tsx`](../apps/erp/src/app/trash/page.tsx) | Keep route | `E247:103` |
| E138 | [`src/features/reviews/components/reviews-table.tsx`](../apps/erp/src/features/reviews/components/reviews-table.tsx) | Keep | `E039:13` |
| E148 | [`src/features/staff/components/staff-editor-form.tsx`](../apps/erp/src/features/staff/components/staff-editor-form.tsx) | Keep | `E043:5 E044:3 E243:8` |
| E149 | [`src/features/staff/components/staff-table.tsx`](../apps/erp/src/features/staff/components/staff-table.tsx) | Keep | `E045:12` |
| E150 | [`src/features/staff/lib/staff-form-state.ts`](../apps/erp/src/features/staff/lib/staff-form-state.ts) | Keep | `E043:6 E044:4 E148:14 E243:9` |
| E151 | [`src/features/staff/types.ts`](../apps/erp/src/features/staff/types.ts) | Keep | `E043:7 E045:6 E148:15 E149:5 E150:1` |
| E152 | [`src/features/trash/components/deleted-list.tsx`](../apps/erp/src/features/trash/components/deleted-list.tsx) | Keep | `E046:14` |
| E153 | [`src/features/trash/hooks/use-trash-page.ts`](../apps/erp/src/features/trash/hooks/use-trash-page.ts) | Keep | `E046:15` |
| E154 | [`src/features/trash/types.ts`](../apps/erp/src/features/trash/types.ts) | Keep | `E152:7 E153:11` |
| E238 | [`tests/features/reviews/reviews-page.test.tsx`](../apps/erp/tests/features/reviews/reviews-page.test.tsx) | Keep test path | — |
| E243 | [`tests/features/staff/components/staff-editor-form.test.tsx`](../apps/erp/tests/features/staff/components/staff-editor-form.test.tsx) | `tests/features/staff/components/staff-editor-form.test.tsx` | — |
| E244 | [`tests/features/staff/edit-staff-page.test.tsx`](../apps/erp/tests/features/staff/edit-staff-page.test.tsx) | Keep test path | — |
| E245 | [`tests/features/staff/new-staff-page.test.tsx`](../apps/erp/tests/features/staff/new-staff-page.test.tsx) | Keep test path | — |
| E246 | [`tests/features/staff/staff-page.test.tsx`](../apps/erp/tests/features/staff/staff-page.test.tsx) | Keep test path | — |
| E247 | [`tests/features/trash/trash-page.test.tsx`](../apps/erp/tests/features/trash/trash-page.test.tsx) | Keep test path | — |

## Storefront file map

[Read the Storefront plan first](#storefront-migration-plan). Source snapshot `47697f45`. All paths are relative to `apps/storefront/`. Each tracked path appears once. Source links point to the pre-migration paths. The numeric IDs remain useful after files move.

The phase assigns ownership of the original file. Change callers and mock paths as soon as a target moves, even if the caller belongs to a later phase. Keep means the path stays. The plan covers extractions, newly created files and eventual retirement of compatibility exports. A phase-zero entry can need a config edit later.

The last column lists direct consumers as file ID followed by original line number. A star marks a Vitest mock or mock helper, t marks a type-only statement, and d marks a dynamic import. Repeated sites in one file matter. Counts include only literal local specifiers resolved from TypeScript, TSX, MJS and CJS. Check computed paths, configuration, route discovery, assets and CSS separately.

| Phase | Tracked | Moves | Source moves | Test moves |
|---|---:|---:|---:|---:|
| S0 | 36 | 0 | 0 | 0 |
| S1 | 35 | 35 | 26 | 9 |
| S2 | 12 | 12 | 9 | 3 |
| S3 | 8 | 6 | 3 | 3 |
| S4 | 16 | 16 | 11 | 5 |
| S5 | 15 | 14 | 7 | 7 |
| S6 | 35 | 35 | 21 | 14 |
| S7 | 36 | 19 | 11 | 8 |
| S8 | 15 | 11 | 7 | 4 |
| S9 | 35 | 26 | 17 | 9 |
| S10 | 12 | 9 | 4 | 5 |
| S11 | 19 | 14 | 7 | 7 |
| S12 | 44 | 28 | 15 | 13 |

### S0

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| S195 | [`src/proxy.ts`](../apps/storefront/src/proxy.ts) | Keep | `S287:4` |
| S001 | [`components.json`](../apps/storefront/components.json) | Keep | — |
| S002 | [`e2e/fixtures/api-server.mjs`](../apps/storefront/e2e/fixtures/api-server.mjs) | Keep | — |
| S003 | [`e2e/scroll.spec.ts`](../apps/storefront/e2e/scroll.spec.ts) | Keep | — |
| S004 | [`next.config.ts`](../apps/storefront/next.config.ts) | Keep | — |
| S005 | [`package.json`](../apps/storefront/package.json) | Keep | — |
| S006 | [`playwright.config.ts`](../apps/storefront/playwright.config.ts) | Keep | — |
| S007 | [`postcss.config.cjs`](../apps/storefront/postcss.config.cjs) | Keep | — |
| S008 | [`postcss.config.mjs`](../apps/storefront/postcss.config.mjs) | Keep | — |
| S009 | [`public/apple-icon.png`](../apps/storefront/public/apple-icon.png) | Keep | — |
| S010 | [`public/capella logo.png`](../apps/storefront/public/capella%20logo.png) | Keep | — |
| S011 | [`public/capella logo1.png`](../apps/storefront/public/capella%20logo1.png) | Keep | — |
| S012 | [`public/capella logo2.png`](../apps/storefront/public/capella%20logo2.png) | Keep | — |
| S013 | [`public/favicon.ico`](../apps/storefront/public/favicon.ico) | Keep | — |
| S014 | [`public/icon.png`](../apps/storefront/public/icon.png) | Keep | — |
| S015 | [`public/logoblack.png`](../apps/storefront/public/logoblack.png) | Keep | — |
| S016 | [`public/payments/e-and-money.svg`](../apps/storefront/public/payments/e-and-money.svg) | Keep | — |
| S017 | [`public/payments/meeza.svg`](../apps/storefront/public/payments/meeza.svg) | Keep | — |
| S018 | [`public/payments/orange-cash.svg`](../apps/storefront/public/payments/orange-cash.svg) | Keep | — |
| S019 | [`public/payments/vodafone-cash.svg`](../apps/storefront/public/payments/vodafone-cash.svg) | Keep | — |
| S020 | [`public/payments/we-pay.svg`](../apps/storefront/public/payments/we-pay.svg) | Keep | — |
| S202 | [`tailwind.config.ts`](../apps/storefront/tailwind.config.ts) | Keep | — |
| S249 | [`tests/contracts/storefront-client.contract.test.ts`](../apps/storefront/tests/contracts/storefront-client.contract.test.ts) | Keep test path | — |
| S250 | [`tests/helpers/cart.ts`](../apps/storefront/tests/helpers/cart.ts) | Keep test path | `S204:10d S212:22d S218:17d S225:17d S231:40d S232:18d S238:19d S291:22d` |
| S251 | [`tests/helpers/media-query.ts`](../apps/storefront/tests/helpers/media-query.ts) | Keep test path | `S211:11 S231:55 S238:44 S242:43 S295:11 S298:304` |
| S252 | [`tests/setup.ts`](../apps/storefront/tests/setup.ts) | Keep test path | — |
| S277 | [`tests/unit/next-config.test.ts`](../apps/storefront/tests/unit/next-config.test.ts) | Keep test path | — |
| S287 | [`tests/unit/proxy.test.ts`](../apps/storefront/tests/unit/proxy.test.ts) | Keep test path | — |
| S294 | [`tests/unit/shared-ui.test.tsx`](../apps/storefront/tests/unit/shared-ui.test.tsx) | Keep test path | — |
| S311 | [`tsconfig.json`](../apps/storefront/tsconfig.json) | Keep | — |
| S312 | [`vitest.config.ts`](../apps/storefront/vitest.config.ts) | Keep | — |
| S313 | [`e2e/fixtures/data.mjs`](../apps/storefront/e2e/fixtures/data.mjs) | Keep | — |
| S314 | [`e2e/gestures.spec.ts`](../apps/storefront/e2e/gestures.spec.ts) | Keep | — |
| S315 | [`e2e/overlays.spec.ts`](../apps/storefront/e2e/overlays.spec.ts) | Keep | — |
| S316 | [`e2e/shop.spec.ts`](../apps/storefront/e2e/shop.spec.ts) | Keep | — |
| S317 | [`e2e/touch.ts`](../apps/storefront/e2e/touch.ts) | Keep | — |

### S1

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| S083 | [`src/components/layout/breadcrumb.tsx`](../apps/storefront/src/components/layout/breadcrumb.tsx) | `src/shared/components/breadcrumb.tsx` | `S024:4 S026:3 S029:4 S030:4 S031:2 S032:7 S036:4 S038:4 S039:3 S040:3 S044:4 S047:5 S053:1 S090:3 S097:2 S228:23* S263:13* S264:76* S274:18* S278:10*` |
| S132 | [`src/components/ui/card-image-carousel.tsx`](../apps/storefront/src/components/ui/card-image-carousel.tsx) | `src/shared/components/ui/card-image-carousel.tsx` | `S088:11 S111:12 S113:16 S126:13 S127:6 S211:9 S241:17* S242:42 S295:10` |
| S133 | [`src/components/ui/collection-illustration.tsx`](../apps/storefront/src/components/ui/collection-illustration.tsx) | `src/shared/components/ui/collection-illustration.tsx` | `S073:11 S080:7 S095:18 S113:9 S126:8 S298:71*` |
| S134 | [`src/components/ui/columns-toggle.tsx`](../apps/storefront/src/components/ui/columns-toggle.tsx) | `src/shared/components/ui/columns-toggle.tsx` | `S081:7 S092:7 S108:5 S109:11 S113:13 S124:7 S145:12 S219:18* S226:18*` |
| S135 | [`src/components/ui/coming-soon.tsx`](../apps/storefront/src/components/ui/coming-soon.tsx) | `src/shared/components/ui/coming-soon.tsx` | `S033:2 S099:3` |
| S136 | [`src/components/ui/discount-ribbon.tsx`](../apps/storefront/src/components/ui/discount-ribbon.tsx) | `src/shared/components/ui/discount-ribbon.tsx` | `S111:9 S112:11 S113:11` |
| S137 | [`src/components/ui/entity-media-gallery.tsx`](../apps/storefront/src/components/ui/entity-media-gallery.tsx) | `src/shared/components/ui/entity-media-gallery.tsx` | `S080:15 S091:15 S112:18 S221:5` |
| S138 | [`src/components/ui/icons.tsx`](../apps/storefront/src/components/ui/icons.tsx) | `src/shared/components/ui/icons.tsx` | `S064:4 S073:12 S076:4 S082:13 S083:2 S084:8 S085:10 S087:9 S088:7 S089:6 S093:10 S095:19 S096:8 S102:6 S105:5 S106:5 S111:8 S112:13 S113:14 S120:6 S121:5 S125:4 S126:11 S131:4 S134:4 S135:4 S137:11 S140:2 S144:5 S145:13` |
| S139 | [`src/components/ui/item-tags.tsx`](../apps/storefront/src/components/ui/item-tags.tsx) | `src/shared/components/ui/item-tags.tsx` | `S080:9 S091:9 S111:7 S112:12 S113:10 S126:9 S224:5` |
| S140 | [`src/components/ui/nav-arrow.tsx`](../apps/storefront/src/components/ui/nav-arrow.tsx) | `src/shared/components/ui/nav-arrow.tsx` | `S088:10 S100:7 S127:5 S129:16 S137:12 S275:4` |
| S141 | [`src/components/ui/offer-illustration.tsx`](../apps/storefront/src/components/ui/offer-illustration.tsx) | `src/shared/components/ui/offer-illustration.tsx` | `S073:10 S091:7 S095:17 S113:8 S126:7 S298:67*` |
| S142 | [`src/components/ui/product-illustration.tsx`](../apps/storefront/src/components/ui/product-illustration.tsx) | `src/shared/components/ui/product-illustration.tsx` | `S069:5 S073:9 S080:8 S088:8 S091:8 S095:16 S111:6 S112:10 S113:7 S114:4` |
| S143 | [`src/components/ui/share-button.tsx`](../apps/storefront/src/components/ui/share-button.tsx) | `src/shared/components/ui/share-button.tsx` | `S080:10 S091:10 S112:14` |
| S146 | [`src/constants/api.ts`](../apps/storefront/src/constants/api.ts) | `src/shared/constants/api.ts` | `S116:7 S118:5 S171:1 S173:2` |
| S147 | [`src/constants/brand.ts`](../apps/storefront/src/constants/brand.ts) | `src/shared/constants/brand.ts` | `S172:2 S188:3` |
| S148 | [`src/constants/socials.ts`](../apps/storefront/src/constants/socials.ts) | `src/shared/constants/socials.ts` | `S084:7 S087:10 S126:6 S300:3` |
| S149 | [`src/constants/storage.ts`](../apps/storefront/src/constants/storage.ts) | `src/shared/constants/storage.ts` | `S174:2 S178:2` |
| S150 | [`src/constants/ui.ts`](../apps/storefront/src/constants/ui.ts) | `src/shared/constants/ui.ts` | `S082:14 S086:7 S087:11 S129:22 S132:7 S251:2` |
| S151 | [`src/hooks/use-added-flash.ts`](../apps/storefront/src/hooks/use-added-flash.ts) | `src/shared/hooks/use-added-flash.ts` | `S064:6 S080:16 S091:16 S112:19 S131:6 S305:5` |
| S158 | [`src/hooks/use-focus-trap.ts`](../apps/storefront/src/hooks/use-focus-trap.ts) | `src/shared/hooks/use-focus-trap.ts` | `S068:8 S078:6` |
| S161 | [`src/hooks/use-media-query.ts`](../apps/storefront/src/hooks/use-media-query.ts) | `src/shared/hooks/use-media-query.ts` | `S068:9 S132:8` |
| S162 | [`src/hooks/use-page-scroll-lock.ts`](../apps/storefront/src/hooks/use-page-scroll-lock.ts) | `src/shared/hooks/use-page-scroll-lock.ts` | `S068:10` |
| S164 | [`src/lib/advice-video.ts`](../apps/storefront/src/lib/advice-video.ts) | `src/shared/lib/advice-video.ts` | `S126:19 S137:14 S253:2` |
| S179 | [`src/lib/category-links.ts`](../apps/storefront/src/lib/category-links.ts) | `src/shared/lib/category-links.ts` | `S026:6 S044:5 S049:9 S062:3 S069:6 S085:9 S087:8 S088:12 S089:8 S128:4 S129:17 S163:10 S183:2 S188:4 S192:3 S262:3` |
| S182 | [`src/lib/inline-links.tsx`](../apps/storefront/src/lib/inline-links.tsx) | `src/shared/lib/inline-links.tsx` | `S097:3 S271:9` |
| S194 | [`src/lib/utils.ts`](../apps/storefront/src/lib/utils.ts) | `src/shared/lib/utils.ts` | `S059:5 S084:9 S101:3 S102:7 S103:4 S104:5 S105:6 S106:6 S135:5 S139:3 S140:3` |
| S211 | [`tests/components/card-image-carousel.test.tsx`](../apps/storefront/tests/components/card-image-carousel.test.tsx) | `tests/shared/card-image-carousel.test.tsx` | — |
| S221 | [`tests/components/entity-media-gallery.test.tsx`](../apps/storefront/tests/components/entity-media-gallery.test.tsx) | `tests/shared/entity-media-gallery.test.tsx` | — |
| S224 | [`tests/components/item-tags.test.tsx`](../apps/storefront/tests/components/item-tags.test.tsx) | `tests/shared/item-tags.test.tsx` | — |
| S253 | [`tests/unit/advice-video.test.ts`](../apps/storefront/tests/unit/advice-video.test.ts) | `tests/shared/advice-video.test.ts` | — |
| S262 | [`tests/unit/category-links.test.ts`](../apps/storefront/tests/unit/category-links.test.ts) | `tests/shared/category-links.test.ts` | — |
| S271 | [`tests/unit/inline-links.test.tsx`](../apps/storefront/tests/unit/inline-links.test.tsx) | `tests/shared/inline-links.test.tsx` | — |
| S275 | [`tests/unit/nav-arrow.test.tsx`](../apps/storefront/tests/unit/nav-arrow.test.tsx) | `tests/shared/nav-arrow.test.tsx` | — |
| S300 | [`tests/unit/socials.test.ts`](../apps/storefront/tests/unit/socials.test.ts) | `tests/shared/socials.test.ts` | — |
| S305 | [`tests/unit/use-added-flash.test.tsx`](../apps/storefront/tests/unit/use-added-flash.test.tsx) | `tests/shared/use-added-flash.test.tsx` | — |

### S2

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| S166 | [`src/lib/api/client.ts`](../apps/storefront/src/lib/api/client.ts) | `src/infrastructure/api/client.ts` | `S024:5 S026:13 S029:5 S030:5 S032:8 S034:12 S036:5 S038:5 S039:5 S044:17 S047:7 S056:1 S063:6 S073:7 S077:9 S093:7 S095:15 S096:7 S116:8 S117:7 S120:7 S121:6 S145:8 S155:7 S157:16 S192:2 S193:2 S203:6* S205:9* S205:21 S208:10* S208:29 S213:5* S214:12* S220:37* S227:26* S229:26* S230:13* S239:15* S240:5* S241:24* S248:17* S248:213d S249:11 S249:257d S254:7d S254:13d S254:37d S254:45d S254:53d S254:61d S254:97d S254:124d S254:159d S254:170d S254:183d S254:192d S254:203d S254:213d S254:225d S254:236d S254:243d S254:267d S254:293d S254:309d S261:5* S263:55* S263:82 S264:244* S265:2 S273:18* S273:59d S274:43* S278:89* S285:68* S285:101 S290:85* S298:79* S303:3* S304:19* S306:17* S307:9* S308:9*` |
| S167 | [`src/lib/api/client/http.ts`](../apps/storefront/src/lib/api/client/http.ts) | `src/infrastructure/api/client/http.ts` | `S165:2 S166:26 S168:2 S255:3` |
| S168 | [`src/lib/api/client/normalizers.ts`](../apps/storefront/src/lib/api/client/normalizers.ts) | `src/infrastructure/api/client/normalizers.ts` | `S117:8 S118:6 S129:15 S165:3 S166:28 S254:315d` |
| S169 | [`src/lib/api/client/selectors.ts`](../apps/storefront/src/lib/api/client/selectors.ts) | `src/infrastructure/api/client/selectors.ts` | `S166:34 S186:2 S285:4` |
| S170 | [`src/lib/api/client/types.ts`](../apps/storefront/src/lib/api/client/types.ts) | `src/infrastructure/api/client/types.ts` | `S165:4 S166:41 S167:7 S168:3` |
| S171 | [`src/lib/api/revalidate-secret.ts`](../apps/storefront/src/lib/api/revalidate-secret.ts) | `src/infrastructure/api/revalidate-secret.ts` | `S055:4 S289:3` |
| S173 | [`src/lib/auth-provider.api.ts`](../apps/storefront/src/lib/auth-provider.api.ts) | `src/infrastructure/session/auth-provider.api.ts` | `S115:13 S166:27 S167:6 S210:134d S254:223d S254:265d S254:291d S258:20d S258:35d S258:48d S258:58d S258:75d S258:95d S258:115d` |
| S174 | [`src/lib/auth-provider.storage.ts`](../apps/storefront/src/lib/auth-provider.storage.ts) | `src/infrastructure/session/auth-provider.storage.ts` | `S115:14 S116:6` |
| S197 | [`src/types/auth-provider.types.ts`](../apps/storefront/src/types/auth-provider.types.ts) | `src/infrastructure/session/auth-provider.types.ts` | `S115:15 S173:1 S174:1` |
| S254 | [`tests/unit/api-client.test.ts`](../apps/storefront/tests/unit/api-client.test.ts) | `tests/infrastructure/api-client.test.ts` | — |
| S258 | [`tests/unit/auth-provider.api.test.ts`](../apps/storefront/tests/unit/auth-provider.api.test.ts) | `tests/infrastructure/auth-provider.api.test.ts` | — |
| S289 | [`tests/unit/revalidate-secret.test.ts`](../apps/storefront/tests/unit/revalidate-secret.test.ts) | `tests/infrastructure/revalidate-secret.test.ts` | — |

### S3

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| S035 | [`src/app/[lang]/login/page.tsx`](../apps/storefront/src/app/%5Blang%5D/login/page.tsx) | Keep route | — |
| S050 | [`src/app/[lang]/signup/page.tsx`](../apps/storefront/src/app/%5Blang%5D/signup/page.tsx) | Keep route | — |
| S072 | [`src/components/auth/auth-forms.tsx`](../apps/storefront/src/components/auth/auth-forms.tsx) | `src/features/auth/components/auth-forms.tsx` | `S035:2 S050:2 S209:4` |
| S115 | [`src/components/providers/auth-provider.tsx`](../apps/storefront/src/components/providers/auth-provider.tsx) | `src/features/auth/state/auth-provider.tsx` | `S034:6 S072:6 S085:13 S093:6 S096:6 S111:15 S113:19 S116:5 S117:5 S118:4 S126:17 S144:6 S145:5 S154:5 S155:6 S157:14 S203:12* S204:28* S205:17* S208:19* S209:7* S210:6 S212:17* S213:44* S214:8* S218:38* S220:29* S225:38* S227:12* S229:17* S231:31* S232:38* S238:39* S239:11* S242:24* S246:17* S247:5* S248:125* S261:11* S264:21* S269:25* S273:37* S291:40* S298:24* S306:14* S307:8* S308:8*` |
| S175 | [`src/lib/auth-redirect.ts`](../apps/storefront/src/lib/auth-redirect.ts) | `src/features/auth/lib/auth-redirect.ts` | `S072:7 S085:7 S096:9 S145:14 S155:8 S259:3` |
| S209 | [`tests/components/auth-forms.test.tsx`](../apps/storefront/tests/components/auth-forms.test.tsx) | `tests/features/auth/components/auth-forms.test.tsx` | — |
| S210 | [`tests/components/auth-provider.test.tsx`](../apps/storefront/tests/components/auth-provider.test.tsx) | `tests/features/auth/state/auth-provider.test.tsx` | — |
| S259 | [`tests/unit/auth-redirect.test.ts`](../apps/storefront/tests/unit/auth-redirect.test.ts) | `tests/features/auth/lib/auth-redirect.test.ts` | — |

### S4

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| S063 | [`src/components/addons/item-addons-note.tsx`](../apps/storefront/src/components/addons/item-addons-note.tsx) | `src/features/addons/components/item-addons-note.tsx` | `S080:3 S091:3 S112:20 S220:31* S232:33* S272:3` |
| S078 | [`src/components/checkout/promo-code-box.tsx`](../apps/storefront/src/components/checkout/promo-code-box.tsx) | `src/features/promotions/components/promo-code-box.tsx` | `S073:13 S075:5 S237:5` |
| S079 | [`src/components/checkout/promo-savings-rows.tsx`](../apps/storefront/src/components/checkout/promo-savings-rows.tsx) | `src/features/promotions/components/promo-savings-rows.tsx` | `S073:15 S075:6` |
| S117 | [`src/components/providers/review-prompt-provider.tsx`](../apps/storefront/src/components/providers/review-prompt-provider.tsx) | `src/features/reviews/state/review-prompt-provider.tsx` | `S034:7 S239:17 S273:40*` |
| S119 | [`src/components/reviews/card-rating.tsx`](../apps/storefront/src/components/reviews/card-rating.tsx) | `src/features/reviews/components/card-rating.tsx` | `S111:11 S113:12 S126:10` |
| S120 | [`src/components/reviews/review-form-modal.tsx`](../apps/storefront/src/components/reviews/review-form-modal.tsx) | `src/features/reviews/components/review-form-modal.tsx` | `S093:9 S117:6` |
| S121 | [`src/components/reviews/review-summary.tsx`](../apps/storefront/src/components/reviews/review-summary.tsx) | `src/features/reviews/components/review-summary.tsx` | `S080:14 S091:14 S112:17 S240:7` |
| S122 | [`src/components/reviews/stars.tsx`](../apps/storefront/src/components/reviews/stars.tsx) | `src/features/reviews/components/stars.tsx` | `S119:2 S121:7` |
| S123 | [`src/components/reviews/use-modal-accessibility.ts`](../apps/storefront/src/components/reviews/use-modal-accessibility.ts) | `src/features/reviews/hooks/use-modal-accessibility.ts` | `S120:8 S121:8 S240:8` |
| S155 | [`src/hooks/use-cart-promo.ts`](../apps/storefront/src/hooks/use-cart-promo.ts) | `src/features/promotions/hooks/use-cart-promo.ts` | `S073:14 S157:20` |
| S187 | [`src/lib/promo/promo-code.ts`](../apps/storefront/src/lib/promo/promo-code.ts) | `src/features/promotions/lib/promo-code.ts` | `S063:7 S076:9 S077:5 S078:7 S079:2 S093:11 S155:9 S157:19 S214:77 S237:6 S286:3 S307:21` |
| S237 | [`tests/components/promo-code-box.test.tsx`](../apps/storefront/tests/components/promo-code-box.test.tsx) | `tests/features/promotions/components/promo-code-box.test.tsx` | — |
| S239 | [`tests/components/review-prompt-provider.test.tsx`](../apps/storefront/tests/components/review-prompt-provider.test.tsx) | `tests/features/reviews/components/review-prompt-provider.test.tsx` | — |
| S240 | [`tests/components/review-summary.test.tsx`](../apps/storefront/tests/components/review-summary.test.tsx) | `tests/features/reviews/components/review-summary.test.tsx` | — |
| S272 | [`tests/unit/item-addons-note.test.ts`](../apps/storefront/tests/unit/item-addons-note.test.ts) | `tests/features/addons/lib/item-addons-note.test.ts` | — |
| S286 | [`tests/unit/promo-code.test.ts`](../apps/storefront/tests/unit/promo-code.test.ts) | `tests/features/promotions/lib/promo-code.test.ts` | — |

### S5

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| S025 | [`src/app/[lang]/cart/page.tsx`](../apps/storefront/src/app/%5Blang%5D/cart/page.tsx) | Keep route | — |
| S073 | [`src/components/cart/cart-view.tsx`](../apps/storefront/src/components/cart/cart-view.tsx) | `src/features/cart/components/cart-view.tsx` | `S025:2 S214:79 S220:6` |
| S116 | [`src/components/providers/cart-provider.tsx`](../apps/storefront/src/components/providers/cart-provider.tsx) | `src/features/cart/state/cart-provider.tsx` | `S034:4 S064:5 S073:5 S077:8 S080:12 S085:11 S091:12 S112:16 S131:5 S157:15 S203:16 S204:9* S208:31 S212:21* S213:49 S214:78 S217:6* S218:16* S220:4 S225:16* S230:12* S231:39* S232:17* S238:18* S242:29* S248:129 S261:25 S264:13* S269:17* S273:31* S291:21* S298:16* S306:11* S307:7* S308:7*` |
| S118 | [`src/components/providers/wishlist-provider.tsx`](../apps/storefront/src/components/providers/wishlist-provider.tsx) | `src/features/wishlist/state/wishlist-provider.tsx` | `S034:5 S085:12 S111:14 S113:18 S126:16 S144:7 S145:6 S204:24* S212:13* S218:34* S220:30* S225:34* S231:27* S232:34* S238:35* S242:20* S246:12* S247:12 S248:89* S264:17* S269:21* S273:34* S291:36* S298:20*` |
| S131 | [`src/components/ui/add-to-cart-control.tsx`](../apps/storefront/src/components/ui/add-to-cart-control.tsx) | `src/features/cart/components/add-to-cart-control.tsx` | `S111:10 S113:15 S126:12 S203:17` |
| S144 | [`src/components/ui/wishlist-button.tsx`](../apps/storefront/src/components/ui/wishlist-button.tsx) | `src/features/wishlist/components/wishlist-button.tsx` | `S080:11 S091:11 S112:15 S246:27` |
| S177 | [`src/lib/cart-line-size.ts`](../apps/storefront/src/lib/cart-line-size.ts) | `src/features/cart/lib/cart-line-size.ts` | `S073:8 S157:17 S260:2` |
| S178 | [`src/lib/cart.ts`](../apps/storefront/src/lib/cart.ts) | `src/features/cart/lib/cart.ts` | `S112:9 S116:19 S180:2 S213:48 S214:76 S220:8 S261:24` |
| S203 | [`tests/components/add-to-cart-control.test.tsx`](../apps/storefront/tests/components/add-to-cart-control.test.tsx) | `tests/features/cart/components/add-to-cart-control.test.tsx` | — |
| S213 | [`tests/components/cart-provider.test.tsx`](../apps/storefront/tests/components/cart-provider.test.tsx) | `tests/features/cart/state/cart-provider.test.tsx` | — |
| S214 | [`tests/components/cart-view.test.tsx`](../apps/storefront/tests/components/cart-view.test.tsx) | `tests/features/cart/components/cart-view.test.tsx` | — |
| S246 | [`tests/components/wishlist-button.test.tsx`](../apps/storefront/tests/components/wishlist-button.test.tsx) | `tests/features/wishlist/components/wishlist-button.test.tsx` | — |
| S247 | [`tests/components/wishlist-provider.test.tsx`](../apps/storefront/tests/components/wishlist-provider.test.tsx) | `tests/features/wishlist/state/wishlist-provider.test.tsx` | — |
| S260 | [`tests/unit/cart-line-size.test.ts`](../apps/storefront/tests/unit/cart-line-size.test.ts) | `tests/features/cart/lib/cart-line-size.test.ts` | — |
| S261 | [`tests/unit/cart.test.ts`](../apps/storefront/tests/unit/cart.test.ts) | `tests/features/cart/lib/cart.test.ts` | — |

### S6

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| S101 | [`src/components/products/category-pill.tsx`](../apps/storefront/src/components/products/category-pill.tsx) | `src/features/catalog/components/category-pill.tsx` | `S104:6` |
| S102 | [`src/components/products/filters/filter-drawer.tsx`](../apps/storefront/src/components/products/filters/filter-drawer.tsx) | `src/features/catalog/components/filters/filter-drawer.tsx` | `S081:6 S092:6 S109:6 S219:14* S222:5 S226:14*` |
| S103 | [`src/components/products/filters/filter-section.tsx`](../apps/storefront/src/components/products/filters/filter-section.tsx) | `src/features/catalog/components/filters/filter-section.tsx` | `S105:7` |
| S104 | [`src/components/products/filters/product-filter-category-list.tsx`](../apps/storefront/src/components/products/filters/product-filter-category-list.tsx) | `src/features/catalog/components/filters/product-filter-category-list.tsx` | `S105:9 S233:6` |
| S105 | [`src/components/products/filters/product-filters-content.tsx`](../apps/storefront/src/components/products/filters/product-filters-content.tsx) | `src/features/catalog/components/filters/product-filters-content.tsx` | `S102:8` |
| S106 | [`src/components/products/grid/product-grid-empty-state.tsx`](../apps/storefront/src/components/products/grid/product-grid-empty-state.tsx) | `src/features/catalog/components/grid/product-grid-empty-state.tsx` | `S109:7 S234:5` |
| S107 | [`src/components/products/grid/product-grid-from-url.tsx`](../apps/storefront/src/components/products/grid/product-grid-from-url.tsx) | `src/features/catalog/components/grid/product-grid-from-url.tsx` | `S032:6` |
| S108 | [`src/components/products/grid/product-grid-toolbar.tsx`](../apps/storefront/src/components/products/grid/product-grid-toolbar.tsx) | `src/features/catalog/components/grid/product-grid-toolbar.tsx` | `S109:8 S235:5` |
| S109 | [`src/components/products/grid/product-grid.tsx`](../apps/storefront/src/components/products/grid/product-grid.tsx) | `src/features/catalog/components/grid/product-grid.tsx` | `S024:3 S032:5 S036:3 S100:6 S107:4 S236:26 S263:17* S274:22* S285:25*` |
| S110 | [`src/components/products/price-input.tsx`](../apps/storefront/src/components/products/price-input.tsx) | `src/features/catalog/components/price-input.tsx` | `S105:10` |
| S111 | [`src/components/products/product-card.tsx`](../apps/storefront/src/components/products/product-card.tsx) | `src/features/catalog/components/product-card.tsx` | `S049:4 S088:9 S109:5 S124:5 S145:9 S212:36 S231:54 S236:18* S241:16* S290:14* S298:63*` |
| S113 | [`src/components/products/related-items.tsx`](../apps/storefront/src/components/products/related-items.tsx) | `src/features/catalog/components/related-items.tsx` | `S080:13 S091:13 S112:6 S212:37 S238:43` |
| S126 | [`src/components/shop/section-card.tsx`](../apps/storefront/src/components/shop/section-card.tsx) | `src/features/catalog/components/section-card.tsx` | `S049:6 S081:5 S092:5 S098:2 S124:6 S145:10 S212:38 S219:9* S226:9* S242:41 S290:19* S291:50` |
| S127 | [`src/components/shop/shop-card-row.tsx`](../apps/storefront/src/components/shop/shop-card-row.tsx) | `src/features/catalog/components/shop-card-row.tsx` | `S098:3 S128:5 S130:4 S145:11 S295:9` |
| S159 | [`src/hooks/use-hover-preview-image.ts`](../apps/storefront/src/hooks/use-hover-preview-image.ts) | `src/features/catalog/hooks/use-hover-preview-image.ts` | `S126:14` |
| S163 | [`src/hooks/use-product-grid-filters.ts`](../apps/storefront/src/hooks/use-product-grid-filters.ts) | `src/features/catalog/hooks/use-product-grid-filters.ts` | `S109:10 S310:6` |
| S176 | [`src/lib/card-images.ts`](../apps/storefront/src/lib/card-images.ts) | `src/features/catalog/lib/card-images.ts` | `S111:13 S113:17 S126:15 S211:10` |
| S185 | [`src/lib/product-search.ts`](../apps/storefront/src/lib/product-search.ts) | `src/features/catalog/lib/product-search.ts` | `S163:9 S283:4` |
| S186 | [`src/lib/product-url-filters.ts`](../apps/storefront/src/lib/product-url-filters.ts) | `src/features/catalog/lib/product-url-filters.ts` | `S107:5 S284:3` |
| S200 | [`src/types/product-grid.types.ts`](../apps/storefront/src/types/product-grid.types.ts) | `src/features/catalog/types/product-grid.types.ts` | `S081:8 S092:8 S102:9 S104:7 S105:8 S107:6 S108:4 S109:9 S163:7` |
| S201 | [`src/utils/product-grid.utils.ts`](../apps/storefront/src/utils/product-grid.utils.ts) | `src/features/catalog/lib/product-grid.utils.ts` | `S163:8 S189:2 S282:3` |
| S222 | [`tests/components/filter-drawer.test.tsx`](../apps/storefront/tests/components/filter-drawer.test.tsx) | `tests/features/catalog/components/filter-drawer.test.tsx` | — |
| S231 | [`tests/components/product-card.test.tsx`](../apps/storefront/tests/components/product-card.test.tsx) | `tests/features/catalog/components/product-card.test.tsx` | — |
| S233 | [`tests/components/product-filter-category-list.test.tsx`](../apps/storefront/tests/components/product-filter-category-list.test.tsx) | `tests/features/catalog/components/product-filter-category-list.test.tsx` | — |
| S234 | [`tests/components/product-grid-empty-state.test.tsx`](../apps/storefront/tests/components/product-grid-empty-state.test.tsx) | `tests/features/catalog/components/product-grid-empty-state.test.tsx` | — |
| S235 | [`tests/components/product-grid-toolbar.test.tsx`](../apps/storefront/tests/components/product-grid-toolbar.test.tsx) | `tests/features/catalog/components/product-grid-toolbar.test.tsx` | — |
| S236 | [`tests/components/product-grid.test.tsx`](../apps/storefront/tests/components/product-grid.test.tsx) | `tests/features/catalog/components/product-grid.test.tsx` | — |
| S238 | [`tests/components/related-items.test.tsx`](../apps/storefront/tests/components/related-items.test.tsx) | `tests/features/catalog/components/related-items.test.tsx` | — |
| S242 | [`tests/components/section-card-images.test.tsx`](../apps/storefront/tests/components/section-card-images.test.tsx) | `tests/features/catalog/components/section-card-images.test.tsx` | — |
| S282 | [`tests/unit/product-grid-utils.test.ts`](../apps/storefront/tests/unit/product-grid-utils.test.ts) | `tests/features/catalog/lib/product-grid-utils.test.ts` | — |
| S283 | [`tests/unit/product-search.test.ts`](../apps/storefront/tests/unit/product-search.test.ts) | `tests/features/catalog/lib/product-search.test.ts` | — |
| S284 | [`tests/unit/product-url-filters.test.ts`](../apps/storefront/tests/unit/product-url-filters.test.ts) | `tests/features/catalog/lib/product-url-filters.test.ts` | — |
| S291 | [`tests/unit/section-card.test.tsx`](../apps/storefront/tests/unit/section-card.test.tsx) | `tests/features/catalog/components/section-card.test.tsx` | — |
| S295 | [`tests/unit/shop-card-row.test.tsx`](../apps/storefront/tests/unit/shop-card-row.test.tsx) | `tests/features/catalog/components/shop-card-row.test.tsx` | — |
| S310 | [`tests/unit/use-product-grid-filters.test.tsx`](../apps/storefront/tests/unit/use-product-grid-filters.test.tsx) | `tests/features/catalog/hooks/use-product-grid-filters.test.tsx` | — |

### S7

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| S024 | [`src/app/[lang]/bestsellers/page.tsx`](../apps/storefront/src/app/%5Blang%5D/bestsellers/page.tsx) | Keep route | `S274:48` |
| S026 | [`src/app/[lang]/category/[slug]/page.tsx`](../apps/storefront/src/app/%5Blang%5D/category/%5Bslug%5D/page.tsx) | Keep route | `S263:81` |
| S029 | [`src/app/[lang]/collections/[slug]/page.tsx`](../apps/storefront/src/app/%5Blang%5D/collections/%5Bslug%5D/page.tsx) | Keep route | `S264:253` |
| S030 | [`src/app/[lang]/collections/page.tsx`](../apps/storefront/src/app/%5Blang%5D/collections/page.tsx) | Keep route | `S264:252` |
| S032 | [`src/app/[lang]/filtered-products/page.tsx`](../apps/storefront/src/app/%5Blang%5D/filtered-products/page.tsx) | Keep route | `S045:1 S045:2 S285:99` |
| S036 | [`src/app/[lang]/new/page.tsx`](../apps/storefront/src/app/%5Blang%5D/new/page.tsx) | Keep route | `S274:49` |
| S038 | [`src/app/[lang]/offers/[slug]/page.tsx`](../apps/storefront/src/app/%5Blang%5D/offers/%5Bslug%5D/page.tsx) | Keep route | `S278:97` |
| S039 | [`src/app/[lang]/offers/page.tsx`](../apps/storefront/src/app/%5Blang%5D/offers/page.tsx) | Keep route | — |
| S044 | [`src/app/[lang]/products/[slug]/page.tsx`](../apps/storefront/src/app/%5Blang%5D/products/%5Bslug%5D/page.tsx) | Keep route | `S220:7 S285:100` |
| S045 | [`src/app/[lang]/products/page.tsx`](../apps/storefront/src/app/%5Blang%5D/products/page.tsx) | Keep route | — |
| S053 | [`src/app/[lang]/wishlist/page.tsx`](../apps/storefront/src/app/%5Blang%5D/wishlist/page.tsx) | Keep route | — |
| S080 | [`src/components/collections/collection-detail.tsx`](../apps/storefront/src/components/collections/collection-detail.tsx) | `src/features/collections/components/collection-detail.tsx` | `S029:3 S218:42 S264:80*` |
| S081 | [`src/components/collections/collection-grid.tsx`](../apps/storefront/src/components/collections/collection-grid.tsx) | `src/features/collections/components/collection-grid.tsx` | `S030:3 S219:22` |
| S091 | [`src/components/offers/offer-detail.tsx`](../apps/storefront/src/components/offers/offer-detail.tsx) | `src/features/offers/components/offer-detail.tsx` | `S038:3 S225:48 S278:14*` |
| S092 | [`src/components/offers/offer-grid.tsx`](../apps/storefront/src/components/offers/offer-grid.tsx) | `src/features/offers/components/offer-grid.tsx` | `S039:4 S226:22` |
| S098 | [`src/components/products/advice-section.tsx`](../apps/storefront/src/components/products/advice-section.tsx) | `src/features/products/components/advice-section.tsx` | `S032:4 S047:4 S049:3 S204:32 S285:21* S290:102* S298:59*` |
| S099 | [`src/components/products/category-coming-soon.tsx`](../apps/storefront/src/components/products/category-coming-soon.tsx) | `src/features/products/components/category-coming-soon.tsx` | `S026:5` |
| S100 | [`src/components/products/category-page-content.tsx`](../apps/storefront/src/components/products/category-page-content.tsx) | `src/features/products/components/category-page-content.tsx` | `S026:4` |
| S112 | [`src/components/products/product-detail.tsx`](../apps/storefront/src/components/products/product-detail.tsx) | `src/features/products/components/product-detail.tsx` | `S044:3 S232:42 S285:40*` |
| S114 | [`src/components/products/set-picker.tsx`](../apps/storefront/src/components/products/set-picker.tsx) | `src/features/products/components/set-picker.tsx` | `S112:7` |
| S145 | [`src/components/wishlist/wishlist-view.tsx`](../apps/storefront/src/components/wishlist/wishlist-view.tsx) | `src/screens/wishlist/wishlist-view.tsx` | `S053:2 S248:130` |
| S180 | [`src/lib/complete-set.ts`](../apps/storefront/src/lib/complete-set.ts) | `src/features/products/lib/complete-set.ts` | `S044:6 S112:8 S114:5` |
| S204 | [`tests/components/advice-section.test.tsx`](../apps/storefront/tests/components/advice-section.test.tsx) | `tests/features/products/components/advice-section.test.tsx` | — |
| S212 | [`tests/components/card-rating.test.tsx`](../apps/storefront/tests/components/card-rating.test.tsx) | `tests/integration/card-rating.test.tsx` | — |
| S218 | [`tests/components/collection-detail.test.tsx`](../apps/storefront/tests/components/collection-detail.test.tsx) | `tests/features/collections/components/collection-detail.test.tsx` | — |
| S219 | [`tests/components/collection-grid.test.tsx`](../apps/storefront/tests/components/collection-grid.test.tsx) | `tests/features/collections/components/collection-grid.test.tsx` | — |
| S220 | [`tests/components/complete-set.test.tsx`](../apps/storefront/tests/components/complete-set.test.tsx) | Keep test path | — |
| S225 | [`tests/components/offer-detail.test.tsx`](../apps/storefront/tests/components/offer-detail.test.tsx) | `tests/features/offers/components/offer-detail.test.tsx` | — |
| S226 | [`tests/components/offer-grid.test.tsx`](../apps/storefront/tests/components/offer-grid.test.tsx) | `tests/features/offers/components/offer-grid.test.tsx` | — |
| S232 | [`tests/components/product-detail.test.tsx`](../apps/storefront/tests/components/product-detail.test.tsx) | `tests/features/products/components/product-detail.test.tsx` | — |
| S248 | [`tests/components/wishlist-view.test.tsx`](../apps/storefront/tests/components/wishlist-view.test.tsx) | `tests/integration/wishlist-view.test.tsx` | — |
| S263 | [`tests/unit/category-page.test.tsx`](../apps/storefront/tests/unit/category-page.test.tsx) | Keep test path | — |
| S264 | [`tests/unit/collection-pages.test.tsx`](../apps/storefront/tests/unit/collection-pages.test.tsx) | Keep test path | — |
| S274 | [`tests/unit/listing-pages.test.tsx`](../apps/storefront/tests/unit/listing-pages.test.tsx) | Keep test path | — |
| S278 | [`tests/unit/offer-pages.test.tsx`](../apps/storefront/tests/unit/offer-pages.test.tsx) | Keep test path | — |
| S285 | [`tests/unit/products-page.test.tsx`](../apps/storefront/tests/unit/products-page.test.tsx) | Keep test path | — |

### S8

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| S047 | [`src/app/[lang]/search/page.tsx`](../apps/storefront/src/app/%5Blang%5D/search/page.tsx) | Keep route | `S290:93` |
| S049 | [`src/app/[lang]/shop/page.tsx`](../apps/storefront/src/app/%5Blang%5D/shop/page.tsx) | Keep route | `S298:303` |
| S088 | [`src/components/layout/header/search-overlay.tsx`](../apps/storefront/src/components/layout/header/search-overlay.tsx) | `src/features/search/components/search-overlay.tsx` | `S085:17 S241:99 S269:41*` |
| S124 | [`src/components/search/search-results.tsx`](../apps/storefront/src/components/search/search-results.tsx) | `src/features/search/components/search-results.tsx` | `S047:6` |
| S128 | [`src/components/shop/shop-category-row.tsx`](../apps/storefront/src/components/shop/shop-category-row.tsx) | `src/features/shop/components/shop-category-row.tsx` | `S049:7` |
| S129 | [`src/components/shop/shop-media-strip.tsx`](../apps/storefront/src/components/shop/shop-media-strip.tsx) | `src/features/shop/components/shop-media-strip.tsx` | `S049:5 S297:25` |
| S130 | [`src/components/shop/shop-row-section.tsx`](../apps/storefront/src/components/shop/shop-row-section.tsx) | `src/features/shop/components/shop-row-section.tsx` | `S049:8` |
| S189 | [`src/lib/shop-category-section.ts`](../apps/storefront/src/lib/shop-category-section.ts) | `src/features/shop/lib/shop-category-section.ts` | `S049:10 S296:3` |
| S192 | [`src/lib/storefront-search.ts`](../apps/storefront/src/lib/storefront-search.ts) | `src/features/search/lib/storefront-search.ts` | `S047:8 S088:13 S152:8 S154:7 S196:2 S303:13` |
| S241 | [`tests/components/search-overlay.test.tsx`](../apps/storefront/tests/components/search-overlay.test.tsx) | `tests/features/search/components/search-overlay.test.tsx` | — |
| S290 | [`tests/unit/search-page.test.tsx`](../apps/storefront/tests/unit/search-page.test.tsx) | Keep test path | — |
| S296 | [`tests/unit/shop-category-section.test.ts`](../apps/storefront/tests/unit/shop-category-section.test.ts) | `tests/features/shop/components/shop-category-section.test.ts` | — |
| S297 | [`tests/unit/shop-media-strip.test.tsx`](../apps/storefront/tests/unit/shop-media-strip.test.tsx) | `tests/features/shop/components/shop-media-strip.test.tsx` | — |
| S298 | [`tests/unit/shop-page.test.tsx`](../apps/storefront/tests/unit/shop-page.test.tsx) | Keep test path | — |
| S303 | [`tests/unit/storefront-search.test.ts`](../apps/storefront/tests/unit/storefront-search.test.ts) | `tests/features/search/lib/storefront-search.test.ts` | — |

### S9

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| S023 | [`src/app/[lang]/about/page.tsx`](../apps/storefront/src/app/%5Blang%5D/about/page.tsx) | Keep route | — |
| S031 | [`src/app/[lang]/contact/page.tsx`](../apps/storefront/src/app/%5Blang%5D/contact/page.tsx) | Keep route | — |
| S033 | [`src/app/[lang]/get-app/page.tsx`](../apps/storefront/src/app/%5Blang%5D/get-app/page.tsx) | Keep route | `S267:9` |
| S043 | [`src/app/[lang]/privacy-policy/page.tsx`](../apps/storefront/src/app/%5Blang%5D/privacy-policy/page.tsx) | Keep route | — |
| S046 | [`src/app/[lang]/returns-refunds/page.tsx`](../apps/storefront/src/app/%5Blang%5D/returns-refunds/page.tsx) | Keep route | — |
| S048 | [`src/app/[lang]/shipping-handling/page.tsx`](../apps/storefront/src/app/%5Blang%5D/shipping-handling/page.tsx) | Keep route | — |
| S051 | [`src/app/[lang]/terms-conditions/page.tsx`](../apps/storefront/src/app/%5Blang%5D/terms-conditions/page.tsx) | Keep route | — |
| S052 | [`src/app/[lang]/terms-of-sale/page.tsx`](../apps/storefront/src/app/%5Blang%5D/terms-of-sale/page.tsx) | Keep route | — |
| S064 | [`src/components/ask-capella/ask-capella-add-button.tsx`](../apps/storefront/src/components/ask-capella/ask-capella-add-button.tsx) | `src/features/ask-capella/components/ask-capella-add-button.tsx` | `S069:8` |
| S065 | [`src/components/ask-capella/ask-capella-ai-panel.tsx`](../apps/storefront/src/components/ask-capella/ask-capella-ai-panel.tsx) | `src/features/ask-capella/components/ask-capella-ai-panel.tsx` | `S068:12` |
| S066 | [`src/components/ask-capella/ask-capella-button.tsx`](../apps/storefront/src/components/ask-capella/ask-capella-button.tsx) | `src/features/ask-capella/components/ask-capella-button.tsx` | `S034:10 S205:23 S273:49*` |
| S067 | [`src/components/ask-capella/ask-capella-chat-parts.tsx`](../apps/storefront/src/components/ask-capella/ask-capella-chat-parts.tsx) | `src/features/ask-capella/components/ask-capella-chat-parts.tsx` | `S065:8 S071:6` |
| S068 | [`src/components/ask-capella/ask-capella-overlay.tsx`](../apps/storefront/src/components/ask-capella/ask-capella-overlay.tsx) | `src/features/ask-capella/components/ask-capella-overlay.tsx` | `S066:6 S205:22 S208:30` |
| S069 | [`src/components/ask-capella/ask-capella-results.tsx`](../apps/storefront/src/components/ask-capella/ask-capella-results.tsx) | `src/features/ask-capella/components/ask-capella-results.tsx` | `S065:7 S071:5 S206:6` |
| S070 | [`src/components/ask-capella/ask-capella-reveal.tsx`](../apps/storefront/src/components/ask-capella/ask-capella-reveal.tsx) | `src/features/ask-capella/components/ask-capella-reveal.tsx` | `S065:9 S207:5` |
| S071 | [`src/components/ask-capella/ask-capella-search-panel.tsx`](../apps/storefront/src/components/ask-capella/ask-capella-search-panel.tsx) | `src/features/ask-capella/components/ask-capella-search-panel.tsx` | `S068:13` |
| S082 | [`src/components/contact/contact-view.tsx`](../apps/storefront/src/components/contact/contact-view.tsx) | `src/features/contact/components/contact-view.tsx` | `S031:3` |
| S097 | [`src/components/pages/static-page.tsx`](../apps/storefront/src/components/pages/static-page.tsx) | `src/features/content/components/static-page.tsx` | `S023:2 S043:2 S046:2 S048:2 S051:2 S052:2 S244:10` |
| S152 | [`src/hooks/use-ask-capella.ts`](../apps/storefront/src/hooks/use-ask-capella.ts) | `src/features/ask-capella/hooks/use-ask-capella.ts` | `S071:4 S257:6` |
| S153 | [`src/hooks/use-ask-dock-width.ts`](../apps/storefront/src/hooks/use-ask-dock-width.ts) | `src/features/ask-capella/hooks/use-ask-dock-width.ts` | `S068:6` |
| S154 | [`src/hooks/use-capella-ai.ts`](../apps/storefront/src/hooks/use-capella-ai.ts) | `src/features/ask-capella/hooks/use-capella-ai.ts` | `S065:5 S068:7` |
| S156 | [`src/hooks/use-chat-transcript.ts`](../apps/storefront/src/hooks/use-chat-transcript.ts) | `src/features/ask-capella/hooks/use-chat-transcript.ts` | `S152:10 S154:9` |
| S165 | [`src/lib/api/ask-capella-ai.ts`](../apps/storefront/src/lib/api/ask-capella-ai.ts) | `src/features/ask-capella/api/ask-capella-ai.ts` | `S154:6 S208:23* S208:28 S255:4` |
| S172 | [`src/lib/ask-capella-reply.ts`](../apps/storefront/src/lib/ask-capella-reply.ts) | `src/features/ask-capella/lib/ask-capella-reply.ts` | `S065:6 S067:5 S256:4` |
| S196 | [`src/types/ask-capella.types.ts`](../apps/storefront/src/types/ask-capella.types.ts) | `src/features/ask-capella/types/ask-capella.types.ts` | `S068:11 S069:7 S152:9 S154:8 S206:7` |
| S205 | [`tests/components/ask-capella-overlay.test.tsx`](../apps/storefront/tests/components/ask-capella-overlay.test.tsx) | `tests/features/ask-capella/components/ask-capella-overlay.test.tsx` | — |
| S206 | [`tests/components/ask-capella-results.test.tsx`](../apps/storefront/tests/components/ask-capella-results.test.tsx) | `tests/features/ask-capella/components/ask-capella-results.test.tsx` | — |
| S207 | [`tests/components/ask-capella-reveal.test.tsx`](../apps/storefront/tests/components/ask-capella-reveal.test.tsx) | `tests/features/ask-capella/components/ask-capella-reveal.test.tsx` | — |
| S208 | [`tests/components/ask-capella-tabs.test.tsx`](../apps/storefront/tests/components/ask-capella-tabs.test.tsx) | `tests/features/ask-capella/components/ask-capella-tabs.test.tsx` | — |
| S244 | [`tests/components/static-page.test.tsx`](../apps/storefront/tests/components/static-page.test.tsx) | `tests/features/content/components/static-page.test.tsx` | — |
| S255 | [`tests/unit/ask-capella-ai-client.test.ts`](../apps/storefront/tests/unit/ask-capella-ai-client.test.ts) | `tests/features/ask-capella/api/ask-capella-ai-client.test.ts` | — |
| S256 | [`tests/unit/ask-capella-reply.test.ts`](../apps/storefront/tests/unit/ask-capella-reply.test.ts) | `tests/features/ask-capella/lib/ask-capella-reply.test.ts` | — |
| S257 | [`tests/unit/ask-capella-search.test.ts`](../apps/storefront/tests/unit/ask-capella-search.test.ts) | `tests/features/ask-capella/lib/ask-capella-search.test.ts` | — |
| S267 | [`tests/unit/get-app-page.test.tsx`](../apps/storefront/tests/unit/get-app-page.test.tsx) | Keep test path | — |
| S318 | [`tests/components/ask-capella-button.test.tsx`](../apps/storefront/tests/components/ask-capella-button.test.tsx) | `tests/features/ask-capella/components/ask-capella-button.test.tsx` | — |

### S10

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| S040 | [`src/app/[lang]/orders/[id]/page.tsx`](../apps/storefront/src/app/%5Blang%5D/orders/%5Bid%5D/page.tsx) | Keep route | `S228:5` |
| S041 | [`src/app/[lang]/orders/page.tsx`](../apps/storefront/src/app/%5Blang%5D/orders/page.tsx) | Keep route | — |
| S093 | [`src/components/orders/order-detail-view.tsx`](../apps/storefront/src/components/orders/order-detail-view.tsx) | `src/features/orders/components/order-detail-view.tsx` | `S040:4 S227:46 S228:27*` |
| S094 | [`src/components/orders/order-fulfillment.tsx`](../apps/storefront/src/components/orders/order-fulfillment.tsx) | `src/features/orders/components/order-fulfillment.tsx` | `S093:8 S096:10` |
| S095 | [`src/components/orders/order-presentation.tsx`](../apps/storefront/src/components/orders/order-presentation.tsx) | `src/features/orders/components/order-presentation.tsx` | `S093:23 S096:20 S279:3 S280:2` |
| S096 | [`src/components/orders/orders-view.tsx`](../apps/storefront/src/components/orders/orders-view.tsx) | `src/features/orders/components/orders-view.tsx` | `S041:2 S210:7 S229:6` |
| S227 | [`tests/components/order-detail-view.test.tsx`](../apps/storefront/tests/components/order-detail-view.test.tsx) | `tests/features/orders/components/order-detail-view.test.tsx` | — |
| S228 | [`tests/components/order-page.test.tsx`](../apps/storefront/tests/components/order-page.test.tsx) | Keep test path | — |
| S229 | [`tests/components/orders-view.test.tsx`](../apps/storefront/tests/components/orders-view.test.tsx) | `tests/features/orders/components/orders-view.test.tsx` | — |
| S265 | [`tests/unit/customer-cancellation-client.test.ts`](../apps/storefront/tests/unit/customer-cancellation-client.test.ts) | `tests/features/orders/lib/customer-cancellation-client.test.ts` | — |
| S279 | [`tests/unit/order-item-category.test.ts`](../apps/storefront/tests/unit/order-item-category.test.ts) | `tests/features/orders/lib/order-item-category.test.ts` | — |
| S280 | [`tests/unit/payment-status-chip.test.ts`](../apps/storefront/tests/unit/payment-status-chip.test.ts) | `tests/features/orders/components/payment-status-chip.test.ts` | — |

### S11

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| S027 | [`src/app/[lang]/checkout/page.tsx`](../apps/storefront/src/app/%5Blang%5D/checkout/page.tsx) | Keep route | — |
| S028 | [`src/app/[lang]/checkout/payment-result/page.tsx`](../apps/storefront/src/app/%5Blang%5D/checkout/payment-result/page.tsx) | Keep route | — |
| S057 | [`src/app/checkout/layout.tsx`](../apps/storefront/src/app/checkout/layout.tsx) | Keep route | — |
| S058 | [`src/app/checkout/payment-result/page.tsx`](../apps/storefront/src/app/checkout/payment-result/page.tsx) | Keep route | `S230:5` |
| S074 | [`src/components/checkout/checkout-form.tsx`](../apps/storefront/src/components/checkout/checkout-form.tsx) | `src/features/checkout/components/checkout-form.tsx` | `S076:5 S215:4` |
| S075 | [`src/components/checkout/checkout-summary.tsx`](../apps/storefront/src/components/checkout/checkout-summary.tsx) | `src/features/checkout/components/checkout-summary.tsx` | `S076:6 S216:4` |
| S076 | [`src/components/checkout/checkout-view.tsx`](../apps/storefront/src/components/checkout/checkout-view.tsx) | `src/features/checkout/components/checkout-view.tsx` | `S027:2 S217:11 S220:5` |
| S077 | [`src/components/checkout/paymob-result.tsx`](../apps/storefront/src/components/checkout/paymob-result.tsx) | `src/features/payments/components/paymob-result.tsx` | `S028:3 S230:4` |
| S157 | [`src/hooks/use-checkout.ts`](../apps/storefront/src/hooks/use-checkout.ts) | `src/features/checkout/hooks/use-checkout.ts` | `S076:7 S217:7* S306:37 S307:20 S308:20` |
| S184 | [`src/lib/paymob-browser-session.ts`](../apps/storefront/src/lib/paymob-browser-session.ts) | `src/features/payments/lib/paymob-browser-session.ts` | `S058:5 S077:10 S157:18 S281:2 S306:27* S307:18* S308:18*` |
| S198 | [`src/types/checkout-view.types.ts`](../apps/storefront/src/types/checkout-view.types.ts) | `src/features/checkout/types/checkout-view.types.ts` | `S074:5 S075:4 S076:10 S077:11 S157:29` |
| S215 | [`tests/components/checkout-form.test.tsx`](../apps/storefront/tests/components/checkout-form.test.tsx) | `tests/features/checkout/components/checkout-form.test.tsx` | — |
| S216 | [`tests/components/checkout-summary.test.tsx`](../apps/storefront/tests/components/checkout-summary.test.tsx) | `tests/features/checkout/components/checkout-summary.test.tsx` | — |
| S217 | [`tests/components/checkout-view.test.tsx`](../apps/storefront/tests/components/checkout-view.test.tsx) | `tests/features/checkout/components/checkout-view.test.tsx` | — |
| S230 | [`tests/components/paymob-result.test.tsx`](../apps/storefront/tests/components/paymob-result.test.tsx) | Keep test path | — |
| S281 | [`tests/unit/paymob-browser-session.test.ts`](../apps/storefront/tests/unit/paymob-browser-session.test.ts) | `tests/features/payments/lib/paymob-browser-session.test.ts` | — |
| S306 | [`tests/unit/use-checkout-paymob.test.tsx`](../apps/storefront/tests/unit/use-checkout-paymob.test.tsx) | `tests/features/checkout/hooks/use-checkout-paymob.test.tsx` | — |
| S307 | [`tests/unit/use-checkout-promo.test.tsx`](../apps/storefront/tests/unit/use-checkout-promo.test.tsx) | `tests/features/checkout/hooks/use-checkout-promo.test.tsx` | — |
| S308 | [`tests/unit/use-checkout-shipping.test.tsx`](../apps/storefront/tests/unit/use-checkout-shipping.test.tsx) | `tests/features/checkout/hooks/use-checkout-shipping.test.tsx` | — |

### S12

| ID | Current | Destination or disposition | Direct consumers |
|---|---|---|---|
| S021 | [`src/app/(default)/layout.tsx`](../apps/storefront/src/app/%28default%29/layout.tsx) | Keep route | — |
| S022 | [`src/app/(default)/page.tsx`](../apps/storefront/src/app/%28default%29/page.tsx) | Keep route | — |
| S034 | [`src/app/[lang]/layout.tsx`](../apps/storefront/src/app/%5Blang%5D/layout.tsx) | Keep route | `S273:53d` |
| S037 | [`src/app/[lang]/not-found.tsx`](../apps/storefront/src/app/%5Blang%5D/not-found.tsx) | Keep route | — |
| S042 | [`src/app/[lang]/page.tsx`](../apps/storefront/src/app/%5Blang%5D/page.tsx) | Keep route | — |
| S054 | [`src/app/api/health/route.ts`](../apps/storefront/src/app/api/health/route.ts) | Keep route | `S270:2` |
| S055 | [`src/app/api/revalidate/route.ts`](../apps/storefront/src/app/api/revalidate/route.ts) | Keep route | `S288:16d S288:44d S288:76d S288:101d S288:124d S288:146d` |
| S056 | [`src/app/api/suggestions/route.ts`](../apps/storefront/src/app/api/suggestions/route.ts) | Keep route | — |
| S059 | [`src/app/document.tsx`](../apps/storefront/src/app/document.tsx) | Keep route | `S021:2 S021:3 S034:18 S057:2 S057:3 S273:9d` |
| S060 | [`src/app/globals.css`](../apps/storefront/src/app/globals.css) | Keep CSS | `S059:3` |
| S061 | [`src/app/robots.ts`](../apps/storefront/src/app/robots.ts) | Keep route | — |
| S062 | [`src/app/sitemap.ts`](../apps/storefront/src/app/sitemap.ts) | Keep route | `S299:15` |
| S084 | [`src/components/layout/footer.tsx`](../apps/storefront/src/components/layout/footer.tsx) | `src/shell/footer.tsx` | `S034:9 S266:15 S273:46*` |
| S085 | [`src/components/layout/header.tsx`](../apps/storefront/src/components/layout/header.tsx) | `src/shell/header.tsx` | `S034:8 S269:49 S273:43*` |
| S086 | [`src/components/layout/header/announcement-bar.tsx`](../apps/storefront/src/components/layout/header/announcement-bar.tsx) | `src/shell/header/announcement-bar.tsx` | `S085:15 S269:33*` |
| S087 | [`src/components/layout/header/mobile-drawer.tsx`](../apps/storefront/src/components/layout/header/mobile-drawer.tsx) | `src/shell/header/mobile-drawer.tsx` | `S085:14 S223:5 S269:29*` |
| S089 | [`src/components/layout/header/shop-mega-menu.tsx`](../apps/storefront/src/components/layout/header/shop-mega-menu.tsx) | `src/shell/header/shop-mega-menu.tsx` | `S085:16 S243:5 S269:37*` |
| S090 | [`src/components/layout/storefront-page-shell.tsx`](../apps/storefront/src/components/layout/storefront-page-shell.tsx) | `src/shell/storefront-page-shell.tsx` | `S025:1 S027:1 S028:2 S041:1 S245:9` |
| S125 | [`src/components/shop/back-to-top.tsx`](../apps/storefront/src/components/shop/back-to-top.tsx) | `src/shell/back-to-top.tsx` | `S034:11` |
| S160 | [`src/hooks/use-language-switch.ts`](../apps/storefront/src/hooks/use-language-switch.ts) | `src/shell/hooks/use-language-switch.ts` | `S085:18 S269:45* S309:13` |
| S181 | [`src/lib/header-menu.ts`](../apps/storefront/src/lib/header-menu.ts) | `src/shell/lib/header-menu.ts` | `S034:13 S085:8 S087:6 S087:7 S089:7 S199:2 S223:6 S243:6 S268:4 S273:28*` |
| S183 | [`src/lib/nav.ts`](../apps/storefront/src/lib/nav.ts) | `src/shell/lib/nav.ts` | `S034:14 S089:9 S181:11 S268:5 S273:25* S276:4` |
| S188 | [`src/lib/seo.ts`](../apps/storefront/src/lib/seo.ts) | `src/server/seo.ts` | `S023:4 S025:17 S026:15 S027:21 S028:1 S029:7 S030:7 S031:5 S032:10 S033:4 S034:15 S035:17 S038:7 S039:7 S040:21 S041:17 S043:4 S044:19 S046:4 S048:4 S049:13 S050:16 S051:4 S052:4 S053:18 S059:6 S061:1 S062:4 S190:6 S220:36* S263:50* S285:61* S285:102 S292:4 S293:3` |
| S190 | [`src/lib/storefront-detail-page.tsx`](../apps/storefront/src/lib/storefront-detail-page.tsx) | `src/server/storefront-detail-page.tsx` | `S026:14 S029:6 S038:6 S044:18 S220:32* S263:26* S264:88* S278:24* S285:48* S301:21` |
| S191 | [`src/lib/storefront-page-context.ts`](../apps/storefront/src/lib/storefront-page-context.ts) | `src/server/storefront-page-context.ts` | `S023:3 S024:6 S025:3 S027:3 S028:4 S030:6 S031:4 S032:9 S033:3 S034:16 S035:3 S036:6 S039:6 S040:5 S041:3 S043:3 S046:3 S047:9 S048:3 S049:11 S050:3 S051:3 S052:3 S053:3 S190:5 S264:84* S273:15* S274:27* S285:44* S290:9* S298:75* S302:16` |
| S193 | [`src/lib/storefront-static-data.ts`](../apps/storefront/src/lib/storefront-static-data.ts) | `src/server/storefront-static-data.ts` | `S049:12 S062:5 S299:3* S304:47d S304:67d S304:75d S304:86d` |
| S199 | [`src/types/header.types.ts`](../apps/storefront/src/types/header.types.ts) | `src/shell/types/header.types.ts` | `S085:19 S087:12` |
| S223 | [`tests/components/header-mobile-drawer.test.tsx`](../apps/storefront/tests/components/header-mobile-drawer.test.tsx) | `tests/shell/header-mobile-drawer.test.tsx` | — |
| S243 | [`tests/components/shop-mega-menu.test.tsx`](../apps/storefront/tests/components/shop-mega-menu.test.tsx) | `tests/shell/shop-mega-menu.test.tsx` | — |
| S245 | [`tests/components/storefront-page-shell.test.tsx`](../apps/storefront/tests/components/storefront-page-shell.test.tsx) | `tests/shell/storefront-page-shell.test.tsx` | — |
| S266 | [`tests/unit/footer.test.tsx`](../apps/storefront/tests/unit/footer.test.tsx) | `tests/shell/footer.test.tsx` | — |
| S268 | [`tests/unit/header-menu.test.ts`](../apps/storefront/tests/unit/header-menu.test.ts) | `tests/shell/header-menu.test.ts` | — |
| S269 | [`tests/unit/header.test.tsx`](../apps/storefront/tests/unit/header.test.tsx) | `tests/shell/header.test.tsx` | — |
| S270 | [`tests/unit/health-route.test.ts`](../apps/storefront/tests/unit/health-route.test.ts) | Keep test path | — |
| S273 | [`tests/unit/layout.test.tsx`](../apps/storefront/tests/unit/layout.test.tsx) | Keep test path | — |
| S276 | [`tests/unit/nav.test.ts`](../apps/storefront/tests/unit/nav.test.ts) | `tests/shell/nav.test.ts` | — |
| S288 | [`tests/unit/revalidate-route.test.ts`](../apps/storefront/tests/unit/revalidate-route.test.ts) | Keep test path | — |
| S292 | [`tests/unit/seo.test.ts`](../apps/storefront/tests/unit/seo.test.ts) | `tests/server/seo.test.ts` | — |
| S293 | [`tests/unit/serialize-json-ld.test.ts`](../apps/storefront/tests/unit/serialize-json-ld.test.ts) | `tests/server/serialize-json-ld.test.ts` | — |
| S299 | [`tests/unit/sitemap.test.ts`](../apps/storefront/tests/unit/sitemap.test.ts) | Keep test path | — |
| S301 | [`tests/unit/storefront-detail-page.test.tsx`](../apps/storefront/tests/unit/storefront-detail-page.test.tsx) | `tests/server/storefront-detail-page.test.tsx` | — |
| S302 | [`tests/unit/storefront-page-context.test.ts`](../apps/storefront/tests/unit/storefront-page-context.test.ts) | `tests/server/storefront-page-context.test.ts` | — |
| S304 | [`tests/unit/storefront-static-data.test.ts`](../apps/storefront/tests/unit/storefront-static-data.test.ts) | `tests/server/storefront-static-data.test.ts` | — |
| S309 | [`tests/unit/use-language-switch.test.tsx`](../apps/storefront/tests/unit/use-language-switch.test.tsx) | `tests/shell/use-language-switch.test.tsx` | — |
