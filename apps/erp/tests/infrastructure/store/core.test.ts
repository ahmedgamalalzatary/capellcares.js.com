import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiGet = vi.fn();
const apiPost = vi.fn();
const apiDel = vi.fn();
const apiPut = vi.fn();
const authTokenListeners: Array<(token: string | null) => void> = [];
const authHydrationListeners: Array<(hydrated: boolean) => void> = [];
const authUserListeners: Array<(user: unknown) => void> = [];
// The store binds window "focus" listeners it never removes; `vi.resetModules()` gives the next case a fresh store, but earlier stores' listeners stay on the shared jsdom window, so one focus event would refetch through them too.
// Track and detach per case.
const focusListeners: EventListener[] = [];
let adminAuthHydrated = true;
let adminAuthUser: unknown = {
  name: "Admin User",
  email: "admin@capella.test",
  role: "admin",
  permissionKeys: [
    "dashboard.read",
    "products.read",
    "categories.read",
    "collections.read",
    "offers.read",
    "advices.read",
    "shop_media.read",
    "orders.read",
    "sales.read",
    "trash.read"
  ]
};

vi.mock("@/infrastructure/session/admin-session", () => ({
  subscribeAdminAccessToken: (listener: (token: string | null) => void) => {
    authTokenListeners.push(listener);
    return () => {
      const index = authTokenListeners.indexOf(listener);
      if (index >= 0) authTokenListeners.splice(index, 1);
    };
  },
  subscribeAdminAuthHydration: (listener: (hydrated: boolean) => void) => {
    authHydrationListeners.push(listener);
    return () => {
      const index = authHydrationListeners.indexOf(listener);
      if (index >= 0) authHydrationListeners.splice(index, 1);
    };
  },
  subscribeAdminAuthUser: (listener: (user: unknown) => void) => {
    authUserListeners.push(listener);
    return () => {
      const index = authUserListeners.indexOf(listener);
      if (index >= 0) authUserListeners.splice(index, 1);
    };
  },
  getAdminAuthUser: () => adminAuthUser,
  isAdminAuthHydrated: () => adminAuthHydrated
}));
vi.mock("@/infrastructure/api/client", () => ({
  api: {
    get: apiGet,
    post: apiPost,
    del: apiDel,
    put: apiPut
  }
}));

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  const originalAdd = window.addEventListener.bind(window);
  vi.spyOn(window, "addEventListener").mockImplementation(
    (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
      if (type === "focus" && typeof listener === "function") focusListeners.push(listener);
      originalAdd(type, listener, options);
    }
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  focusListeners.forEach((listener) => window.removeEventListener("focus", listener));
  focusListeners.length = 0;
  vi.resetModules();
  vi.clearAllMocks();
  authTokenListeners.length = 0;
  authHydrationListeners.length = 0;
  authUserListeners.length = 0;
  adminAuthHydrated = true;
  adminAuthUser = {
    name: "Admin User",
    email: "admin@capella.test",
    role: "admin",
    permissionKeys: [
      "dashboard.read",
      "products.read",
      "categories.read",
      "collections.read",
      "offers.read",
      "advices.read",
      "shop_media.read",
      "orders.read",
      "sales.read",
      "trash.read"
    ]
  };
});

describe("ERP store", () => {
  it("permanently deletes a collection through the collection endpoint", async () => {
    const { getStore } = await import("@/infrastructure/store");
    const store = getStore();
    store.collections = [{ id: 9 } as any];

    await store.hardDeleteCollection(9);

    expect(apiDel).toHaveBeenCalledWith("/api/erp/collections/9/permanent");
    expect(store.collections).toEqual([]);
  });

  it("removes a product locally before the background refetch", async () => {
    // Keep the background refetch pending so the local removal is observable.
    apiGet.mockReturnValue(new Promise(() => {}));
    const { getStore } = await import("@/infrastructure/store");
    const store = getStore();
    store.products = [{ id: 1 }, { id: 2 }] as any;

    await store.hardDeleteProduct(1);

    expect(apiDel).toHaveBeenCalledWith("/api/erp/products/1/permanent");
    expect(store.products).toEqual([{ id: 2 }]);
    expect(apiGet).toHaveBeenCalled();
  });

  it("refetches after a mutation", async () => {
    apiGet.mockResolvedValue({ items: [] });
    const { getStore } = await import("@/infrastructure/store");
    const store = getStore();

    await store.reorderOffers({ ids: [2, 1] });

    expect(apiPost).toHaveBeenCalledWith("/api/erp/offers/reorder", { ids: [2, 1] });
    expect(apiGet).toHaveBeenCalled();
  });

  it("hydrates advices and orders during refetch", async () => {
    apiGet
      .mockResolvedValueOnce({ items: [] })
      .mockResolvedValueOnce({ items: [] })
      .mockResolvedValueOnce({ items: [] })
      .mockResolvedValueOnce({ items: [] })
      .mockResolvedValueOnce({
        items: [{
          id: 1,
          title: { ar: "نصيحة", en: "Advice" },
          description: { ar: "وصف", en: "Description" },
          videoUrl: "https://instagram.com/capella",
          status: "active",
          sortOrder: 1,
          createdAt: "",
          updatedAt: ""
        }]
      })
      .mockResolvedValueOnce({ items: [] })
      .mockResolvedValueOnce({ items: [] })
      .mockResolvedValueOnce({
        summary: { totalOrders: 0, totalUnitsSold: 0, totalRevenue: 0 },
        productTotals: [],
        variantTotals: [],
        orders: []
      });

    const { getStore } = await import("@/infrastructure/store");
    const store = getStore();

    await store.refetch();

    expect(store.advices).toHaveLength(1);
  });

  it("hydrates shop media sections during refetch", async () => {
    apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/erp/announcements") {
        return {
          items: [{
            id: 1,
            arText: "شحن مجاني",
            enText: "Free shipping",
            status: "active",
            sortOrder: 1
          }]
        };
      }
      if (path === "/api/erp/shop-layout") {
        return {
          items: [{ id: 1, type: "offers", categoryId: null, mediaSection: null, sortOrder: 1 }, {
            id: 2,
            type: "media",
            categoryId: null,
            sortOrder: 2,
            mediaSection: { id: 1, status: "active", items: [{
              id: 10,
              arImagePath: null,
              arMobileImagePath: null,
              enImagePath: "/uploads/shop-media.jpg",
              enMobileImagePath: null,
              targetType: "offers",
              targetId: null,
              sortOrder: 1
            }] }
          }]
        };
      }
      if (path === "/api/erp/sales") {
        return { summary: { totalOrders: 0, totalUnitsSold: 0, totalRevenue: 0 }, productTotals: [], variantTotals: [], orders: [] };
      }
      return { items: [] };
    });

    const { getStore } = await import("@/infrastructure/store");
    const store = getStore();

    await store.refetch();

    expect((store as any).shopPageBlocks.map((block: any) => block.type)).toEqual(["offers", "media"]);
    expect((store as any).announcements).toHaveLength(1);
  });

  it("keeps the saved layout when an older full refresh finishes late", async () => {
    const { ErpStore } = await import("@/infrastructure/store/core");
    const store = new ErpStore();
    let finish!: () => void;
    const announcements = new Promise((resolve) => {
      finish = () => resolve({ items: [{ id: 17 }] });
    });
    let layoutId = 1;
    apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/erp/announcements") return announcements;
      if (path === "/api/erp/shop-layout") return { items: [{ id: layoutId }] };
      return { items: [] };
    });

    const earlier = store.refetch();
    layoutId = 2;
    await store.replaceShopLayout([{ type: "new" }]);
    expect(store.shopPageBlocks[0]?.id).toBe(2);
    finish();
    await earlier;
    expect(store.shopPageBlocks[0]?.id).toBe(2);
    expect(store.announcements[0]?.id).toBe(17);

    layoutId = 3;
    await store.refetch();
    expect(store.shopPageBlocks[0]?.id).toBe(3);
  });

  it("discards a late layout reload after the staff session ends", async () => {
    const { ErpStore } = await import("@/infrastructure/store/core");
    const store = new ErpStore();
    let finish!: () => void;
    const reload = new Promise((resolve) => {
      finish = () => resolve({ items: [{ id: 2 }] });
    });
    apiGet.mockReturnValueOnce(reload);
    const save = store.replaceShopLayout([{ type: "new" }]);
    await flush();
    expect(apiGet).toHaveBeenCalledWith("/api/erp/shop-layout");
    adminAuthUser = null;
    finish();
    await save;
    expect(store.shopPageBlocks).toEqual([]);
  });

  it("a layout saved but not reloaded is reported as such, and the old layout is not swapped for an empty one", async () => {
    const saved = [{ id: 1, type: "offers", categoryId: null, mediaSection: null, sortOrder: 1 }];
    let layoutLoads = 0;
    apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/erp/shop-layout") {
        layoutLoads += 1;
        if (layoutLoads > 1) throw new Error("network");
        return { items: saved };
      }
      if (path === "/api/erp/sales") {
        return { summary: { totalOrders: 0, totalUnitsSold: 0, totalRevenue: 0 }, productTotals: [], variantTotals: [], orders: [] };
      }
      return { items: [] };
    });
    apiPut.mockResolvedValue({ ok: true });
    const { getStore, ShopLayoutReloadError } = await import("@/infrastructure/store");
    const store = getStore();
    await store.refetch();

    await expect(store.replaceShopLayout([{ type: "new" }] as never)).rejects.toBeInstanceOf(ShopLayoutReloadError);
    expect(apiPut).toHaveBeenCalledWith("/api/erp/shop-layout", { blocks: [{ type: "new" }] });
    expect((store as any).shopPageBlocks).toEqual(saved);
  });

  it("hydrates collections during refetch", async () => {
    apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/erp/collections") {
        return {
          items: [{
            id: 9,
            slug: "skin-care-set",
            name: { ar: "مجموعة عناية", en: "Care Collection" },
            description: { ar: "وصف", en: "Description" },
            imagePath: "/uploads/collection.png",
            price: 120,
            originalTotal: 150,
            categoryId: 5,
            items: [
              { variantId: 11, qty: 1 },
              { variantId: 12, qty: 1 }
            ],
            stock: 3,
            status: "active",
            visibility: "visible",
            createdAt: "",
            updatedAt: ""
          }]
        };
      }
      if (path === "/api/erp/sales") {
        return { summary: { totalOrders: 0, totalUnitsSold: 0, totalRevenue: 0 }, productTotals: [], variantTotals: [], orders: [] };
      }
      return { items: [] };
    });

    const { getStore } = await import("@/infrastructure/store");
    const store = getStore();

    await store.refetch();

    expect((store as any).collections).toHaveLength(1);
  });

  it("refetches when the window regains focus so stock stays current after storefront orders", async () => {
    let productFetchCount = 0;
    apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/erp/products") {
        productFetchCount += 1;
        return {
          items: [{
            id: 1,
            sku: "SKU-1",
            slug: "product-1",
            name: { ar: "منتج", en: "Product" },
            status: "active",
            categoryId: 5,
            variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock: productFetchCount === 1 ? 2 : 0 }]
          }]
        };
      }
      if (path === "/api/erp/sales") {
        return { summary: { totalOrders: 0, totalUnitsSold: 0, totalRevenue: 0 }, productTotals: [], variantTotals: [], orders: [] };
      }
      return { items: [] };
    });

    const { getStore } = await import("@/infrastructure/store");
    const store = getStore();

    store.ensureLoaded();
    await flush();

    expect(store.products[0]?.variants[0]?.stock).toBe(2);

    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 61_000);
    window.dispatchEvent(new Event("focus"));
    await flush();

    expect(store.products[0]?.variants[0]?.stock).toBe(0);
    // One focus event refetches once through the current store only; the products endpoint being fetched exactly twice proves no stale listener added a third.
    expect(apiGet.mock.calls.filter(([path]) => path === "/api/erp/products")).toHaveLength(2);
  });

  it("skips the focus refetch when the data was loaded less than a minute ago", async () => {
    apiGet.mockImplementation(async (path: string) => (
      path === "/api/erp/sales"
        ? { summary: { totalOrders: 0, totalUnitsSold: 0, totalRevenue: 0 }, productTotals: [], variantTotals: [], orders: [] }
        : { items: [] }
    ));

    const { getStore } = await import("@/infrastructure/store");
    const store = getStore();

    store.ensureLoaded();
    await flush();

    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 59_000);
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();

    expect(apiGet.mock.calls.filter(([path]) => path === "/api/erp/products")).toHaveLength(1);
  });

  it("does not refetch when the session silently renews the token for the same user", async () => {
    apiGet.mockImplementation(async (path: string) => (
      path === "/api/erp/sales"
        ? { summary: { totalOrders: 0, totalUnitsSold: 0, totalRevenue: 0 }, productTotals: [], variantTotals: [], orders: [] }
        : { items: [] }
    ));

    const { getStore } = await import("@/infrastructure/store");
    const store = getStore();

    store.ensureLoaded();
    await flush();

    // refreshAdminSession sets the new token, then the same user as a fresh object.
    authTokenListeners.forEach((listener) => listener("renewed-access-token"));
    authUserListeners.forEach((listener) => listener(structuredClone(adminAuthUser)));
    await flush();

    expect(apiGet.mock.calls.filter(([path]) => path === "/api/erp/products")).toHaveLength(1);
    expect(store.loaded).toBe(true);
  });

  it("refetches after an admin access token is restored on tab reload", async () => {
    let restored = false;
    apiGet.mockImplementation(async (path: string) => {
      if (!restored) {
        throw new Error(`API 401 ${path}`);
      }
      if (path === "/api/erp/products") {
        return {
          items: [{
            id: 1,
            sku: "SKU-1",
            slug: "product-1",
            name: { ar: "منتج", en: "Product" },
            status: "active",
            categoryId: 5,
            variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock: 2 }]
          }]
        };
      }
      if (path === "/api/erp/sales") {
        return { summary: { totalOrders: 0, totalUnitsSold: 0, totalRevenue: 0 }, productTotals: [], variantTotals: [], orders: [] };
      }
      return { items: [] };
    });

    const { getStore } = await import("@/infrastructure/store");
    const store = getStore();

    store.ensureLoaded();
    await flush();

    expect(store.products).toHaveLength(0);
    expect(store.error).toBe("API 401 /api/erp/products");

    restored = true;
    authTokenListeners.forEach((listener) => listener("restored-access-token"));
    await flush();

    expect(store.products).toHaveLength(1);
    expect(store.error).toBeNull();
    expect(apiGet.mock.calls.filter(([path]) => path === "/api/erp/products")).toHaveLength(2);
  });

  it("waits for admin auth hydration before the initial ERP fetch on tab reload", async () => {
    adminAuthHydrated = false;

    apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/erp/products") {
        return {
          items: [{
            id: 1,
            sku: "SKU-1",
            slug: "product-1",
            name: { ar: "منتج", en: "Product" },
            status: "active",
            categoryId: 5,
            variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock: 2 }]
          }]
        };
      }
      if (path === "/api/erp/sales") {
        return { summary: { totalOrders: 0, totalUnitsSold: 0, totalRevenue: 0 }, productTotals: [], variantTotals: [], orders: [] };
      }
      return { items: [] };
    });

    const { getStore } = await import("@/infrastructure/store");
    const store = getStore();

    store.ensureLoaded();
    await flush();

    expect(apiGet).not.toHaveBeenCalled();
    expect(store.loading).toBe(false);
    expect(store.loaded).toBe(false);

    authTokenListeners.forEach((listener) => listener("restored-access-token"));
    await flush();

    expect(apiGet).not.toHaveBeenCalled();

    authHydrationListeners.forEach((listener) => listener(true));
    await flush();

    expect(store.products).toHaveLength(1);
    expect(store.error).toBeNull();
    expect(apiGet).toHaveBeenCalledTimes(8);
  });

  it("preloads only datasets allowed by the current staff permissions", async () => {
    adminAuthUser = {
      name: "Staff User",
      email: "staff@capella.test",
      role: "staff",
      permissionKeys: ["dashboard.read", "advices.read", "sales.read"]
    };

    apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/erp/advices") return { items: [] };
      if (path === "/api/erp/sales") return { summary: { totalOrders: 0, totalUnitsSold: 0, totalRevenue: 0 }, productTotals: [], variantTotals: [], orders: [] };
      throw new Error(`Unexpected path ${path}`);
    });

    const { getStore } = await import("@/infrastructure/store");
    const store = getStore();

    store.ensureLoaded();
    await flush();

    expect(apiGet.mock.calls.map(([path]) => path)).toEqual([
      "/api/erp/advices",
      "/api/erp/sales"
    ]);
    expect(store.loaded).toBe(true);
    expect(store.error).toBeNull();
  });

  it("applies permission changes on the next protected interaction without re-login", async () => {
    adminAuthUser = {
      name: "Staff User",
      email: "staff@capella.test",
      role: "staff",
      permissionKeys: ["advices.read"]
    };

    apiGet
      .mockResolvedValueOnce({ items: [] })
      .mockResolvedValueOnce({ items: [] })
      .mockResolvedValueOnce({ summary: { totalOrders: 0, totalUnitsSold: 0, totalRevenue: 0 }, productTotals: [], variantTotals: [], orders: [] });

    const { getStore } = await import("@/infrastructure/store");
    const store = getStore();

    store.ensureLoaded();
    await flush();

    expect(apiGet.mock.calls.map(([path]) => path)).toEqual(["/api/erp/advices"]);

    adminAuthUser = {
      name: "Staff User",
      email: "staff@capella.test",
      role: "staff",
      permissionKeys: ["advices.read", "sales.read"]
    };
    authUserListeners.forEach((listener) => listener(adminAuthUser));
    await flush();

    expect(apiGet.mock.calls.map(([path]) => path)).toEqual([
      "/api/erp/advices",
      "/api/erp/advices",
      "/api/erp/sales"
    ]);
    expect(store.error).toBeNull();
  });

  it("keeps unrelated authorized datasets when one staff preload request fails", async () => {
    adminAuthUser = {
      name: "Staff User",
      email: "staff@capella.test",
      role: "staff",
      permissionKeys: ["advices.read", "sales.read"]
    };

    apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/erp/advices") {
        return {
          items: [{
            id: 1,
            title: { ar: "نصيحة", en: "Advice" },
            description: { ar: "وصف", en: "Description" },
            videoUrl: "https://instagram.com/capella",
            status: "active",
            sortOrder: 1,
            createdAt: "",
            updatedAt: ""
          }]
        };
      }
      if (path === "/api/erp/sales") {
        throw new Error("API 403 /api/erp/sales");
      }
      throw new Error(`Unexpected path ${path}`);
    });

    const { getStore } = await import("@/infrastructure/store");
    const store = getStore();

    await store.refetch();

    expect(store.advices).toHaveLength(1);
    expect(store.loaded).toBe(true);
    expect(store.error).toBe("API 403 /api/erp/sales");
  });
});
