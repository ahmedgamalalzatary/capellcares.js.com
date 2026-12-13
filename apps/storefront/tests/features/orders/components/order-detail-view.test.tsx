import { createElement } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDict } from "@capella/shared";

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: any) => createElement("a", { href, ...rest }, children)
}));

const logout = vi.fn();

vi.mock("@/features/auth/state/auth-provider", () => ({
  useAuth: () => ({ user: authUser, hydrated: authHydrated, accessToken, logout })
}));

let accessToken: string | null = "customer-token";
let authUser: { id: number } | null = { id: 1 };
let authHydrated = true;

const { fetchCustomerOrderById, submitReview, cancelCustomerOrder } = vi.hoisted(() => ({
  fetchCustomerOrderById: vi.fn(),
  cancelCustomerOrder: vi.fn(),
  submitReview: vi.fn()
}));

vi.mock("@/infrastructure/api/client", () => ({
  fetchCustomerOrderById,
  cancelCustomerOrder,
  submitReview,
  fetchProducts: () => Promise.resolve([{
    id: 7,
    slug: "body-lotion",
    name: { ar: "لوشن الجسم", en: "Body Lotion" },
    imagePath: "",
    categoryId: 4,
    variants: [{ id: 3 }]
  }]),
  fetchOffers: () => Promise.resolve([]),
  fetchCollections: () => Promise.resolve([]),
  fetchCategories: () => Promise.resolve([{
    id: 4,
    name: { ar: "لوشن الجسم", en: "Body Lotion" }
  }])
}));

import { OrderDetailView } from "@/features/orders/components/order-detail-view";

const dict = {
  common: { loading: "Loading", empty: "Empty", total: "Total", subtotal: "Subtotal", currency: "EGP", size: "Size" },
  itemType: { product: "Product type", offer: "Offer type", collection: "Collection type" },
  cart: { item: "Item", qty: "Qty", price: "Price" },
  checkout: {
    fullName: "Full name",
    phone: "Phone",
    governorate: "Governorate",
    city: "City",
    addressLine: "Address",
    building: "Building",
    notes: "Notes",
    cod: "Cash on Delivery"
  },
  orders: {
    orderCode: "Order",
    paymentStatus: "Payment",
    backToOrders: "Back",
    statusPending: "Pending",
    statusAccepted: "Accepted",
    statusDenied: "Denied",
    placedOn: "Placed on",
    itemsCountOne: "1 item",
    itemsCount: "{n} items",
    deliveryDetails: "Delivery details",
    paymentMethod: "Payment method",
    orderSummary: "Order summary",
    itemsInOrder: "Items in this order",
    unavailableItem: "No longer available",
    loadError: "Could not load your orders. Please try again."
  },
  reviews: {
    writeReview: "Write a review",
    submitted: "Review submitted",
    unavailable: "Available after payment is accepted",
    promptTitle: "How was your purchase?",
    rating: "Rating",
    comment: "Your review",
    commentPlaceholder: "Share your experience",
    submit: "Submit review",
    submitting: "Submitting…",
    dismiss: "Cancel",
    close: "Close",
    validation: "Choose 1–5 stars and write at least 3 characters.",
    submitError: "Could not submit your review. Please try again."
  }
};

beforeEach(() => {
  accessToken = "customer-token";
  authUser = { id: 1 };
  authHydrated = true;
  vi.clearAllMocks();
  logout.mockReset();
  cancelCustomerOrder.mockReset();
  fetchCustomerOrderById.mockResolvedValue({
    id: 12,
    orderCode: "ORDER-12",
    paymentMethod: "cod",
    providerPaymentStatus: null,
    paymentStatus: "accepted",
    totalAmount: 50,
    createdAt: "2026-05-20T10:00:00.000Z",
    fullName: "Capella User",
    phone: "01012345678",
    governorate: "Cairo",
    cityArea: "Nasr City",
    addressLine: "Street 10",
    buildingApartment: "Building 4",
    notes: null,
    items: [{
      id: 20,
      itemType: "product_variant",
      variantId: 3,
      offerId: null,
      collectionId: null,
      qty: 1,
      unitPrice: 50,
      lineTotal: 50,
      snapshotNameAr: "منتج",
      snapshotNameEn: "Product",
      snapshotSizeLabel: "100ml",
      review: { entityType: "product", entityId: 7, state: "eligible" }
    }]
  });
  submitReview.mockResolvedValue({ id: 99 });
});

describe("OrderDetailView reviews", () => {
  it("does not show an empty receipt before the saved authentication session is read", () => {
    accessToken = null; authUser = null; authHydrated = false;
    render(createElement(OrderDetailView, { lang: "en", dict: getDict("en"), orderId: 12 }));
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
    expect(fetchCustomerOrderById).not.toHaveBeenCalled();
  });
  it.each(["en", "ar"] as const)("shows the four customer shipping milestones in %s", async lang => {
    const order = await fetchCustomerOrderById();
    fetchCustomerOrderById.mockResolvedValue({ ...order, fulfillment: { stage: "shipped", status: "active", issue: null, canCancel: false, refundStatus: null, relatedShipments: [] } });
    render(createElement(OrderDetailView, { lang, dict: getDict(lang), orderId: 12 }));
    const labels = lang === "en" ? ["Order placed", "Preparing", "Shipped", "Delivered"] : ["تم الطلب", "جارٍ التجهيز", "تم الشحن", "تم التسليم"];
    for (const label of labels) expect(await screen.findByText(label)).toBeInTheDocument();
    expect(screen.getByText(labels[2]!).closest("li")).toHaveAttribute("aria-current", "step");
    expect(screen.queryByRole("button", { name: lang === "en" ? "Cancel order" : "إلغاء الطلب" })).not.toBeInTheDocument();
  });

  it("shows the promo code the order used and what it saved", async () => {
    const order = await fetchCustomerOrderById();
    fetchCustomerOrderById.mockResolvedValue({ ...order, promoCodeText: "SAVE10", promoDiscountCents: 1500 });
    render(createElement(OrderDetailView, { lang: "en", dict: getDict("en"), orderId: 12 }));
    expect(await screen.findByText(/Promo code \(SAVE10\)/)).toHaveTextContent("15");
  });
  it("keeps a saved login loading while its token is restored", async () => {
    accessToken = null;
    render(createElement(OrderDetailView, { lang: "en", dict: getDict("en"), orderId: 12 }));
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
    expect(screen.queryByText("Empty")).not.toBeInTheDocument();
    expect(fetchCustomerOrderById).not.toHaveBeenCalled();
  });

  it("confirms one cancellation and renders the pending result without claiming a refund", async () => {
    const order = await fetchCustomerOrderById();
    const fulfillment = { stage: "preparing", status: "active", issue: null, canCancel: true, refundStatus: null, relatedShipments: [] };
    fetchCustomerOrderById.mockResolvedValue({ ...order, fulfillment });
    let finish!: (value: unknown) => void;
    cancelCustomerOrder.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    render(createElement(OrderDetailView, { lang: "en", dict: getDict("en"), orderId: 12 }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel order" }));
    expect(cancelCustomerOrder).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
    expect(screen.getByRole("button", { name: "Cancelling…" })).toBeDisabled();
    finish({ ...order, fulfillment: { ...fulfillment, status: "cancellation_pending", canCancel: false } });
    expect(await screen.findByText("Cancellation pending. We are checking your shipment before confirming cancellation.")).toBeInTheDocument();
    expect(screen.queryByText("Refund pending")).not.toBeInTheDocument();
    expect(cancelCustomerOrder).toHaveBeenCalledTimes(1);
    expect(cancelCustomerOrder).toHaveBeenCalledWith(12, "customer-token");
  });

  it("keeps the receipt and offers a retry when cancellation fails", async () => {
    const order = await fetchCustomerOrderById();
    fetchCustomerOrderById.mockResolvedValue({ ...order, fulfillment: { stage: "placed", status: "active", canCancel: true, issue: null, refundStatus: null, relatedShipments: [] } });
    cancelCustomerOrder.mockRejectedValue(new TypeError("connection lost"));
    render(createElement(OrderDetailView, { lang: "ar", dict: getDict("ar"), orderId: 12 }));
    fireEvent.click(await screen.findByRole("button", { name: "إلغاء الطلب" }));
    fireEvent.click(screen.getByRole("button", { name: "تأكيد الإلغاء" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("تعذر تأكيد الإلغاء");
    expect(screen.getByText("ORDER-12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "تأكيد الإلغاء" })).toBeEnabled();
  });

  it("ignores a delayed cancellation response after the signed-in customer changes", async () => {
    const order = await fetchCustomerOrderById();
    fetchCustomerOrderById.mockResolvedValue({ ...order, fulfillment: { stage: "placed", status: "active", canCancel: true, issue: null, refundStatus: null, relatedShipments: [] } });
    let finish!: (value: unknown) => void;
    cancelCustomerOrder.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const view = render(createElement(OrderDetailView, { lang: "en", dict: getDict("en"), orderId: 12 }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel order" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
    accessToken = "customer-b-token";
    fetchCustomerOrderById.mockResolvedValue({ ...order, orderCode: "ORDER-B", fulfillment: null });
    view.rerender(createElement(OrderDetailView, { lang: "en", dict: getDict("en"), orderId: 12 }));
    expect(await screen.findByText("ORDER-B")).toBeInTheDocument();
    finish({ ...order, orderCode: "CANCELLED-ORDER-A", fulfillment: null });
    await waitFor(() => expect(screen.queryByText("CANCELLED-ORDER-A")).not.toBeInTheDocument());
    expect(screen.getByText("ORDER-B")).toBeInTheDocument();
  });

  it("shows returns, exchanges and payment refunds as separate read-only statuses", async () => {
    const order = await fetchCustomerOrderById();
    fetchCustomerOrderById.mockResolvedValue({ ...order, fulfillment: { stage: "delivered", status: "returned", canCancel: false, issue: null, refundStatus: "partially_refunded", relatedShipments: [{ kind: "exchange", status: "in_transit" }] } });
    render(createElement(OrderDetailView, { lang: "en", dict: getDict("en"), orderId: 12 }));
    expect(await screen.findByText("Your parcel was returned. Return and refund statuses are tracked separately.")).toBeInTheDocument();
    expect(screen.getByText("Exchange: In transit")).toBeInTheDocument();
    expect(screen.getByText("Partially refunded")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /request.*return|exchange|refund/i })).not.toBeInTheDocument();
  });


  it("shows the order total in the header metadata and each item's classification", async () => {
    fetchCustomerOrderById.mockResolvedValue({
      ...(await fetchCustomerOrderById()),
      totalAmount: 75
    });

    render(createElement(OrderDetailView, { lang: "en", dict, orderId: 12 }));

    expect(await screen.findByText(/EGP\s*75/)).toBeInTheDocument();
    expect(await screen.findByText("Body Lotion")).toBeInTheDocument();
    expect(screen.getByText("Product type")).toBeInTheDocument();
    expect(screen.getByText("Size: 100ml")).toBeInTheDocument();
  });

  it("labels offer and collection lines with their item type", async () => {
    const order = await fetchCustomerOrderById();
    fetchCustomerOrderById.mockResolvedValue({
      ...order,
      items: [
        { ...order.items[0], id: 20, itemType: "offer", variantId: null, offerId: 9, snapshotNameEn: "Lotion pack" },
        { ...order.items[0], id: 21, itemType: "collection", variantId: null, collectionId: 8, snapshotNameEn: "Hair set", review: null }
      ]
    });

    render(createElement(OrderDetailView, { lang: "en", dict, orderId: 12 }));

    expect(await screen.findByText("Offer type")).toBeInTheDocument();
    expect(screen.getByText("Collection type")).toBeInTheDocument();
  });

  it("marks the code's free gift line", async () => {
    const order = await fetchCustomerOrderById();
    fetchCustomerOrderById.mockResolvedValue({
      ...order,
      items: [order.items[0], { ...order.items[0], id: 22, unitPrice: 0, lineTotal: 0, isPromoGift: true, snapshotNameEn: "Gift Lotion", review: null }]
    });
    render(createElement(OrderDetailView, { lang: "en", dict: { ...dict, promo: getDict("en").promo }, orderId: 12 }));
    expect(await screen.findByText("Free gift")).toBeInTheDocument();
  });

  it("marks a free add-on line", async () => {
    const order = await fetchCustomerOrderById();
    fetchCustomerOrderById.mockResolvedValue({
      ...order,
      items: [order.items[0], { ...order.items[0], id: 23, unitPrice: 0, lineTotal: 0, isAddon: true, addonId: 4, snapshotNameEn: "Mini Lotion", review: null }]
    });
    render(createElement(OrderDetailView, { lang: "en", dict: { ...dict, addons: getDict("en").addons }, orderId: 12 }));
    expect(await screen.findByText("Free add-on")).toBeInTheDocument();
  });

  it("shows an error instead of an empty receipt when loading fails", async () => {
    fetchCustomerOrderById.mockRejectedValue(new TypeError("network down"));

    render(createElement(OrderDetailView, { lang: "en", dict, orderId: 12 }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your orders. Please try again.");
    expect(screen.queryByText("Empty")).not.toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("logs out when the order request is rejected with the API 401 contract", async () => {
    fetchCustomerOrderById.mockRejectedValue(new Error("API 401 /api/v1/orders/12"));
    logout.mockRejectedValue(new TypeError("logout network down"));

    render(createElement(OrderDetailView, { lang: "en", dict, orderId: 12 }));

    await waitFor(() => expect(logout.mock.calls.length).toBeGreaterThanOrEqual(1));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("ORDER-12")).not.toBeInTheDocument();
  });

  it("ignores customer A's delayed receipt after switching to customer B", async () => {
    let releaseCustomerA!: (order: unknown) => void;
    fetchCustomerOrderById
      .mockImplementationOnce(() => new Promise((resolve) => { releaseCustomerA = resolve; }))
      .mockResolvedValueOnce({
        id: 22,
        orderCode: "ORDER-B",
        paymentMethod: "cod",
        providerPaymentStatus: null,
        paymentStatus: "accepted",
        totalAmount: 50,
        createdAt: "2026-05-20T10:00:00.000Z",
        items: []
      });

    const view = render(createElement(OrderDetailView, { lang: "en", dict, orderId: 12 }));
    accessToken = "customer-b-token";
    view.rerender(createElement(OrderDetailView, { lang: "en", dict, orderId: 12 }));

    expect(await screen.findByText("ORDER-B")).toBeInTheDocument();
    releaseCustomerA({
      id: 11,
      orderCode: "ORDER-A",
      paymentMethod: "cod",
      providerPaymentStatus: null,
      paymentStatus: "accepted",
      totalAmount: 50,
      createdAt: "2026-05-19T10:00:00.000Z",
      items: []
    });

    await waitFor(() => expect(screen.queryByText("ORDER-A")).not.toBeInTheDocument());
    expect(screen.getByText("ORDER-B")).toBeInTheDocument();
  });

  it("hides the loaded receipt when the access token is cleared", async () => {
    const view = render(createElement(OrderDetailView, { lang: "en", dict, orderId: 12 }));
    expect(await screen.findByText("ORDER-12")).toBeInTheDocument();

    accessToken = null;
    view.rerender(createElement(OrderDetailView, { lang: "en", dict, orderId: 12 }));

    await waitFor(() => expect(screen.queryByText("ORDER-12")).not.toBeInTheDocument());
  });

  it("lets an eligible signed-in customer submit one review from the order item", async () => {
    render(createElement(OrderDetailView, { lang: "en", dict, orderId: 12 }));

    expect(await screen.findByText("Accepted")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Write a review" }));
    fireEvent.click(screen.getByRole("button", { name: "5 stars" }));
    fireEvent.change(screen.getByLabelText("Your review"), { target: { value: "Wonderful product" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit review" }));

    expect(submitReview).toHaveBeenCalledWith("customer-token", {
      entityType: "product",
      entityId: 7,
      rating: 5,
      comment: "Wonderful product"
    });
    expect(await screen.findByText("Review submitted")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Write a review" })).not.toBeInTheDocument();
  });

  it("shows a denied backend payment status as Denied", async () => {
    fetchCustomerOrderById.mockResolvedValue({
      id: 13,
      orderCode: "ORDER-13",
      paymentMethod: "cod",
      providerPaymentStatus: null,
      paymentStatus: "denied",
      totalAmount: 50,
      createdAt: "2026-05-20T10:00:00.000Z",
      fullName: "Capella User",
      phone: "01012345678",
      governorate: "Cairo",
      cityArea: "Nasr City",
      addressLine: "Street 10",
      buildingApartment: "Building 4",
      notes: null,
      items: []
    });

    render(createElement(OrderDetailView, { lang: "en", dict, orderId: 13 }));

    expect(await screen.findByText("Denied")).toBeInTheDocument();
  });

  it("contains keyboard focus in the review form and restores it to the opener", async () => {
    render(createElement(OrderDetailView, { lang: "en", dict, orderId: 12 }));
    const opener = await screen.findByRole("button", { name: "Write a review" });
    opener.focus();
    fireEvent.click(opener);

    const close = screen.getByRole("button", { name: "Close" });
    const dismiss = screen.getByRole("button", { name: "Cancel" });
    await waitFor(() => expect(close).toHaveFocus());

    dismiss.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(close).toHaveFocus();

    fireEvent.click(close);
    expect(opener).toHaveFocus();
  });

  it("marks every duplicate line for the reviewed target as submitted", async () => {
    const order = await fetchCustomerOrderById();
    fetchCustomerOrderById.mockResolvedValue({
      ...order,
      items: [order.items[0], { ...order.items[0], id: 21 }]
    });
    render(createElement(OrderDetailView, { lang: "en", dict, orderId: 12 }));

    const writeButtons = await screen.findAllByRole("button", { name: "Write a review" });
    fireEvent.click(writeButtons[0]!);
    fireEvent.click(screen.getByRole("button", { name: "5 stars" }));
    fireEvent.change(screen.getByLabelText("Your review"), { target: { value: "Wonderful product" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit review" }));

    expect(await screen.findAllByText("Review submitted")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Write a review" })).not.toBeInTheDocument();
  });
});
