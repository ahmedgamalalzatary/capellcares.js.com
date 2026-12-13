import { createElement } from "react";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push
  })
}));

vi.mock("@/infrastructure/store", () => ({
  getStore: () => ({
    upsertCollection: vi.fn().mockResolvedValue(undefined)
  })
}));

vi.mock("@/shared/components/forms/editor-form-parts", () => ({
  BilingualEditorField: () => createElement("div"),
  BilingualNameFields: () => createElement("div"),
}));

vi.mock("@/infrastructure/api/client", () => ({
  API_BASE: "http://localhost:4000",
  api: { uploadMedia: vi.fn().mockResolvedValue({ url: "/uploads/new.png", type: "image" }) }
}));

vi.mock("@/shared/components/forms/related-items-field", () => ({
  RelatedItemsField: () => createElement("div")
}));



import { CollectionForm } from "@/features/collections/components/collection-form";
import { useCollectionForm } from "@/features/collections/hooks/use-collection-form";

afterEach(() => {
  cleanup();
});

function makeVariantProduct(id: number, variantId: number, categoryId: number) {
  return {
    id,
    sku: `P${id}`,
    slug: `product-${id}`,
    name: { ar: `منتج ${id}`, en: `Product ${id}` },
    description: { ar: "", en: "" },
    ingredients: { ar: "", en: "" },
    howToUse: { ar: "", en: "" },
    warnings: { ar: "", en: "" },
    keywords: [],
    buyingPrice: 10,
    imagePath: "",
    media: [],
    hoverImagePath: "",
    status: "active" as const,
    isNew: false,
    isBestseller: false,
    categoryId,
    deletedAt: null,
    variants: [{ id: variantId, productId: id, size: "100ml", price: 50, stock: 5, sortOrder: 1 }],
    createdAt: "",
    updatedAt: ""
  };
}

describe("CollectionForm", () => {
  it("loads the collection media gallery into the shared uploader", () => {
    render(createElement(CollectionForm, {
      mode: "edit",
      initial: {
        id: 1,
        slug: "media-collection",
        name: { ar: "مجموعة", en: "Collection" },
        description: { ar: "", en: "" },
        imagePath: "/uploads/collection.png",
        media: [
          { type: "image", arUrl: null, enUrl: "/uploads/collection.png" },
          { type: "image", arUrl: null, enUrl: "/uploads/collection-detail.png" },
          { type: "video", url: "/uploads/collection-demo.mp4" }
        ],
        price: 100,
        originalTotal: 0,
        categoryId: 1,
        items: [],
        stock: 0,
        status: "active",
        visibility: "visible",
        createdAt: "",
        updatedAt: ""
      },
      categories: [{ id: 1, parentId: null, slug: "root", name: { ar: "قسم", en: "Root" }, isLeaf: false }],
      products: []
    }));

    fireEvent.click(screen.getByTestId("step-media"));

    // The real shared uploader lists one row per saved gallery entry, video last.
    expect(screen.getAllByTestId("collection-media-item")).toHaveLength(3);
    expect(screen.getByTestId("collection-media-video-2")).toHaveAttribute("src", "/uploads/collection-demo.mp4");
    expect(screen.getAllByTestId("collection-media-item")[0].querySelector("img"))
      .toHaveAttribute("src", "/uploads/collection.png");
  });

  it("only offers root categories first, then drills into their children", () => {
    render(createElement(CollectionForm, {
      mode: "new",
      categories: [
        { id: 1, parentId: null, slug: "skin-care", name: { ar: "العناية بالبشرة", en: "Skin Care" }, isLeaf: false, deletedAt: null },
        { id: 2, parentId: 1, slug: "skin-cream", name: { ar: "كريمات", en: "Creams" }, isLeaf: true, deletedAt: null },
        { id: 3, parentId: null, slug: "hair-care", name: { ar: "العناية بالشعر", en: "Hair Care" }, isLeaf: false, deletedAt: null }
      ],
      products: []
    }));

    const categorySelect = screen.getByLabelText("القسم");

    expect(categorySelect).toHaveDisplayValue("اختاري القسم");
    expect(screen.getByRole("option", { name: "العناية بالبشرة" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "العناية بالشعر" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "كريمات" })).not.toBeInTheDocument();

    fireEvent.change(categorySelect, { target: { value: "1" } });

    // A collection's category must be a root, so children are never offered.
    expect(screen.queryByRole("option", { name: "كريمات" })).not.toBeInTheDocument();
  });

  it("lists descendant-category products when the selected category is a parent", () => {
    render(createElement(CollectionForm, {
      mode: "edit",
      initial: {
        id: 1,
        slug: "parent-collection",
        name: { ar: "مجموعة", en: "Collection" },
        description: { ar: "", en: "" },
        imagePath: "/uploads/collection.png",
        price: 100,
        originalTotal: 0,
        categoryId: 1,
        items: [{ variantId: 11, qty: 1 }],
        stock: 0,
        status: "active",
        visibility: "visible",
        createdAt: "",
        updatedAt: "",
        deletedAt: null
      },
      categories: [
        { id: 1, parentId: null, slug: "skin-care", name: { ar: "العناية بالبشرة", en: "Skin Care" }, isLeaf: false, deletedAt: null },
        { id: 2, parentId: 1, slug: "skin-cream", name: { ar: "كريمات", en: "Creams" }, isLeaf: false, deletedAt: null },
        { id: 3, parentId: 2, slug: "dry-skin", name: { ar: "بشرة جافة", en: "Dry Skin" }, isLeaf: true, deletedAt: null }
      ],
      products: [
        {
          id: 10,
          sku: "P10",
          slug: "child-product",
          name: { ar: "غسول", en: "Cleanser" },
          description: { ar: "", en: "" },
          ingredients: { ar: "", en: "" },
          howToUse: { ar: "", en: "" },
          warnings: { ar: "", en: "" },
          keywords: [],
          buyingPrice: 10,
          imagePath: "",
          media: [],
          hoverImagePath: "",
          status: "active",
          isNew: false,
          isBestseller: false,
          categoryId: 3,
          deletedAt: null,
          variants: [{ id: 11, productId: 10, size: "100ml", price: 50, stock: 5, sortOrder: 1 }],
          createdAt: "",
          updatedAt: ""
        }
      ]
    }));

    fireEvent.click(screen.getByTestId("step-bundle"));
    fireEvent.click(screen.getByRole("button", { name: /إضافة منتج/ }));

    expect(screen.getAllByRole("option", { name: "غسول" }).length).toBeGreaterThan(0);
  });

  it("reports that collection items must stay in the selected category tree", async () => {
    const { result } = renderHook(() => useCollectionForm({
      mode: "edit",
      initial: {
        id: 1,
        slug: "mixed-collection",
        name: { ar: "مجموعة", en: "Collection" },
        description: { ar: "", en: "" },
        imagePath: "/uploads/collection.png",
        price: 100,
        originalTotal: 110,
        categoryId: 1,
        items: [
          { id: 1, variantId: 11, qty: 1 },
          { id: 2, variantId: 21, qty: 1 }
        ],
        stock: 0,
        status: "active",
        visibility: "visible",
        createdAt: "",
        updatedAt: "",
        deletedAt: null
      },
      categories: [
        { id: 1, parentId: null, slug: "skin-care", name: { ar: "العناية بالبشرة", en: "Skin Care" }, isLeaf: false, deletedAt: null },
        { id: 2, parentId: 1, slug: "skin-cream", name: { ar: "كريمات", en: "Creams" }, isLeaf: true, deletedAt: null },
        { id: 3, parentId: null, slug: "hair-care", name: { ar: "العناية بالشعر", en: "Hair Care" }, isLeaf: true, deletedAt: null }
      ],
      products: [
        {
          id: 10,
          sku: "P10",
          slug: "skin-product",
          name: { ar: "غسول", en: "Cleanser" },
          description: { ar: "", en: "" },
          ingredients: { ar: "", en: "" },
          howToUse: { ar: "", en: "" },
          warnings: { ar: "", en: "" },
          keywords: [],
          buyingPrice: 10,
          imagePath: "/uploads/skin.png",
          media: [],
          hoverImagePath: "",
          status: "active",
          isNew: false,
          isBestseller: false,
          categoryId: 2,
          deletedAt: null,
          variants: [{ id: 11, productId: 10, size: "100ml", price: 50, stock: 5, sortOrder: 1 }],
          createdAt: "",
          updatedAt: ""
        },
        {
          id: 20,
          sku: "P20",
          slug: "hair-product",
          name: { ar: "زيت شعر", en: "Hair Oil" },
          description: { ar: "", en: "" },
          ingredients: { ar: "", en: "" },
          howToUse: { ar: "", en: "" },
          warnings: { ar: "", en: "" },
          keywords: [],
          buyingPrice: 12,
          imagePath: "/uploads/hair.png",
          media: [],
          hoverImagePath: "",
          status: "active",
          isNew: false,
          isBestseller: false,
          categoryId: 3,
          deletedAt: null,
          variants: [{ id: 21, productId: 20, size: "100ml", price: 60, stock: 5, sortOrder: 1 }],
          createdAt: "",
          updatedAt: ""
        }
      ]
    }));

    await act(async () => {
      const saved = await result.current.save();
      expect(saved).toBe(false);
    });

    expect(result.current.errors.rows).toBe("كل العناصر يجب أن تنتمي إلى القسم المختار أو أقسامه الفرعية");
  });

  it("requires at least two different variants for a collection", async () => {
    const { result } = renderHook(() => useCollectionForm({
      mode: "edit",
      initial: {
        id: 1,
        slug: "single-item",
        name: { ar: "مجموعة", en: "Collection" },
        description: { ar: "", en: "" },
        imagePath: "/uploads/collection.png",
        price: 100,
        originalTotal: 50,
        categoryId: 1,
        items: [{ id: 1, variantId: 11, qty: 1 }],
        stock: 0,
        status: "active",
        visibility: "visible",
        createdAt: "",
        updatedAt: "",
        deletedAt: null
      },
      categories: [
        { id: 1, parentId: null, slug: "skin-care", name: { ar: "العناية بالبشرة", en: "Skin Care" }, isLeaf: false, deletedAt: null }
      ],
      products: [makeVariantProduct(10, 11, 1)]
    }));

    await act(async () => {
      const saved = await result.current.save();
      expect(saved).toBe(false);
    });

    expect(result.current.errors.rows).toBe("أضيفي منتجين مختلفين على الأقل");
  });

  it("rejects the same variant repeated inside a collection", async () => {
    const { result } = renderHook(() => useCollectionForm({
      mode: "edit",
      initial: {
        id: 1,
        slug: "repeated-variant",
        name: { ar: "مجموعة", en: "Collection" },
        description: { ar: "", en: "" },
        imagePath: "/uploads/collection.png",
        price: 100,
        originalTotal: 150,
        categoryId: 1,
        items: [
          { id: 1, variantId: 11, qty: 1 },
          { id: 2, variantId: 11, qty: 1 },
          { id: 3, variantId: 21, qty: 1 }
        ],
        stock: 0,
        status: "active",
        visibility: "visible",
        createdAt: "",
        updatedAt: "",
        deletedAt: null
      },
      categories: [
        { id: 1, parentId: null, slug: "skin-care", name: { ar: "العناية بالبشرة", en: "Skin Care" }, isLeaf: false, deletedAt: null }
      ],
      products: [makeVariantProduct(10, 11, 1), makeVariantProduct(20, 21, 1)]
    }));

    await act(async () => {
      const saved = await result.current.save();
      expect(saved).toBe(false);
    });

    expect(result.current.errors.rows).toBe("لا يمكن تكرار نفس المقاس داخل المجموعة");
  });
});
