import { sql } from "drizzle-orm";
import {
  type AnyMySqlColumn,
  boolean,
  bigint,
  check,
  datetime,
  decimal,
  foreignKey,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  unique,
  varchar
} from "drizzle-orm/mysql-core";

export const relatedItemEntityTypes = ["product", "offer", "collection"] as const;

export const reviewEntityTypes = ["product", "offer", "collection"] as const;

export const relatedItemTargetTypes = ["product", "offer", "collection"] as const;

export const orderingScopeTypes = ["root", "category", "offer", "collection"] as const;

export const orderingEntityTypes = ["category", "product", "offer", "collection", "advice"] as const;

export const shopMediaSectionTargetTypes = [
  "shop",
  "new",
  "bestsellers",
  "products",
  "product",
  "offers",
  "offer",
  "collections",
  "collection",
  "category"
] as const;

export const categories = mysqlTable("categories", {
  id: int("id").autoincrement().primaryKey(),
  parentId: int("parent_id"),
  // MySQL unique indexes treat NULLs as distinct, so root categories need a generated parent scope key to make sibling-scoped slug uniqueness enforceable.
  parentScopeId: int("parent_scope_id").generatedAlwaysAs(
    sql`(coalesce(\`parent_id\`, 0))`,
    { mode: "stored" }
  ),
  slug: varchar("slug", { length: 191 }).notNull(),
  arName: varchar("ar_name", { length: 255 }).notNull(),
  enName: varchar("en_name", { length: 255 }).notNull(),
  imagePath: varchar("image_path", { length: 1024 }),
  // Main categories only: the shop page's categories row shows the picture for the page language.
  enShopImagePath: varchar("en_shop_image_path", { length: 1024 }),
  arShopImagePath: varchar("ar_shop_image_path", { length: 1024 }),
  sortOrder: int("sort_order").notNull().default(0),
  isLeaf: boolean("is_leaf").notNull().default(false),
  deletedAt: datetime("deleted_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => ({
  categoryParentScopeSlugUnique: unique("categories_parent_scope_slug_unique").on(
    table.parentScopeId,
    table.slug
  )
}));

export const categoryPaths = mysqlTable(
  "category_paths",
  {
    ancestorId: int("ancestor_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    descendantId: int("descendant_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    depth: int("depth").notNull()
  },
  (table) => ({
    categoryPathUnique: unique("category_paths_ancestor_descendant_unique").on(
      table.ancestorId,
      table.descendantId
    )
  })
);

export const entityOrderings = mysqlTable("entity_orderings", {
  id: int("id").autoincrement().primaryKey(),
  scopeType: mysqlEnum("scope_type", orderingScopeTypes).notNull(),
  scopeId: int("scope_id"),
  scopeScopeId: int("scope_scope_id").generatedAlwaysAs(
    sql`(coalesce(\`scope_id\`, 0))`,
    { mode: "stored" }
  ),
  entityType: mysqlEnum("entity_type", orderingEntityTypes).notNull(),
  entityId: int("entity_id").notNull(),
  rank: int("rank").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => ({
  entityOrderingScopeEntityUnique: unique("entity_orderings_scope_entity_unique").on(
    table.scopeType,
    table.scopeScopeId,
    table.entityType,
    table.entityId
  ),
  entityOrderingScopeRankUnique: unique("entity_orderings_scope_rank_unique").on(
    table.scopeType,
    table.scopeScopeId,
    table.entityType,
    table.rank
  )
}));

export const products = mysqlTable("products", {
  id: int("id").autoincrement().primaryKey(),
  sku: varchar("sku", { length: 128 }).notNull().unique(),
  slug: varchar("slug", { length: 191 }).notNull().unique(),
  arName: varchar("ar_name", { length: 255 }).notNull(),
  enName: varchar("en_name", { length: 255 }).notNull(),
  buyingPrice: decimal("buying_price", { precision: 10, scale: 2 }).notNull(),
  keywords: text("keywords").notNull(),
  arDescription: text("ar_description"),
  enDescription: text("en_description"),
  arIngredients: text("ar_ingredients"),
  enIngredients: text("en_ingredients"),
  arHowToUse: text("ar_how_to_use"),
  enHowToUse: text("en_how_to_use"),
  arWarnings: text("ar_warnings"),
  enWarnings: text("en_warnings"),
  youtubeUrl: varchar("youtube_url", { length: 1024 }),
  imagePath: varchar("image_path", { length: 1024 }),
  hoverImagePath: varchar("hover_image_path", { length: 1024 }),
  arHoverImagePath: varchar("ar_hover_image_path", { length: 1024 }),
  status: mysqlEnum("status", ["active", "inactive"]).notNull().default("inactive"),
  isNew: boolean("is_new").notNull().default(false),
  isBestseller: boolean("is_bestseller").notNull().default(false),
  categoryId: int("category_id")
    .notNull()
    .references(() => categories.id, { onDelete: "restrict" }),
  deletedAt: datetime("deleted_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

export const productVariants = mysqlTable(
  "product_variants",
  {
    id: int("id").autoincrement().primaryKey(),
    productId: int("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    sizeLabel: varchar("size_label", { length: 64 }).notNull(),
    sellingPrice: decimal("selling_price", { precision: 10, scale: 2 }).notNull(),
    stockQty: int("stock_qty").notNull().default(0),
    sortOrder: int("sort_order").notNull().default(0),
    deletedAt: datetime("deleted_at"),
    // Uniqueness must ignore soft-deleted rows: a deleted 100ml variant must not block creating a new 100ml variant for the same product.
    // MySQL has no partial unique index, so uniqueness is keyed off a generated column that is NULL for soft-deleted rows (multiple NULLs are allowed).
    activeSizeLabel: varchar("active_size_label", { length: 64 }).generatedAlwaysAs(
      sql`(case when \`deleted_at\` is null then \`size_label\` else null end)`,
      { mode: "stored" }
    ),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
  },
  (table) => ({
    productActiveSizeUnique: unique("product_variants_active_size_unique").on(
      table.productId,
      table.activeSizeLabel
    )
  })
);

export const variantDiscounts = mysqlTable(
  "variant_discounts",
  {
    id: int("id").autoincrement().primaryKey(),
    variantId: int("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" })
      .unique(),
    type: mysqlEnum("type", ["percentage", "fixed"]).notNull(),
    value: decimal("value", { precision: 10, scale: 2 }).notNull(),
    startsAt: datetime("starts_at").notNull(),
    endsAt: datetime("ends_at").notNull(),
    status: mysqlEnum("status", ["active", "inactive"]).notNull().default("inactive"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
  }
);

export const offers = mysqlTable("offers", {
  id: int("id").autoincrement().primaryKey(),
  slug: varchar("slug", { length: 191 }).notNull().unique(),
  arName: varchar("ar_name", { length: 255 }).notNull(),
  enName: varchar("en_name", { length: 255 }).notNull(),
  arDescription: text("ar_description"),
  enDescription: text("en_description"),
  youtubeUrl: varchar("youtube_url", { length: 1024 }),
  imagePath: varchar("image_path", { length: 1024 }),
  hoverImagePath: varchar("hover_image_path", { length: 1024 }),
  arHoverImagePath: varchar("ar_hover_image_path", { length: 1024 }),
  fixedPrice: decimal("fixed_price", { precision: 10, scale: 2 }).notNull(),
  // Nullable only for offers created before classification existed; the migration deactivates those so an uncategorised offer never reaches the storefront, and every admin-API write requires a root category.
  categoryId: int("category_id").references(() => categories.id, { onDelete: "restrict" }),
  status: mysqlEnum("status", ["active", "inactive"]).notNull().default("inactive"),
  visibility: mysqlEnum("visibility", ["visible", "hidden"]).notNull().default("visible"),
  deletedAt: datetime("deleted_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

export const collections = mysqlTable("collections", {
  id: int("id").autoincrement().primaryKey(),
  slug: varchar("slug", { length: 191 }).notNull().unique(),
  arName: varchar("ar_name", { length: 255 }).notNull(),
  enName: varchar("en_name", { length: 255 }).notNull(),
  arDescription: text("ar_description"),
  enDescription: text("en_description"),
  youtubeUrl: varchar("youtube_url", { length: 1024 }),
  imagePath: varchar("image_path", { length: 1024 }),
  hoverImagePath: varchar("hover_image_path", { length: 1024 }),
  arHoverImagePath: varchar("ar_hover_image_path", { length: 1024 }),
  fixedPrice: decimal("fixed_price", { precision: 10, scale: 2 }).notNull(),
  categoryId: int("category_id")
    .notNull()
    .references(() => categories.id, { onDelete: "restrict" }),
  status: mysqlEnum("status", ["active", "inactive"]).notNull().default("inactive"),
  visibility: mysqlEnum("visibility", ["visible", "hidden"]).notNull().default("visible"),
  deletedAt: datetime("deleted_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

/**
 * Free add-ons: buying the trigger (a whole product, one variant, an offer or a collection) adds a free product variant at 0 between
 * starts_at and ends_at. per_unit gives addon_qty for each unit bought; per_order gives it once. Any applied promo code replaces them.
 */
export const itemAddons = mysqlTable("item_addons", {
  id: int("id").autoincrement().primaryKey(),
  triggerType: mysqlEnum("trigger_type", ["product", "variant", "offer", "collection"]).notNull(),
  triggerId: int("trigger_id").notNull(),
  addonItemType: mysqlEnum("addon_item_type", ["product_variant"]).notNull(),
  addonItemId: int("addon_item_id").notNull(),
  addonQty: int("addon_qty").notNull(),
  qtyMode: mysqlEnum("qty_mode", ["per_unit", "per_order"]).notNull().default("per_unit"),
  startsAt: datetime("starts_at").notNull(),
  endsAt: datetime("ends_at").notNull(),
  status: mysqlEnum("status", ["active", "inactive"]).notNull().default("active"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => ({
  triggerIndex: index("item_addons_trigger_idx").on(table.triggerType, table.triggerId)
}));

export const bundleDiscounts = mysqlTable("bundle_discounts", {
  id: int("id").autoincrement().primaryKey(),
  offerId: int("offer_id").unique().references(() => offers.id, { onDelete: "cascade" }),
  collectionId: int("collection_id").unique().references(() => collections.id, { onDelete: "cascade" }),
  type: mysqlEnum("type", ["percentage", "fixed"]).notNull(),
  value: decimal("value", { precision: 10, scale: 2 }).notNull(),
  startsAt: datetime("starts_at").notNull(),
  endsAt: datetime("ends_at").notNull(),
  status: mysqlEnum("status", ["active", "inactive"]).notNull().default("inactive"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => ({
  exactlyOneBundleCheck: check("bundle_discounts_exactly_one_bundle_check", sql`(${table.offerId} is not null) <> (${table.collectionId} is not null)`)
}));

export const entityMedia = mysqlTable(
  "entity_media",
  {
    id: int("id").autoincrement().primaryKey(),
    productId: int("product_id").references(() => products.id, { onDelete: "cascade" }),
    offerId: int("offer_id").references(() => offers.id, { onDelete: "cascade" }),
    collectionId: int("collection_id").references(() => collections.id, { onDelete: "cascade" }),
    mediaType: mysqlEnum("media_type", ["image", "video"]).notNull(),
    url: varchar("url", { length: 1024 }),
    arUrl: varchar("ar_url", { length: 1024 }),
    sortOrder: int("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
  },
  (table) => ({
    productIndex: index("entity_media_product_idx").on(table.productId, table.sortOrder),
    offerIndex: index("entity_media_offer_idx").on(table.offerId, table.sortOrder),
    collectionIndex: index("entity_media_collection_idx").on(table.collectionId, table.sortOrder),
    exactlyOneOwnerCheck: check(
      "entity_media_exactly_one_owner_check",
      sql`((${table.productId} is not null) + (${table.offerId} is not null) + (${table.collectionId} is not null)) = 1`
    ),
    localizedUrlCheck: check(
      "entity_media_localized_url_check",
      sql`((${table.mediaType} = 'image' and ((${table.arUrl} is not null and ${table.arUrl} <> '') or (${table.url} is not null and ${table.url} <> ''))) or (${table.mediaType} = 'video' and ${table.url} is not null and ${table.url} <> '' and ${table.arUrl} is null))`
    )
  })
);


export const advices = mysqlTable("advices", {
  id: int("id").autoincrement().primaryKey(),
  arTitle: varchar("ar_title", { length: 255 }).notNull(),
  enTitle: varchar("en_title", { length: 255 }).notNull(),
  arDescription: text("ar_description").notNull(),
  enDescription: text("en_description").notNull(),
  videoUrl: varchar("video_url", { length: 1024 }).notNull(),
  status: mysqlEnum("status", ["active", "inactive"]).notNull().default("inactive"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

/** A picture section. Where it shows on the shop page is set by its row in shop_page_blocks. */
export const shopMediaSections = mysqlTable("shop_media_sections", {
  id: int("id").autoincrement().primaryKey(),
  status: mysqlEnum("status", ["active", "inactive"]).notNull().default("inactive"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

/** The shop page's built-in sections: each appears at most once. */
export const shopPageBuiltInBlockTypes = ["category_tiles", "offers", "collections", "bestsellers", "new"] as const;
/** A shop page section: a built-in one, a category's product row, or a picture section. */
export const shopPageBlockTypes = [...shopPageBuiltInBlockTypes, "category", "media"] as const;

/**
 * The shop page, in order, from the top banner area down to the advices. `block_key` keeps each built-in section, each
 * category and each picture section to one row: the type for a built-in one, "category:<id>" or "media:<id>" otherwise.
 */
export const shopPageBlocks = mysqlTable("shop_page_blocks", {
  id: int("id").autoincrement().primaryKey(),
  type: mysqlEnum("type", shopPageBlockTypes).notNull(),
  blockKey: varchar("block_key", { length: 40 }).notNull().unique(),
  categoryId: int("category_id").references(() => categories.id, { onDelete: "cascade" }),
  mediaSectionId: int("media_section_id").references(() => shopMediaSections.id, { onDelete: "cascade" }),
  sortOrder: int("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

export const announcementBarSettings = mysqlTable("announcement_bar_settings", {
  id: int("id").primaryKey(),
  status: mysqlEnum("status", ["active", "inactive"]).notNull().default("active"),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

export const announcements = mysqlTable("announcements", {
  id: int("id").autoincrement().primaryKey(),
  arText: varchar("ar_text", { length: 255 }).notNull(),
  enText: varchar("en_text", { length: 255 }).notNull(),
  status: mysqlEnum("status", ["active", "inactive"]).notNull().default("active"),
  sortOrder: int("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

export const shopMediaSectionItems = mysqlTable("shop_media_section_items", {
  id: int("id").autoincrement().primaryKey(),
  sectionId: int("section_id").notNull().references(() => shopMediaSections.id, { onDelete: "cascade" }),
  arImagePath: varchar("ar_image_path", { length: 1024 }),
  arMobileImagePath: varchar("ar_mobile_image_path", { length: 1024 }),
  enImagePath: varchar("en_image_path", { length: 1024 }),
  enMobileImagePath: varchar("en_mobile_image_path", { length: 1024 }),
  targetType: mysqlEnum("target_type", shopMediaSectionTargetTypes).notNull(),
  targetId: int("target_id"),
  sortOrder: int("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

export const offerItems = mysqlTable(
  "offer_items",
  {
    id: int("id").autoincrement().primaryKey(),
    offerId: int("offer_id")
      .notNull()
      .references(() => offers.id, { onDelete: "cascade" }),
    variantId: int("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "restrict" }),
    qty: int("qty").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull()
  },
  (table) => ({
    offerVariantUnique: unique("offer_items_offer_variant_unique").on(
      table.offerId,
      table.variantId
    )
  })
);

export const collectionItems = mysqlTable(
  "collection_items",
  {
    id: int("id").autoincrement().primaryKey(),
    collectionId: int("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    variantId: int("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "restrict" }),
    qty: int("qty").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull()
  },
  (table) => ({
    collectionVariantUnique: unique("collection_items_collection_variant_unique").on(
      table.collectionId,
      table.variantId
    )
  })
);

export const relatedItems = mysqlTable(
  "related_items",
  {
    id: int("id").autoincrement().primaryKey(),
    sourceType: mysqlEnum("source_type", relatedItemEntityTypes).notNull(),
    sourceId: int("source_id").notNull(),
    targetType: mysqlEnum("target_type", relatedItemEntityTypes).notNull(),
    targetId: int("target_id").notNull(),
    rank: int("rank").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull()
  },
  (table) => ({
    relatedItemsLinkUnique: unique("related_items_link_unique").on(
      table.sourceType,
      table.sourceId,
      table.targetType,
      table.targetId
    )
  })
);

export const customers = mysqlTable("customers", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

export const adminUsers = mysqlTable("admin_users", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  /** Staff only: the password, AES-256-GCM encrypted, so the admin can look it up in the ERP. Null until the password is next set. */
  passwordEncrypted: varchar("password_encrypted", { length: 512 }),
  role: mysqlEnum("role", ["admin", "staff"]).notNull().default("admin"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

export const permissions = mysqlTable("permissions", {
  id: int("id").autoincrement().primaryKey(),
  key: varchar("key", { length: 191 }).notNull().unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

export const adminUserPermissions = mysqlTable(
  "admin_user_permissions",
  {
    id: int("id").autoincrement().primaryKey(),
    adminUserId: int("admin_user_id").notNull().references(() => adminUsers.id, { onDelete: "cascade" }),
    permissionId: int("permission_id").notNull().references(() => permissions.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull()
  },
  (table) => ({
    adminUserPermissionUnique: unique("admin_user_permissions_unique").on(
      table.adminUserId,
      table.permissionId
    )
  })
);

export const authSessions = mysqlTable("auth_sessions", {
  id: int("id").autoincrement().primaryKey(),
  accountType: mysqlEnum("account_type", ["customer", "admin"]).notNull(),
  customerId: int("customer_id").references(() => customers.id, { onDelete: "cascade" }),
  adminUserId: int("admin_user_id").references(() => adminUsers.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: datetime("expires_at").notNull(),
  revokedAt: datetime("revoked_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

export const wishlists = mysqlTable(
  "wishlists",
  {
    id: int("id").autoincrement().primaryKey(),
    customerId: int("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    entityType: mysqlEnum("entity_type", relatedItemEntityTypes).notNull(),
    entityId: int("entity_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull()
  },
  (table) => ({
    customerEntityUnique: unique("wishlists_customer_entity_unique").on(
      table.customerId,
      table.entityType,
      table.entityId
    )
  })
);

/** Mirrors the storefront `CartLine` union. Declared locally because the database package must not depend on `@capella/shared`. */
export type StoredCartLine =
  | { type: "product"; productId: number; variantId: number; qty: number }
  | { type: "offer"; offerId: number; qty: number }
  | { type: "collection"; collectionId: number; qty: number };

export const carts = mysqlTable("carts", {
  id: int("id").autoincrement().primaryKey(),
  customerId: int("customer_id")
    .notNull()
    .references(() => customers.id, { onDelete: "cascade" })
    .unique(),
  lines: json("lines").$type<StoredCartLine[]>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

/** The promo code applied to an order or a Paymob checkout session: which code, its rules as applied, and the money it moved. */
function promoOrderColumns() {
  return {
    promoCodeId: int("promo_code_id"),
    promoCodeText: varchar("promo_code_text", { length: 64 }),
    promoSnapshot: text("promo_snapshot"),
    promoDiscountCents: int("promo_discount_cents").notNull().default(0),
    promoShippingWaivedCents: int("promo_shipping_waived_cents").notNull().default(0)
  };
}

export const orders = mysqlTable("orders", {
  id: int("id").autoincrement().primaryKey(),
  orderCode: varchar("order_code", { length: 32 }).notNull().unique(),
  customerType: mysqlEnum("customer_type", ["guest", "registered"]).notNull(),
  customerId: int("customer_id").references(() => customers.id, { onDelete: "set null" }),
  fullName: varchar("full_name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 32 }).notNull(),
  email: varchar("email", { length: 255 }).notNull(),
  governorate: varchar("governorate", { length: 120 }).notNull(),
  cityArea: varchar("city_area", { length: 120 }).notNull(),
  addressLine: varchar("address_line", { length: 255 }).notNull(),
  buildingApartment: varchar("building_apartment", { length: 255 }).notNull(),
  notes: text("notes"),
  paymentMethod: mysqlEnum("payment_method", ["cod", "paymob"]).notNull(),
  paymentStatus: mysqlEnum("payment_status", ["pending", "accepted", "denied"]).notNull(),
  providerPaymentStatus: mysqlEnum("provider_payment_status", ["pending", "succeeded", "failed", "partially_refunded", "refunded", "voided"]),
  refundedAmountCents: int("refunded_amount_cents").notNull().default(0),
  // The callback's return type is annotated to break the orders -> payment_attempts -> checkout_sessions -> orders inference cycle.
  paymentAttemptId: int("payment_attempt_id").references((): AnyMySqlColumn => paymentAttempts.id, { onDelete: "set null" }).unique(),
  idempotencyKey: varchar("idempotency_key", { length: 64 }).unique(),
  checkoutFingerprint: varchar("checkout_fingerprint", { length: 64 }),
  codExpiresAt: datetime("cod_expires_at"),
  totalAmount: decimal("total_amount", { precision: 10, scale: 2 }).notNull(),
  // Immutable shipping quote snapshot: the customer-facing charge, the quote identity the server re-derives on submit, and the estimated size — written once at order creation and never updated by later carrier or packing changes.
  shippingAmountCents: int("shipping_amount_cents").notNull().default(0),
  shippingQuoteId: varchar("shipping_quote_id", { length: 64 }),
  shippingSize: mysqlEnum("shipping_size", ["small", "medium", "large"]),
  shippingSnapshot: text("shipping_snapshot"),
  manualShippingState: mysqlEnum("manual_shipping_state", ["preparing", "ready_for_pickup", "printed", "delivered", "returned"]),
  shippingProcessingAtMs: bigint("shipping_processing_at_ms", { mode: "number" }),
  shippingPickupAtMs: bigint("shipping_pickup_at_ms", { mode: "number" }),
  shippingAddressBlockedAtMs: bigint("shipping_address_blocked_at_ms", { mode: "number" }),
  cancellationStatus: mysqlEnum("cancellation_status", ["pending", "cancelled"]),
  cancellationRequestedAtMs: bigint("cancellation_requested_at_ms", { mode: "number" }),
  cancellationCompletedAtMs: bigint("cancellation_completed_at_ms", { mode: "number" }),
  stockRestoredAtMs: bigint("stock_restored_at_ms", { mode: "number" }),
  ...promoOrderColumns(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => ({
  refundedAmountCheck: check("orders_refunded_amount_cents_check", sql`${table.refundedAmountCents} >= 0`),
  shippingAmountCheck: check("orders_shipping_amount_cents_check", sql`${table.shippingAmountCents} >= 0`),
  codExpiryIndex: index("orders_cod_expiry_idx").on(
    table.paymentMethod,
    table.paymentStatus,
    table.codExpiresAt
  ),
  // The ERP orders and shipping lists page newest-first.
  createdAtIndex: index("orders_created_at_idx").on(table.createdAt, table.id)
}));

export const shippingCheckoutQuotes = mysqlTable("shipping_checkout_quotes", {
  quoteId: varchar("quote_id", { length: 64 }).primaryKey(),
  checkoutFingerprint: varchar("checkout_fingerprint", { length: 64 }).notNull(),
  snapshot: text("snapshot").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull()
});

export const orderItems = mysqlTable("order_items", {
  id: int("id").autoincrement().primaryKey(),
  orderId: int("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  itemType: mysqlEnum("item_type", ["product_variant", "offer", "collection"]).notNull(),
  variantId: int("variant_id").references(() => productVariants.id, { onDelete: "restrict" }),
  offerId: int("offer_id").references(() => offers.id, { onDelete: "restrict" }),
  collectionId: int("collection_id").references(() => collections.id, { onDelete: "restrict" }),
  qty: int("qty").notNull(),
  unitPrice: decimal("unit_price", { precision: 10, scale: 2 }).notNull(),
  lineTotal: decimal("line_total", { precision: 10, scale: 2 }).notNull(),
  snapshotNameAr: varchar("snapshot_name_ar", { length: 255 }),
  snapshotNameEn: varchar("snapshot_name_en", { length: 255 }),
  snapshotSizeLabel: text("snapshot_size_label"),
  snapshotComponents: text("snapshot_components"),
  snapshotBaseUnitPrice: decimal("snapshot_base_unit_price", { precision: 10, scale: 2 }),
  snapshotDiscountId: int("snapshot_discount_id"),
  snapshotDiscountType: mysqlEnum("snapshot_discount_type", ["percentage", "fixed"]),
  snapshotDiscountValue: decimal("snapshot_discount_value", { precision: 10, scale: 2 }),
  snapshotDiscountStartsAt: datetime("snapshot_discount_starts_at"),
  snapshotDiscountEndsAt: datetime("snapshot_discount_ends_at"),
  // Promo code share of this line: unitPrice stays the original price and lineTotal is what was actually paid (docs/promo-codes-spec.md section 4.3).
  promoDiscountAmount: decimal("promo_discount_amount", { precision: 10, scale: 2 }),
  promoReplacedDiscountId: int("promo_replaced_discount_id"),
  isPromoGift: boolean("is_promo_gift").notNull().default(false),
  // A free add-on the bought item earned (item_addons); 0-priced like the promo gift, kept on returns.
  isAddon: boolean("is_addon").notNull().default(false),
  addonId: int("addon_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
});

export const checkoutSessions = mysqlTable("checkout_sessions", {
  id: int("id").autoincrement().primaryKey(),
  publicId: varchar("public_id", { length: 64 }).notNull().unique(),
  idempotencyKey: varchar("idempotency_key", { length: 64 }).notNull().unique(),
  customerType: mysqlEnum("customer_type", ["guest", "registered"]).notNull(),
  customerId: int("customer_id"),
  fullName: varchar("full_name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 32 }).notNull(),
  email: varchar("email", { length: 255 }).notNull(),
  governorate: varchar("governorate", { length: 120 }).notNull(),
  cityArea: varchar("city_area", { length: 120 }).notNull(),
  addressLine: varchar("address_line", { length: 255 }).notNull(),
  buildingApartment: varchar("building_apartment", { length: 255 }).notNull(),
  notes: text("notes"),
  cartSnapshot: text("cart_snapshot").notNull(),
  shippingSnapshot: text("shipping_snapshot"),
  amountCents: int("amount_cents").notNull(),
  shippingAmountCents: int("shipping_amount_cents").notNull().default(0),
  currency: varchar("currency", { length: 3 }).notNull().default("EGP"),
  state: mysqlEnum("state", ["open", "payment_pending", "completed", "failed", "expired"]).notNull(),
  attemptCount: int("attempt_count").notNull().default(0),
  reservationExpiresAt: datetime("reservation_expires_at").notNull(),
  createdOrderId: int("created_order_id"),
  ...promoOrderColumns(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => ({
  amountCheck: check("checkout_sessions_amount_check", sql`${table.amountCents} > 0`),
  shippingCheck: check("checkout_sessions_shipping_check", sql`${table.shippingAmountCents} >= 0`),
  attemptCountCheck: check("checkout_sessions_attempt_count_check", sql`${table.attemptCount} between 0 and 3`),
  customerFk: foreignKey({ name: "checkout_sessions_customer_fk", columns: [table.customerId], foreignColumns: [customers.id] }).onDelete("set null"),
  createdOrderFk: foreignKey({ name: "checkout_sessions_order_fk", columns: [table.createdOrderId], foreignColumns: [orders.id] }).onDelete("set null")
}));

export const checkoutReservations = mysqlTable("checkout_reservations", {
  id: int("id").autoincrement().primaryKey(),
  checkoutSessionId: int("checkout_session_id").notNull(),
  variantId: int("variant_id").notNull(),
  qty: int("qty").notNull(),
  state: mysqlEnum("state", ["reserved", "released", "finalized"]).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => ({
  sessionVariantUnique: unique("checkout_reservations_session_variant_unique").on(table.checkoutSessionId, table.variantId),
  qtyCheck: check("checkout_reservations_qty_check", sql`${table.qty} > 0`),
  sessionFk: foreignKey({ name: "checkout_reservations_session_fk", columns: [table.checkoutSessionId], foreignColumns: [checkoutSessions.id] }).onDelete("cascade"),
  variantFk: foreignKey({ name: "checkout_reservations_variant_fk", columns: [table.variantId], foreignColumns: [productVariants.id] }).onDelete("restrict")
}));

export const paymentAttempts = mysqlTable("payment_attempts", {
  id: int("id").autoincrement().primaryKey(),
  checkoutSessionId: int("checkout_session_id").notNull(),
  attemptNumber: int("attempt_number").notNull(),
  merchantReference: varchar("merchant_reference", { length: 191 }).notNull().unique(),
  paymobIntentionId: varchar("paymob_intention_id", { length: 64 }).unique(),
  paymobOrderId: varchar("paymob_order_id", { length: 64 }).unique(),
  paymobTransactionId: varchar("paymob_transaction_id", { length: 64 }).unique(),
  clientSecret: varchar("client_secret", { length: 512 }),
  integrationId: int("integration_id"),
  allowedIntegrationIds: text("allowed_integration_ids"),
  paymentMethod: mysqlEnum("payment_method", ["card", "wallet"]),
  amountCents: int("amount_cents").notNull(),
  currency: varchar("currency", { length: 3 }).notNull().default("EGP"),
  environment: mysqlEnum("environment", ["test", "live"]).notNull(),
  earlyRefundAmountCents: int("early_refund_amount_cents").notNull().default(0),
  status: mysqlEnum("status", ["created", "pending", "succeeded", "failed", "cancelled", "expired", "reconciliation_required"]).notNull(),
  expiresAt: datetime("expires_at"),
  failureCode: varchar("failure_code", { length: 128 }),
  /** Missing-callback reconciliation state (G06): bounded retries, a lease claim and the last reason, persisted on the attempt so scheduling survives a restart and every worker agrees on what is still in play. */
  reconcileAttempts: int("reconcile_attempts").notNull().default(0),
  reconcileNextAt: datetime("reconcile_next_at"),
  reconcileClaimedAt: datetime("reconcile_claimed_at"),
  reconcileClaimedBy: varchar("reconcile_claimed_by", { length: 64 }),
  reconcileLastError: varchar("reconcile_last_error", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => ({
  sessionAttemptUnique: unique("payment_attempts_session_attempt_unique").on(table.checkoutSessionId, table.attemptNumber),
  attemptNumberCheck: check("payment_attempts_attempt_number_check", sql`${table.attemptNumber} between 1 and 3`),
  amountCheck: check("payment_attempts_amount_check", sql`${table.amountCents} > 0`),
  earlyRefundCheck: check("payment_attempts_early_refund_check", sql`${table.earlyRefundAmountCents} >= 0 and ${table.earlyRefundAmountCents} <= ${table.amountCents}`),
  reconcileDueIdx: index("payment_attempts_reconcile_idx").on(table.status, table.reconcileNextAt),
  sessionFk: foreignKey({ name: "payment_attempts_session_fk", columns: [table.checkoutSessionId], foreignColumns: [checkoutSessions.id] }).onDelete("cascade")
}));

export const shipments = mysqlTable("shipments", {
  id: int("id").autoincrement().primaryKey(),
  orderId: int("order_id").notNull().references(() => orders.id, { onDelete: "restrict" }),
  kind: mysqlEnum("kind", ["outgoing", "return", "exchange"]).notNull(),
  provider: mysqlEnum("provider", ["bosta"]).notNull(),
  trackingNumber: varchar("tracking_number", { length: 64 }).notNull(),
  rawProviderState: varchar("raw_provider_state", { length: 64 }).notNull(),
  rawProviderCode: int("raw_provider_code"),
  rawProviderType: varchar("raw_provider_type", { length: 64 }),
  custodyState: mysqlEnum("custody_state", ["unknown", "carrier", "recipient", "warehouse_uninspected"]).notNull().default("unknown"),
  normalizedState: mysqlEnum("normalized_state", [
    "created",
    "picked_up",
    "in_transit",
    "delivered",
    "returned",
    "cancelled",
    "exception"
  ]).notNull(),
  manualState: mysqlEnum("manual_state", [
    "preparing",
    "ready_for_pickup",
    "printed",
    "delivered",
    "returned"
  ]),
  shippingAmountCents: int("shipping_amount_cents").notNull().default(0),
  size: mysqlEnum("size", ["small", "medium", "large"]).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 64 }).notNull(),
  providerEventAtMs: bigint("provider_event_at_ms", { mode: "number" }),
  carrierSnapshot: text("carrier_snapshot"),
  collectedAmountCents: int("collected_amount_cents"),
  collectionConfirmed: boolean("collection_confirmed").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => ({
  trackingNumberUnique: unique("shipments_tracking_number_unique").on(table.trackingNumber),
  idempotencyKeyUnique: unique("shipments_idempotency_key_unique").on(table.idempotencyKey),
  shippingAmountCheck: check("shipments_shipping_amount_cents_check", sql`${table.shippingAmountCents} >= 0`),
  collectedAmountCheck: check("shipments_collected_amount_cents_check", sql`${table.collectedAmountCents} >= 0`),
  orderIndex: index("shipments_order_idx").on(table.orderId, table.kind)
}));

/** W07 B06: what a shipment is bound to at the provider and how it was proven — `outgoing` records the create intent + returned tracking id, `related` records a return/exchange parcel proven to descend from a specific original; both keep the sanitized proof and verification time so a later reader can re-check rather than trust it.
 * Identity is two-fold: one binding per shipment, and at most one shipment per account+environment+tracking (so two local orders can never claim the same courier parcel). */
export const shipmentProviderBindings = mysqlTable("shipment_provider_bindings", {
  id: int("id").autoincrement().primaryKey(),
  shipmentId: int("shipment_id").notNull().references(() => shipments.id, { onDelete: "cascade" }),
  orderId: int("order_id").notNull().references(() => orders.id, { onDelete: "restrict" }),
  provider: mysqlEnum("provider", ["bosta"]).notNull().default("bosta"),
  accountId: varchar("account_id", { length: 128 }).notNull(),
  accountKey: varchar("account_key", { length: 64 }).notNull(),
  environment: mysqlEnum("environment", ["test", "live"]).notNull(),
  /** The provider's own delivery/parcel id, when it supplies one. Null is normal, not a gap. */
  providerReference: varchar("provider_reference", { length: 128 }),
  providerTrackingId: varchar("provider_tracking_id", { length: 64 }).notNull(),
  /** The outgoing shipment a return/exchange descends from. Null for outgoing bindings. */
  originalShipmentId: int("original_shipment_id").references(() => shipments.id, { onDelete: "restrict" }),
  relationKind: mysqlEnum("relation_kind", ["outgoing", "related"]).notNull(),
  /** The business reference we created this parcel with, preserved as evidence. */
  businessReference: varchar("business_reference", { length: 64 }),
  /** Sanitized proof of the relationship and the contract version used to read it. */
  proof: text("proof"),
  proofVersion: varchar("proof_version", { length: 32 }),
  verifiedAt: timestamp("verified_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => ({
  shipmentUnique: unique("shipment_provider_bindings_shipment_unique").on(table.shipmentId),
  trackingIdentityUnique: unique("shipment_provider_bindings_account_tracking_unique")
    .on(table.accountId, table.environment, table.providerTrackingId),
  orderIndex: index("shipment_provider_bindings_order_idx").on(table.orderId, table.relationKind),
  originalIndex: index("shipment_provider_bindings_original_idx").on(table.originalShipmentId)
}));

export const shipmentEvents = mysqlTable("shipment_events", {
  id: int("id").autoincrement().primaryKey(),
  shipmentId: int("shipment_id").references(() => shipments.id, { onDelete: "cascade" }),
  trackingNumber: varchar("tracking_number", { length: 64 }),
  businessReference: varchar("business_reference", { length: 64 }),
  providerAccountKey: varchar("provider_account_key", { length: 64 }),
  providerEventAtMs: bigint("provider_event_at_ms", { mode: "number" }),
  processingError: text("processing_error"),
  eventFingerprint: varchar("event_fingerprint", { length: 128 }).notNull(),
  rawPayload: text("raw_payload").notNull(),
  rawProviderState: varchar("raw_provider_state", { length: 64 }),
  rawProviderCode: int("raw_provider_code"),
  receivedAt: timestamp("received_at").defaultNow().notNull(),
  processedAt: datetime("processed_at"),
  stateRecordedAt: datetime("state_recorded_at")
}, (table) => ({
  eventFingerprintUnique: unique("shipment_events_fingerprint_unique").on(table.eventFingerprint),
  shipmentIndex: index("shipment_events_shipment_idx").on(table.shipmentId, table.receivedAt),
  pendingIndex: index("shipment_events_pending_idx").on(table.processedAt, table.id),
  stateReplayIndex: index("shipment_events_state_replay_idx").on(table.stateRecordedAt, table.id)
}));

export const shippingWorkItems = mysqlTable("shipping_work_items", {
  id: int("id").autoincrement().primaryKey(),
  orderId: int("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  shipmentId: int("shipment_id").references(() => shipments.id, { onDelete: "cascade" }),
  operation: mysqlEnum("operation", ["create_delivery", "cancel_delivery", "terminate_delivery", "sync_delivery", "edit_delivery"]).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 64 }).notNull(),
  status: mysqlEnum("status", ["pending", "processing", "succeeded", "failed", "review_required"]).notNull(),
  attemptCount: int("attempt_count").notNull().default(0),
  nextAttemptAt: datetime("next_attempt_at").notNull(),
  claimedBy: varchar("claimed_by", { length: 64 }),
  claimedAt: datetime("claimed_at"),
  lastError: text("last_error"),
  requestSnapshot: text("request_snapshot"),
  responseSnapshot: text("response_snapshot"),
  /** W07 B05: persisted polling decision, so historical parcels stop competing with active reads. */
  syncPhase: mysqlEnum("sync_phase", ["active", "terminal_followup", "parked"]).notNull().default("active"),
  /** Set when verified terminal evidence was first seen; the one 24h follow-up is due at this time. */
  terminalFollowUpAt: datetime("terminal_follow_up_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => ({
  idempotencyKeyUnique: unique("shipping_work_items_idempotency_key_unique").on(table.idempotencyKey),
  statusIndex: index("shipping_work_items_status_idx").on(table.status, table.nextAttemptAt),
  syncPhaseIndex: index("shipping_work_items_sync_phase_idx").on(table.operation, table.syncPhase, table.nextAttemptAt)
}));

export const shippingRates = mysqlTable("shipping_rates", {
  id: int("id").autoincrement().primaryKey(),
  rateKey: varchar("rate_key", { length: 191 }).notNull(),
  amountCents: int("amount_cents").notNull(),
  size: mysqlEnum("size", ["small", "medium", "large"]).notNull(),
  destinationId: varchar("destination_id", { length: 64 }).notNull(),
  serviceType: varchar("service_type", { length: 32 }).notNull().default("delivery"),
  fetchedAt: timestamp("fetched_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => ({
  rateKeyUnique: unique("shipping_rates_rate_key_unique").on(table.rateKey),
  amountCheck: check("shipping_rates_amount_cents_check", sql`${table.amountCents} >= 0`),
  lookupIndex: index("shipping_rates_lookup_idx").on(table.destinationId, table.size, table.serviceType)
}));

export const orderReviewFlags = mysqlTable("order_review_flags", {
  id: int("id").autoincrement().primaryKey(),
  orderId: int("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  flagType: mysqlEnum("flag_type", [
    "address_review",
    "expiry_review",
    "refund_review",
    "amount_mismatch",
    "custody_review",
    "cancellation_pending",
    "untouched_paid",
    "promo_free_review"
  ]).notNull(),
  reason: text("reason").notNull(),
  status: mysqlEnum("status", ["open", "resolved"]).notNull().default("open"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  resolvedAt: datetime("resolved_at")
}, (table) => ({
  orderIndex: index("order_review_flags_order_idx").on(table.orderId, table.status)
}));

export const orderStateHistory = mysqlTable("order_state_history", {
  id: int("id").autoincrement().primaryKey(),
  orderId: int("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  state: mysqlEnum("state", [
    "preparing",
    "ready_for_pickup",
    "printed",
    "delivered",
    "returned"
  ]).notNull(),
  actorType: mysqlEnum("actor_type", ["staff", "system"]).notNull(),
  actorId: int("actor_id").references(() => adminUsers.id, { onDelete: "set null" }),
  eventAtMs: bigint("event_at_ms", { mode: "number" }),
  reason: text("reason"),
  createdAt: timestamp("created_at").defaultNow().notNull()
}, (table) => ({
  orderIndex: index("order_state_history_order_idx").on(table.orderId, table.createdAt)
}));

export const paymentWebhookEvents = mysqlTable("payment_webhook_events", {
  id: int("id").autoincrement().primaryKey(),
  provider: mysqlEnum("provider", ["paymob"]).notNull(),
  callbackType: mysqlEnum("callback_type", ["transaction", "card_token"]).notNull(),
  eventFingerprint: varchar("event_fingerprint", { length: 128 }).notNull().unique(),
  processingStatus: mysqlEnum("processing_status", ["received", "processed", "rejected", "failed"]).notNull(),
  receivedAt: timestamp("received_at").defaultNow().notNull(),
  processedAt: datetime("processed_at")
});

/** Durable intake for Paymob callbacks, written and committed BEFORE any business processing so a crash or slow provider read cannot lose a notification the provider considers delivered.
 * Deliberately NOT a replay source for the old audit table: `payment_webhook_events` rows stay exactly as they were, and only this table carries a trusted receipt time. */
export const paymobCallbackInbox = mysqlTable("paymob_callback_inbox", {
  id: int("id").autoincrement().primaryKey(),
  /** Semantic fingerprint of the allowlisted fields; identical redeliveries collapse to one row. */
  eventFingerprint: varchar("event_fingerprint", { length: 64 }).notNull().unique(),
  /** Bumped when the normalized field set changes, so old rows are never re-interpreted. */
  fingerprintVersion: int("fingerprint_version").notNull().default(1),
  /** Allowlisted, redacted snapshot. Never the raw signed body (it carries card data). */
  normalizedPayload: json("normalized_payload").notNull(),
  /** Scalar projection of the SIGNED provider order id (`order.id`, covered by Paymob's HMAC), stored as its own indexed column instead of read back from JSON: the old per-candidate JSON extraction made evidence checks depend on row scanning, so a backlog could starve a real match.
   * Nullable because a receipt with no signed order id is still valid evidence of arrival, it just cannot be correlated to an attempt. */
  signedOrderId: varchar("signed_order_id", { length: 64 }),
  /** The local attempt this receipt provably belongs to, resolved at intake from the signed order id; nullable because a callback can legitimately arrive before its intention response has bound an attempt, so the row stays unbound and resolves later rather than being forced onto a guess. */
  boundSessionId: int("bound_session_id"),
  /** Signed integration id, as a scalar for identity. `integration_id` IS in the HMAC input list, so unlike the unsigned `is_live` flag this is real evidence of which integration produced the callback. */
  signedIntegrationId: int("signed_integration_id"),
  /** Transaction ID as an unsigned hint only: it is not proof and must be proven by inquiry. */
  hintedTransactionId: varchar("hinted_transaction_id", { length: 64 }),
  callbackType: mysqlEnum("callback_type", ["transaction", "card_token"]).notNull(),
  processingStatus: mysqlEnum("processing_status", ["received", "processing", "processed", "rejected", "failed", "review_required"]).notNull(),
  /** Server time the callback was durably accepted. Trustworthy, unlike any provider timestamp. */
  receivedAt: timestamp("received_at").defaultNow().notNull(),
  processedAt: datetime("processed_at"),
  attempts: int("attempts").notNull().default(0),
  claimedBy: varchar("claimed_by", { length: 36 }),
  claimedAt: datetime("claimed_at", { fsp: 3 }),
  nextAttemptAt: datetime("next_attempt_at", { fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  lastError: varchar("last_error", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => [
  index("paymob_callback_inbox_status_received_idx").on(table.processingStatus, table.receivedAt),
  index("paymob_callback_inbox_due_idx").on(table.processingStatus, table.nextAttemptAt, table.id),
  index("paymob_callback_inbox_transaction_idx").on(table.hintedTransactionId),
  // The evidence lookups filter by unresolved status AND the signed order id, so the id is the leading column: a session asks about its own handful of order ids, never the inbox.
  index("paymob_callback_inbox_signed_order_idx").on(table.signedOrderId, table.processingStatus),
  // Staff reconciliation of unbound receipts, and the bound-receipt view a session owns.
  index("paymob_callback_inbox_bound_session_idx").on(table.boundSessionId, table.processingStatus)
]);

export const reviews = mysqlTable(
  "reviews",
  {
    id: int("id").autoincrement().primaryKey(),
    customerId: int("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    orderItemId: int("order_item_id")
      .notNull()
      .references(() => orderItems.id, { onDelete: "restrict" }),
    entityType: mysqlEnum("entity_type", reviewEntityTypes).notNull(),
    entityId: int("entity_id").notNull(),
    rating: int("rating").notNull(),
    comment: text("comment").notNull(),
    status: mysqlEnum("status", ["active", "inactive"]).notNull().default("active"),
    deletedAt: datetime("deleted_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
  },
  (table) => ({
    customerEntityUnique: unique("reviews_customer_entity_unique").on(
      table.customerId,
      table.entityType,
      table.entityId
    ),
    publicTargetIndex: index("reviews_public_target_idx").on(
      table.entityType,
      table.entityId,
      table.status,
      table.deletedAt,
      table.createdAt
    ),
    ratingCheck: check("reviews_rating_check", sql`${table.rating} between 1 and 5`),
    commentLengthCheck: check(
      "reviews_comment_length_check",
      sql`char_length(trim(${table.comment})) between 3 and 1000`
    )
  })
);

export const reviewSubmissionHistory = mysqlTable(
  "review_submission_history",
  {
    id: int("id").autoincrement().primaryKey(),
    customerId: int("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    orderItemId: int("order_item_id")
      .notNull()
      .references(() => orderItems.id, { onDelete: "restrict" }),
    entityType: mysqlEnum("entity_type", reviewEntityTypes).notNull(),
    entityId: int("entity_id").notNull(),
    submittedAt: timestamp("submitted_at").defaultNow().notNull()
  },
  (table) => ({
    customerEntityUnique: unique("review_submission_history_customer_entity_unique").on(
      table.customerId,
      table.entityType,
      table.entityId
    )
  })
);

export const reviewPromptStates = mysqlTable(
  "review_prompt_states",
  {
    id: int("id").autoincrement().primaryKey(),
    customerId: int("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    orderId: int("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    orderItemId: int("order_item_id")
      .notNull()
      .references(() => orderItems.id, { onDelete: "restrict" }),
    entityType: mysqlEnum("entity_type", reviewEntityTypes).notNull(),
    entityId: int("entity_id").notNull(),
    shownAt: timestamp("shown_at").defaultNow().notNull()
  },
  (table) => ({
    customerEntityUnique: unique("review_prompt_states_customer_entity_unique").on(
      table.customerId,
      table.entityType,
      table.entityId
    ),
    customerOrderUnique: unique("review_prompt_states_customer_order_unique").on(
      table.customerId,
      table.orderId
    ),
    customerShownIndex: index("review_prompt_states_customer_shown_idx").on(
      table.customerId,
      table.shownAt
    )
  })
);

// Promo codes (docs/promo-codes-spec.md section 8). Rule columns are written once; only status changes after creation.
export const promoCodes = mysqlTable("promo_codes", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 64 }).notNull(),
  codeNormalized: varchar("code_normalized", { length: 64 }).notNull().unique(),
  arName: varchar("ar_name", { length: 255 }).notNull(),
  enName: varchar("en_name", { length: 255 }).notNull(),
  status: mysqlEnum("status", ["active", "paused", "stopped"]).notNull().default("active"),
  startsAt: datetime("starts_at").notNull(),
  endsAt: datetime("ends_at"),
  discountType: mysqlEnum("discount_type", ["percentage", "fixed"]),
  discountValue: decimal("discount_value", { precision: 10, scale: 2 }),
  maxDiscountAmount: decimal("max_discount_amount", { precision: 10, scale: 2 }),
  freeShipping: boolean("free_shipping").notNull().default(false),
  giftItemType: mysqlEnum("gift_item_type", ["product_variant", "offer", "collection"]),
  giftItemId: int("gift_item_id"),
  giftQty: int("gift_qty"),
  eligibilityScope: mysqlEnum("eligibility_scope", ["all", "selected"]).notNull().default("all"),
  minOrderAmount: decimal("min_order_amount", { precision: 10, scale: 2 }),
  maxOrderAmount: decimal("max_order_amount", { precision: 10, scale: 2 }),
  minEligiblePieces: int("min_eligible_pieces"),
  maxDiscountedPieces: int("max_discounted_pieces"),
  totalUsageLimit: int("total_usage_limit"),
  perCustomerLimit: int("per_customer_limit"),
  firstOrderOnly: boolean("first_order_only").notNull().default(false),
  isPrivate: boolean("is_private").notNull().default(false),
  showInAccount: boolean("show_in_account").notNull().default(false),
  createdByAdminId: int("created_by_admin_id").references(() => adminUsers.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => ({
  statusIndex: index("promo_codes_status_idx").on(table.status, table.startsAt)
}));

export const promoCodeTargets = mysqlTable("promo_code_targets", {
  id: int("id").autoincrement().primaryKey(),
  promoCodeId: int("promo_code_id").notNull().references(() => promoCodes.id, { onDelete: "cascade" }),
  targetType: mysqlEnum("target_type", ["category", "product", "variant", "offer", "collection"]).notNull(),
  targetId: int("target_id").notNull(),
  mode: mysqlEnum("mode", ["include", "exclude"]).notNull()
}, (table) => ({
  targetUnique: unique("promo_code_targets_unique").on(table.promoCodeId, table.targetType, table.targetId, table.mode)
}));

export const promoCodeCustomers = mysqlTable("promo_code_customers", {
  id: int("id").autoincrement().primaryKey(),
  promoCodeId: int("promo_code_id").notNull().references(() => promoCodes.id, { onDelete: "cascade" }),
  customerId: int("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" })
}, (table) => ({
  pairUnique: unique("promo_code_customers_unique").on(table.promoCodeId, table.customerId)
}));

export const promoRedemptions = mysqlTable("promo_redemptions", {
  id: int("id").autoincrement().primaryKey(),
  promoCodeId: int("promo_code_id").notNull().references(() => promoCodes.id, { onDelete: "restrict" }),
  customerId: int("customer_id").references(() => customers.id, { onDelete: "set null" }),
  phoneNormalized: varchar("phone_normalized", { length: 32 }),
  checkoutSessionId: int("checkout_session_id").references(() => checkoutSessions.id, { onDelete: "set null" }),
  orderId: int("order_id").references(() => orders.id, { onDelete: "set null" }),
  state: mysqlEnum("state", ["reserved", "used", "released"]).notNull(),
  releaseReason: mysqlEnum("release_reason", ["payment_failed", "session_expired", "early_refund", "cancelled", "denied", "expired"]),
  overLimit: boolean("over_limit").notNull().default(false),
  discountCents: int("discount_cents").notNull().default(0),
  shippingWaivedCents: int("shipping_waived_cents").notNull().default(0),
  giftValueCents: int("gift_value_cents").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull()
}, (table) => ({
  codeStateIndex: index("promo_redemptions_code_state_idx").on(table.promoCodeId, table.state),
  codeCustomerIndex: index("promo_redemptions_code_customer_idx").on(table.promoCodeId, table.customerId),
  codePhoneIndex: index("promo_redemptions_code_phone_idx").on(table.promoCodeId, table.phoneNormalized)
}));

export const promoCodeEvents = mysqlTable("promo_code_events", {
  id: int("id").autoincrement().primaryKey(),
  promoCodeId: int("promo_code_id").notNull().references(() => promoCodes.id, { onDelete: "cascade" }),
  action: mysqlEnum("action", ["created", "paused", "resumed", "stopped"]).notNull(),
  adminUserId: int("admin_user_id").references(() => adminUsers.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull()
}, (table) => ({
  codeIndex: index("promo_code_events_code_idx").on(table.promoCodeId, table.createdAt)
}));
