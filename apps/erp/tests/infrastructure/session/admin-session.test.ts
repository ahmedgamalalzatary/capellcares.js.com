import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getAdminAccessToken,
  getAdminAuthUser,
  invalidateAdminSession,
  isAdminAuthHydrated,
  setAdminAccessToken,
  setAdminAuthHydrated,
  setAdminAuthUser,
  setAdminRefreshRunner,
  subscribeAdminAccessToken,
  subscribeAdminSessionInvalidation
} from "@/infrastructure/session/admin-session";

function jwt(expSeconds: number) {
  return `header.${btoa(JSON.stringify({ exp: expSeconds }))}.signature`;
}

afterEach(() => {
  setAdminAccessToken(null);
  setAdminAuthHydrated(false);
  setAdminAuthUser(null);
  setAdminRefreshRunner(null);
  vi.useRealTimers();
});

describe("admin session", () => {
  it("owns the token, hydration and user with one notifying setter each", () => {
    const tokens: Array<string | null> = [];
    const unsubscribe = subscribeAdminAccessToken((token) => tokens.push(token));

    setAdminAccessToken("first-token");
    expect(getAdminAccessToken()).toBe("first-token");
    setAdminAccessToken(null);
    expect(getAdminAccessToken()).toBeNull();
    expect(tokens).toEqual(["first-token", null]);

    setAdminAuthHydrated(true);
    expect(isAdminAuthHydrated()).toBe(true);

    const user = { name: "Staff", email: "staff@capella.test", role: "staff" as const, permissionKeys: ["orders.read"] };
    setAdminAuthUser(user);
    expect(getAdminAuthUser()).toBe(user);

    unsubscribe();
  });

  it("clears the token and user and notifies invalidation once", () => {
    const invalidations = vi.fn();
    const tokens: Array<string | null> = [];
    const unsubscribeInvalidation = subscribeAdminSessionInvalidation(invalidations);
    const unsubscribeToken = subscribeAdminAccessToken((token) => tokens.push(token));

    setAdminAccessToken("access-token");
    setAdminAuthUser({ name: "Staff", email: "staff@capella.test", role: "staff", permissionKeys: [] });

    invalidateAdminSession();

    expect(getAdminAccessToken()).toBeNull();
    expect(getAdminAuthUser()).toBeNull();
    expect(invalidations).toHaveBeenCalledTimes(1);
    expect(tokens.at(-1)).toBeNull();

    unsubscribeInvalidation();
    unsubscribeToken();
  });

  it("runs the transport refresh shortly before expiry and cancels it on sign-out", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const run = vi.fn();
    setAdminRefreshRunner(run);

    setAdminAccessToken(jwt(Math.floor(Date.now() / 1000) + 120));
    vi.advanceTimersByTime(59_000);
    expect(run).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2_000);
    expect(run).toHaveBeenCalledTimes(1);

    setAdminAccessToken(null);
    vi.advanceTimersByTime(600_000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
