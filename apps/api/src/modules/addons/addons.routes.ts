import { Router, type Request, type Response } from "express";
import { ADDON_OWNER_TYPES, itemAddonInputSchema, type AddonOwnerType } from "@capella/shared";
import { wrapAsync } from "../../lib/async-route.js";
import type { ErpAuthenticatedRequest } from "../../middlewares/admin-auth.middleware.js";
import { requireErpPermission } from "../../middlewares/erp-permissions.middleware.js";
import type { ErpPermissionKey } from "../../services/erp-permissions.service.js";
import {
  AddonInputError,
  addonOwnerOf,
  createAddonRepo,
  deleteAddonRepo,
  getAddonRepo,
  listLiveAddonsRepo,
  listOwnerAddonsRepo,
  updateAddonRepo
} from "./addons.repository.js";

const parseId = (value: unknown) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};
const parseOwner = (value: unknown) => (ADDON_OWNER_TYPES as readonly string[]).includes(String(value)) ? (value as AddonOwnerType) : null;
const familyPermission = (owner: AddonOwnerType, action: "read" | "update") => `${owner}s.${action}` as ErpPermissionKey;

// Add-ons are managed from the product, offer or collection page, so they need that page's own permission.
const readPermission = (req: ErpAuthenticatedRequest) => {
  const owner = parseOwner(req.query.ownerType);
  return owner ? familyPermission(owner, "read") : null;
};
const createPermission = (req: ErpAuthenticatedRequest) => {
  const parsed = itemAddonInputSchema.safeParse(req.body);
  // Invalid input still needs some catalog write right; the controller answers 400.
  return familyPermission(parsed.success ? addonOwnerOf(parsed.data.triggerType) : "product", "update");
};
const rowPermission = async (req: ErpAuthenticatedRequest) => {
  const id = parseId(req.params.id);
  const row = id ? await getAddonRepo(id) : null;
  return row ? familyPermission(addonOwnerOf(row.triggerType), "update") : "products.update";
};

function sendError(res: Response, error: unknown) {
  if (error instanceof AddonInputError) return res.status(400).json({ errors: [error.key] });
  throw error;
}

export const adminAddonsRoutes = Router();

adminAddonsRoutes.get("/", requireErpPermission(readPermission), wrapAsync(async (req: Request, res: Response) => {
  const owner = parseOwner(req.query.ownerType);
  const ownerId = parseId(req.query.ownerId);
  if (!owner || !ownerId) return res.status(400).json({ errors: ["invalid_owner"] });
  res.json({ items: await listOwnerAddonsRepo(owner, ownerId) });
}));

adminAddonsRoutes.post("/", requireErpPermission(createPermission), wrapAsync(async (req: Request, res: Response) => {
  const parsed = itemAddonInputSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ errors: parsed.error.issues.map((issue) => issue.path.join(".") || issue.message) });
  try {
    res.status(201).json({ id: await createAddonRepo(parsed.data) });
  } catch (error) {
    sendError(res, error);
  }
}));

adminAddonsRoutes.put("/:id", requireErpPermission(rowPermission), wrapAsync(async (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  const row = id ? await getAddonRepo(id) : null;
  if (!id || !row) return res.status(404).json({ message: "Add-on not found" });
  const parsed = itemAddonInputSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ errors: parsed.error.issues.map((issue) => issue.path.join(".") || issue.message) });
  // An add-on stays on the page it was made on: a product add-on cannot become an offer's.
  if (addonOwnerOf(parsed.data.triggerType) !== addonOwnerOf(row.triggerType)) return res.status(400).json({ errors: ["owner_change"] });
  try {
    await updateAddonRepo(id, parsed.data);
    res.json({ id });
  } catch (error) {
    sendError(res, error);
  }
}));

adminAddonsRoutes.delete("/:id", requireErpPermission(rowPermission), wrapAsync(async (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id || !await getAddonRepo(id)) return res.status(404).json({ message: "Add-on not found" });
  await deleteAddonRepo(id);
  res.status(204).end();
}));

/** The storefront's item page: the live add-ons of one product (its variants included), offer or collection. */
export const storefrontAddonsRoutes = Router();

storefrontAddonsRoutes.get("/", wrapAsync(async (req: Request, res: Response) => {
  const [owner, ownerId] = req.query.productId ? ["product", parseId(req.query.productId)] as const
    : req.query.offerId ? ["offer", parseId(req.query.offerId)] as const
      : req.query.collectionId ? ["collection", parseId(req.query.collectionId)] as const : [null, null];
  if (!owner || !ownerId) return res.status(400).json({ message: "productId, offerId or collectionId is required" });
  res.json({ items: await listLiveAddonsRepo(owner, ownerId) });
}));
