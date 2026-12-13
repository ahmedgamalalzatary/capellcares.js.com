const reviewPage = {
  summary: { averageRating: 4.5, reviewCount: 1, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 } },
  items: [
    {
      id: 1,
      firstName: "Sara",
      rating: 5,
      comment: "Excellent",
      createdAt: "2026-08-01T00:00:00.000Z",
      verifiedPurchase: true
    }
  ],
  pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 }
};

const media = [
  { type: "image", arUrl: "/uploads/serum-ar-1.jpg", enUrl: "/uploads/serum-en-1.jpg" },
  { type: "image", arUrl: "/uploads/serum-ar-2.jpg", enUrl: "/uploads/serum-en-2.jpg" }
];

const variants = [{ id: 11, productId: 1, size: "30ml", price: 100, stock: 10, sortOrder: 1, discount: null }];

export const products = [
  {
    id: 1,
    sku: "SKU-1",
    slug: "serum",
    name: { en: "Serum", ar: "سيروم" },
    description: { en: "A serum", ar: "سيروم" },
    ingredients: { en: "", ar: "" },
    howToUse: { en: "", ar: "" },
    warnings: { en: "", ar: "" },
    keywords: ["serum"],
    buyingPrice: 40,
    price: 100,
    stock: 10,
    imagePath: "/uploads/serum-en-1.jpg",
    hoverImagePath: null,
    media,
    status: "active",
    isNew: true,
    isBestseller: true,
    categoryId: 1,
    variants,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    reviewData: reviewPage
  },
  {
    id: 2,
    sku: "SKU-2",
    slug: "lotion",
    name: { en: "Lotion", ar: "لوشن" },
    description: { en: "A lotion", ar: "لوشن" },
    ingredients: { en: "", ar: "" },
    howToUse: { en: "", ar: "" },
    warnings: { en: "", ar: "" },
    keywords: ["lotion"],
    buyingPrice: 30,
    price: 80,
    stock: 8,
    imagePath: "/uploads/lotion-en.jpg",
    hoverImagePath: null,
    media: [{ type: "image", arUrl: "/uploads/lotion-ar.jpg", enUrl: "/uploads/lotion-en.jpg" }],
    status: "active",
    isNew: true,
    isBestseller: false,
    categoryId: 1,
    variants: [{ id: 21, productId: 2, size: "200ml", price: 80, stock: 8, sortOrder: 1, discount: null }],
    createdAt: "2026-02-01T00:00:00.000Z",
    updatedAt: "2026-02-01T00:00:00.000Z"
  },
  {
    id: 4,
    sku: "SKU-4",
    slug: "cream",
    name: { en: "Cream", ar: "كريم" },
    description: { en: "A cream", ar: "كريم" },
    ingredients: { en: "", ar: "" },
    howToUse: { en: "", ar: "" },
    warnings: { en: "", ar: "" },
    keywords: ["cream"],
    buyingPrice: 35,
    price: 90,
    stock: 7,
    imagePath: "/uploads/cream-en.jpg",
    hoverImagePath: null,
    media: [{ type: "image", arUrl: "/uploads/cream-ar.jpg", enUrl: "/uploads/cream-en.jpg" }],
    status: "active",
    isNew: false,
    isBestseller: true,
    categoryId: 1,
    variants: [{ id: 41, productId: 4, size: "100ml", price: 90, stock: 7, sortOrder: 1, discount: null }],
    createdAt: "2026-04-01T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z"
  },
  {
    id: 5,
    sku: "SKU-5",
    slug: "mist",
    name: { en: "Mist", ar: "بخاخ" },
    description: { en: "A mist", ar: "بخاخ" },
    ingredients: { en: "", ar: "" },
    howToUse: { en: "", ar: "" },
    warnings: { en: "", ar: "" },
    keywords: ["mist"],
    buyingPrice: 25,
    price: 70,
    stock: 9,
    imagePath: "/uploads/mist-en.jpg",
    hoverImagePath: null,
    media: [{ type: "image", arUrl: "/uploads/mist-ar.jpg", enUrl: "/uploads/mist-en.jpg" }],
    status: "active",
    isNew: false,
    isBestseller: true,
    categoryId: 1,
    variants: [{ id: 51, productId: 5, size: "150ml", price: 70, stock: 9, sortOrder: 1, discount: null }],
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z"
  },
  {
    id: 6,
    sku: "SKU-6",
    slug: "balm",
    name: { en: "Balm", ar: "بلسم" },
    description: { en: "A balm", ar: "بلسم" },
    ingredients: { en: "", ar: "" },
    howToUse: { en: "", ar: "" },
    warnings: { en: "", ar: "" },
    keywords: ["balm"],
    buyingPrice: 20,
    price: 60,
    stock: 11,
    imagePath: "/uploads/balm-en.jpg",
    hoverImagePath: null,
    media: [{ type: "image", arUrl: "/uploads/balm-ar.jpg", enUrl: "/uploads/balm-en.jpg" }],
    status: "active",
    isNew: false,
    isBestseller: true,
    categoryId: 1,
    variants: [{ id: 61, productId: 6, size: "50ml", price: 60, stock: 11, sortOrder: 1, discount: null }],
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z"
  },
  {
    id: 3,
    sku: "SKU-3",
    slug: "oil",
    name: { en: "Oil", ar: "زيت" },
    description: { en: "An oil", ar: "زيت" },
    ingredients: { en: "", ar: "" },
    howToUse: { en: "", ar: "" },
    warnings: { en: "", ar: "" },
    keywords: ["oil"],
    buyingPrice: 50,
    price: 120,
    stock: 6,
    imagePath: "/uploads/oil-en.jpg",
    hoverImagePath: null,
    media: [{ type: "image", arUrl: "/uploads/oil-ar.jpg", enUrl: "/uploads/oil-en.jpg" }],
    status: "active",
    isNew: false,
    isBestseller: true,
    categoryId: 1,
    variants: [{ id: 31, productId: 3, size: "50ml", price: 120, stock: 6, sortOrder: 1, discount: null }],
    createdAt: "2026-03-01T00:00:00.000Z",
    updatedAt: "2026-03-01T00:00:00.000Z"
  }
];

export const categories = [
  {
    id: 1,
    parentId: null,
    slug: "skin-care",
    name: { en: "Skin Care", ar: "العناية بالبشرة" },
    imagePath: "/uploads/category.jpg",
    enShopImagePath: "/uploads/category-en.jpg",
    arShopImagePath: "/uploads/category-ar.jpg",
    isLeaf: true,
    hasProducts: true,
    sortOrder: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    deletedAt: null
  }
];

export const shopLayout = {
  items: [
    { id: 1, type: "category_tiles", categoryId: null, mediaSection: null, sortOrder: 1 },
    { id: 2, type: "bestsellers", categoryId: null, mediaSection: null, sortOrder: 2 },
    { id: 3, type: "new", categoryId: null, mediaSection: null, sortOrder: 3 }
  ]
};
