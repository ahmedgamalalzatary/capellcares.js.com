import type { Advice, Announcement, Category, Collection, EntityMedia, Offer, Product, ShopPageBlock, ShopPageBuiltInBlockType } from "@capella/shared";

export type Listener = () => void;
export type CategoryUpsertInput = Omit<Category, "id"> & { id?: number };

export type PaymobReconciliationItem = {
  checkoutId: string;
  customerName: string;
  customerEmail: string;
  amountCents: number;
  currency: string;
  environment: "test" | "live";
  paymobOrderId: string | null;
  paymobTransactionId: string | null;
  reason: string | null;
};

/** A durably received callback parked in review_required, with only safe fields exposed. */
export type PaymobCallbackProblem = {
  callbackId: number;
  checkoutId: string | null;
  customerName: string | null;
  customerEmail: string | null;
  amountCents: number | null;
  currency: string | null;
  environment: "test" | "live" | null;
  paymobOrderId: string | null;
  paymobTransactionId: string | null;
  reason: string | null;
  ageMs: number;
};

export type PaymobReconciliationPayload = {
  items: PaymobReconciliationItem[];
  callbackProblems: PaymobCallbackProblem[];
};

export type SalesBucket = {
  orderCount?: number;
  createdAt: string;
  totalAmount: number;
  unitsSold: number;
  items: Array<{ label: string; productId: number; variantId: number; unitsSold: number }>;
};

export type SalesAnalytics = {
  hourly?: SalesBucket[];
  summary: {
    totalOrders: number;
    totalUnitsSold: number;
    totalRevenue: number;
  };
  productTotals: Array<{
    productId: number;
    productName: string;
    unitsSold: number;
    revenue: number;
  }>;
  variantTotals: Array<{
    variantId: number;
    productId: number;
    productName: string;
    variantLabel: string;
    unitsSold: number;
    revenue: number;
  }>;
  orders: Array<{
    orderId: number;
    orderCode: string;
    paymentStatus: "pending" | "accepted" | "denied";
    totalAmount: number;
    unitsSold: number;
    createdAt: string;
    items: Array<{ label: string; productId: number; variantId: number; unitsSold: number }>;
  }>;
};
export type ProductApiShape = {
  id: number;
  sku?: string;
  slug?: string;
  name?: { ar?: string; en?: string };
  arName?: string;
  enName?: string;
  description?: { ar?: string; en?: string };
  arDescription?: string | null;
  enDescription?: string | null;
  ingredients?: { ar?: string; en?: string };
  arIngredients?: string | null;
  enIngredients?: string | null;
  howToUse?: { ar?: string; en?: string };
  arHowToUse?: string | null;
  enHowToUse?: string | null;
  warnings?: { ar?: string; en?: string };
  arWarnings?: string | null;
  enWarnings?: string | null;
  keywords?: string[] | string;
  buyingPrice?: number | string;
  imagePath?: string | null;
  hoverImagePath?: string | null;
  arHoverImagePath?: string | null;
  enHoverImagePath?: string | null;
  media?: EntityMedia[];
  youtubeUrl?: string | null;
  status?: "active" | "inactive";
  categoryId?: number | string;
  variants?: Array<{
    id?: number | string;
    productId?: number | string;
    size?: string;
    sizeLabel?: string;
    price?: number | string;
    sellingPrice?: number | string;
    stock?: number | string;
    stockQty?: number | string;
    sortOrder?: number | string;
    discount?: {
      id?: number | string;
      variantId?: number | string;
      type?: "percentage" | "fixed";
      value?: number | string;
      startsAt?: string;
      endsAt?: string;
      status?: "active" | "inactive";
    } | null;
  }>;
  offerIds?: Array<number | string>;
  sortOrder?: number;
  orderings?: Array<{ scopeType?: string; scopeId?: number | null; rank?: number }>;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string | null;
  isNew?: boolean;
  isBestseller?: boolean;
};
export type CategoryApiShape = {
  id: number;
  parentId: number | null;
  slug: string;
  imagePath?: string | null;
  arShopImagePath?: string | null;
  enShopImagePath?: string | null;
  sortOrder?: number;
  createdAt?: string;
  name?: { ar?: string; en?: string };
  arName?: string;
  enName?: string;
  isLeaf?: boolean;
  deletedAt?: string | null;
};

/** One picture as the API takes it. */
export type ShopMediaItemPayload = {
  arImagePath: string | null;
  arMobileImagePath: string | null;
  enImagePath: string | null;
  enMobileImagePath: string | null;
  targetType: string;
  targetId: number | null;
  sortOrder: number;
};

/** One shop page section as the API takes it when the layout is saved. A picture section without an id is a new one. */
export type ShopPageBlockPayload =
  | { type: ShopPageBuiltInBlockType }
  | { type: "category"; categoryId: number }
  | { type: "media"; mediaSectionId: number | null; status: "active" | "inactive"; items: ShopMediaItemPayload[] };

export type ErpStoreSnapshot = {
  products: Product[];
  categories: Category[];
  collections: Collection[];
  offers: Offer[];
  advices: Advice[];
  shopPageBlocks: ShopPageBlock[];
  announcements: Announcement[];
  announcementBarStatus: "active" | "inactive";
  sales: SalesAnalytics;
  loaded: boolean;
  loading: boolean;
  error: string | null;
};
