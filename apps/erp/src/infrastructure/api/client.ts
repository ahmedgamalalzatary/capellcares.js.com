import { resolveApiBase } from "@capella/shared/api/base";
import { showErrorToast } from "@/shared/lib/errors";
import type { AdminAuthUser } from "@/infrastructure/session/types";
import {
  getAdminAccessToken,
  isAdminAuthHydrated,
  invalidateAdminSession,
  setAdminAccessToken,
  setAdminAuthUser,
  setAdminRefreshRunner
} from "@/infrastructure/session/admin-session";

export const API_BASE = resolveApiBase();

export type ErpUploadContext =
  | "products.create"
  | "products.update"
  | "categories.create"
  | "categories.update"
  | "offers.create"
  | "offers.update"
  | "collections.create"
  | "collections.update"
  | "advices.create"
  | "advices.update"
  | "shop_media.update";

let adminRefreshPromise: Promise<string | null> | null = null;

export async function refreshAdminSession(): Promise<string | null> {
  if (adminRefreshPromise) {
    return adminRefreshPromise;
  }

  adminRefreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE}/api/erp/auth/refresh`, {
        method: "POST",
        credentials: "include",
        cache: "no-store"
      });

      if (!response.ok) {
        invalidateAdminSession();
        return null;
      }

      const data = await response.json() as { accessToken?: string | null; user?: AdminAuthUser | null };
      setAdminAccessToken(data.accessToken ?? null);
      setAdminAuthUser(data.user ?? null);
      return data.accessToken ?? null;
    } catch {
      // Never reject: joiners of an in-flight refresh must get the same null result, not a thrown error.
      invalidateAdminSession();
      return null;
    }
  })();

  try {
    return await adminRefreshPromise;
  } finally {
    adminRefreshPromise = null;
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

async function request<T>(path: string, init?: RequestInit, allowRefresh = true): Promise<T> {
  // On a fresh load pages ask for data before the session is restored; join that single refresh instead of
  // sending a token-less request that is refused and retried. If no session could be restored, don't refresh again.
  if (!getAdminAccessToken() && !isAdminAuthHydrated() && !(await refreshAdminSession())) allowRefresh = false;
  const headers = new Headers(init?.headers);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const token = getAdminAccessToken();
  if (token) headers.set("authorization", `Bearer ${token}`);

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    cache: "no-store"
  });
  if (!res.ok) {
    let body: unknown = null;
    try { body = await res.json(); } catch {}
    const message = body && typeof body === "object" && "message" in body ? (body as { message?: unknown }).message : undefined;
    // A request can land before the session is restored, so "Admin auth required" is refreshable too (not only "Invalid admin token").
    if (res.status === 401 && (message === "Invalid admin token" || message === "Admin auth required")) {
      if (allowRefresh) {
        const refreshedToken = await refreshAdminSession();
        if (refreshedToken) {
          return request<T>(path, init, false);
        }
      } else {
        invalidateAdminSession();
      }
    }
    const err = new Error(`API ${res.status} ${path}`) as Error & { status?: number; body?: unknown };
    err.status = res.status;
    err.body = body;
    showErrorToast(err);
    throw err;
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const upload = (file: File, context?: ErpUploadContext) =>
  file.arrayBuffer().then((buffer) =>
    request<{ url: string; path: string; fileName: string }>("/api/erp/uploads", {
      method: "POST",
      headers: context ? { "x-capella-upload-context": context } : undefined,
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.type,
        contentBase64: arrayBufferToBase64(buffer)
      })
    })
  );

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body: body ? JSON.stringify(body) : undefined }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body: body ? JSON.stringify(body) : undefined }),
  del: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  uploadMedia: upload,
  uploadImage: upload
};

setAdminRefreshRunner(() => {
  void refreshAdminSession();
});
