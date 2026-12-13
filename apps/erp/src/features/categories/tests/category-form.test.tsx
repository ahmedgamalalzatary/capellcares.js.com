import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { toastError, uploadImage } = vi.hoisted(() => ({ toastError: vi.fn(), uploadImage: vi.fn() }));
const push = vi.fn();
const upsertCategory = vi.fn().mockResolvedValue(undefined);

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push
  })
}));

vi.mock("sonner", () => ({
  toast: {
    error: toastError,
    success: vi.fn()
  }
}));

vi.mock("@/infrastructure/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/api/client")>();
  return { ...actual, api: { ...actual.api, uploadImage } };
});

vi.mock("@/infrastructure/store", () => ({
  getStore: () => ({
    upsertCategory
  })
}));

import { CategoryForm } from "@/features/categories/components/category-form";
import { normalizeCategory } from "@/infrastructure/store/normalizers";

afterEach(() => {
  cleanup();
  upsertCategory.mockReset();
  upsertCategory.mockResolvedValue(undefined);
  toastError.mockClear();
  push.mockClear();
  uploadImage.mockReset();
});

/** An upload that stays pending until the test resolves it. */
const pendingUpload = () => {
  let resolve!: (value: { url: string }) => void;
  uploadImage.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
  return (url: string) => resolve({ url });
};

const pngFile = () => new File(["x"], "shop.png", { type: "image/png" });

const categories = [
  { id: 1, parentId: null, slug: "hair-care", name: { ar: "العناية بالشعر", en: "Hair Care" }, isLeaf: false, deletedAt: null },
  { id: 2, parentId: 1, slug: "hair-oils", name: { ar: "زيوت الشعر", en: "Hair Oils" }, isLeaf: false, deletedAt: null },
  { id: 3, parentId: 2, slug: "dry-hair", name: { ar: "شعر جاف", en: "Dry Hair" }, isLeaf: true, deletedAt: null }
];

const fillNames = () => {
  const [nameArInput, nameEnInput] = screen.getAllByRole("textbox");
  fireEvent.change(nameArInput!, { target: { value: "قسم جديد" } });
  fireEvent.change(nameEnInput!, { target: { value: "New Category" } });
};

describe("CategoryForm", () => {
  it("shows the category tree as indented options and previews the selected path", () => {
    render(createElement(CategoryForm, { mode: "new", categories }));

    expect(screen.getByRole("option", { name: "العناية بالشعر" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "— زيوت الشعر" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "— — شعر جاف" })).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "3" } });

    expect(screen.getByTestId("category-path")).toHaveTextContent("شعر جاف");
  });

  it("gives a main category Arabic and English shop pictures, a direct child one picture, and deeper ones none", () => {
    render(createElement(CategoryForm, { mode: "new", categories }));

    fillNames();
    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    // No parent = main category: one picture per language for the shop's categories row.
    expect(screen.getByText("الصورة العربية")).toBeInTheDocument();
    expect(screen.getByText("الصورة الإنجليزية")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /السابق/ }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    expect(screen.queryByText("الصورة العربية")).not.toBeInTheDocument();
    expect(screen.getByText("رفع صورة")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /السابق/ }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    expect(screen.getByText("صور القسم متاحة للأقسام الرئيسية والأقسام الفرعية المباشرة فقط.")).toBeInTheDocument();
  });

  it("keeps a main category's shop pictures when saving, and sends no sub-category picture", async () => {
    render(createElement(CategoryForm, {
      mode: "edit",
      categories,
      initial: { ...categories[0]!, imagePath: "/uploads/stale.jpg", enShopImagePath: "/uploads/en.jpg", arShopImagePath: "/uploads/ar.jpg" }
    }));

    fireEvent.click(screen.getAllByRole("button", { name: "حفظ التعديلات" })[0]!);

    await waitFor(() => expect(upsertCategory).toHaveBeenCalled());
    expect(upsertCategory.mock.calls[0]![0]).toMatchObject({
      imagePath: null,
      enShopImagePath: "/uploads/en.jpg",
      arShopImagePath: "/uploads/ar.jpg"
    });
  });

  it("previews and preserves a main category's pictures loaded from the API", async () => {
    const input = {
      id: 1,
      parentId: null,
      slug: "hair-care",
      arName: "العناية بالشعر",
      enName: "Hair Care",
      arShopImagePath: "https://media.example.com/hair-ar.webp",
      enShopImagePath: "https://media.example.com/hair-en.webp",
      isLeaf: false,
      deletedAt: null
    };
    const { container } = render(createElement(CategoryForm, {
      mode: "edit",
      categories,
      initial: normalizeCategory(input)
    }));

    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    expect(Array.from(container.querySelectorAll("img"), (image) => image.getAttribute("src"))).toEqual([
      "https://media.example.com/hair-ar.webp",
      "https://media.example.com/hair-en.webp"
    ]);

    fireEvent.click(screen.getByRole("button", { name: "حفظ التعديلات" }));
    await waitFor(() => expect(upsertCategory).toHaveBeenCalledWith(expect.objectContaining({
      arShopImagePath: "https://media.example.com/hair-ar.webp",
      enShopImagePath: "https://media.example.com/hair-en.webp"
    })));
  });

  it("drops shop pictures once a main category is moved under a parent", async () => {
    render(createElement(CategoryForm, {
      mode: "edit",
      categories,
      initial: { id: 9, parentId: null, slug: "x", name: { ar: "س", en: "X" }, isLeaf: true, deletedAt: null, enShopImagePath: "/uploads/en.jpg", arShopImagePath: "/uploads/ar.jpg" }
    }));

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "1" } });
    fireEvent.click(screen.getAllByRole("button", { name: "حفظ التعديلات" })[0]!);

    await waitFor(() => expect(upsertCategory).toHaveBeenCalled());
    expect(upsertCategory.mock.calls[0]![0]).toMatchObject({ enShopImagePath: null, arShopImagePath: null });
  });
});

describe("CategoryForm shop picture uploads", () => {
  const mainCategory = { id: 9, parentId: null, slug: "x", name: { ar: "س", en: "X" }, isLeaf: true, deletedAt: null, enShopImagePath: null, arShopImagePath: "/uploads/old-ar.jpg" };

  it("blocks saving while a shop picture is uploading, then saves the uploaded picture", async () => {
    const finishUpload = pendingUpload();
    render(createElement(CategoryForm, { mode: "edit", categories, initial: mainCategory }));

    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    fireEvent.change(screen.getByTestId("category-shop-image-ar-input"), { target: { files: [pngFile()] } });

    const saveButton = await screen.findByRole("button", { name: "حفظ التعديلات" });
    await waitFor(() => expect(saveButton).toBeDisabled());
    fireEvent.click(saveButton);
    expect(upsertCategory).not.toHaveBeenCalled();

    finishUpload("/uploads/new-ar.jpg");
    await waitFor(() => expect(saveButton).toBeEnabled());
    fireEvent.click(saveButton);

    await waitFor(() => expect(upsertCategory).toHaveBeenCalledWith(expect.objectContaining({ arShopImagePath: "/uploads/new-ar.jpg" })));
  });

  it("keeps an upload running after leaving the picture step, so a second upload cannot start and the first result still lands", async () => {
    const finishUpload = pendingUpload();
    const { container } = render(createElement(CategoryForm, { mode: "edit", categories, initial: mainCategory }));

    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    fireEvent.change(screen.getByTestId("category-shop-image-ar-input"), { target: { files: [pngFile()] } });
    fireEvent.click(screen.getByRole("button", { name: /السابق/ }));
    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));

    expect(screen.getByTestId("category-shop-image-en-input")).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("جارٍ رفع الصورة…");

    finishUpload("/uploads/new-ar.jpg");
    await waitFor(() => expect(screen.getByTestId("category-shop-image-en-input")).toBeEnabled());
    expect(Array.from(container.querySelectorAll("img"), (image) => image.getAttribute("src"))).toContain("http://localhost:4000/uploads/new-ar.jpg");
  });
});

describe("CategoryForm toast errors", () => {
  it("shows a toast when saving a category fails with a handled API error", async () => {
    upsertCategory.mockRejectedValue(Object.assign(new Error("API 409 /api/erp/categories"), {
      status: 409,
      body: { reason: "category-name-conflict" }
    }));

    render(createElement(CategoryForm, { mode: "new", categories: [] }));

    const [nameArInput, nameEnInput] = screen.getAllByRole("textbox");

    fireEvent.change(nameArInput!, { target: { value: "العناية بالجسم" } });
    fireEvent.change(nameEnInput!, { target: { value: "Body Care" } });
    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    fireEvent.click(screen.getByRole("button", { name: "إنشاء القسم" }));

    await waitFor(() => {
      expect(upsertCategory).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(toastError).toHaveBeenCalledWith("اسم القسم مستخدم بالفعل داخل القسم الأب الحالي. غيّري الاسم أو اختاري قسمًا أبًا مختلفًا.");
    });

    expect(push).not.toHaveBeenCalled();
  });
});
