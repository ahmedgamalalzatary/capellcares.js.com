import { z } from "zod";

/** What earns a free add-on: a whole product (any variant), one variant, an offer or a collection. */
export const ADDON_TRIGGER_TYPES = ["product", "variant", "offer", "collection"] as const;
/** What is given free: always a product (one variant), never an offer or a collection. */
export const ADDON_ITEM_TYPES = ["product_variant"] as const;
/** per_unit: the quantity for each unit bought; per_order: the quantity once. */
export const ADDON_QTY_MODES = ["per_unit", "per_order"] as const;
/** The catalog page an add-on is managed from. */
export const ADDON_OWNER_TYPES = ["product", "offer", "collection"] as const;

export type AddonTriggerType = (typeof ADDON_TRIGGER_TYPES)[number];
export type AddonItemType = (typeof ADDON_ITEM_TYPES)[number];
export type AddonQtyMode = (typeof ADDON_QTY_MODES)[number];
export type AddonOwnerType = (typeof ADDON_OWNER_TYPES)[number];

export const itemAddonInputSchema = z.object({
  triggerType: z.enum(ADDON_TRIGGER_TYPES),
  triggerId: z.number().int().positive(),
  addonItemType: z.enum(ADDON_ITEM_TYPES),
  addonItemId: z.number().int().positive(),
  addonQty: z.number().int().min(1).max(99),
  qtyMode: z.enum(ADDON_QTY_MODES),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  status: z.enum(["active", "inactive"])
}).strict().refine((value) => new Date(value.endsAt) > new Date(value.startsAt), { message: "endsAt must be after startsAt", path: ["endsAt"] });

export type ItemAddonInput = z.infer<typeof itemAddonInputSchema>;

/** An add-on as the ERP lists it; isLive means it is active and inside its dates right now. */
export type AdminItemAddonDto = ItemAddonInput & {
  id: number;
  addonNameAr: string | null;
  addonNameEn: string | null;
  addonSizeLabel: string | null;
  isLive: boolean;
};

/** A live add-on as the storefront shows it on the item page; slug links the free item's own page. */
export type StorefrontItemAddonDto = {
  id: number;
  triggerType: AddonTriggerType;
  triggerId: number;
  itemType: AddonItemType;
  itemId: number;
  nameAr: string;
  nameEn: string;
  sizeLabel: string | null;
  slug: string;
  imagePath: string | null;
  qty: number;
  qtyMode: AddonQtyMode;
  endsAt: string;
};
