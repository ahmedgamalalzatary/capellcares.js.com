import { createElement, Suspense } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => cleanup());

const apiGet = vi.fn();

// The free add-ons panel loads its own data; it is left out of these page plumbing tests.
vi.mock("@/features/addons/components/item-addons-panel", () => ({ ItemAddonsPanel: () => null }));
vi.mock("@/infrastructure/api/client", () => ({
  api: { get: (path: string) => apiGet(path) }
}));

vi.mock("@/components/shell/admin-shell", () => ({
  AdminShell: ({ children }: any) => createElement("div", null, children)
}));

const mockedUseAdminAuth = vi.fn(() => ({
  user: { name: "Admin User", email: "admin@capella.test", role: "admin", permissionKeys: ["collections.read", "collections.update"] },
  hydrated: true,
  logout: vi.fn()
}));

vi.mock("@/components/providers/admin-auth", () => ({
  useAdminAuth: () => mockedUseAdminAuth()
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  }
}));

let capturedProps: any = null;
vi.mock("@/features/collections/components/collection-form", () => ({
  CollectionForm: (props: any) => {
    capturedProps = props;
    return createElement("div", { "data-testid": "collection-form" });
  }
}));

const storeState = {
  collections: [
    {
      id: 4,
      slug: "skin-care-set",
      name: { ar: "مجموعة عناية", en: "Skin Care Set" },
      description: { ar: "وصف", en: "Description" },
      imagePath: "/uploads/collection.jpg",
      price: 250,
      originalTotal: 320,
      categoryId: 11,
      items: [{ id: 41, variantId: 101, qty: 1 }],
      stock: 3,
      status: "active" as const,
      visibility: "visible" as const,
      createdAt: "",
      updatedAt: ""
    }
  ],
  products: [
    {
      id: 10,
      sku: "P10",
      slug: "cleanser",
      name: { ar: "غسول", en: "Cleanser" },
      description: { ar: "", en: "" },
      ingredients: { ar: "", en: "" },
      howToUse: { ar: "", en: "" },
      warnings: { ar: "", en: "" },
      keywords: [],
      buyingPrice: 10,
      imagePath: "",
      media: [],
      status: "active" as const,
      isNew: false,
      isBestseller: false,
      categoryId: 11,
      variants: [{ id: 101, productId: 10, size: "100ml", price: 120, stock: 5, sortOrder: 1 }],
      createdAt: "",
      updatedAt: ""
    }
  ],
  offers: [
    { id: 8, slug: "offer-8", name: { ar: "عرض", en: "Offer" }, status: "active", deletedAt: null }
  ],
  categories: [
    { id: 11, parentId: null, slug: "skin-care", name: { ar: "العناية بالبشرة", en: "Skin Care" }, isLeaf: true }
  ],
  loaded: true,
  error: null
};

vi.mock("@/infrastructure/store", () => ({
  useStore: (selector: any) => selector(storeState)
}));

import EditCollectionPage from "@/app/collections/[id]/edit/page";

describe("EditCollectionPage data plumbing", () => {
  it("shows a 403 state for staff without collections.update", async () => {
    apiGet.mockResolvedValue({ relatedItems: [] });
    mockedUseAdminAuth.mockReturnValue({
      user: { name: "Staff User", email: "staff@capella.test", role: "staff", permissionKeys: ["collections.read"] },
      hydrated: true,
      logout: vi.fn()
    });

    await act(async () => {
      render(
        createElement(
          Suspense,
          { fallback: null },
          createElement(EditCollectionPage, { params: Promise.resolve({ id: "4" }) })
        )
      );
    });

    expect(screen.getByText("غير مصرح")).toBeInTheDocument();
    expect(screen.getByText("لا تملكين صلاحية تعديل المجموعات.")).toBeInTheDocument();
  });

  it("fetches existing related links and passes them plus options to the form", async () => {
    capturedProps = null;
    mockedUseAdminAuth.mockReturnValue({
      user: { name: "Admin User", email: "admin@capella.test", role: "admin", permissionKeys: ["collections.read", "collections.update"] },
      hydrated: true,
      logout: vi.fn()
    });
    apiGet.mockResolvedValueOnce({ relatedItems: [{ type: "offer", id: 8 }] });

    await act(async () => {
      render(
        createElement(
          Suspense,
          { fallback: null },
          createElement(EditCollectionPage, { params: Promise.resolve({ id: "4" }) })
        )
      );
    });

    await screen.findByTestId("collection-form");
    await waitFor(() => {
      expect(capturedProps?.initial?.relatedItems).toEqual([{ type: "offer", id: 8 }]);
    });

    expect(apiGet).toHaveBeenCalledWith("/api/erp/collections/4");
    expect(capturedProps.mode).toBe("edit");
    expect(capturedProps.initial.id).toBe(4);
    expect(capturedProps.relatedOptions).toEqual([
      { type: "product", id: 10, name: { ar: "غسول", en: "Cleanser" }, slug: "cleanser" },
      { type: "offer", id: 8, name: { ar: "عرض", en: "Offer" }, slug: "offer-8" },
      { type: "collection", id: 4, name: { ar: "مجموعة عناية", en: "Skin Care Set" }, slug: "skin-care-set" }
    ]);
  });

  it("renders the form in safe mode when existing related links fail to load", async () => {
    capturedProps = null;
    mockedUseAdminAuth.mockReturnValue({
      user: { name: "Admin User", email: "admin@capella.test", role: "admin", permissionKeys: ["collections.read", "collections.update"] },
      hydrated: true,
      logout: vi.fn()
    });
    apiGet.mockRejectedValueOnce(new Error("boom"));

    await act(async () => {
      render(
        createElement(
          Suspense,
          { fallback: null },
          createElement(EditCollectionPage, { params: Promise.resolve({ id: "4" }) })
        )
      );
    });

    await waitFor(() => {
      expect(screen.getByText(/تعذر تحميل العناصر المرتبطة/)).toBeInTheDocument();
    });
    expect(screen.getByTestId("collection-form")).toBeInTheDocument();
    expect(capturedProps.initial.id).toBe(4);
    expect(capturedProps.initial.relatedItems).toBeUndefined();
    expect(capturedProps.relatedItemsAvailable).toBe(false);
  });
});
