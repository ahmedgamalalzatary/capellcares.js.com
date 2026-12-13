import type { AdminAuthUser } from "./types";

let adminAccessToken: string | null = null;
const adminAccessTokenListeners = new Set<(token: string | null) => void>();
let adminAuthHydrated = false;
const adminAuthHydrationListeners = new Set<(hydrated: boolean) => void>();
let adminAuthUser: AdminAuthUser | null = null;
const adminAuthUserListeners = new Set<(user: AdminAuthUser | null) => void>();
const adminSessionInvalidationListeners = new Set<() => void>();
let adminRefreshTimer: number | null = null;
let refreshRunner: (() => void) | null = null;

function decodeTokenExpiryMs(token: string): number | null {
  try {
    const [, payload] = token.split(".");
    if (!payload) return null;
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const parsed = JSON.parse(atob(normalized)) as { exp?: unknown };
    return typeof parsed.exp === "number" ? parsed.exp * 1000 : null;
  } catch {
    return null;
  }
}

function scheduleAdminRefresh(token: string | null) {
  if (adminRefreshTimer) {
    clearTimeout(adminRefreshTimer);
    adminRefreshTimer = null;
  }
  if (!token || typeof window === "undefined" || !refreshRunner) {
    return;
  }

  const expiryMs = decodeTokenExpiryMs(token);
  if (!expiryMs) {
    return;
  }

  const refreshInMs = Math.max(expiryMs - Date.now() - 60_000, 5_000);
  adminRefreshTimer = window.setTimeout(() => {
    refreshRunner?.();
  }, refreshInMs);
}

/** Lets the transport own refresh orchestration without importing it here (which would create a cycle). */
export function setAdminRefreshRunner(run: (() => void) | null) {
  refreshRunner = run;
  if (run) scheduleAdminRefresh(adminAccessToken);
}

export function getAdminAccessToken() {
  return adminAccessToken;
}

export function setAdminAccessToken(token: string | null) {
  adminAccessToken = token;
  scheduleAdminRefresh(token);
  adminAccessTokenListeners.forEach((listener) => listener(token));
}

export function subscribeAdminAccessToken(listener: (token: string | null) => void) {
  adminAccessTokenListeners.add(listener);
  return () => adminAccessTokenListeners.delete(listener);
}

export function setAdminAuthHydrated(hydrated: boolean) {
  adminAuthHydrated = hydrated;
  adminAuthHydrationListeners.forEach((listener) => listener(hydrated));
}

export function setAdminAuthUser(user: AdminAuthUser | null) {
  adminAuthUser = user;
  adminAuthUserListeners.forEach((listener) => listener(user));
}

export function getAdminAuthUser() {
  return adminAuthUser;
}

export function invalidateAdminSession() {
  if (adminRefreshTimer) {
    clearTimeout(adminRefreshTimer);
    adminRefreshTimer = null;
  }
  setAdminAccessToken(null);
  setAdminAuthUser(null);
  adminSessionInvalidationListeners.forEach((listener) => listener());
}

export function isAdminAuthHydrated() {
  return adminAuthHydrated;
}

export function subscribeAdminAuthHydration(listener: (hydrated: boolean) => void) {
  adminAuthHydrationListeners.add(listener);
  return () => adminAuthHydrationListeners.delete(listener);
}

export function subscribeAdminAuthUser(listener: (user: AdminAuthUser | null) => void) {
  adminAuthUserListeners.add(listener);
  return () => adminAuthUserListeners.delete(listener);
}

export function subscribeAdminSessionInvalidation(listener: () => void) {
  adminSessionInvalidationListeners.add(listener);
  return () => adminSessionInvalidationListeners.delete(listener);
}
