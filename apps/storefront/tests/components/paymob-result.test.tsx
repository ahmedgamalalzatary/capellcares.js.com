import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDict } from "@capella/shared";
import { PaymobResult } from "@/features/payments/components/paymob-result";
import PaymobReturnPage from "@/app/checkout/payment-result/page";

const clear = vi.fn();
const fetchCheckoutStatus = vi.fn();
const replace = vi.fn();
const router = { replace };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/features/cart/state/cart-provider", () => ({ useCart: () => ({ clear }) }));
vi.mock("@/infrastructure/api/client", () => ({
  fetchCheckoutStatus: (...args: unknown[]) => fetchCheckoutStatus(...args),
  retryPaymobCheckout: vi.fn()
}));

beforeEach(() => {
  clear.mockReset();
  fetchCheckoutStatus.mockReset();
  replace.mockReset();
  sessionStorage.clear();
  localStorage.clear();
  // history.replaceState persists on the shared jsdom window, so a case that sets a checkoutId URL used to leak it into the locale-neutral redirect case.
  window.history.replaceState({}, "", "/");
});

describe("PaymobResult", () => {
  it("routes the locale-neutral Paymob return using the saved checkout language", async () => {
    sessionStorage.setItem("capella:paymob-checkout-lang", "en");

    render(<PaymobReturnPage />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/en/checkout/payment-result"));
  });

  it("preserves the checkout reference while localizing the Paymob return", async () => {
    sessionStorage.setItem("capella:paymob-checkout-lang", "en");
    window.history.replaceState({}, "", "/checkout/payment-result?checkoutId=checkout_abc");

    render(<PaymobReturnPage />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith(
      "/en/checkout/payment-result?checkoutId=checkout_abc"
    ));
  });

  it("does not claim to confirm payment when this browser has no checkout reference", async () => {
    render(<PaymobResult lang="en" dict={getDict("en")} />);
    expect(await screen.findByText("No payment to check")).toBeInTheDocument();
    expect(screen.queryByText("Confirming your payment")).toBeNull();
    expect(fetchCheckoutStatus).not.toHaveBeenCalled();
  });

  it("checks the payment returned by Paymob when browser session storage is unavailable", async () => {
    fetchCheckoutStatus.mockResolvedValue({ checkoutId: "checkout_abc", status: "completed",
      expiresAt: new Date(Date.now() + 300000).toISOString(), attemptsUsed: 1,
      latestAttemptStatus: "succeeded", canRetry: false,
      order: { id: 7, orderCode: "CAP-7" } });

    render(<PaymobResult lang="en" dict={getDict("en")} returnCheckoutId="checkout_abc" />);

    expect(await screen.findByText("CAP-7")).toBeInTheDocument();
    expect(fetchCheckoutStatus).toHaveBeenCalledWith("checkout_abc");
  });

  it("preserves the cart while payment confirmation is pending", async () => {
    
    sessionStorage.setItem("capella:pending-paymob-checkout", "checkout_abc");
    fetchCheckoutStatus.mockResolvedValue({ checkoutId: "checkout_abc", status: "payment_pending",
      expiresAt: new Date(Date.now() + 300000).toISOString(), attemptsUsed: 1,
      latestAttemptStatus: "pending", canRetry: false, order: null });
    render(<PaymobResult lang="en" dict={getDict("en")} />);
    expect(await screen.findByText(/confirming your payment/i)).toBeInTheDocument();
    expect(clear).not.toHaveBeenCalled();
  });

  it("clears the cart only after the local API confirms an order", async () => {
    
    sessionStorage.setItem("capella:pending-paymob-checkout", "checkout_abc");
    fetchCheckoutStatus.mockResolvedValue({ checkoutId: "checkout_abc", status: "completed",
      expiresAt: new Date(Date.now() + 300000).toISOString(), attemptsUsed: 1,
      latestAttemptStatus: "succeeded", canRetry: false,
      order: { id: 7, orderCode: "CAP-7" } });
    render(<PaymobResult lang="en" dict={getDict("en")} />);
    expect(await screen.findByText("CAP-7")).toBeInTheDocument();
    await waitFor(() => expect(clear).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem("capella:pending-paymob-checkout")).toBeNull();
  });

  it("returns an English shopper to the English result page after the locale-neutral Paymob redirect", async () => {
    
    sessionStorage.setItem("capella:pending-paymob-checkout", "checkout_abc");
    sessionStorage.setItem("capella:paymob-checkout-lang", "en");
    fetchCheckoutStatus.mockResolvedValue({ checkoutId: "checkout_abc", status: "payment_pending",
      expiresAt: new Date(Date.now() + 300000).toISOString(), attemptsUsed: 1,
      latestAttemptStatus: "pending", canRetry: false, order: null });
    render(<PaymobResult lang="ar" dict={getDict("ar")} />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/en/checkout/payment-result"));
  });

  it("releases the browser checkout key after expiry without clearing the cart", async () => {
    
    sessionStorage.setItem("capella:pending-paymob-checkout", "checkout_abc");
    sessionStorage.setItem("capella:paymob-checkout-request", "old-key");
    fetchCheckoutStatus.mockResolvedValue({ checkoutId: "checkout_abc", status: "expired",
      expiresAt: new Date(Date.now() - 300000).toISOString(), attemptsUsed: 1,
      latestAttemptStatus: "expired", canRetry: false, order: null });
    render(<PaymobResult lang="en" dict={getDict("en")} />);
    expect(await screen.findByText("Checkout expired")).toBeInTheDocument();
    await waitFor(() => expect(sessionStorage.getItem("capella:paymob-checkout-request")).toBeNull());
    expect(clear).not.toHaveBeenCalled();
  });

  it("does not invite a second payment when a late charge needs reconciliation", async () => {
    
    sessionStorage.setItem("capella:pending-paymob-checkout", "checkout_abc");
    fetchCheckoutStatus.mockResolvedValue({ checkoutId: "checkout_abc", status: "expired",
      expiresAt: new Date(Date.now() - 300000).toISOString(), attemptsUsed: 1,
      latestAttemptStatus: "reconciliation_required", canRetry: false, order: null });
    render(<PaymobResult lang="en" dict={getDict("en")} />);
    expect(await screen.findByText(/payment needs review/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Return to checkout" })).toBeNull();
    expect(sessionStorage.getItem("capella:pending-paymob-checkout")).toBe("checkout_abc");
    expect(clear).not.toHaveBeenCalled();
  });

  it("preserves the checkout reference when redirecting to the saved locale", async () => {
    
    sessionStorage.setItem("capella:paymob-checkout-lang", "ar");
    fetchCheckoutStatus.mockResolvedValue({ checkoutId: "checkout_abc", status: "payment_pending",
      expiresAt: new Date(Date.now() + 300000).toISOString(), attemptsUsed: 1,
      latestAttemptStatus: "pending", canRetry: false, order: null });
    render(<PaymobResult lang="en" dict={getDict("en")} returnCheckoutId="checkout abc&x=1" />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith(
      `/ar/checkout/payment-result?checkoutId=${encodeURIComponent("checkout abc&x=1")}`
    ));
  });

  it("restarts polling and displayed results when the callback identifier changes", async () => {
    
    fetchCheckoutStatus.mockImplementation((checkoutId: string) => {
      if (checkoutId === "checkout_first") {
        return Promise.resolve({ checkoutId, status: "payment_pending",
          expiresAt: new Date(Date.now() + 300000).toISOString(), attemptsUsed: 1,
          latestAttemptStatus: "failed", canRetry: false, order: null });
      }
      if (checkoutId === "checkout_second") {
        return Promise.reject(new Error("boom"));
      }
      return Promise.resolve({ checkoutId, status: "payment_pending",
        expiresAt: new Date(Date.now() + 300000).toISOString(), attemptsUsed: 1,
        latestAttemptStatus: "pending", canRetry: false, order: null });
    });
    const { rerender } = render(
      <PaymobResult lang="en" dict={getDict("en")} returnCheckoutId="checkout_first" />
    );
    expect(await screen.findByText("Payment was not completed")).toBeInTheDocument();

    rerender(<PaymobResult lang="en" dict={getDict("en")} returnCheckoutId="checkout_second" />);
    await waitFor(() => expect(fetchCheckoutStatus).toHaveBeenCalledWith("checkout_second"));
    expect(screen.queryByText("Payment was not completed")).toBeNull();
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    rerender(<PaymobResult lang="en" dict={getDict("en")} returnCheckoutId="checkout_third" />);
    await waitFor(() => expect(fetchCheckoutStatus).toHaveBeenCalledWith("checkout_third"));
    expect(await screen.findByText(/confirming your payment/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps checking an expired checkout, so a late payment shows its order without emptying the cart built since", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      fetchCheckoutStatus.mockResolvedValueOnce({ checkoutId: "checkout_late", status: "expired",
        expiresAt: new Date(Date.now() - 300000).toISOString(), attemptsUsed: 1, latestAttemptStatus: "expired", canRetry: false, order: null });
      fetchCheckoutStatus.mockResolvedValue({ checkoutId: "checkout_late", status: "completed",
        expiresAt: new Date(Date.now() - 300000).toISOString(), attemptsUsed: 1, latestAttemptStatus: "succeeded", canRetry: false,
        order: { id: 8, orderCode: "CAP-8", promo: null } });
      render(<PaymobResult lang="en" dict={getDict("en")} returnCheckoutId="checkout_late" />);
      expect(await screen.findByText("Checkout expired")).toBeInTheDocument();
      await act(async () => { vi.advanceTimersByTime(4000); });
      expect(await screen.findByText("CAP-8")).toBeInTheDocument();
      expect(clear).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("an expired checkout paid late keeps the cart even when the result page is opened again later", async () => {
    fetchCheckoutStatus.mockResolvedValue({ checkoutId: "checkout_late", status: "expired",
      expiresAt: new Date(Date.now() - 300000).toISOString(), attemptsUsed: 1, latestAttemptStatus: "expired", canRetry: false, order: null });
    const first = render(<PaymobResult lang="en" dict={getDict("en")} returnCheckoutId="checkout_late" />);
    expect(await screen.findByText("Checkout expired")).toBeInTheDocument();
    first.unmount();

    // The customer left, built a new cart, then came back to this checkout's result page after the late payment created its order.
    fetchCheckoutStatus.mockResolvedValue({ checkoutId: "checkout_late", status: "completed",
      expiresAt: new Date(Date.now() - 300000).toISOString(), attemptsUsed: 1, latestAttemptStatus: "succeeded", canRetry: false,
      order: { id: 8, orderCode: "CAP-8", promo: null } });
    render(<PaymobResult lang="en" dict={getDict("en")} returnCheckoutId="checkout_late" />);
    expect(await screen.findByText("CAP-8")).toBeInTheDocument();
    expect(clear).not.toHaveBeenCalled();
  });

  it("shows the code the paid order used and what it saved", async () => {
    fetchCheckoutStatus.mockResolvedValue({ checkoutId: "checkout_abc", status: "completed",
      expiresAt: new Date(Date.now() + 300000).toISOString(), attemptsUsed: 1, latestAttemptStatus: "succeeded", canRetry: false,
      order: { id: 7, orderCode: "CAP-7", promo: { code: "SAVE10", discountCents: 1250 } } });
    render(<PaymobResult lang="en" dict={getDict("en")} returnCheckoutId="checkout_abc" />);
    expect(await screen.findByText(/Code SAVE10 saved you EGP\s*12\.5$/)).toBeInTheDocument();
  });

  it("stops polling and offers a return path when the checkout session has failed", async () => {
    vi.useFakeTimers();
    try {
      sessionStorage.setItem("capella:pending-paymob-checkout", "checkout_failed");
      fetchCheckoutStatus.mockResolvedValue({
        checkoutId: "checkout_failed", status: "failed",
        expiresAt: new Date(Date.now() + 300000).toISOString(), attemptsUsed: 1,
        latestAttemptStatus: "failed", canRetry: false, order: null
      });

      render(<PaymobResult lang="en" dict={getDict("en")} />);
      await act(async () => { await Promise.resolve(); });

      expect(screen.getByText("Payment was not completed")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Return to checkout" })).toBeInTheDocument();
      expect(fetchCheckoutStatus).toHaveBeenCalledTimes(1);

      act(() => { vi.advanceTimersByTime(5000); });
      expect(fetchCheckoutStatus).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
