import { isDeadlock } from "./stock-transaction.js";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../../middlewares/auth.middleware.js";
import { PaymobMinimumError, PaymobUnavailableError, submitCheckout } from "./checkout.service.js";
import { PaymobProviderError } from "../payments/paymob/paymob-client.js";
import { CheckoutAmountChangedError } from "../orders/orders.service.js";
import { CheckoutShippingError } from "../shipping/checkout-shipping.service.js";
import { PaymentEvidenceUnresolvedError } from "./paymob-checkout.service.js";
import { PromoConfirmationRequiredError, PromoRejectedError } from "../promos/promo-checkout.js";

export function checkoutController(req: AuthenticatedRequest, res: Response) {
  submitCheckout({
    ...req.body,
    customerId: req.user?.role === "customer" ? req.user.id : null
  }, { idempotencyKey: req.get("idempotency-key") })
    .then((order) => {
      if (order.kind === "cod_order") {
        const { replayed, ...response } = order;
        res.status(replayed ? 200 : 201).json(response);
        return;
      }
      res.status(201).json(order);
    })
    .catch((error: Error) => {
      if (error instanceof PaymentEvidenceUnresolvedError) {
        res.status(409).json({ code: error.code, message: error.message });
        return;
      }
      if (error instanceof CheckoutShippingError) {
        res.status(error.status).json({ code: error.code, message: error.message });
        return;
      }
      if (error instanceof PaymobMinimumError) {
        res.status(400).json({ code: "PAYMENT_MINIMUM", message: error.message });
        return;
      }
      if (error instanceof PaymobUnavailableError) {
        res.status(503).json({ code: "PAYMENT_UNAVAILABLE", message: error.message });
        return;
      }
      if (error instanceof PaymobProviderError) {
        res.status(502).json({ code: "PAYMENT_UNAVAILABLE", message: "Payment provider is temporarily unavailable" });
        return;
      }
      if (error instanceof PromoRejectedError) {
        res.status(409).json({ code: "PROMO_REJECTED", message: error.message, promo: error.rejection });
        return;
      }
      if (error instanceof PromoConfirmationRequiredError) {
        res.status(409).json({ code: "PROMO_CONFIRMATION_REQUIRED", message: error.message, promo: error.promo });
        return;
      }
      if (error instanceof CheckoutAmountChangedError) {
        res.status(409).json({ code: "CHECKOUT_AMOUNT_CHANGED", message: error.message });
        return;
      }
      if (isDeadlock(error)) {
        res.status(503).json({ message: "Checkout is busy. Please try again." });
        return;
      }
      const message = error instanceof Error ? error.message : "";
      if ([
        "Invalid Egyptian phone number", "Invalid governorate", "Unsupported payment method",
        "At least one item is required", "Quantity must be positive", "Insufficient stock",
        "Idempotency-Key header is required for checkout", "Idempotency key belongs to a different checkout",
        "Checkout already completed", "Checkout is no longer payable", "Paymob checkout initiation is still in progress"
      ].includes(message) || /^(Field is required: [a-zA-Z]+|(Variant|Offer|Collection) not found: [0-9]+)$/.test(message)) {
        res.status(400).json({ message });
        return;
      }
      res.status(500).json({ message: "Checkout could not be completed. Please try again." });
    });
}
