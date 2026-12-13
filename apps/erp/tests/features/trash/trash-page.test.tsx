import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hardDeleteProduct = vi.fn();
const hardDeleteCategory = vi.fn();
const hardDeleteOffer = vi.fn();
const hardDeleteCollection = vi.fn();
const restoreProduct = vi.fn();
const restoreCategory = vi.fn();
const restoreOffer = vi.fn();
const restoreCollection = vi.fn();
const { apiGet, apiPost, apiDel, showErrorToast } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiDel: vi.fn(),
  showErrorToast: vi.fn()
}));
const useAdminAuth = vi.fn(() => ({
  user: {
    name: "Admin User",
    email: "admin@capella.test",
    role: "admin" as "admin" | "staff",
    permissionKeys: [
      "trash.read",
      "products.restore",
      "products.permanent_delete",
      "categories.restore",
      "categories.permanent_delete",
      "offers.restore",
      "offers.permanent_delete",
      "collections.restore",
      "collections.permanent_delete"
    ]
  }
}));

vi.mock("@/components/shell/admin-shell", () => ({
  AdminShell: ({ children }: any) => createElement("div", null, children)
}));

vi.mock("@/components/providers/admin-auth", () => ({
  useAdminAuth: () => useAdminAuth()
}));

vi.mock("@/infrastructure/api/client", () => ({ api: { get: apiGet, post: apiPost, del: apiDel } }));
vi.mock("@/shared/lib/errors", () => ({ showErrorToast }));

vi.mock("@/infrastructure/store", () => ({
  useStore: (selector: any) => selector({
    products: [{
      id: 7,
      sku: "SKU-7",
      slug: "p7",
      name: { ar: "منتج محذوف", en: "Deleted Product" },
      description: { ar: "", en: "" },
      ingredients: { ar: "", en: "" },
      howToUse: { ar: "", en: "" },
      warnings: { ar: "", en: "" },
      keywords: [],
      buyingPrice: 0,
      imagePath: "",
      status: "inactive",
      isNew: false,
      isBestseller: false,
      categoryId: 1,
      variants: [],
      createdAt: "",
      updatedAt: "",
      deletedAt: "2026-05-20T00:00:00Z"
    }],
    categories: [{
      id: 3,
      parentId: null,
      slug: "cat",
      name: { ar: "قسم محذوف", en: "Deleted Category" },
      isLeaf: true,
      deletedAt: "2026-05-20T00:00:00Z"
    }],
    offers: [{
      id: 5,
      name: { ar: "عرض محذوف", en: "Deleted Offer" },
      deletedAt: "2026-05-20T00:00:00Z"
    }],
    collections: [{
      id: 9,
      name: { ar: "مجموعة محذوفة", en: "Deleted Collection" },
      deletedAt: "2026-05-20T00:00:00Z"
    }]
  }),
  getStore: () => ({
    hardDeleteProduct,
    hardDeleteCategory,
    hardDeleteOffer,
    hardDeleteCollection,
    restoreProduct,
    restoreCategory,
    restoreOffer,
    restoreCollection
  })
}));

import TrashPage from "@/app/trash/page";

const openMenu = (label: string) => fireEvent.pointerDown(screen.getByRole("button", { name: label }));
const openTab = (name: RegExp) => fireEvent.click(screen.getByRole("tab", { name }));

describe("TrashPage hard delete", () => {
  beforeEach(() => {
    hardDeleteProduct.mockReset();
    hardDeleteCategory.mockReset();
    hardDeleteOffer.mockReset();
    hardDeleteCollection.mockReset();
    restoreProduct.mockReset();
    restoreCategory.mockReset();
    restoreOffer.mockReset();
    restoreCollection.mockReset();
    apiGet.mockReset();
    apiPost.mockReset();
    apiDel.mockReset();
    showErrorToast.mockReset();
    apiGet.mockResolvedValue({
      items: [{ id: 11, customerName: "Sara Ali", customerEmail: "sara@test", entityType: "product", entityId: 7, entityName: { ar: "غسول", en: "Cleanser" }, orderId: 3, orderCode: "CAP-3", rating: 5, comment: "ممتاز", status: "active", deletedAt: "2026-08-01T00:00:00Z", createdAt: "2026-07-30T00:00:00Z" }],
      pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 }
    });
    apiPost.mockResolvedValue({ ok: true });
    apiDel.mockResolvedValue({ ok: true });
    useAdminAuth.mockReturnValue({
      user: {
        name: "Admin User",
        email: "admin@capella.test",
        role: "admin",
        permissionKeys: [
          "trash.read",
          "products.restore",
          "products.permanent_delete",
          "categories.restore",
          "categories.permanent_delete",
          "offers.restore",
          "offers.permanent_delete",
          "collections.restore",
          "collections.permanent_delete"
        ]
      }
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("remembers the open tab in the address", () => {
    render(<TrashPage />);
    openTab(/العروض/);
    expect(window.location.search).toBe("?tab=offers");
    cleanup();
    window.history.replaceState(null, "", "/trash");
    render(<TrashPage />);
    expect(screen.getByRole("tab", { name: /العروض/ })).toHaveAttribute("aria-selected", "true");
  });

  it("shows a deleted product's English name, never its SKU", () => {
    render(createElement(TrashPage));
    expect(screen.getByText("Deleted Product")).toBeInTheDocument();
    expect(screen.queryByText("SKU-7")).not.toBeInTheDocument();
  });

  it("offers permanent delete on the products tab", async () => {
    render(createElement(TrashPage));
    openMenu("إجراءات منتج محذوف");
    expect(await screen.findByRole("menuitem", { name: /حذف نهائي/ })).toBeInTheDocument();
  });

  it("opens a confirmation modal and does nothing when cancelled", async () => {
    render(createElement(TrashPage));

    openMenu("إجراءات منتج محذوف");
    fireEvent.click(await screen.findByRole("menuitem", { name: /حذف نهائي/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(/تأكيد الحذف النهائي/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "إلغاء" }));
    expect(hardDeleteProduct).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("calls hardDeleteProduct when the modal confirm button is clicked", async () => {
    hardDeleteProduct.mockResolvedValue(undefined);
    render(createElement(TrashPage));

    openMenu("إجراءات منتج محذوف");
    fireEvent.click(await screen.findByRole("menuitem", { name: /حذف نهائي/ }));
    fireEvent.click(screen.getByRole("button", { name: "حذف نهائي" }));
    expect(hardDeleteProduct).toHaveBeenCalledWith(7);
  });

  it("offers permanent delete on the categories tab when permission is present", async () => {
    render(createElement(TrashPage));
    openTab(/الأقسام/);
    openMenu("إجراءات قسم محذوف");
    expect(await screen.findByRole("menuitem", { name: /حذف نهائي/ })).toBeInTheDocument();
  });

  it("calls hardDeleteCategory when the categories modal confirm button is clicked", async () => {
    hardDeleteCategory.mockResolvedValue(undefined);
    render(createElement(TrashPage));

    openTab(/الأقسام/);
    openMenu("إجراءات قسم محذوف");
    fireEvent.click(await screen.findByRole("menuitem", { name: /حذف نهائي/ }));
    fireEvent.click(screen.getByRole("button", { name: "حذف نهائي" }));
    expect(hardDeleteCategory).toHaveBeenCalledWith(3);
  });

  it("offers permanent delete on the offers tab when permission is present", async () => {
    render(createElement(TrashPage));
    openTab(/العروض/);
    openMenu("إجراءات عرض محذوف");
    expect(await screen.findByRole("menuitem", { name: /حذف نهائي/ })).toBeInTheDocument();
  });

  it("calls hardDeleteOffer when the offers modal confirm button is clicked", async () => {
    hardDeleteOffer.mockResolvedValue(undefined);
    render(createElement(TrashPage));

    openTab(/العروض/);
    openMenu("إجراءات عرض محذوف");
    fireEvent.click(await screen.findByRole("menuitem", { name: /حذف نهائي/ }));
    fireEvent.click(screen.getByRole("button", { name: "حذف نهائي" }));
    expect(hardDeleteOffer).toHaveBeenCalledWith(5);
  });

  it("restores a deleted product from the products tab", async () => {
    restoreProduct.mockResolvedValue(undefined);
    render(createElement(TrashPage));

    openMenu("إجراءات منتج محذوف");
    fireEvent.click(await screen.findByRole("menuitem", { name: /استعادة/ }));

    expect(restoreProduct).toHaveBeenCalledWith(7);
  });

  it("restores a deleted category from the categories tab", async () => {
    restoreCategory.mockResolvedValue(undefined);
    render(createElement(TrashPage));

    openTab(/الأقسام/);
    openMenu("إجراءات قسم محذوف");
    fireEvent.click(await screen.findByRole("menuitem", { name: /استعادة/ }));

    expect(restoreCategory).toHaveBeenCalledWith(3);
  });

  it("restores a deleted offer from the offers tab", async () => {
    restoreOffer.mockResolvedValue(undefined);
    render(createElement(TrashPage));

    openTab(/العروض/);
    openMenu("إجراءات عرض محذوف");
    fireEvent.click(await screen.findByRole("menuitem", { name: /استعادة/ }));

    expect(restoreOffer).toHaveBeenCalledWith(5);
  });

  it("restores collections from a dedicated trash tab", async () => {
    restoreCollection.mockResolvedValue(undefined);
    render(createElement(TrashPage));

    openTab(/المجموعات/);
    openMenu("إجراءات مجموعة محذوفة");
    fireEvent.click(await screen.findByRole("menuitem", { name: /استعادة/ }));

    expect(restoreCollection).toHaveBeenCalledWith(9);
  });

  it("permanently deletes collections from a dedicated trash tab", async () => {
    hardDeleteCollection.mockResolvedValue(undefined);
    render(createElement(TrashPage));

    openTab(/المجموعات/);
    openMenu("إجراءات مجموعة محذوفة");
    fireEvent.click(await screen.findByRole("menuitem", { name: /حذف نهائي/ }));
    fireEvent.click(screen.getByRole("button", { name: "حذف نهائي" }));

    expect(hardDeleteCollection).toHaveBeenCalledWith(9);
  });

  it("shows the specific order-history reason when permanent deletion is blocked", async () => {
    showErrorToast.mockReturnValue("لا يمكن الحذف النهائي لأن العنصر مرتبط بطلبات سابقة.");
    hardDeleteCollection.mockRejectedValue(Object.assign(new Error("API 409"), {
      status: 409,
      body: { reason: "linked-to-orders" }
    }));
    render(createElement(TrashPage));

    openTab(/المجموعات/);
    openMenu("إجراءات مجموعة محذوفة");
    fireEvent.click(await screen.findByRole("menuitem", { name: /حذف نهائي/ }));
    fireEvent.click(screen.getByRole("button", { name: "حذف نهائي" }));

    expect(await screen.findByText("لا يمكن الحذف النهائي لأن العنصر مرتبط بطلبات سابقة.")).toBeInTheDocument();
  });

  it("shows the specific dependency reason when category permanent deletion is blocked", async () => {
    const message = "لا يمكن حذف القسم نهائيًا لأنه ما زال مرتبطًا بأقسام أو منتجات أو عروض أو مجموعات.";
    showErrorToast.mockReturnValue(message);
    hardDeleteCategory.mockRejectedValue(Object.assign(new Error("API 409"), {
      status: 409,
      body: { reason: "linked-entities" }
    }));
    render(createElement(TrashPage));

    openTab(/الأقسام/);
    openMenu("إجراءات قسم محذوف");
    fireEvent.click(await screen.findByRole("menuitem", { name: /حذف نهائي/ }));
    fireEvent.click(screen.getByRole("button", { name: "حذف نهائي" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it("hides restore and permanent-delete actions when trash access lacks the underlying module permission", () => {
    useAdminAuth.mockReturnValue({
      user: {
        name: "Restricted Staff",
        email: "staff@capella.test",
        role: "staff",
        permissionKeys: ["trash.read"]
      }
    });

    render(createElement(TrashPage));

    expect(screen.queryByRole("button", { name: /استعادة/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /حذف نهائي/ })).not.toBeInTheDocument();

    openTab(/الأقسام/);
    expect(screen.queryByRole("button", { name: /استعادة/ })).not.toBeInTheDocument();

    openTab(/العروض/);
    expect(screen.queryByRole("button", { name: /استعادة/ })).not.toBeInTheDocument();
  });

  it("does not request deleted reviews without trash read permission", async () => {
    useAdminAuth.mockReturnValue({
      user: {
        name: "Review Staff",
        email: "review-staff@capella.test",
        role: "staff",
        permissionKeys: ["reviews.read"]
      }
    });

    render(createElement(TrashPage));

    expect(screen.getByText(/لا تملكين صلاحية الوصول/)).toBeInTheDocument();
    await waitFor(() => expect(apiGet).not.toHaveBeenCalled());
  });

  it("restores reviews from a dedicated trash tab", async () => {
    render(createElement(TrashPage));

    expect(apiGet).not.toHaveBeenCalled();
    openTab(/التقييمات/);
    expect(await screen.findByText("غسول — Sara Ali")).toBeInTheDocument();
    openMenu("إجراءات غسول — Sara Ali");
    fireEvent.click(await screen.findByRole("menuitem", { name: /استعادة/ }));
    expect(apiPost).toHaveBeenCalledWith("/api/erp/reviews/11/restore");
  });

  it("permanently deletes reviews from the dedicated trash tab", async () => {
    render(createElement(TrashPage));

    openTab(/التقييمات/);
    expect(await screen.findByText("غسول — Sara Ali")).toBeInTheDocument();
    openMenu("إجراءات غسول — Sara Ali");
    fireEvent.click(await screen.findByRole("menuitem", { name: /حذف نهائي/ }));
    fireEvent.click(screen.getByRole("button", { name: "حذف نهائي" }));
    expect(apiDel).toHaveBeenCalledWith("/api/erp/reviews/11/permanent");
  });

  it("pages through deleted reviews on the server", async () => {
    apiGet
      .mockResolvedValueOnce({
        items: [{ id: 11, customerName: "Sara Ali", customerEmail: "sara@test", entityType: "product", entityId: 7, entityName: { ar: "غسول", en: "Cleanser" }, orderId: 3, orderCode: "CAP-3", rating: 5, comment: "ممتاز", status: "active", deletedAt: "2026-08-01T00:00:00Z", createdAt: "2026-07-30T00:00:00Z" }],
        pagination: { page: 1, pageSize: 20, total: 21, totalPages: 2 }
      })
      .mockResolvedValueOnce({
        items: [{ id: 12, customerName: "Mona Said", customerEmail: "mona@test", entityType: "offer", entityId: 9, entityName: { ar: "عرض قديم", en: "Older offer" }, orderId: 4, orderCode: "CAP-4", rating: 4, comment: "جيد", status: "inactive", deletedAt: "2026-07-01T00:00:00Z", createdAt: "2026-06-30T00:00:00Z" }],
        pagination: { page: 2, pageSize: 20, total: 21, totalPages: 2 }
      });

    render(createElement(TrashPage));

    openTab(/التقييمات/);
    expect(await screen.findByText("غسول — Sara Ali")).toBeInTheDocument();
    expect(apiGet).toHaveBeenCalledWith("/api/erp/reviews?deleted=true&page=1");
    fireEvent.click(screen.getByRole("button", { name: "الصفحة 2" }));
    expect(await screen.findByText("عرض قديم — Mona Said")).toBeInTheDocument();
    expect(apiGet).toHaveBeenLastCalledWith("/api/erp/reviews?deleted=true&page=2");
  });

  it("shows loading and request errors on the reviews trash tab", async () => {
    let rejectRequest!: (error: Error) => void;
    apiGet.mockReturnValueOnce(new Promise((_resolve, reject) => { rejectRequest = reject; }));
    render(createElement(TrashPage));

    openTab(/التقييمات/);
    expect(screen.getByRole("status")).toBeInTheDocument();
    rejectRequest(new Error("trash failed"));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(showErrorToast).toHaveBeenCalledWith(expect.any(Error), expect.any(String));
  });

  it("keeps a deleted review visible and surfaces restore failures", async () => {
    apiPost.mockRejectedValueOnce(new Error("restore failed"));
    render(createElement(TrashPage));

    openTab(/التقييمات/);
    expect(await screen.findByText(/Sara Ali/)).toBeInTheDocument();
    openMenu("إجراءات غسول — Sara Ali");
    fireEvent.click(await screen.findByRole("menuitem", { name: /استعادة/ }));

    await waitFor(() => expect(showErrorToast).toHaveBeenCalledWith(expect.any(Error), expect.any(String)));
    expect(screen.getByText(/Sara Ali/)).toBeInTheDocument();

    openMenu("إجراءات غسول — Sara Ali");
    fireEvent.click(await screen.findByRole("menuitem", { name: /حذف نهائي/ }));
    expect(screen.getByRole("dialog")).not.toHaveTextContent("تعذر استعادة التقييم");
  });
});
