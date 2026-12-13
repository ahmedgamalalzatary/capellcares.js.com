# Capella test quality audit

13 December 2026 · Static review across 410 files in six workspaces

**Start with false positives.** Break the category rebuild transaction, discard the mobile catalog response, or make payment processing throw before it validates the shipping snapshot. The corresponding checks below could still pass. Fix these before spending time on cosmetic cleanup.

I scanned all test files for declarations, assertions, mock use, file reads, UI implementation checks and related patterns. I inspected selected cases in depth. Ratings apply to the cited cases only. The inventory distinguishes ungraded files from reviewed examples. No suite execution, mutation testing or live database verification was performed.

| Workspace | Files | First priority |
|---|---:|---|
| API | 158 | Require the intended failure in payment and shipping tests |
| ERP | 84 | Exercise the shared select through its accessible controls |
| Mobile | 29 | Check catalog output and remove theme duplication |
| Storefront | 105 | Replace class and inline style checks with user actions |
| Database | 12 | Exercise the actual rebuild and upgrade populated tables |
| Shared | 22 | Move copy-only checks to consumers where behavior matters |

Mobile includes three Playwright specs under its separate test:e2e script. The root delegates to workspaces. Helpers and setup modules are outside the test-file count.

## Decision rules

Delete only when removing a check loses no meaningful independent protection. Refactor a weak test when the underlying risk is real. Improve a medium test when it already catches a useful regression but accepts a wrong outcome or fails on harmless edits. Reuse high examples when their inputs and observations discriminate between correct and plausible broken implementations.

## Remove without replacement

| Workspace and location | Finding and action |
|---|---|
| erp · [shared-ui.test.tsx L30](../apps/erp/tests/shared-ui.test.tsx#L30) | Delete the repeated badge data-slot assertion. The preceding find already filters by that exact value and the existence check catches a missing badge. |
| mobile · [api-base.test.js L16](../apps/mobile/__tests__/api/api-base.test.js#L16) | Delete only the typeof function check. The very next assertion calls that same export. Keep the URL cases. |
| mobile · [theme.test.ts L4](../apps/mobile/__tests__/theme/theme.test.ts#L4) | Delete all four literal comparisons. The palette test performs no conversion, the scales repeat constants and the font map never loads a font. Editing a design token should not require editing a second copy. |

## Low • refactor before relying on the result

| Workspace and location | Finding and action |
|---|---|
| mobile · [api-base.test.js L2](../apps/mobile/__tests__/api/api-base.test.js#L2) | A comment containing the environment expression passes. Exercise a bundled build with a distinctive public base and observe the outgoing request URL. |
| mobile · [app-scaffold.test.js L40](../apps/mobile/__tests__/app/app-scaffold.test.js#L40) | Remove font and minHeight checks at 43 and 67. The safe-area mock only proves its wrapper mounted. At 72 the product test passes if the UI discards every result. Await Arabic serum, then verify empty and failed loads. Retain the language interaction. |
| mobile · [expo-config.test.ts L5](../apps/mobile/__tests__/config/expo-config.test.ts#L5) | Matching a declaration string and tsconfig globs misses broken type resolution. Compile a small Expo-dependent type fixture with the app config or fold it into existing typechecking. |
| mobile · [shared-bundle.test.ts L4](../apps/mobile/__tests__/i18n/shared-bundle.test.ts#L4) | Jest resolving a dictionary does not prove Metro can bundle it. Drop the brand literal and exercise a shared export through the bundled app smoke test. |
| storefront · [ask-capella-overlay.test.tsx L162](../apps/storefront/tests/components/ask-capella-overlay.test.tsx#L162) | Replace dockWidth CSS reads with separator aria-valuenow after resizing, clamping and keyboard input. Keep persistence checks. |
| storefront · [card-image-carousel.test.tsx L164](../apps/storefront/tests/components/card-image-carousel.test.tsx#L164) | Remove touch-pan-y checks here and at 181. Verify a drag changes the active image only when enabled and a tap still navigates. |
| storefront · [entity-media-gallery.test.tsx L473](../apps/storefront/tests/components/entity-media-gallery.test.tsx#L473) | Remove overflow checks through 483. Verify dismissal restores focus and browser scrolling after the gallery closes. |
| storefront · [filter-drawer.test.tsx L49](../apps/storefront/tests/components/filter-drawer.test.tsx#L49) | Replace overflow assertions here and at 86 with focus return and a browser check that background scrolling resumes. |
| storefront · [review-summary.test.tsx L72](../apps/storefront/tests/components/review-summary.test.tsx#L72) | Drop inline overflow comparisons through 88. Verify closing one overlay leaves the other usable and background interaction returns after the last close. |
| storefront · [search-overlay.test.tsx L172](../apps/storefront/tests/components/search-overlay.test.tsx#L172) | Replace overflow comparisons through 186 with a browser scroll attempt while open, after dismissal and after unmount. |
| storefront · [shop-mega-menu.test.tsx L121](../apps/storefront/tests/components/shop-mega-menu.test.tsx#L121) | Remove height variable assertions here and at 128. Open and dismiss the menu and check expanded state and keyboard access to links. |
| storefront · [nav-arrow.test.tsx L19](../apps/storefront/tests/unit/nav-arrow.test.tsx#L19) | Remove rotation and responsive class checks from the last two cases. Keep click forwarding. In a browser check which item Next reaches in both directions and whether controls are reachable at each viewport. |
| storefront · [shop-card-row.test.tsx L34](../apps/storefront/tests/unit/shop-card-row.test.tsx#L34) | One image and a missing utility class cannot prove the row scrolls. Swipe across a card, check row displacement, unchanged active image and no accidental navigation. |
| database · [bundle-hover-image-migration.test.ts L20](../packages/database/tests/bundle-hover-image-migration.test.ts#L20) | SQL scanning plus counting three declarations can pass with a column on the wrong entity. Run the migration on a disposable previous schema and read and write both hover fields on each intended table. |
| database · [category-paths-transaction.test.ts L50](../packages/database/tests/category-paths-transaction.test.ts#L50) | The test writes its own delete and invalid insert inside db.transaction. Removing the transaction from rebuildCategoryPaths would leave this green. Inject a failure after deletion through the actual seed helper, verify the intended error and compare every path before and after. Keep the success and repeat-run cases. |
| database · [localized-entity-media-migration.test.ts L12](../packages/database/tests/localized-entity-media-migration.test.ts#L12) | Regexes cannot prove the constraint works. Migrate a legacy image, verify its English URL, then insert Arabic-only images, blank images and videos without URLs. Check the exact failed constraint. |
| database · [localized-shop-media-migration.test.ts L11](../packages/database/tests/localized-shop-media-migration.test.ts#L11) | Checking column-copy and drop text misses corrupted data. Upgrade populated legacy rows and check each original value by ID, empty Arabic fields and final columns. |
| database · [shop-page-blocks-migration.test.ts L14](../packages/database/tests/shop-page-blocks-migration.test.ts#L14) | Statement order can be correct while the wrong rows disappear. Upgrade mixed filled and empty slots and compare surviving IDs, positions and item links. |
| shared · [i18n.ask-label.test.ts L6](../packages/shared/tests/i18n.ask-label.test.ts#L6) | The test title promises a launcher but only reads two dictionary values. Render the launcher in both languages and check its accessible name and open action. |
| shared · [i18n.cart-labels.test.ts L7](../packages/shared/tests/i18n.cart-labels.test.ts#L7) | Three tests pin dictionary strings. Exercise the product, offer and collection controls with their active dictionary and distinguish the cart navigation link from the add action. |

## Medium • improve the named cases

| Workspace and location | Finding and action |
|---|---|
| api · [health.routes.test.ts L16](../apps/api/tests/routes/health.routes.test.ts#L16) | Keep the 503 and 200 contracts. Exact SELECT text couples readiness to one implementation. Check a bounded timeout and failure mapping without prescribing SQL spelling. |
| api · [bosta-address.test.ts L126](../apps/api/tests/services/bosta-address.test.ts#L126) | Keep the recovery assertion. Distinguish malformed payloads from provider failures before retrying. |
| api · [bosta-cancellation.test.ts L15](../apps/api/tests/services/bosta-cancellation.test.ts#L15) | Distinguish invalid cancellation settings from disabled sync and assert zero provider calls. |
| api · [bosta-delivery.test.ts L46](../apps/api/tests/services/bosta-delivery.test.ts#L46) | Check the expected configuration failure for each changed field. An unrelated initialization error also rejects. |
| api · [bosta-quote-composition.test.ts L55](../apps/api/tests/services/bosta-quote-composition.test.ts#L55) | At 55, 57 and 77 assert the expected quote failure per scenario and verify whether the provider should have been contacted. |
| api · [bosta-sync.test.ts L16](../apps/api/tests/services/bosta-sync.test.ts#L16) | Separate invalid settings from missing delivery data at 78 with specific error predicates. |
| api · [paymob-checkout.service.test.ts L1303](../apps/api/tests/services/paymob-checkout.service.test.ts#L1303) | Keep both rollback row counts. Require the corrupted shipping snapshot error so a failure before processing cannot satisfy all three assertions. |
| api · [promo-paymob.test.ts L116](../apps/api/tests/services/promo-paymob.test.ts#L116) | Verify the expected provider rejection as well as the promo state. A setup error could bypass the provider. |
| api · [shipping-edit-guards.test.ts L44](../apps/api/tests/services/shipping-edit-guards.test.ts#L44) | Require the forbidden-field error for each patch. Keep the permitted notes control and locked-order checks. |
| api · [shipping-state.test.ts L97](../apps/api/tests/services/shipping-state.test.ts#L97) | Check the forbidden amount change reason and re-read the original order total. |
| api · [password.test.ts L1](../apps/api/tests/unit/password.test.ts#L1) | Keep legacy hash interoperability. Five event loop turns depend on scheduling. Use an event-loop progress signal before the burst finishes and measure throughput separately. |
| erp · [shared-ui.test.tsx L16](../apps/erp/tests/shared-ui.test.tsx#L16) | Keep the package import smoke coverage. Associate the label with an input and select Draft via the combobox. A broken selection handler still produces data-slot attributes. |
| mobile · [storage-keys.test.ts L7](../apps/mobile/__tests__/storage/storage-keys.test.ts#L7) | Storage key stability matters across upgrades. Seed the old keys and restore a real session and cart. Verify refresh data stays separate. |
| storefront · [layout.test.tsx L1](../apps/storefront/tests/unit/layout.test.tsx#L1) | Parse the rendered HTML and inspect lang and dir independently. Attribute order should not fail the test. Keep the no-catalog-fetch assertion. |
| storefront · [shared-ui.test.tsx L19](../apps/storefront/tests/unit/shared-ui.test.tsx#L19) | Keep cross-package rendering. Replace slot markers with a named button action, editable input and table cell queried by role. |
| storefront · [socials.test.ts L6](../apps/storefront/tests/unit/socials.test.ts#L6) | A wrong contact destination matters. Check the rendered customer-service link so a consumer ignoring the constant also fails. |
| storefront · [use-checkout-promo.test.tsx L252](../apps/storefront/tests/unit/use-checkout-promo.test.tsx#L252) | Counting extra pricing calls permits a stale result. Resolve the second price and verify the displayed total and next checkout payload. |
| database · [migration-journal.test.ts L1](../packages/database/tests/migration-journal.test.ts#L1) | Journal order is a valid artifact contract. Add a nonempty check and validate unique entries so an empty journal cannot pass the loop. |
| database · [test-seed-guard.test.ts L26](../packages/database/tests/test-seed-guard.test.ts#L26) | Awaiting success catches a false refusal but a no-op passes. Seed a sentinel in the disposable database and verify it disappears. Retain the refusal test. |
| shared · [i18n.filter-labels.test.ts L7](../packages/shared/tests/i18n.filter-labels.test.ts#L7) | Exercise interpolation with a category name and check the rendered result in both locales. Retain the distinct dismissal labels at 14. |

## High • examples to reuse

| Workspace and location | Finding and action |
|---|---|
| api · [normalize-phones.test.ts L18](../apps/api/tests/migrations/normalize-phones.test.ts#L18) | Compare stored values after the phone migration with the shared normalizer. Pair with the independent literal expectations in shared phone tests. |
| api · [checkout-reservation.repository.test.ts L128](../apps/api/tests/modules/checkout/checkout-reservation.repository.test.ts#L128) | Run expiry twice and read both inventory and session state. A second stock credit fails the test. |
| api · [promo-end-to-end.test.ts L102](../apps/api/tests/services/promo-end-to-end.test.ts#L102) | Race 25 checkouts for five uses. Verify five winners, the specific rejection reason, five persisted redemptions and stock of 95. This catches over-allocation even with plausible responses. |
| erp · [order-details-view.test.tsx L467](../apps/erp/tests/features/orders/components/order-details-view.test.tsx#L467) | Rejected order fetch must show an error and remove loading. Both observations matter for a stuck screen. |
| erp · [use-list-reorder.test.tsx L55](../apps/erp/tests/hooks/use-list-reorder.test.tsx#L55) | A failed save must leave the reorder draft dirty. Pair with the successful save at 40 to protect retryability. |
| mobile · [cart-provider.test.js L281](../apps/mobile/__tests__/cart/cart-provider.test.js#L281) | Clear the cart while a pull is pending and then complete the stale request. The checkout must stay cleared. |
| mobile · [api.integration.spec.ts L1](../apps/mobile/e2e/api.integration.spec.ts#L1) | Observe a real catalog response and seeded names in Arabic and English. This covers browser integration. Native rendering remains separate. |
| storefront · [cart-provider.test.tsx L378](../apps/storefront/tests/components/cart-provider.test.tsx#L378) | Hold an upload open during further edits. Verify serialization and the latest snapshot, so stale writes cannot win. |
| storefront · [complete-set.test.tsx L89](../apps/storefront/tests/components/complete-set.test.tsx#L89) | Check partial prices, exact persisted lines, bundle conversion and undo while protecting unrelated quantities. |
| database · [integrity.test.ts L605](../packages/database/tests/integrity.test.ts#L605) | Demand the check violation and read back the unchanged amount. Keep the API insert test as a complementary write path. |
| shared · [phone.test.ts L6](../packages/shared/tests/phone.test.ts#L6) | Equivalent input formats converge on one explicit canonical number while foreign and invalid inputs retain their meaning. |
| shared · [promo-code.schema.test.ts L68](../packages/shared/tests/promo-code.schema.test.ts#L68) | Test percentage and fixed discount boundaries and cap applicability. These combinations catch validation regressions a single valid fixture misses. |

## Similar checks worth keeping

- [order.payment-status.repository.test.ts L178](../apps/api/tests/modules/orders/order.payment-status.repository.test.ts#L178) rejects an invalid insert. [integrity.test.ts L605](../packages/database/tests/integrity.test.ts#L605) rejects an update and verifies the existing value. They cover different writes.
- [route.test.ts L4](../apps/erp/tests/app/api/health/route.test.ts#L4) and [health-route.test.ts L4](../apps/storefront/tests/unit/health-route.test.ts#L4) have identical bodies but exercise independently shipped endpoints. Keep both entry points.
- [optional-ui-peers.test.ts L1](../packages/shared/tests/optional-ui-peers.test.ts#L1) checks package metadata. The manifest itself controls installation, so reading this file is meaningful.
- [cart-provider.test.js L281](../apps/mobile/__tests__/cart/cart-provider.test.js#L281) would be stronger with an explicit wait for stale response handling inside act. Waiting for an already recorded fetch alone cannot establish settlement.

## Implementation phases and slices

Work through one phase at a time. Each checkbox is a separately verifiable slice. The findings above give the exact files and lines. Start with failures that could hide incorrect charges or lost data. Leave the high-quality examples intact unless a slice identifies a specific gap.

**Before each phase**, run the affected tests and record existing failures. For each replacement, demonstrate that it catches a plausible regression using a controlled fixture or a temporary local change. Restore the correct behavior, rerun the tests and then remove the superseded check. Skip replacement for the three deletions explicitly listed above.

**Finish each phase** by running the affected workspace suites, typecheck and lint. Record the results and any blocked checks. Make one commit per phase after checks pass and commit authorization is in place.

### Phase 1 — Payment and shipping failures

- [ ] **1A · Payment rollback.** In paymob-checkout.service and promo-paymob, distinguish a corrupt snapshot from a provider rejection. Verify processing reached the intended step and inspect the resulting order, audit and promo state.
- [ ] **1B · Shipping edits.** In shipping-edit-guards and shipping-state, assert the specific reason for rejecting each forbidden change, read back the unchanged order and retain a permitted edit as a control.
- [ ] **1C · Carrier failures.** Split the Bosta address, cancellation, delivery, quote composition and sync cases by failure cause. Check provider calls where relevant and recovery after transient errors.
- [ ] **1D · Checkout repricing.** In use-checkout-promo, return a different second price. Verify the displayed total and the amount submitted on retry.

**Done when** an unrelated exception fails each rejection test and a stale total fails the checkout test even if the pricing call count is correct.

### Phase 2 — Database rollback and migrations

- [ ] **2A · Test isolation.** Verify the seed guard refuses a production-shaped name without touching real data. Prove an allowed reset removes a sentinel in a disposable schema. Check for an empty migration journal and duplicate entries.
- [ ] **2B · Category rollback.** Exercise rebuildCategoryPaths itself. Force an insert failure after deletion and compare all original rows after rollback.
- [ ] **2C · Migration setup.** Build a reusable disposable schema at the revision immediately before the target migration. Seed legacy data, apply the real migration and read back results. Pilot it on bundle hover images.
- [ ] **2D · Media upgrades.** Reuse that setup for localized entity media, localized shop media and shop page blocks. Cover preserved IDs, translated fields, invalid media, slot ordering and empty slots.

**Done when** removing the rebuild transaction or deliberately corrupting one migrated value makes the relevant test fail. Repeat from a fresh disposable schema to rule out dependence on previous runs.

### Phase 3 — Mobile behavior and build checks

- [ ] **3A · Remove duplication.** Delete the four theme comparisons and the redundant API resolver type check. Retain the URL behavior cases.
- [ ] **3B · Home screen.** Replace font, height and wrapper assertions with catalog success, empty and error states. Keep language switching. Verify actual safe-area and touch behavior on a device if claiming that coverage.
- [ ] **3C · Build integration.** Cover Expo type resolution through compilation. Verify the configured API base and shared dictionary through the bundled app before retiring the source and Jest-only checks.
- [ ] **3D · Persistence and races.** Restore a cart and session from legacy keys. In cart-provider, await completion of the stale pull before asserting the cleared cart stays empty.

**Done when** discarding the catalog response, ignoring a legacy key or applying a stale cart response fails a test. Run mobile Jest and the separate Playwright suite. Record native checks separately.

### Phase 4 — Storefront interactions

- [ ] **4A · Navigation and gestures.** Cover nav-arrow, shop-card-row and card-image-carousel. Exercise RTL and LTR navigation, taps and swipes at relevant viewport sizes.
- [ ] **4B · Overlays.** Cover entity-media-gallery, filter-drawer, review-summary and search-overlay. Check dismissal, focus restoration and background scrolling with one or multiple overlays.
- [ ] **4C · Resize and menus.** Check ask-capella-overlay keyboard resizing through the separator value. Verify shop-mega-menu opens, exposes usable links and closes.

**Done when** changing a CSS utility alone leaves the tests green while breaking navigation, dismissal or resizing fails them. Use a real browser for scrolling and gestures. Document any missing browser setup before retiring those checks.

### Phase 5 — Shared components, localization and API stability

- [ ] **5A · ERP and storefront controls.** Remove the repeated ERP badge assertion. Exercise the shared select, label, input, button and table through accessible roles and actions in their respective consumers.
- [ ] **5B · Localized content.** Cover Ask, cart and filter labels in Arabic and English at their points of use. Verify interpolation, distinct actions, the rendered contact destination and layout language and direction.
- [ ] **5C · API resilience.** Preserve readiness success and failure responses while relaxing SQL spelling. Replace the password test's turn-count threshold with evidence of event-loop progress during verification.

**Done when** a broken control, incorrect locale or unavailable database fails the relevant check. Reordering HTML attributes or changing equivalent SQL should leave it green.

### Phase 6 — Complete the audit and verify the suite

- [ ] **6A · Remaining review.** Use the inventory below to review the 357 initially ungraded files in workspace batches. Record specific cases and reasons, including any mixed ratings. Reconcile renamed or deleted files against the original inventory.
- [ ] **6B · Follow-up fixes.** Group newly confirmed issues by risk and apply the same replacement checks. Preserve independent coverage such as the insert and update examples above.
- [ ] **6C · Final verification.** Run the root test, typecheck and lint scripts plus mobile Playwright. Compare with the baseline and record removals, replacements, remaining failures and unverified environments.

**Done when** every original file has a documented disposition and the final report distinguishes verified behavior from any outstanding checks.

## File inventory

Counts are static source occurrences of test, it, serialTest or their each declarations and expect calls or assert methods. Loops, helpers, nested expectations and parameterized cases prevent direct comparison with runner counts. Signals are syntax hints only. A dash in the review column means no individual rating was assigned. A mixed rating refers to separate checks in one file.

### api (158)

| File | Declarations | Assertions | Signals | Review |
|---|---:|---:|---|---|
| [storefront-contracts.test.ts](../apps/api/tests/contracts/storefront-contracts.test.ts) | 9 | 22 | DB,HTTP | — |
| [database.test.ts](../apps/api/tests/helpers/database.test.ts) | 1 | 2 | - | — |
| [normalize-phones.test.ts](../apps/api/tests/migrations/normalize-phones.test.ts) | 1 | 1 | DB,file | High |
| [admin-detail.repository.test.ts](../apps/api/tests/modules/admin/admin-detail.repository.test.ts) | 3 | 11 | DB | — |
| [assistant-catalog.repository.test.ts](../apps/api/tests/modules/ai-assistant/assistant-catalog.repository.test.ts) | 8 | 32 | DB | — |
| [cart.repository.test.ts](../apps/api/tests/modules/cart/cart.repository.test.ts) | 2 | 2 | - | — |
| [category-tree.test.ts](../apps/api/tests/modules/catalog/categories/category-tree.test.ts) | 12 | 12 | - | — |
| [offer.repository.test.ts](../apps/api/tests/modules/catalog/offers/offer.repository.test.ts) | 2 | 6 | DB,reject | — |
| [admin-products.repository.test.ts](../apps/api/tests/modules/catalog/products/admin-products.repository.test.ts) | 1 | 5 | DB | — |
| [product-effective-offer-pricing.repository.test.ts](../apps/api/tests/modules/catalog/products/product-effective-offer-pricing.repository.test.ts) | 4 | 14 | DB | — |
| [product-search.repository.test.ts](../apps/api/tests/modules/catalog/products/product-search.repository.test.ts) | 6 | 6 | DB | — |
| [checkout-reservation.repository.test.ts](../apps/api/tests/modules/checkout/checkout-reservation.repository.test.ts) | 5 | 15 | DB,reject | High |
| [order-alert.repository.test.ts](../apps/api/tests/modules/orders/order-alert.repository.test.ts) | 2 | 7 | - | — |
| [order-code.test.ts](../apps/api/tests/modules/orders/order-code.test.ts) | 2 | 3 | - | — |
| [order.payment-status.repository.test.ts](../apps/api/tests/modules/orders/order.payment-status.repository.test.ts) | 9 | 16 | DB,reject | — |
| [order.repository.test.ts](../apps/api/tests/modules/orders/order.repository.test.ts) | 5 | 10 | DB,reject | — |
| [review-rating.repository.test.ts](../apps/api/tests/modules/reviews/review-rating.repository.test.ts) | 8 | 12 | DB,mock | — |
| [entity-media.repository.test.ts](../apps/api/tests/modules/shared/entity-media/entity-media.repository.test.ts) | 5 | 12 | - | — |
| [related-item-pricing.repository.test.ts](../apps/api/tests/modules/shared/related-items/related-item-pricing.repository.test.ts) | 18 | 32 | DB | — |
| [related-item.repository.test.ts](../apps/api/tests/modules/shared/related-items/related-item.repository.test.ts) | 8 | 13 | DB,reject | — |
| [shipping-rate.repository.test.ts](../apps/api/tests/modules/shipping/shipping-rate.repository.test.ts) | 7 | 16 | DB,reject | — |
| [admin-auth.routes.test.ts](../apps/api/tests/routes/admin-auth.routes.test.ts) | 12 | 53 | HTTP | — |
| [admin-bundles-reorder.routes.test.ts](../apps/api/tests/routes/admin-bundles-reorder.routes.test.ts) | 10 | 37 | DB,HTTP | — |
| [admin-categories.routes.test.ts](../apps/api/tests/routes/admin-categories.routes.test.ts) | 20 | 60 | DB,HTTP | — |
| [admin-collections.routes.test.ts](../apps/api/tests/routes/admin-collections.routes.test.ts) | 23 | 91 | DB,HTTP,reject | — |
| [admin-discounts.routes.test.ts](../apps/api/tests/routes/admin-discounts.routes.test.ts) | 8 | 29 | DB,HTTP | — |
| [admin-offers.routes.test.ts](../apps/api/tests/routes/admin-offers.routes.test.ts) | 33 | 149 | DB,HTTP,reject | — |
| [admin-orders-list.routes.test.ts](../apps/api/tests/routes/admin-orders-list.routes.test.ts) | 7 | 25 | DB,HTTP | — |
| [admin-products-reorder.routes.test.ts](../apps/api/tests/routes/admin-products-reorder.routes.test.ts) | 10 | 34 | DB,HTTP | — |
| [admin-products.routes.test.ts](../apps/api/tests/routes/admin-products.routes.test.ts) | 40 | 147 | DB,HTTP,reject | — |
| [admin-promo-codes.routes.test.ts](../apps/api/tests/routes/admin-promo-codes.routes.test.ts) | 7 | 58 | DB,HTTP | — |
| [admin-reviews.routes.test.ts](../apps/api/tests/routes/admin-reviews.routes.test.ts) | 8 | 37 | DB,HTTP | — |
| [admin-staff-management.routes.test.ts](../apps/api/tests/routes/admin-staff-management.routes.test.ts) | 20 | 72 | DB,HTTP | — |
| [advices.routes.test.ts](../apps/api/tests/routes/advices.routes.test.ts) | 8 | 33 | HTTP | — |
| [ai-chat.routes.test.ts](../apps/api/tests/routes/ai-chat.routes.test.ts) | 13 | 58 | HTTP | — |
| [announcements.routes.test.ts](../apps/api/tests/routes/announcements.routes.test.ts) | 5 | 18 | HTTP | — |
| [app-config.routes.test.ts](../apps/api/tests/routes/app-config.routes.test.ts) | 8 | 40 | HTTP | — |
| [async-route-failures.routes.test.ts](../apps/api/tests/routes/async-route-failures.routes.test.ts) | 2 | 5 | mock | — |
| [auth.routes.test.ts](../apps/api/tests/routes/auth.routes.test.ts) | 18 | 62 | HTTP | — |
| [bosta-webhook.routes.test.ts](../apps/api/tests/routes/bosta-webhook.routes.test.ts) | 6 | 13 | DB,HTTP | — |
| [cart.routes.test.ts](../apps/api/tests/routes/cart.routes.test.ts) | 5 | 18 | HTTP | — |
| [checkout-shipping.routes.test.ts](../apps/api/tests/routes/checkout-shipping.routes.test.ts) | 4 | 18 | DB,HTTP | — |
| [checkout.routes.test.ts](../apps/api/tests/routes/checkout.routes.test.ts) | 23 | 63 | DB,HTTP,mock | — |
| [cors-preflight.routes.test.ts](../apps/api/tests/routes/cors-preflight.routes.test.ts) | 1 | 3 | HTTP | — |
| [customer-shipping.routes.test.ts](../apps/api/tests/routes/customer-shipping.routes.test.ts) | 10 | 46 | DB,HTTP | — |
| [erp-permissions.routes.test.ts](../apps/api/tests/routes/erp-permissions.routes.test.ts) | 5 | 14 | DB,HTTP | — |
| [health.routes.test.ts](../apps/api/tests/routes/health.routes.test.ts) | 2 | 5 | HTTP,mock | Medium |
| [item-addons.routes.test.ts](../apps/api/tests/routes/item-addons.routes.test.ts) | 4 | 26 | DB,HTTP | — |
| [mobile-read-failures.routes.test.ts](../apps/api/tests/routes/mobile-read-failures.routes.test.ts) | 1 | 2 | mock | — |
| [order-payment-status.routes.test.ts](../apps/api/tests/routes/order-payment-status.routes.test.ts) | 3 | 7 | DB,HTTP | — |
| [orders.routes.test.ts](../apps/api/tests/routes/orders.routes.test.ts) | 8 | 37 | DB,HTTP | — |
| [paymob-reconciliation.routes.test.ts](../apps/api/tests/routes/paymob-reconciliation.routes.test.ts) | 6 | 26 | DB,HTTP | — |
| [paymob-webhook.routes.test.ts](../apps/api/tests/routes/paymob-webhook.routes.test.ts) | 10 | 32 | DB,HTTP | — |
| [reviews.routes.test.ts](../apps/api/tests/routes/reviews.routes.test.ts) | 11 | 38 | DB,HTTP,reject | — |
| [route-truth.routes.test.ts](../apps/api/tests/routes/route-truth.routes.test.ts) | 2 | 13 | HTTP | — |
| [sales.routes.test.ts](../apps/api/tests/routes/sales.routes.test.ts) | 7 | 49 | DB,HTTP | — |
| [shipping-action.routes.test.ts](../apps/api/tests/routes/shipping-action.routes.test.ts) | 23 | 106 | DB,HTTP,mock,reject | — |
| [shipping-overview.routes.test.ts](../apps/api/tests/routes/shipping-overview.routes.test.ts) | 16 | 83 | DB,HTTP | — |
| [shipping-state.routes.test.ts](../apps/api/tests/routes/shipping-state.routes.test.ts) | 12 | 56 | DB,HTTP | — |
| [shop-layout.routes.test.ts](../apps/api/tests/routes/shop-layout.routes.test.ts) | 8 | 23 | DB,HTTP | — |
| [shop-media-sections.routes.test.ts](../apps/api/tests/routes/shop-media-sections.routes.test.ts) | 5 | 15 | DB,HTTP | — |
| [storefront-bundle-listing.routes.test.ts](../apps/api/tests/routes/storefront-bundle-listing.routes.test.ts) | 3 | 8 | DB,HTTP | — |
| [storefront-card-ratings.routes.test.ts](../apps/api/tests/routes/storefront-card-ratings.routes.test.ts) | 5 | 10 | DB,HTTP | — |
| [wishlist.routes.test.ts](../apps/api/tests/routes/wishlist.routes.test.ts) | 5 | 24 | DB,HTTP | — |
| [x-lang.routes.test.ts](../apps/api/tests/routes/x-lang.routes.test.ts) | 4 | 10 | HTTP | — |
| [admin-auth.service.test.ts](../apps/api/tests/services/admin-auth.service.test.ts) | 10 | 19 | reject | — |
| [auth-session.service.test.ts](../apps/api/tests/services/auth-session.service.test.ts) | 5 | 9 | reject | — |
| [bosta-address.test.ts](../apps/api/tests/services/bosta-address.test.ts) | 9 | 27 | mock,reject | Medium |
| [bosta-cancellation.test.ts](../apps/api/tests/services/bosta-cancellation.test.ts) | 4 | 13 | reject | Medium |
| [bosta-client.test.ts](../apps/api/tests/services/bosta-client.test.ts) | 15 | 50 | reject | — |
| [bosta-config.test.ts](../apps/api/tests/services/bosta-config.test.ts) | 17 | 32 | - | — |
| [bosta-delivery-read.test.ts](../apps/api/tests/services/bosta-delivery-read.test.ts) | 16 | 47 | reject | — |
| [bosta-delivery.test.ts](../apps/api/tests/services/bosta-delivery.test.ts) | 17 | 48 | reject | Medium |
| [bosta-edit.test.ts](../apps/api/tests/services/bosta-edit.test.ts) | 4 | 12 | reject | — |
| [bosta-pricing.test.ts](../apps/api/tests/services/bosta-pricing.test.ts) | 14 | 22 | reject | — |
| [bosta-quote-composition.test.ts](../apps/api/tests/services/bosta-quote-composition.test.ts) | 7 | 27 | DB,reject | Medium |
| [bosta-quote.test.ts](../apps/api/tests/services/bosta-quote.test.ts) | 18 | 42 | reject | — |
| [bosta-rate-context.test.ts](../apps/api/tests/services/bosta-rate-context.test.ts) | 2 | 4 | - | — |
| [bosta-sync.test.ts](../apps/api/tests/services/bosta-sync.test.ts) | 9 | 33 | reject | Medium |
| [checkout-expiry-worker.test.ts](../apps/api/tests/services/checkout-expiry-worker.test.ts) | 42 | 93 | DB | — |
| [checkout-shipping-config.test.ts](../apps/api/tests/services/checkout-shipping-config.test.ts) | 4 | 10 | mock | — |
| [checkout-shipping.test.ts](../apps/api/tests/services/checkout-shipping.test.ts) | 13 | 44 | DB,reject | — |
| [checkout.service.test.ts](../apps/api/tests/services/checkout.service.test.ts) | 19 | 45 | DB,reject | — |
| [erp-permissions.service.test.ts](../apps/api/tests/services/erp-permissions.service.test.ts) | 6 | 11 | DB | — |
| [interval-worker.test.ts](../apps/api/tests/services/interval-worker.test.ts) | 3 | 11 | - | — |
| [item-addons.test.ts](../apps/api/tests/services/item-addons.test.ts) | 12 | 37 | DB | — |
| [paymob-callback-worker.test.ts](../apps/api/tests/services/paymob-callback-worker.test.ts) | 13 | 39 | DB,reject | — |
| [paymob-checkout.service.test.ts](../apps/api/tests/services/paymob-checkout.service.test.ts) | 46 | 176 | DB,reject | Medium |
| [paymob-inbox-backfill.test.ts](../apps/api/tests/services/paymob-inbox-backfill.test.ts) | 7 | 16 | DB | — |
| [paymob-reconciliation.test.ts](../apps/api/tests/services/paymob-reconciliation.test.ts) | 9 | 38 | DB | — |
| [paymob-shipping.test.ts](../apps/api/tests/services/paymob-shipping.test.ts) | 13 | 62 | DB,reject | — |
| [paymob-webhook.service.test.ts](../apps/api/tests/services/paymob-webhook.service.test.ts) | 16 | 34 | DB | — |
| [promo-checkout.test.ts](../apps/api/tests/services/promo-checkout.test.ts) | 19 | 61 | DB,HTTP,reject | — |
| [promo-end-to-end.test.ts](../apps/api/tests/services/promo-end-to-end.test.ts) | 2 | 26 | DB | High |
| [promo-free-shipping.test.ts](../apps/api/tests/services/promo-free-shipping.test.ts) | 6 | 24 | DB | — |
| [promo-gift.test.ts](../apps/api/tests/services/promo-gift.test.ts) | 9 | 34 | DB | — |
| [promo-identity.test.ts](../apps/api/tests/services/promo-identity.test.ts) | 9 | 15 | DB,reject | — |
| [promo-paymob-lifecycle.test.ts](../apps/api/tests/services/promo-paymob-lifecycle.test.ts) | 5 | 16 | DB,HTTP | — |
| [promo-paymob.test.ts](../apps/api/tests/services/promo-paymob.test.ts) | 22 | 54 | DB,reject | Medium |
| [promo-report.test.ts](../apps/api/tests/services/promo-report.test.ts) | 5 | 27 | DB,HTTP | — |
| [promo-sale-confirmation.test.ts](../apps/api/tests/services/promo-sale-confirmation.test.ts) | 2 | 8 | DB,HTTP,reject | — |
| [review-cancellation.test.ts](../apps/api/tests/services/review-cancellation.test.ts) | 3 | 12 | DB,reject | — |
| [shipping-cancellation-worker.test.ts](../apps/api/tests/services/shipping-cancellation-worker.test.ts) | 11 | 43 | DB,HTTP | — |
| [shipping-cancellation.test.ts](../apps/api/tests/services/shipping-cancellation.test.ts) | 11 | 44 | DB,reject | — |
| [shipping-dispatch.test.ts](../apps/api/tests/services/shipping-dispatch.test.ts) | 5 | 16 | DB,reject | — |
| [shipping-edit-guards.test.ts](../apps/api/tests/services/shipping-edit-guards.test.ts) | 3 | 10 | DB,reject | Medium |
| [shipping-edit.test.ts](../apps/api/tests/services/shipping-edit.test.ts) | 13 | 47 | DB,reject | — |
| [shipping-readiness.test.ts](../apps/api/tests/services/shipping-readiness.test.ts) | 18 | 48 | reject | — |
| [shipping-restrictions.test.ts](../apps/api/tests/services/shipping-restrictions.test.ts) | 6 | 14 | - | — |
| [shipping-sales.test.ts](../apps/api/tests/services/shipping-sales.test.ts) | 1 | 2 | DB | — |
| [shipping-state.test.ts](../apps/api/tests/services/shipping-state.test.ts) | 15 | 70 | DB,reject | Medium |
| [shipping-sync-worker.test.ts](../apps/api/tests/services/shipping-sync-worker.test.ts) | 21 | 79 | DB | — |
| [shipping-sync.test.ts](../apps/api/tests/services/shipping-sync.test.ts) | 15 | 73 | DB | — |
| [shipping-worker.test.ts](../apps/api/tests/services/shipping-worker.test.ts) | 18 | 71 | DB,reject | — |
| [shutdown.test.ts](../apps/api/tests/services/shutdown.test.ts) | 1 | 5 | - | — |
| [uploads.test.ts](../apps/api/tests/services/uploads.test.ts) | 10 | 17 | DB,file,reject | — |
| [admin-auth.middleware.test.ts](../apps/api/tests/unit/admin-auth.middleware.test.ts) | 2 | 5 | - | — |
| [ai-provider.test.ts](../apps/api/tests/unit/ai-provider.test.ts) | 20 | 47 | reject | — |
| [app-policy.test.ts](../apps/api/tests/unit/app-policy.test.ts) | 2 | 13 | - | — |
| [assistant-cart.test.ts](../apps/api/tests/unit/assistant-cart.test.ts) | 4 | 8 | - | — |
| [assistant-catalog-cache.test.ts](../apps/api/tests/unit/assistant-catalog-cache.test.ts) | 6 | 13 | reject | — |
| [assistant-chat.test.ts](../apps/api/tests/unit/assistant-chat.test.ts) | 33 | 78 | reject | — |
| [assistant-prompt.test.ts](../apps/api/tests/unit/assistant-prompt.test.ts) | 14 | 37 | - | — |
| [assistant-search.test.ts](../apps/api/tests/unit/assistant-search.test.ts) | 31 | 98 | - | — |
| [assistant-tools.test.ts](../apps/api/tests/unit/assistant-tools.test.ts) | 13 | 33 | - | — |
| [async-route.test.ts](../apps/api/tests/unit/async-route.test.ts) | 1 | 2 | - | — |
| [auth.controller.test.ts](../apps/api/tests/unit/auth.controller.test.ts) | 6 | 19 | - | — |
| [auth.middleware.test.ts](../apps/api/tests/unit/auth.middleware.test.ts) | 17 | 52 | - | — |
| [bundle-inventory.test.ts](../apps/api/tests/unit/bundle-inventory.test.ts) | 4 | 5 | - | — |
| [checkout.schemas.test.ts](../apps/api/tests/unit/checkout.schemas.test.ts) | 6 | 13 | - | — |
| [checkout.service.validation.test.ts](../apps/api/tests/unit/checkout.service.validation.test.ts) | 2 | 2 | reject | — |
| [collection-mapper.test.ts](../apps/api/tests/unit/collection-mapper.test.ts) | 2 | 2 | - | — |
| [concurrency-limit.test.ts](../apps/api/tests/unit/concurrency-limit.test.ts) | 3 | 6 | reject | — |
| [cors-origins.test.ts](../apps/api/tests/unit/cors-origins.test.ts) | 3 | 4 | - | — |
| [erp-permissions.middleware.test.ts](../apps/api/tests/unit/erp-permissions.middleware.test.ts) | 1 | 1 | mock | — |
| [error.middleware.test.ts](../apps/api/tests/unit/error.middleware.test.ts) | 2 | 9 | HTTP | — |
| [hover-image.test.ts](../apps/api/tests/unit/hover-image.test.ts) | 9 | 18 | - | — |
| [load-workspace-env.test.ts](../apps/api/tests/unit/load-workspace-env.test.ts) | 3 | 8 | - | — |
| [login-errors.test.ts](../apps/api/tests/unit/login-errors.test.ts) | 4 | 9 | - | — |
| [mobile-client.test.ts](../apps/api/tests/unit/mobile-client.test.ts) | 3 | 14 | - | — |
| [money.test.ts](../apps/api/tests/unit/money.test.ts) | 4 | 10 | - | — |
| [offer-mapper.test.ts](../apps/api/tests/unit/offer-mapper.test.ts) | 2 | 4 | - | — |
| [pagination.test.ts](../apps/api/tests/unit/pagination.test.ts) | 6 | 7 | - | — |
| [password.test.ts](../apps/api/tests/unit/password.test.ts) | 1 | 4 | - | Medium |
| [paymob-callback.test.ts](../apps/api/tests/unit/paymob-callback.test.ts) | 1 | 3 | - | — |
| [paymob-client.test.ts](../apps/api/tests/unit/paymob-client.test.ts) | 19 | 48 | reject | — |
| [paymob-config.test.ts](../apps/api/tests/unit/paymob-config.test.ts) | 7 | 16 | - | — |
| [paymob-hmac.test.ts](../apps/api/tests/unit/paymob-hmac.test.ts) | 2 | 2 | - | — |
| [promo-pricing.test.ts](../apps/api/tests/unit/promo-pricing.test.ts) | 25 | 72 | - | — |
| [rate-limit.test.ts](../apps/api/tests/unit/rate-limit.test.ts) | 6 | 14 | - | — |
| [receipt-hold-policy.test.ts](../apps/api/tests/unit/receipt-hold-policy.test.ts) | 7 | 9 | DB | — |
| [related-items.test.ts](../apps/api/tests/unit/related-items.test.ts) | 5 | 12 | - | — |
| [secrets.test.ts](../apps/api/tests/unit/secrets.test.ts) | 4 | 4 | - | — |
| [security-headers.test.ts](../apps/api/tests/unit/security-headers.test.ts) | 1 | 5 | HTTP | — |
| [staff-order-alert.test.ts](../apps/api/tests/unit/staff-order-alert.test.ts) | 5 | 22 | - | — |
| [stock-transaction.test.ts](../apps/api/tests/unit/stock-transaction.test.ts) | 2 | 5 | reject | — |
| [storefront-revalidation.test.ts](../apps/api/tests/unit/storefront-revalidation.test.ts) | 4 | 9 | reject | — |
| [uploads-permissions.test.ts](../apps/api/tests/unit/uploads-permissions.test.ts) | 3 | 15 | - | — |

### erp (84)

| File | Declarations | Assertions | Signals | Review |
|---|---:|---:|---|---|
| [route.test.ts](../apps/erp/tests/app/api/health/route.test.ts) | 1 | 3 | - | — |
| [admin-list-header.test.tsx](../apps/erp/tests/components/admin/admin-list-header.test.tsx) | 10 | 16 | UI | — |
| [fold-button.test.tsx](../apps/erp/tests/components/admin/fold-button.test.tsx) | 3 | 4 | UI | — |
| [list-table.test.tsx](../apps/erp/tests/components/admin/list-table.test.tsx) | 5 | 8 | UI | — |
| [permission-gate.test.tsx](../apps/erp/tests/components/admin/permission-gate.test.tsx) | 3 | 9 | UI,mock | — |
| [reorder-buttons.test.tsx](../apps/erp/tests/components/admin/reorder-buttons.test.tsx) | 3 | 8 | UI | — |
| [smart-pagination.test.tsx](../apps/erp/tests/components/admin/smart-pagination.test.tsx) | 12 | 21 | UI | — |
| [status-badge.test.tsx](../apps/erp/tests/components/admin/status-badge.test.tsx) | 2 | 2 | UI | — |
| [editor-form-parts.test.tsx](../apps/erp/tests/components/forms/editor-form-parts.test.tsx) | 2 | 6 | UI | — |
| [entity-media-upload.test.tsx](../apps/erp/tests/components/forms/entity-media-upload.test.tsx) | 3 | 5 | UI,mock | — |
| [hover-image-upload.test.tsx](../apps/erp/tests/components/forms/hover-image-upload.test.tsx) | 2 | 3 | UI,mock | — |
| [image-actions.test.tsx](../apps/erp/tests/components/forms/image-actions.test.tsx) | 3 | 7 | UI | — |
| [status-choice.test.tsx](../apps/erp/tests/components/forms/status-choice.test.tsx) | 2 | 5 | UI | — |
| [admin-auth.test.tsx](../apps/erp/tests/components/providers/admin-auth.test.tsx) | 3 | 9 | UI,mock | — |
| [admin-shell.test.tsx](../apps/erp/tests/components/shell/admin-shell.test.tsx) | 13 | 31 | UI,mock | — |
| [item-addons-panel.test.tsx](../apps/erp/tests/features/addons/item-addons-panel.test.tsx) | 2 | 12 | UI,mock | — |
| [advices-page.test.tsx](../apps/erp/tests/features/advices/advices-page.test.tsx) | 9 | 17 | UI,mock | — |
| [bundle-form-hover-image.test.tsx](../apps/erp/tests/features/bundles/bundle-form-hover-image.test.tsx) | 3 | 15 | hook,mock | — |
| [bundle-form-item-reorder.test.tsx](../apps/erp/tests/features/bundles/bundle-form-item-reorder.test.tsx) | 4 | 4 | UI,mock | — |
| [bundles-reorder.test.tsx](../apps/erp/tests/features/bundles/bundles-reorder.test.tsx) | 3 | 3 | UI,mock | — |
| [categories-page.test.tsx](../apps/erp/tests/features/categories/categories-page.test.tsx) | 4 | 8 | UI,mock | — |
| [category-form.test.tsx](../apps/erp/tests/features/categories/components/category-form.test.tsx) | 8 | 26 | UI,mock | — |
| [category-tree.test.tsx](../apps/erp/tests/features/categories/components/category-tree.test.tsx) | 1 | 3 | UI | — |
| [use-collapsed-categories.test.tsx](../apps/erp/tests/features/categories/hooks/use-collapsed-categories.test.tsx) | 6 | 10 | UI,hook,storage | — |
| [collections-page.test.tsx](../apps/erp/tests/features/collections/collections-page.test.tsx) | 7 | 20 | UI,mock | — |
| [collection-form.test.tsx](../apps/erp/tests/features/collections/components/collection-form.test.tsx) | 6 | 15 | UI,hook,mock | — |
| [edit-collection-page.test.tsx](../apps/erp/tests/features/collections/edit-collection-page.test.tsx) | 3 | 12 | UI,mock | — |
| [dashboard-page.test.tsx](../apps/erp/tests/features/dashboard/dashboard-page.test.tsx) | 15 | 49 | UI,mock | — |
| [metrics.test.ts](../apps/erp/tests/features/dashboard/lib/metrics.test.ts) | 15 | 24 | - | — |
| [use-payment-summary.test.tsx](../apps/erp/tests/features/dashboard/use-payment-summary.test.tsx) | 3 | 5 | hook,mock | — |
| [bulk-discounts-page.test.tsx](../apps/erp/tests/features/discounts/bulk-discounts-page.test.tsx) | 5 | 8 | UI,mock | — |
| [discount.test.ts](../apps/erp/tests/features/discounts/lib/discount.test.ts) | 14 | 16 | - | — |
| [product-discount-page.test.tsx](../apps/erp/tests/features/discounts/product-discount-page.test.tsx) | 7 | 19 | UI,mock | — |
| [offer-form.category.test.tsx](../apps/erp/tests/features/offers/components/offer-form.category.test.tsx) | 6 | 13 | UI,hook,mock | — |
| [offer-form.related.test.tsx](../apps/erp/tests/features/offers/components/offer-form.related.test.tsx) | 4 | 6 | UI,mock | — |
| [edit-offer-page.test.tsx](../apps/erp/tests/features/offers/edit-offer-page.test.tsx) | 1 | 3 | UI,mock | — |
| [offers-page.test.tsx](../apps/erp/tests/features/offers/offers-page.test.tsx) | 7 | 17 | UI,mock | — |
| [order-details-view.test.tsx](../apps/erp/tests/features/orders/components/order-details-view.test.tsx) | 26 | 110 | UI,mock | High |
| [order-review-flag-alerts.test.tsx](../apps/erp/tests/features/orders/components/order-review-flag-alerts.test.tsx) | 2 | 6 | UI,mock | — |
| [order-savings.test.ts](../apps/erp/tests/features/orders/lib/order-savings.test.ts) | 5 | 5 | - | — |
| [orders-page.test.tsx](../apps/erp/tests/features/orders/orders-page.test.tsx) | 15 | 30 | UI,mock | — |
| [reconciliation-page.test.tsx](../apps/erp/tests/features/orders/reconciliation-page.test.tsx) | 3 | 5 | UI,mock | — |
| [product-form.keywords.test.tsx](../apps/erp/tests/features/products/components/product-form.keywords.test.tsx) | 4 | 5 | UI,mock | — |
| [product-form.upload-permissions.test.tsx](../apps/erp/tests/features/products/components/product-form.upload-permissions.test.tsx) | 1 | 2 | UI,mock | — |
| [products-table.test.tsx](../apps/erp/tests/features/products/components/products-table.test.tsx) | 9 | 12 | UI | — |
| [edit-product-page.test.tsx](../apps/erp/tests/features/products/edit-product-page.test.tsx) | 4 | 15 | UI,mock | — |
| [use-product-form.test.tsx](../apps/erp/tests/features/products/hooks/use-product-form.test.tsx) | 3 | 9 | hook,mock | — |
| [products-page.pagination.test.tsx](../apps/erp/tests/features/products/products-page.pagination.test.tsx) | 4 | 12 | UI,mock | — |
| [products-page.reorder.test.tsx](../apps/erp/tests/features/products/products-page.reorder.test.tsx) | 6 | 9 | UI,mock | — |
| [products-page.test.tsx](../apps/erp/tests/features/products/products-page.test.tsx) | 13 | 27 | UI,mock | — |
| [promo-code-detail.test.tsx](../apps/erp/tests/features/promos/promo-code-detail.test.tsx) | 5 | 19 | UI,mock | — |
| [promo-code-form.test.tsx](../apps/erp/tests/features/promos/promo-code-form.test.tsx) | 10 | 28 | UI,mock | — |
| [promo-code-report.test.tsx](../apps/erp/tests/features/promos/promo-code-report.test.tsx) | 6 | 19 | UI,mock | — |
| [promo-form.test.ts](../apps/erp/tests/features/promos/promo-form.test.ts) | 11 | 31 | - | — |
| [reviews-page.test.tsx](../apps/erp/tests/features/reviews/reviews-page.test.tsx) | 5 | 18 | UI,mock | — |
| [sales-page.test.tsx](../apps/erp/tests/features/sales/sales-page.test.tsx) | 5 | 21 | UI,mock | — |
| [shipping-page.test.tsx](../apps/erp/tests/features/shipping/shipping-page.test.tsx) | 15 | 35 | UI,mock | — |
| [shop-layout-editor.test.tsx](../apps/erp/tests/features/shop-media/shop-layout-editor.test.tsx) | 16 | 40 | UI,mock,storage | — |
| [shop-media-page.test.tsx](../apps/erp/tests/features/shop-media/shop-media-page.test.tsx) | 19 | 40 | UI,mock,storage | — |
| [staff-editor-form.test.tsx](../apps/erp/tests/features/staff/components/staff-editor-form.test.tsx) | 16 | 34 | UI,mock | — |
| [edit-staff-page.test.tsx](../apps/erp/tests/features/staff/edit-staff-page.test.tsx) | 2 | 7 | UI,mock | — |
| [new-staff-page.test.tsx](../apps/erp/tests/features/staff/new-staff-page.test.tsx) | 6 | 15 | UI,mock | — |
| [staff-page.test.tsx](../apps/erp/tests/features/staff/staff-page.test.tsx) | 3 | 13 | UI,mock | — |
| [trash-page.test.tsx](../apps/erp/tests/features/trash/trash-page.test.tsx) | 23 | 43 | UI,mock | — |
| [use-image-upload.test.tsx](../apps/erp/tests/hooks/use-image-upload.test.tsx) | 3 | 7 | hook,mock | — |
| [use-list-reorder.test.tsx](../apps/erp/tests/hooks/use-list-reorder.test.tsx) | 6 | 14 | hook,mock | High |
| [use-paginated-list.test.tsx](../apps/erp/tests/hooks/use-paginated-list.test.tsx) | 14 | 27 | UI,hook | — |
| [use-server-page.test.tsx](../apps/erp/tests/hooks/use-server-page.test.tsx) | 4 | 11 | hook,mock | — |
| [use-table-sort.test.tsx](../apps/erp/tests/hooks/use-table-sort.test.tsx) | 4 | 8 | hook | — |
| [use-wizard-steps.test.tsx](../apps/erp/tests/hooks/use-wizard-steps.test.tsx) | 5 | 11 | hook | — |
| [client.test.ts](../apps/erp/tests/lib/api/client.test.ts) | 8 | 19 | mock,reject | — |
| [array.test.ts](../apps/erp/tests/lib/array.test.ts) | 5 | 5 | - | — |
| [category-tree.test.ts](../apps/erp/tests/lib/category-tree.test.ts) | 5 | 5 | - | — |
| [errors.test.ts](../apps/erp/tests/lib/errors.test.ts) | 7 | 7 | - | — |
| [format.test.ts](../apps/erp/tests/lib/format.test.ts) | 9 | 13 | - | — |
| [media.test.ts](../apps/erp/tests/lib/media.test.ts) | 7 | 11 | - | — |
| [next-config.test.ts](../apps/erp/tests/lib/next-config.test.ts) | 1 | 3 | - | — |
| [pagination.test.ts](../apps/erp/tests/lib/pagination.test.ts) | 15 | 27 | - | — |
| [slug.test.ts](../apps/erp/tests/lib/slug.test.ts) | 2 | 2 | - | — |
| [core.test.ts](../apps/erp/tests/lib/store/core.test.ts) | 15 | 41 | mock,reject | — |
| [normalizers.test.ts](../apps/erp/tests/lib/store/normalizers.test.ts) | 3 | 3 | - | — |
| [table-sort.test.ts](../apps/erp/tests/lib/table-sort.test.ts) | 3 | 7 | - | — |
| [theme.test.ts](../apps/erp/tests/lib/theme.test.ts) | 3 | 3 | hook,storage | — |
| [shared-ui.test.tsx](../apps/erp/tests/shared-ui.test.tsx) | 1 | 4 | UI | Remove, Medium |

### mobile (29)

| File | Declarations | Assertions | Signals | Review |
|---|---:|---:|---|---|
| [api-base.test.js](../apps/mobile/__tests__/api/api-base.test.js) | 7 | 8 | file | Remove, Low |
| [api-client.test.js](../apps/mobile/__tests__/api/api-client.test.js) | 18 | 36 | mock,reject | — |
| [api-data.test.js](../apps/mobile/__tests__/api/api-data.test.js) | 13 | 31 | mock | — |
| [api-http.test.js](../apps/mobile/__tests__/api/api-http.test.js) | 26 | 49 | mock,reject | — |
| [api-identity.test.js](../apps/mobile/__tests__/api/api-identity.test.js) | 5 | 10 | mock,reject | — |
| [api-policy.test.js](../apps/mobile/__tests__/api/api-policy.test.js) | 5 | 10 | mock,reject | — |
| [api-transports.test.js](../apps/mobile/__tests__/api/api-transports.test.js) | 6 | 22 | mock,reject | — |
| [app-scaffold.test.js](../apps/mobile/__tests__/app/app-scaffold.test.js) | 5 | 6 | UI,mock | Low |
| [root-layout.test.js](../apps/mobile/__tests__/app/root-layout.test.js) | 10 | 21 | UI,mock | — |
| [auth-context.test.js](../apps/mobile/__tests__/auth/auth-context.test.js) | 7 | 33 | UI,mock,storage | — |
| [auth-token-store.test.js](../apps/mobile/__tests__/auth/auth-token-store.test.js) | 14 | 35 | mock,reject | — |
| [cart-lines.test.js](../apps/mobile/__tests__/cart/cart-lines.test.js) | 9 | 15 | mock | — |
| [cart-provider.test.js](../apps/mobile/__tests__/cart/cart-provider.test.js) | 16 | 62 | UI,mock,storage | High |
| [components.test.js](../apps/mobile/__tests__/components/components.test.js) | 11 | 41 | UI,mock | — |
| [gallery.test.js](../apps/mobile/__tests__/components/gallery.test.js) | 4 | 16 | UI,mock | — |
| [update-presentations.test.js](../apps/mobile/__tests__/components/update-presentations.test.js) | 5 | 18 | UI,mock | — |
| [expo-config.test.ts](../apps/mobile/__tests__/config/expo-config.test.ts) | 1 | 3 | file | Low |
| [metro-config.test.js](../apps/mobile/__tests__/config/metro-config.test.js) | 3 | 8 | mock | — |
| [metro-js-specifier.test.ts](../apps/mobile/__tests__/config/metro-js-specifier.test.ts) | 3 | 5 | - | — |
| [lang-provider.test.js](../apps/mobile/__tests__/i18n/lang-provider.test.js) | 16 | 74 | UI,mock,storage | — |
| [shared-bundle.test.ts](../apps/mobile/__tests__/i18n/shared-bundle.test.ts) | 1 | 1 | - | Low |
| [media.test.js](../apps/mobile/__tests__/media/media.test.js) | 5 | 10 | mock | — |
| [policy-provider.test.js](../apps/mobile/__tests__/policy/policy-provider.test.js) | 8 | 25 | UI,mock,storage | — |
| [persistent-storage.test.js](../apps/mobile/__tests__/storage/persistent-storage.test.js) | 11 | 20 | mock,reject | — |
| [storage-keys.test.ts](../apps/mobile/__tests__/storage/storage-keys.test.ts) | 2 | 4 | - | Medium |
| [theme.test.ts](../apps/mobile/__tests__/theme/theme.test.ts) | 4 | 4 | - | Remove |
| [api.integration.spec.ts](../apps/mobile/e2e/api.integration.spec.ts) | 1 | 4 | UI | High |
| [components.spec.ts](../apps/mobile/e2e/components.spec.ts) | 1 | 17 | UI | — |
| [scaffold.spec.ts](../apps/mobile/e2e/scaffold.spec.ts) | 1 | 12 | UI | — |

### storefront (105)

| File | Declarations | Assertions | Signals | Review |
|---|---:|---:|---|---|
| [add-to-cart-control.test.tsx](../apps/storefront/tests/components/add-to-cart-control.test.tsx) | 8 | 22 | UI,mock,storage | — |
| [advice-section.test.tsx](../apps/storefront/tests/components/advice-section.test.tsx) | 1 | 3 | UI,mock | — |
| [ask-capella-overlay.test.tsx](../apps/storefront/tests/components/ask-capella-overlay.test.tsx) | 17 | 34 | UI,mock,storage | Low |
| [ask-capella-results.test.tsx](../apps/storefront/tests/components/ask-capella-results.test.tsx) | 2 | 3 | UI | — |
| [ask-capella-reveal.test.tsx](../apps/storefront/tests/components/ask-capella-reveal.test.tsx) | 3 | 7 | UI | — |
| [ask-capella-tabs.test.tsx](../apps/storefront/tests/components/ask-capella-tabs.test.tsx) | 29 | 78 | UI,mock,storage | — |
| [auth-forms.test.tsx](../apps/storefront/tests/components/auth-forms.test.tsx) | 6 | 10 | UI,mock | — |
| [auth-provider.test.tsx](../apps/storefront/tests/components/auth-provider.test.tsx) | 11 | 18 | UI,storage | — |
| [card-image-carousel.test.tsx](../apps/storefront/tests/components/card-image-carousel.test.tsx) | 17 | 37 | UI,mock | Low |
| [card-rating.test.tsx](../apps/storefront/tests/components/card-rating.test.tsx) | 12 | 17 | UI,mock | — |
| [cart-provider.test.tsx](../apps/storefront/tests/components/cart-provider.test.tsx) | 11 | 38 | UI,mock,storage | High |
| [cart-view.test.tsx](../apps/storefront/tests/components/cart-view.test.tsx) | 12 | 21 | UI,mock,storage | — |
| [checkout-form.test.tsx](../apps/storefront/tests/components/checkout-form.test.tsx) | 4 | 10 | UI | — |
| [checkout-summary.test.tsx](../apps/storefront/tests/components/checkout-summary.test.tsx) | 6 | 14 | UI | — |
| [checkout-view.test.tsx](../apps/storefront/tests/components/checkout-view.test.tsx) | 2 | 3 | UI,mock | — |
| [collection-detail.test.tsx](../apps/storefront/tests/components/collection-detail.test.tsx) | 10 | 16 | UI,mock | — |
| [collection-grid.test.tsx](../apps/storefront/tests/components/collection-grid.test.tsx) | 3 | 3 | UI,mock | — |
| [complete-set.test.tsx](../apps/storefront/tests/components/complete-set.test.tsx) | 8 | 27 | UI,mock,storage | High |
| [entity-media-gallery.test.tsx](../apps/storefront/tests/components/entity-media-gallery.test.tsx) | 34 | 77 | UI | Low |
| [filter-drawer.test.tsx](../apps/storefront/tests/components/filter-drawer.test.tsx) | 9 | 18 | UI | Low |
| [header-mobile-drawer.test.tsx](../apps/storefront/tests/components/header-mobile-drawer.test.tsx) | 11 | 30 | UI | — |
| [item-tags.test.tsx](../apps/storefront/tests/components/item-tags.test.tsx) | 1 | 1 | UI | — |
| [offer-detail.test.tsx](../apps/storefront/tests/components/offer-detail.test.tsx) | 16 | 30 | UI,mock | — |
| [offer-grid.test.tsx](../apps/storefront/tests/components/offer-grid.test.tsx) | 6 | 16 | UI,mock | — |
| [order-detail-view.test.tsx](../apps/storefront/tests/components/order-detail-view.test.tsx) | 20 | 54 | UI,mock | — |
| [order-page.test.tsx](../apps/storefront/tests/components/order-page.test.tsx) | 2 | 4 | UI,mock,reject | — |
| [orders-view.test.tsx](../apps/storefront/tests/components/orders-view.test.tsx) | 8 | 24 | UI,mock | — |
| [paymob-result.test.tsx](../apps/storefront/tests/components/paymob-result.test.tsx) | 15 | 39 | UI,mock,storage | — |
| [product-card.test.tsx](../apps/storefront/tests/components/product-card.test.tsx) | 13 | 26 | UI,mock | — |
| [product-detail.test.tsx](../apps/storefront/tests/components/product-detail.test.tsx) | 21 | 72 | UI,mock | — |
| [product-filter-category-list.test.tsx](../apps/storefront/tests/components/product-filter-category-list.test.tsx) | 6 | 21 | UI | — |
| [product-grid-empty-state.test.tsx](../apps/storefront/tests/components/product-grid-empty-state.test.tsx) | 1 | 3 | UI | — |
| [product-grid-toolbar.test.tsx](../apps/storefront/tests/components/product-grid-toolbar.test.tsx) | 1 | 3 | UI | — |
| [product-grid.test.tsx](../apps/storefront/tests/components/product-grid.test.tsx) | 4 | 8 | UI,mock | — |
| [promo-code-box.test.tsx](../apps/storefront/tests/components/promo-code-box.test.tsx) | 12 | 33 | UI | — |
| [related-items.test.tsx](../apps/storefront/tests/components/related-items.test.tsx) | 12 | 20 | UI,mock | — |
| [review-prompt-provider.test.tsx](../apps/storefront/tests/components/review-prompt-provider.test.tsx) | 3 | 11 | UI,mock | — |
| [review-summary.test.tsx](../apps/storefront/tests/components/review-summary.test.tsx) | 3 | 13 | UI,mock | Low |
| [search-overlay.test.tsx](../apps/storefront/tests/components/search-overlay.test.tsx) | 14 | 37 | UI,mock | Low |
| [section-card-images.test.tsx](../apps/storefront/tests/components/section-card-images.test.tsx) | 4 | 10 | UI,mock | — |
| [shop-mega-menu.test.tsx](../apps/storefront/tests/components/shop-mega-menu.test.tsx) | 11 | 28 | UI | Low |
| [static-page.test.tsx](../apps/storefront/tests/components/static-page.test.tsx) | 4 | 13 | UI,mock | — |
| [storefront-page-shell.test.tsx](../apps/storefront/tests/components/storefront-page-shell.test.tsx) | 2 | 7 | UI,mock | — |
| [wishlist-button.test.tsx](../apps/storefront/tests/components/wishlist-button.test.tsx) | 6 | 11 | UI,mock | — |
| [wishlist-provider.test.tsx](../apps/storefront/tests/components/wishlist-provider.test.tsx) | 3 | 10 | UI,mock | — |
| [wishlist-view.test.tsx](../apps/storefront/tests/components/wishlist-view.test.tsx) | 6 | 17 | UI,mock | — |
| [storefront-client.contract.test.ts](../apps/storefront/tests/contracts/storefront-client.contract.test.ts) | 9 | 15 | - | — |
| [advice-video.test.ts](../apps/storefront/tests/unit/advice-video.test.ts) | 7 | 10 | - | — |
| [api-client.test.ts](../apps/storefront/tests/unit/api-client.test.ts) | 21 | 39 | reject | — |
| [ask-capella-ai-client.test.ts](../apps/storefront/tests/unit/ask-capella-ai-client.test.ts) | 14 | 31 | reject | — |
| [ask-capella-reply.test.ts](../apps/storefront/tests/unit/ask-capella-reply.test.ts) | 7 | 9 | - | — |
| [ask-capella-search.test.ts](../apps/storefront/tests/unit/ask-capella-search.test.ts) | 5 | 8 | UI | — |
| [auth-provider.api.test.ts](../apps/storefront/tests/unit/auth-provider.api.test.ts) | 7 | 19 | mock | — |
| [auth-redirect.test.ts](../apps/storefront/tests/unit/auth-redirect.test.ts) | 11 | 23 | - | — |
| [cart-line-size.test.ts](../apps/storefront/tests/unit/cart-line-size.test.ts) | 3 | 3 | - | — |
| [cart.test.ts](../apps/storefront/tests/unit/cart.test.ts) | 12 | 12 | UI,mock,storage | — |
| [category-links.test.ts](../apps/storefront/tests/unit/category-links.test.ts) | 4 | 7 | - | — |
| [category-page.test.tsx](../apps/storefront/tests/unit/category-page.test.tsx) | 11 | 26 | UI,mock,reject | — |
| [collection-pages.test.tsx](../apps/storefront/tests/unit/collection-pages.test.tsx) | 9 | 28 | UI,mock | — |
| [customer-cancellation-client.test.ts](../apps/storefront/tests/unit/customer-cancellation-client.test.ts) | 1 | 2 | - | — |
| [footer.test.tsx](../apps/storefront/tests/unit/footer.test.tsx) | 2 | 3 | UI,mock | — |
| [get-app-page.test.tsx](../apps/storefront/tests/unit/get-app-page.test.tsx) | 2 | 3 | UI,mock | — |
| [header-menu.test.ts](../apps/storefront/tests/unit/header-menu.test.ts) | 3 | 8 | - | — |
| [header.test.tsx](../apps/storefront/tests/unit/header.test.tsx) | 7 | 12 | UI,mock | — |
| [health-route.test.ts](../apps/storefront/tests/unit/health-route.test.ts) | 1 | 3 | - | — |
| [inline-links.test.tsx](../apps/storefront/tests/unit/inline-links.test.tsx) | 7 | 14 | UI,mock | — |
| [item-addons-note.test.ts](../apps/storefront/tests/unit/item-addons-note.test.ts) | 2 | 4 | - | — |
| [layout.test.tsx](../apps/storefront/tests/unit/layout.test.tsx) | 2 | 4 | - | Medium |
| [listing-pages.test.tsx](../apps/storefront/tests/unit/listing-pages.test.tsx) | 2 | 2 | UI,mock | — |
| [nav-arrow.test.tsx](../apps/storefront/tests/unit/nav-arrow.test.tsx) | 3 | 9 | UI | Low |
| [nav.test.ts](../apps/storefront/tests/unit/nav.test.ts) | 4 | 11 | - | — |
| [next-config.test.ts](../apps/storefront/tests/unit/next-config.test.ts) | 7 | 12 | - | — |
| [offer-pages.test.tsx](../apps/storefront/tests/unit/offer-pages.test.tsx) | 3 | 4 | UI,mock | — |
| [order-item-category.test.ts](../apps/storefront/tests/unit/order-item-category.test.ts) | 4 | 8 | - | — |
| [payment-status-chip.test.ts](../apps/storefront/tests/unit/payment-status-chip.test.ts) | 4 | 5 | - | — |
| [paymob-browser-session.test.ts](../apps/storefront/tests/unit/paymob-browser-session.test.ts) | 2 | 4 | - | — |
| [product-grid-utils.test.ts](../apps/storefront/tests/unit/product-grid-utils.test.ts) | 3 | 3 | - | — |
| [product-search.test.ts](../apps/storefront/tests/unit/product-search.test.ts) | 7 | 14 | - | — |
| [product-url-filters.test.ts](../apps/storefront/tests/unit/product-url-filters.test.ts) | 4 | 6 | - | — |
| [products-page.test.tsx](../apps/storefront/tests/unit/products-page.test.tsx) | 4 | 12 | UI,mock | — |
| [promo-code.test.ts](../apps/storefront/tests/unit/promo-code.test.ts) | 7 | 23 | storage | — |
| [proxy.test.ts](../apps/storefront/tests/unit/proxy.test.ts) | 6 | 14 | - | — |
| [revalidate-route.test.ts](../apps/storefront/tests/unit/revalidate-route.test.ts) | 6 | 47 | mock | — |
| [revalidate-secret.test.ts](../apps/storefront/tests/unit/revalidate-secret.test.ts) | 3 | 3 | - | — |
| [search-page.test.tsx](../apps/storefront/tests/unit/search-page.test.tsx) | 14 | 28 | UI,mock | — |
| [section-card.test.tsx](../apps/storefront/tests/unit/section-card.test.tsx) | 17 | 42 | UI,mock | — |
| [seo.test.ts](../apps/storefront/tests/unit/seo.test.ts) | 3 | 5 | - | — |
| [serialize-json-ld.test.ts](../apps/storefront/tests/unit/serialize-json-ld.test.ts) | 2 | 3 | - | — |
| [shared-ui.test.tsx](../apps/storefront/tests/unit/shared-ui.test.tsx) | 1 | 4 | UI | Medium |
| [shop-card-row.test.tsx](../apps/storefront/tests/unit/shop-card-row.test.tsx) | 3 | 5 | UI,mock | Low |
| [shop-category-section.test.ts](../apps/storefront/tests/unit/shop-category-section.test.ts) | 1 | 1 | - | — |
| [shop-media-strip.test.tsx](../apps/storefront/tests/unit/shop-media-strip.test.tsx) | 24 | 40 | UI,mock | — |
| [shop-page.test.tsx](../apps/storefront/tests/unit/shop-page.test.tsx) | 12 | 36 | UI,mock | — |
| [sitemap.test.ts](../apps/storefront/tests/unit/sitemap.test.ts) | 1 | 2 | mock | — |
| [socials.test.ts](../apps/storefront/tests/unit/socials.test.ts) | 1 | 1 | - | Medium |
| [storefront-detail-page.test.tsx](../apps/storefront/tests/unit/storefront-detail-page.test.tsx) | 3 | 6 | UI,mock | — |
| [storefront-page-context.test.ts](../apps/storefront/tests/unit/storefront-page-context.test.ts) | 3 | 4 | mock,reject | — |
| [storefront-search.test.ts](../apps/storefront/tests/unit/storefront-search.test.ts) | 1 | 1 | mock | — |
| [storefront-static-data.test.ts](../apps/storefront/tests/unit/storefront-static-data.test.ts) | 4 | 4 | mock | — |
| [use-added-flash.test.tsx](../apps/storefront/tests/unit/use-added-flash.test.tsx) | 4 | 8 | UI | — |
| [use-checkout-paymob.test.tsx](../apps/storefront/tests/unit/use-checkout-paymob.test.tsx) | 5 | 19 | hook,mock | — |
| [use-checkout-promo.test.tsx](../apps/storefront/tests/unit/use-checkout-promo.test.tsx) | 19 | 66 | hook,mock,storage | Medium |
| [use-checkout-shipping.test.tsx](../apps/storefront/tests/unit/use-checkout-shipping.test.tsx) | 13 | 42 | hook,mock | — |
| [use-language-switch.test.tsx](../apps/storefront/tests/unit/use-language-switch.test.tsx) | 4 | 4 | UI,mock | — |
| [use-product-grid-filters.test.tsx](../apps/storefront/tests/unit/use-product-grid-filters.test.tsx) | 18 | 35 | UI,mock | — |

### database (12)

| File | Declarations | Assertions | Signals | Review |
|---|---:|---:|---|---|
| [bundle-hover-image-migration.test.ts](../packages/database/tests/bundle-hover-image-migration.test.ts) | 2 | 4 | file | Low |
| [category-paths-transaction.test.ts](../packages/database/tests/category-paths-transaction.test.ts) | 3 | 8 | DB,reject | Low |
| [env.test.ts](../packages/database/tests/env.test.ts) | 8 | 10 | - | — |
| [integrity.test.ts](../packages/database/tests/integrity.test.ts) | 25 | 20 | DB,reject | High |
| [localized-entity-media-migration.test.ts](../packages/database/tests/localized-entity-media-migration.test.ts) | 3 | 14 | file | Low |
| [localized-shop-media-migration.test.ts](../packages/database/tests/localized-shop-media-migration.test.ts) | 2 | 9 | file | Low |
| [migration-journal.test.ts](../packages/database/tests/migration-journal.test.ts) | 1 | 1 | file | Medium |
| [review-schema.test.ts](../packages/database/tests/review-schema.test.ts) | 2 | 3 | - | — |
| [shipping-schema.test.ts](../packages/database/tests/shipping-schema.test.ts) | 14 | 38 | DB | — |
| [shop-page-blocks-migration.test.ts](../packages/database/tests/shop-page-blocks-migration.test.ts) | 2 | 8 | file | Low |
| [test-seed-fixtures.test.ts](../packages/database/tests/test-seed-fixtures.test.ts) | 2 | 5 | DB | — |
| [test-seed-guard.test.ts](../packages/database/tests/test-seed-guard.test.ts) | 2 | 1 | reject | Medium |

### shared (22)

| File | Declarations | Assertions | Signals | Review |
|---|---:|---:|---|---|
| [api-base.test.ts](../packages/shared/tests/api-base.test.ts) | 6 | 6 | - | — |
| [app-policy.test.ts](../packages/shared/tests/app-policy.test.ts) | 4 | 15 | - | — |
| [bundle-hover-image.schema.test.ts](../packages/shared/tests/bundle-hover-image.schema.test.ts) | 2 | 10 | - | — |
| [checkout-response.schema.test.ts](../packages/shared/tests/checkout-response.schema.test.ts) | 1 | 2 | - | — |
| [checkout-shipping.schema.test.ts](../packages/shared/tests/checkout-shipping.schema.test.ts) | 5 | 14 | - | — |
| [currency.test.ts](../packages/shared/tests/currency.test.ts) | 1 | 2 | - | — |
| [entity-media.schema.test.ts](../packages/shared/tests/entity-media.schema.test.ts) | 7 | 21 | - | — |
| [i18n.ask-label.test.ts](../packages/shared/tests/i18n.ask-label.test.ts) | 1 | 2 | - | Low |
| [i18n.cart-labels.test.ts](../packages/shared/tests/i18n.cart-labels.test.ts) | 3 | 8 | - | Low |
| [i18n.filter-labels.test.ts](../packages/shared/tests/i18n.filter-labels.test.ts) | 3 | 7 | - | Medium |
| [optional-ui-peers.test.ts](../packages/shared/tests/optional-ui-peers.test.ts) | 1 | 4 | file | — |
| [pagination.test.ts](../packages/shared/tests/pagination.test.ts) | 3 | 7 | - | — |
| [payment-filter.test.ts](../packages/shared/tests/payment-filter.test.ts) | 2 | 7 | - | — |
| [phone.test.ts](../packages/shared/tests/phone.test.ts) | 3 | 5 | - | High |
| [product.schema.test.ts](../packages/shared/tests/product.schema.test.ts) | 4 | 4 | - | — |
| [promo-code.schema.test.ts](../packages/shared/tests/promo-code.schema.test.ts) | 14 | 42 | - | High |
| [rating.contract.test.ts](../packages/shared/tests/rating.contract.test.ts) | 2 | 5 | - | — |
| [review.schema.test.ts](../packages/shared/tests/review.schema.test.ts) | 3 | 6 | - | — |
| [shipping-edit.schema.test.ts](../packages/shared/tests/shipping-edit.schema.test.ts) | 3 | 8 | - | — |
| [shipping.schema.test.ts](../packages/shared/tests/shipping.schema.test.ts) | 6 | 38 | - | — |
| [storefront-media.contract.test.ts](../packages/shared/tests/storefront-media.contract.test.ts) | 1 | 3 | - | — |
| [wishlist.schema.test.ts](../packages/shared/tests/wishlist.schema.test.ts) | 1 | 2 | - | — |
