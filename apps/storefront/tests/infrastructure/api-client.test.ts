import { afterEach, describe, expect, it, vi } from "vitest";

describe("storefront api client", () => {
  it("preserves the API recovery code for localized checkout errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 409,
      json: async () => ({ message: "Review the shipping quote", code: "SHIPPING_QUOTE_CHANGED" }) }));
    const { submitCheckout } = await import("@/infrastructure/api/client");
    await expect(submitCheckout(checkoutInput, null)).rejects.toMatchObject({ code: "SHIPPING_QUOTE_CHANGED" });
  });
  it("reads shipping activation without caching an inactive result", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ enabled: false, addresses: [] }) });
    vi.stubGlobal("fetch", fetch);
    const client = await import("@/infrastructure/api/client");
    expect(typeof (client as any).fetchCheckoutShipping).toBe("function");
    await expect((client as any).fetchCheckoutShipping()).resolves.toEqual({ enabled: false, addresses: [] });
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/checkout/shipping"), expect.objectContaining({ cache: "no-store" }));
  });
  const checkoutInput = {
    fullName: "Capella User",
    phone: "01012345678",
    email: "user@capella.test",
    governorate: "Cairo",
    cityArea: "Nasr City",
    addressLine: "Main Street",
    buildingApartment: "10",
    paymentMethod: "cod" as const,
    items: [{ type: "product" as const, variantId: 4, qty: 1 }]
  };
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("returns an empty offers list when the API connection fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    const { fetchOffers } = await import("@/infrastructure/api/client");

    await expect(fetchOffers({ lang: "ar" })).resolves.toEqual([]);
  });

  it("returns null for offer detail when the API connection fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    const { fetchOfferBySlug } = await import("@/infrastructure/api/client");

    await expect(fetchOfferBySlug("bundle-1", { lang: "ar" })).resolves.toBeNull();
  });

  it("rethrows connection failures when throwOnError is set (so Ask Capella shows an error, not 'no results')", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    const { fetchProducts } = await import("@/infrastructure/api/client");

    await expect(fetchProducts({ q: "oil", lang: "en", throwOnError: true })).rejects.toThrow(TypeError);
  });

  it("still swallows connection failures by default", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    const { fetchProducts } = await import("@/infrastructure/api/client");

    await expect(fetchProducts({ q: "oil", lang: "en" })).resolves.toEqual([]);
  });

  it("filters malformed products instead of throwing when normalizeProduct hits ensureNumericId", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          items: [
            {
              id: 9,
              categoryId: 3,
              imagePath: null,
              hoverImagePath: null,
              media: [],
              variants: [],
              status: "active"
            },
            {
              id: undefined,
              categoryId: null,
              imagePath: null,
              hoverImagePath: null,
              media: [],
              variants: [],
              status: "active"
            }
          ]
        })
      })
    );

    const { fetchProducts } = await import("@/infrastructure/api/client");

    await expect(fetchProducts({ lang: "en", throwOnError: true })).resolves.toMatchObject([{ id: 9, categoryId: 3 }]);
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining("Failed to normalize product payload"),
      expect.objectContaining({
        error: expect.any(Error),
        product: expect.objectContaining({ categoryId: null })
      })
    );
  });

  it("refreshes and retries customer order requests when the access token expires", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ accessToken: "fresh-token" })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ items: [{ id: 5, orderCode: "ORD-5" }] })
      }));

    const { fetchCustomerOrders } = await import("@/infrastructure/api/client");

    await expect(fetchCustomerOrders("expired-token")).resolves.toEqual([{ id: 5, orderCode: "ORD-5" }]);

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("/api/v1/orders"),
      expect.objectContaining({
        headers: expect.objectContaining({ authorization: "Bearer expired-token" })
      })
    );
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("/api/v1/auth/refresh"),
      expect.objectContaining({ method: "POST", credentials: "include" })
    );
    expect(fetch).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("/api/v1/orders"),
      expect.objectContaining({
        headers: expect.objectContaining({ authorization: "Bearer fresh-token" })
      })
    );
  });

  it("never replays an authenticated checkout after a 401", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ message: "Expired" }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ accessToken: "fresh-token" }) })
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ id: 8, orderCode: "ORD-8", paymentStatus: "pending" })
      }));

    const { submitCheckout } = await import("@/infrastructure/api/client");
    await expect(submitCheckout(checkoutInput, "expired-token")).rejects.toThrow("Expired");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("sends a stable idempotency key with a Paymob checkout request", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true, status: 201,
      json: async () => ({ kind: "paymob_redirect", checkoutId: "checkout_abc",
        checkoutUrl: "https://eg.checkout.paymob.com/?test=1", expiresAt: "2026-09-11T12:30:00.000Z" })
    }));
    const { submitCheckout } = await import("@/infrastructure/api/client");
    const result = await submitCheckout({ ...checkoutInput, paymentMethod: "paymob" }, null,
      { idempotencyKey: "11111111-1111-4111-8111-111111111111" });
    expect(result?.kind).toBe("paymob_redirect");
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/v1/checkout"),
      expect.objectContaining({ headers: expect.objectContaining({
        "idempotency-key": "11111111-1111-4111-8111-111111111111"
      }) }));
  });

  it("loads only server-confirmed payment methods for checkout", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true,
      json: async () => ({ available: true, methods: ["card", "wallet"] }) }));
    const { fetchPaymobMethods } = await import("@/infrastructure/api/client");
    await expect(fetchPaymobMethods()).resolves.toEqual({ available: true, methods: ["card", "wallet"] });
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/v1/payments/paymob/methods"),
      expect.anything());
  });

  it("retrieves local checkout status without trusting the provider redirect", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true,
      json: async () => ({ checkoutId: "checkout_abc", status: "completed", order: { id: 7, orderCode: "CAP-7" } }) }));
    const { fetchCheckoutStatus } = await import("@/infrastructure/api/client");
    await expect(fetchCheckoutStatus("checkout_abc")).resolves.toMatchObject({ status: "completed",
      order: { orderCode: "CAP-7" } });
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/v1/checkout/checkout_abc/status"),
      expect.anything());
  });

  it("retries a failed Paymob attempt with a single non-replayed POST", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 201,
      json: async () => ({ kind: "paymob_redirect", checkoutId: "checkout_abc",
        checkoutUrl: "https://eg.checkout.paymob.com/?next=1", expiresAt: "2026-09-11T12:30:00.000Z" }) }));
    const { retryPaymobCheckout } = await import("@/infrastructure/api/client");
    await expect(retryPaymobCheckout("checkout_abc")).resolves.toMatchObject({ kind: "paymob_redirect" });
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/v1/checkout/checkout_abc/retry"),
      expect.objectContaining({ method: "POST" }));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("never replays a Paymob retry after a 401", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 401,
      json: async () => ({ message: "Expired" }) }));
    const { retryPaymobCheckout } = await import("@/infrastructure/api/client");
    await expect(retryPaymobCheckout("checkout_abc")).rejects.toThrow("Expired");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not retry the token that just received a 401 when refresh is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ message: "Expired" }) })
      .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({ message: "Unavailable" }) }));

    const authApi = await import("@/infrastructure/session/auth-provider.api");
    authApi.setCurrentAccessToken("expired-token");
    const { fetchCustomerOrders } = await import("@/infrastructure/api/client");

    await expect(fetchCustomerOrders("expired-token")).rejects.toThrow("Authentication refresh unavailable");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("distinguishes a transient refresh failure from a rejected session", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockRejectedValueOnce(new TypeError("network down")));

    const { fetchCustomerOrders } = await import("@/infrastructure/api/client");

    await expect(fetchCustomerOrders("expired-token")).rejects.toThrow("Authentication refresh unavailable");
  });

  it("never submits a signed-in checkout as guest when no access token is available", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network down")));
    const { submitCheckout } = await import("@/infrastructure/api/client");
    await expect(submitCheckout(checkoutInput, null, { requireAuthentication: true })).rejects.toThrow(
      "Authentication required"
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/v1/auth/refresh"), expect.anything());
  });

  it("does not retry a checkout after the signed-in account changes", async () => {
    let releaseCheckout!: (response: unknown) => void;
    const firstCheckout = new Promise((resolve) => { releaseCheckout = resolve; });
    vi.stubGlobal("fetch", vi.fn()
      .mockImplementationOnce(() => firstCheckout)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          accessToken: "customer-b-token",
          user: { id: 2, name: "Customer B", email: "b@capella.test" }
        })
      }));

    const authApi = await import("@/infrastructure/session/auth-provider.api");
    authApi.setCurrentAccessToken("customer-a-token");
    const { submitCheckout } = await import("@/infrastructure/api/client");
    const pending = submitCheckout(checkoutInput, "customer-a-token", { requireAuthentication: true });

    await authApi.loginRequest("b@capella.test", "password");
    releaseCheckout({ ok: false, status: 401, json: async () => ({ message: "Expired" }) });

    await expect(pending).rejects.toThrow("Expired");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("discards a successful authenticated checkout response after the account changes", async () => {
    let releaseCheckout!: (response: unknown) => void;
    const firstCheckout = new Promise((resolve) => { releaseCheckout = resolve; });
    vi.stubGlobal("fetch", vi.fn()
      .mockImplementationOnce(() => firstCheckout)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          accessToken: "customer-b-token",
          user: { id: 2, name: "Customer B", email: "b@capella.test" }
        })
      }));

    const authApi = await import("@/infrastructure/session/auth-provider.api");
    authApi.setCurrentAccessToken("customer-a-token");
    const { submitCheckout } = await import("@/infrastructure/api/client");
    const pending = submitCheckout(checkoutInput, "customer-a-token", { requireAuthentication: true });

    await authApi.loginRequest("b@capella.test", "password");
    releaseCheckout({
      ok: true,
      status: 201,
      json: async () => ({ id: 8, orderCode: "ORDER-A", paymentStatus: "pending" })
    });

    await expect(pending).rejects.toThrow("Authentication session changed");
  });

  it("surfaces authenticated order connection failures", async () => {
    const failure = new TypeError("network down");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(failure));
    const { fetchCustomerOrders } = await import("@/infrastructure/api/client");

    await expect(fetchCustomerOrders("token")).rejects.toBe(failure);
  });

  it("keeps a main category's Arabic and English shop pictures as full media URLs", async () => {
    const { normalizeCategory } = await import("@/infrastructure/api/client/normalizers");
    const category = normalizeCategory({
      id: 1, parentId: null, slug: "body", name: { ar: "الجسم", en: "Body" },
      enShopImagePath: "/uploads/en.jpg", arShopImagePath: null
    } as any);
    expect(category.enShopImagePath).toMatch(/^https?:\/\/.+\/uploads\/en\.jpg$/);
    expect(category.arShopImagePath).toBeNull();
  });
});
