import { createElement } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const upsertProduct = vi.fn().mockResolvedValue(undefined);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() })
}));

vi.mock("@/infrastructure/store", () => ({
  getStore: () => ({ upsertProduct })
}));

vi.mock("@/shared/components/forms/editor-form-parts", () => ({
  BilingualEditorField: () => createElement("div"),
  BilingualNameFields: () => createElement("div"),
}));

vi.mock("@/shared/components/forms/entity-media-upload", () => ({
  ProductMediaUpload: () => createElement("div")
}));



vi.mock("@/shared/components/forms/related-items-field", () => ({
  RelatedItemsField: () => createElement("div")
}));

vi.mock("@/shared/components/forms/category-picker", () => ({
  CategoryPicker: () => createElement("div")
}));



import { ProductForm } from "@/features/products/components/product-form";

const KEYWORDS_LABEL = "كلمات مفتاحية";

const initial = {
  id: 1,
  sku: "P1",
  slug: "aloe-vera",
  name: { ar: "لوشن للجسم برائحة الصبار", en: "Aloe Vera" },
  description: { ar: "", en: "" },
  ingredients: { ar: "", en: "" },
  howToUse: { ar: "", en: "" },
  warnings: { ar: "", en: "" },
  keywords: ["lotion", "aloe vera"],
  buyingPrice: 10,
  imagePath: "/uploads/aloe.png",
  hoverImagePath: "",
  media: [{ type: "image" as const, arUrl: null, enUrl: "/uploads/aloe.png" }],
  status: "inactive" as const,
  isNew: false,
  isBestseller: false,
  categoryId: 2,
  offerIds: [],
  variants: [{ id: 11, productId: 1, size: "200ml", price: 50, stock: 5, sortOrder: 1, discount: null }],
  createdAt: "",
  updatedAt: "",
  deletedAt: null
};

function renderForm() {
  render(createElement(ProductForm, { mode: "edit" as const, initial: initial as any, categories: [] }));
  return screen.getByLabelText(KEYWORDS_LABEL);
}

afterEach(() => {
  cleanup();
  upsertProduct.mockClear();
});

describe("product form keywords field", () => {

  it("still splits the comma-separated list into keywords on save", async () => {
    const field = renderForm();

    fireEvent.change(field, {
      target: { value: "لوشن, لوشن للجسم, تعطير الجسم, lotion, aloe vera, body lotion" }
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "حفظ التعديلات" }));
    });

    expect(upsertProduct).toHaveBeenCalledTimes(1);
    expect(upsertProduct.mock.calls[0]![0].keywords).toEqual([
      "لوشن",
      "لوشن للجسم",
      "تعطير الجسم",
      "lotion",
      "aloe vera",
      "body lotion"
    ]);
  });

  it("trims entries and drops blanks from the comma-separated list", async () => {
    const field = renderForm();

    fireEvent.change(field, { target: { value: " لوشن , , ترطيب " } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "حفظ التعديلات" }));
    });

    expect(upsertProduct.mock.calls[0]![0].keywords).toEqual([
      "لوشن",
      "ترطيب"
    ]);
  });

  it("is a multi-line box, so a long list stays readable on a phone", () => {
    const field = renderForm();

    expect(field.tagName).toBe("TEXTAREA");
  });

  it("splits on new lines and on the Arabic comma too", async () => {
    const field = renderForm();

    fireEvent.change(field, { target: { value: "ترطيب، جسم\nلوشن، lotion" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "حفظ التعديلات" }));
    });

    expect(upsertProduct.mock.calls[0]![0].keywords).toEqual(["ترطيب", "جسم", "لوشن", "lotion"]);
  });
});
