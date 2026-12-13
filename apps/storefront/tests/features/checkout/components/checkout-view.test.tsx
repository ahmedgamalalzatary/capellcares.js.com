import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { getDict } from "@capella/shared";

const checkout = vi.hoisted(() => ({ placedPromo: null as unknown }));
vi.mock("@/features/cart/state/cart-provider", () => ({ useCart: () => ({ lines: [] }) }));
vi.mock("@/features/checkout/hooks/use-checkout", () => ({
  useCheckout: () => ({ orderId: "ABCD-001", placedPromo: checkout.placedPromo, resolved: [], form: {}, errors: {}, placing: false,
    paymobMethods: [], subtotal: 0, totalAmount: 0, shipping: {}, promo: {}, setField: vi.fn(), placeOrder: vi.fn() })
}));
import { CheckoutView } from "@/features/checkout/components/checkout-view";

describe("CheckoutView confirmation", () => {
  it("shows the code used and what it saved next to the order code", () => {
    checkout.placedPromo = { status: "applied", code: "SAVE10", arName: "خصم", enName: "Save", discount: 12.5, saleGivenUp: 0, freeShipping: false, replacedSales: [] };
    render(<CheckoutView lang="en" dict={getDict("en")} />);
    expect(screen.getByText("ABCD-001")).toBeInTheDocument();
    expect(screen.getByText(/Code SAVE10 saved you EGP\s*12\.5$/)).toBeInTheDocument();
  });

  it("says nothing about codes for an order placed without one", () => {
    checkout.placedPromo = null;
    render(<CheckoutView lang="en" dict={getDict("en")} />);
    expect(screen.queryByText(/saved you/)).toBeNull();
  });
});
