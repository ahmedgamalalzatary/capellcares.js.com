import { createElement } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reorderCategories = vi.fn().mockResolvedValue(undefined);

vi.mock("@/shell/admin-shell", () => ({
  AdminShell: ({ children, actions }: any) => createElement("div", null, actions, children)
}));

vi.mock("@/features/auth/admin-auth", () => ({
  useAdminAuth: () => ({
    user: {
      name: "Admin User",
      email: "admin@capella.test",
      role: "admin",
      permissionKeys: ["categories.read", "categories.create", "categories.update", "categories.soft_delete"]
    },
    hydrated: true,
    logout: vi.fn()
  })
}));

vi.mock("next/link", () => ({
  default: (props: any) => {
    const { children, href, ...rest } = props;
    return createElement("a", { href, ...rest }, children);
  }
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const storeState = vi.hoisted(() => ({
  loaded: true,
  categories: [
    { id: 1, parentId: null, slug: "body-care", sortOrder: 2, name: { ar: "العناية بالجسم", en: "Body Care" }, isLeaf: false, deletedAt: null },
    { id: 2, parentId: null, slug: "skin-care", sortOrder: 1, name: { ar: "العناية بالبشرة", en: "Skin Care" }, isLeaf: false, deletedAt: null },
    { id: 3, parentId: 2, slug: "serums", sortOrder: 1, name: { ar: "سيروم", en: "Serums" }, isLeaf: true, deletedAt: null },
    { id: 4, parentId: 2, slug: "cleansers", sortOrder: 2, name: { ar: "منظفات", en: "Cleansers" }, isLeaf: true, deletedAt: null }
  ],
  products: []
}));

vi.mock("@/infrastructure/store", () => ({
  useStore: (selector: any) => selector(storeState),
  getStore: () => ({ softDeleteCategory: vi.fn(), reorderCategories })
}));

import { CategoriesScreen } from "@/features/categories/screens/categories-screen";

beforeEach(() => {
  reorderCategories.mockClear();
});

describe("CategoriesScreen", () => {
  it("reorders root categories and saves the full sibling order", async () => {
    render(createElement(CategoriesScreen));

    const bodyRow = screen.getByTestId("category-row-1");
    fireEvent.click(within(bodyRow).getByRole("button", { name: "تحريك لأعلى" }));
    fireEvent.click(screen.getByRole("button", { name: "حفظ ترتيب الأقسام" }));

    await waitFor(() => expect(reorderCategories).toHaveBeenCalledWith({ parentId: null, ids: [1, 2] }));
  });

  it("keeps the ancestor chain while filtering and disables reordering", () => {
    render(createElement(CategoriesScreen));

    fireEvent.change(screen.getByPlaceholderText("ابحثي باسم القسم…"), { target: { value: "سيروم" } });

    expect(screen.getByText("سيروم")).toBeInTheDocument();
    expect(screen.getByText("العناية بالبشرة")).toBeInTheDocument();
    expect(screen.queryByText("العناية بالجسم")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "تحريك لأعلى" })).not.toBeInTheDocument();
  });
});
