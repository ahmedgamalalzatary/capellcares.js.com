import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/shared/lib/errors", () => ({
  showErrorToast: vi.fn()
}));

describe("ERP API client auth invalidation", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("clears ERP auth state when a protected request returns Invalid admin token", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ message: "Invalid admin token" })
    }));
    vi.stubGlobal("fetch", fetchMock);

    const client = await import("@/infrastructure/api/client");
    const session = await import("@/infrastructure/session/admin-session");
    const updates: unknown[] = [];

    session.setAdminAccessToken("access-token");
    session.setAdminAuthUser({
      name: "Staff User",
      email: "staff@capella.test",
      role: "staff",
      permissionKeys: ["orders.read"]
    });
    session.subscribeAdminAuthUser((user) => {
      updates.push(user);
    });

    await expect(client.api.get("/api/erp/orders")).rejects.toThrow("API 401 /api/erp/orders");

    expect(session.getAdminAuthUser()).toBeNull();
    expect(updates.at(-1)).toBeNull();
  });

  it("refreshes and retries ERP requests before invalidating a valid session", async () => {
    const fetchMock = vi.fn(async (input: string) => {
      if (input.endsWith("/api/erp/orders")) {
        const attempt = fetchMock.mock.calls.filter(([url]) => url === input).length;
        if (attempt === 1) {
          return {
            ok: false,
            status: 401,
            json: async () => ({ message: "Invalid admin token" })
          };
        }
        return {
          ok: true,
          json: async () => ({ items: [] })
        };
      }

      return {
        ok: true,
        json: async () => ({
          accessToken: "fresh-admin-token",
          user: {
            name: "Staff User",
            email: "staff@capella.test",
            role: "staff",
            permissionKeys: ["orders.read"]
          }
        })
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = await import("@/infrastructure/api/client");
    const session = await import("@/infrastructure/session/admin-session");

    session.setAdminAccessToken("expired-admin-token");
    session.setAdminAuthUser({
      name: "Staff User",
      email: "staff@capella.test",
      role: "staff",
      permissionKeys: ["orders.read"]
    });

    await expect(client.api.get("/api/erp/orders")).resolves.toEqual({ items: [] });
    expect(session.getAdminAuthUser()).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/erp/auth/refresh"),
      expect.objectContaining({ method: "POST", credentials: "include" })
    );
  });

  it("resolves null for every caller, including joiners, when the refresh itself fails", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("network down");
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = await import("@/infrastructure/api/client");

    const [first, second] = await Promise.all([
      client.refreshAdminSession(),
      client.refreshAdminSession()
    ]);

    expect(first).toBeNull();
    expect(second).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends both upload helpers to the /api/erp/uploads endpoint", async () => {
    const fetchMock = vi.fn(async (input: string) => {
      void input;
      return {
        ok: true,
        status: 200,
        json: async () => ({ url: "/uploads/x.png", path: "x.png", fileName: "x.png" })
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = await import("@/infrastructure/api/client");
    const file = { name: "x.png", type: "image/png", arrayBuffer: async () => new ArrayBuffer(0) } as unknown as File;

    await client.api.uploadImage(file, "products.create");
    await client.api.uploadMedia(file, "products.update");

    const uploadCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/api/erp/uploads"));
    expect(uploadCalls).toHaveLength(2);
  });

  it("refreshes and retries when a protected request returns Admin auth required", async () => {
    const fetchMock = vi.fn(async (input: string) => {
      if (input.endsWith("/api/erp/orders")) {
        const attempt = fetchMock.mock.calls.filter(([url]) => url === input).length;
        if (attempt === 1) {
          return {
            ok: false,
            status: 401,
            json: async () => ({ message: "Admin auth required" })
          };
        }
        return {
          ok: true,
          json: async () => ({ items: [] })
        };
      }

      return {
        ok: true,
        json: async () => ({
          accessToken: "fresh-admin-token",
          user: {
            name: "Admin User",
            email: "admin@capella.test",
            role: "admin",
            permissionKeys: ["orders.read"]
          }
        })
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = await import("@/infrastructure/api/client");
    const session = await import("@/infrastructure/session/admin-session");
    session.setAdminAuthHydrated(true);

    await expect(client.api.get("/api/erp/orders")).resolves.toEqual({ items: [] });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/erp/auth/refresh"),
      expect.objectContaining({ method: "POST", credentials: "include" })
    );
  });

  it("waits for the session to be restored on a fresh load instead of sending a request without a token", async () => {
    const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
      if (input.endsWith("/api/erp/auth/refresh")) {
        return {
          ok: true,
          json: async () => ({
            accessToken: "fresh-admin-token",
            user: { name: "Admin User", email: "admin@capella.test", role: "admin", permissionKeys: [] }
          })
        };
      }
      const authorized = new Headers(init?.headers).get("authorization") === "Bearer fresh-admin-token";
      return authorized
        ? { ok: true, json: async () => ({ items: [] }) }
        : { ok: false, status: 401, json: async () => ({ message: "Admin auth required" }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = await import("@/infrastructure/api/client");

    // The page asks for data before the auth provider starts restoring the session (children's effects run first).
    const orders = client.api.get("/api/erp/orders");
    const products = client.api.get("/api/erp/products");
    const restored = client.refreshAdminSession();

    await expect(Promise.all([orders, products, restored])).resolves.toEqual([{ items: [] }, { items: [] }, "fresh-admin-token"]);
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls.filter((url) => url.endsWith("/api/erp/auth/refresh"))).toHaveLength(1);
    expect(urls.filter((url) => url.endsWith("/api/erp/orders"))).toHaveLength(1);
    expect(urls.filter((url) => url.endsWith("/api/erp/products"))).toHaveLength(1);
  });

  it("does not refresh a second time when the session could not be restored on a fresh load", async () => {
    const fetchMock = vi.fn(async (input: string) => input.endsWith("/api/erp/auth/refresh")
      ? { ok: false, status: 401, json: async () => ({ message: "Session expired" }) }
      : { ok: false, status: 401, json: async () => ({ message: "Admin auth required" }) });
    vi.stubGlobal("fetch", fetchMock);

    const client = await import("@/infrastructure/api/client");

    await expect(client.api.get("/api/erp/orders")).rejects.toThrow("API 401 /api/erp/orders");
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/api/erp/auth/refresh"))).toHaveLength(1);
  });

  it("does not refresh first once the session is known, signed in or not", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ items: [] }) }));
    vi.stubGlobal("fetch", fetchMock);

    const client = await import("@/infrastructure/api/client");
    const session = await import("@/infrastructure/session/admin-session");
    session.setAdminAuthHydrated(true);

    await client.api.get("/api/erp/orders");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
