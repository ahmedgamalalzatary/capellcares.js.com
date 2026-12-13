import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/shared/lib/errors", () => ({
  showErrorToast: vi.fn()
}));

describe("AdminAuthProvider session refresh", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shares one in-flight refresh with a concurrent 401 and keeps the user signed in", async () => {
    let resolveRefresh: (value: unknown) => void = () => {};
    const refreshResponse = new Promise((resolve) => {
      resolveRefresh = resolve;
    });
    const user = { name: "Admin User", email: "admin@capella.test", role: "admin", permissionKeys: ["orders.read"] };

    const fetchMock = vi.fn((input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/erp/auth/refresh")) {
        return refreshResponse;
      }
      if (url.endsWith("/api/erp/orders")) {
        if (new Headers(init?.headers).get("authorization") !== "Bearer fresh-admin-token") {
          return Promise.resolve({ ok: false, status: 401, json: async () => ({ message: "Admin auth required" }) });
        }
        return Promise.resolve({ ok: true, json: async () => ({ items: [] }) });
      }
      return Promise.resolve({ ok: true, json: async () => ({}) });
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = await import("@/infrastructure/api/client");
    const session = await import("@/infrastructure/session/admin-session");
    const { AdminAuthProvider } = await import("@/components/providers/admin-auth");

    render(<AdminAuthProvider><div /></AdminAuthProvider>);

    const refreshCalls = () => fetchMock.mock.calls.filter(([candidate]) => String(candidate).includes("/api/erp/auth/refresh"));
    await waitFor(() => {
      expect(refreshCalls()).toHaveLength(1);
    });

    // A protected request made while the provider's refresh is still in flight waits for it instead of being refused.
    const pending = client.api.get("/api/erp/orders");
    resolveRefresh({ ok: true, json: async () => ({ accessToken: "fresh-admin-token", user }) });

    await expect(pending).resolves.toEqual({ items: [] });

    expect(refreshCalls()).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(([candidate]) => String(candidate).endsWith("/api/erp/orders"))).toHaveLength(1);
    expect(session.getAdminAuthUser()).toEqual(user);
  });

  it("signs the user out when the session refresh itself fails", async () => {
    const fetchMock = vi.fn((input: unknown) => {
      const url = String(input);
      if (url.includes("/api/erp/auth/refresh")) {
        return Promise.resolve({ ok: false, status: 401, json: async () => ({ message: "Session expired" }) });
      }
      return Promise.resolve({ ok: true, json: async () => ({}) });
    });
    vi.stubGlobal("fetch", fetchMock);

    const session = await import("@/infrastructure/session/admin-session");
    const { AdminAuthProvider } = await import("@/components/providers/admin-auth");

    render(<AdminAuthProvider><div /></AdminAuthProvider>);

    await waitFor(() => {
      expect(fetchMock.mock.calls.filter(([candidate]) => String(candidate).includes("/api/erp/auth/refresh"))).toHaveLength(1);
    });

    // A refresh that fails leaves nobody signed in.
    await waitFor(() => expect(session.getAdminAuthUser()).toBeNull());
  });

  it("does not retry a failed refresh on every render", async () => {
    const fetchMock = vi.fn((input: unknown) => {
      const url = String(input);
      if (url.includes("/api/erp/auth/refresh")) {
        return Promise.resolve({ ok: false, status: 401, json: async () => ({}) });
      }
      return Promise.resolve({ ok: true, json: async () => ({}) });
    });
    vi.stubGlobal("fetch", fetchMock);

    const session = await import("@/infrastructure/session/admin-session");
    const { AdminAuthProvider } = await import("@/components/providers/admin-auth");

    const view = render(<AdminAuthProvider><div /></AdminAuthProvider>);
    await waitFor(() => expect(session.getAdminAuthUser()).toBeNull());

    view.rerender(<AdminAuthProvider><div /></AdminAuthProvider>);
    view.rerender(<AdminAuthProvider><div /></AdminAuthProvider>);

    const refreshCalls = () => fetchMock.mock.calls.filter(([candidate]) => String(candidate).includes("/api/erp/auth/refresh"));
    expect(refreshCalls()).toHaveLength(1);
  });
});
