"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  EG_PHONE_REGEX,
  PAYMENT_METHODS,
  type CheckoutRequestDto,
  type Collection,
  type CheckoutShippingAvailability,
  type CheckoutShippingQuote,
  getEffectiveVariantPrice,
  pickLang
} from "@capella/shared";
import { useAuth } from "@/components/providers/auth-provider";
import { useCart } from "@/components/providers/cart-provider";
import { fetchCollections, fetchOffers, fetchPaymobMethods, fetchProducts, submitCheckout, fetchCheckoutShipping, fetchCheckoutShippingQuote } from "@/lib/api/client";
import { cartLineSizeLabel } from "@/lib/cart-line-size";
import { buildSetOptions } from "@/lib/complete-set";
import { clearPendingCheckout, getCheckoutIdempotencyKey, redirectToPaymob, rememberPendingCheckout } from "@/lib/paymob-browser-session";
import { fillTemplate, loadPromoCode, promoRejectionMessage } from "@/lib/promo/promo-code";
import { useCartPromo } from "./use-cart-promo";
import type { PromoAppliedDto, PromoRejectionDto } from "@capella/shared";
import type {
  CheckoutCatalogState,
  CheckoutErrors,
  CheckoutFormState,
  CheckoutResolvedItem,
  CheckoutViewProps,
  UseCheckoutResult
} from "../types/checkout-view.types";

const ONLINE_PAYMENT_MINIMUM = 10;

export function useCheckout({ lang, dict }: CheckoutViewProps): UseCheckoutResult {
  const { lines, clear } = useCart();
  const { user, accessToken } = useAuth();
  const [form, setForm] = useState<CheckoutFormState>({
    fullName: user?.name ?? "",
    phone: "",
    email: user?.email ?? "",
    governorate: "",
    cityArea: "",
    addressLine: "",
    buildingApartment: "",
    notes: "",
    paymentMethod: PAYMENT_METHODS.cod,
    shippingCityId: "", shippingZoneId: "", shippingDistrictId: ""
  });
  const cartPromo = useCartPromo(lang, lines, form.phone);
  const [promoNotice, setPromoNotice] = useState<string | null>(null);
  const checkoutPhone = EG_PHONE_REGEX.test(form.phone.trim()) ? form.phone.trim() : null;
  const [errors, setErrors] = useState<CheckoutErrors>({});
  const [placing, setPlacing] = useState(false);
  const placingRef = useRef(false);
  const [paymobMethods, setPaymobMethods] = useState<Array<"card" | "wallet">>([]);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [placedPromo, setPlacedPromo] = useState<PromoAppliedDto | null>(null);
  const [availability, setAvailability] = useState<CheckoutShippingAvailability | null>(null);
  const [shippingLoading, setShippingLoading] = useState(true);
  const [shippingError, setShippingError] = useState<string | null>(null);
  const [shippingRetry, setShippingRetry] = useState(0);
  const [quoted, setQuoted] = useState<{ key: string; value: CheckoutShippingQuote } | null>(null);
  const [{ products, offers, collections }, setCatalog] = useState<CheckoutCatalogState & { collections: Collection[] }>({
    products: [],
    offers: [],
    collections: []
  });

  useEffect(() => {
    setForm((state) => ({
      ...state,
      fullName: user?.name ?? "",
      email: user?.email ?? ""
    }));
  }, [user?.email, user?.name]);

  useEffect(() => {
    Promise.all([fetchProducts({ lang }), fetchOffers({ lang }), fetchCollections({ lang })])
      .then(([nextProducts, nextOffers, nextCollections]) => {
        setCatalog({ products: nextProducts, offers: nextOffers, collections: nextCollections });
      })
      .catch(() => { });
  }, [lang]);

  useEffect(() => {
    fetchPaymobMethods()
      .then(({ available, methods }) => setPaymobMethods(available ? methods : []))
      .catch(() => setPaymobMethods([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setShippingLoading(true);
    fetchCheckoutShipping().then(next => {
      if (cancelled) return;
      setAvailability(next); setShippingError(null); setShippingLoading(false);
    }).catch(() => {
      if (cancelled) return;
      setAvailability(null); setShippingError(dict.checkout.shippingUnavailable); setShippingLoading(false);
    });
    return () => { cancelled = true; };
  }, [shippingRetry, dict.checkout.shippingUnavailable]);

  const resolved = useMemo<CheckoutResolvedItem[]>(() => {
    return lines
      .map((line, index) => {
        if (line.type === "product") {
          const product = products.find((item) => item.id === line.productId);
          const variant = product?.variants.find((item) => item.id === line.variantId);
          if (!product || !variant) return null;
          return {
            key: `p${line.productId}${line.variantId}`,
            title: pickLang(product.name, lang),
            meta: cartLineSizeLabel(line, { products, offers, collections }) ?? variant.size,
            unit: getEffectiveVariantPrice(variant),
            qty: line.qty,
            index
          };
        }

        if (line.type === "offer") {
          const offer = offers.find((item) => item.id === line.offerId);
          if (!offer) return null;
          return {
            key: `o${line.offerId}`,
            title: pickLang(offer.name, lang),
            meta: cartLineSizeLabel(line, { products, offers, collections }) ?? dict.offers.badge,
            unit: offer.price,
            qty: line.qty,
            index
          };
        }

        const collection = collections.find((item) => item.id === line.collectionId);
        if (!collection) return null;
        return {
          key: `c${line.collectionId}`,
          title: pickLang(collection.name, lang),
          meta: cartLineSizeLabel(line, { products, offers, collections }) ?? dict.collections.badge,
          unit: collection.price,
          qty: line.qty,
          index
        };
      })
      .filter(Boolean) as CheckoutResolvedItem[];
  }, [collections, dict.collections.badge, dict.offers.badge, lang, lines, offers, products]);

  const subtotal = resolved.reduce((acc, item) => acc + item.unit * item.qty, 0);
  const setOptions = useMemo(() => buildSetOptions(products, collections, lang), [products, collections, lang]);
  const items = cartPromo.items;
  // With a promo code applied the server prices the cart (spec section 5.1); its products total is what is quoted, shown and submitted.
  const promoApplied = cartPromo.applied;
  const appliedCode = promoApplied?.promo?.status === "applied" ? promoApplied.promo.code : null;
  const productsTotal = promoApplied ? promoApplied.productsTotal : subtotal;
  // Each line at what the customer pays for it with the code (partial pieces, fixed amounts and replaced sales included).
  const shownItems = useMemo(() => resolved.map((item) => {
    const paid = promoApplied?.items.find((line) => line.index === item.index);
    return paid ? { ...item, lineTotal: paid.lineTotal } : item;
  }), [resolved, promoApplied]);
  const paymentMethod = form.paymentMethod;
  const quoteKey = JSON.stringify([items, paymentMethod, form.shippingCityId, form.shippingZoneId,
    form.shippingDistrictId, user?.id ?? null, accessToken, Math.round(productsTotal * 100), appliedCode, appliedCode ? checkoutPhone : null]);
  const shippingQuote = quoted?.key === quoteKey && availability?.enabled ? quoted.value : null;
  const totalAmount = productsTotal + (shippingQuote?.shippingAmountCents ?? 0) / 100;

  // Paymob takes no payment under EGP 10 (spec section 3.5): a cheaper, non-free total is cash on delivery.
  // Judged on the full total: with delivery enabled, only once this payment method's quote is known.
  const minimumBasis = shippingQuote ? productsTotal + shippingQuote.shippingAmountCents / 100
    : availability?.enabled === false ? productsTotal : null;
  const belowOnlineMinimum = minimumBasis !== null && minimumBasis > 0 && minimumBasis < ONLINE_PAYMENT_MINIMUM;
  useEffect(() => {
    if (belowOnlineMinimum && form.paymentMethod !== PAYMENT_METHODS.cod) setForm((state) => ({ ...state, paymentMethod: PAYMENT_METHODS.cod }));
  }, [belowOnlineMinimum, form.paymentMethod]);

  // A saved code that no longer applies is removed at checkout, with the reason (spec section 3.1).
  useEffect(() => {
    const promo = cartPromo.priced?.promo;
    if (promo?.status !== "rejected") return;
    cartPromo.saveCode(null);
    setPromoNotice(fillTemplate(dict.promo.removedAtCheckout, { code: promo.code, reason: promoRejectionMessage(promo, dict, lang) }));
  }, [cartPromo.priced]); // eslint-disable-line react-hooks/exhaustive-deps -- react to a new server answer only

  useEffect(() => {
    let cancelled = false;
    setQuoted(null);
    if (!availability?.enabled || !form.shippingCityId || !form.shippingZoneId || !form.shippingDistrictId ||
      resolved.length !== lines.length || lines.length === 0) {
      if (availability) setShippingLoading(false);
      return;
    }
    setShippingLoading(true); setShippingError(null);
    if (cartPromo.loading) return;
    fetchCheckoutShippingQuote({ items, paymentMethod, shippingAddress: {
      cityId: form.shippingCityId, zoneId: form.shippingZoneId, districtId: form.shippingDistrictId
    }, ...(appliedCode ? { promoCode: cartPromo.savedCode, ...(checkoutPhone ? { phone: checkoutPhone } : {}) } : {}) }, accessToken, user != null).then(value => {
      if (cancelled) return;
      if (value.productsTotalCents !== Math.round(productsTotal * 100)) {
        setShippingError(dict.checkout.amountChanged);
      } else setQuoted({ key: quoteKey, value });
      setShippingLoading(false);
    }).catch(error => {
      if (cancelled) return;
      const code = (error as { code?: string })?.code;
      // The code stopped applying after it was priced: price it again, which removes it and says why.
      if (code === "PROMO_REJECTED") {
        cartPromo.refresh();
        return;
      }
      setShippingError(code === "SHIPPING_UNSUPPORTED" ? dict.checkout.shippingUnsupported
        : code === "SHIPPING_COD_LIMIT" ? dict.checkout.shippingCodLimit
          : dict.checkout.shippingUnavailable);
      setShippingLoading(false);
    });
    return () => { cancelled = true; };
  // quoteKey binds the request to cart, selected destination, payment and customer.
  }, [quoteKey, cartPromo.loading, availability, shippingRetry, dict.checkout.amountChanged, dict.checkout.shippingUnavailable,
      dict.checkout.shippingCodLimit, dict.checkout.shippingUnsupported]);

  const setField = <K extends keyof CheckoutFormState>(key: K, value: CheckoutFormState[K]) => {
    setForm((state) => {
      if (key === "shippingCityId") return { ...state, shippingCityId: String(value), shippingZoneId: "", shippingDistrictId: "",
        governorate: availability?.addresses.find(row => row.cityId === value)?.cityName.en ?? "", cityArea: "" };
      if (key === "shippingZoneId") return { ...state, shippingZoneId: String(value), shippingDistrictId: "", cityArea: "" };
      if (key === "shippingDistrictId") {
        const district = availability?.addresses.find(row => row.cityId === state.shippingCityId && row.zoneId === state.shippingZoneId && row.districtId === value);
        return { ...state, shippingDistrictId: String(value), cityArea: district ? `${district.zoneName.en} / ${district.districtName.en}` : "" };
      }
      return { ...state, [key]: value };
    });
  };

  const validate = () => {
    const next: CheckoutErrors = {};
    if (!form.fullName.trim()) next.fullName = dict.checkout.required;
    if (!form.email.trim() || !/^\S+@\S+\.\S+$/.test(form.email)) next.email = dict.checkout.required;
    if (!form.phone.trim() || !EG_PHONE_REGEX.test(form.phone.trim())) next.phone = dict.checkout.egPhoneInvalid;
    if (!form.governorate) next.governorate = dict.checkout.required;
    if (!form.cityArea.trim()) next.city = dict.checkout.required;
    if (!form.addressLine.trim()) next.addressLine = dict.checkout.required;
    if (!form.buildingApartment.trim()) next.building = dict.checkout.required;
    if (availability?.enabled && !shippingQuote) next.shipping = shippingError ?? dict.checkout.shippingPending;
    if (availability == null || shippingLoading) next.shipping = shippingError ?? dict.common.loading;
    if (cartPromo.loading) next.submit = dict.common.loading;
    if (cartPromo.failed) next.submit = dict.promo.checkFailed;
    if (cartPromo.confirmation) next.submit = dict.promo.confirmNeeded;
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const placeOrder = async () => {
    if (placingRef.current) return;
    if (!validate()) return;
    if (resolved.length !== lines.length) {
      setErrors((state) => ({ ...state, submit: dict.orders.unavailableItem }));
      return;
    }
    placingRef.current = true;
    setPlacing(true);
    // Kept outside the try so a refusal can tell whether the code still saved is the one this order sent.
    let sentCode: string | undefined;

    try {
      const payload: CheckoutRequestDto = {
        fullName: form.fullName,
        phone: form.phone,
        email: form.email,
        governorate: form.governorate,
        cityArea: form.cityArea,
        addressLine: form.addressLine,
        buildingApartment: form.buildingApartment,
        notes: form.notes || undefined,
        paymentMethod: totalAmount === 0 && !availability?.enabled ? PAYMENT_METHODS.cod : paymentMethod,
        expectedAmountCents: Math.round(totalAmount * 100),
        ...(shippingQuote ? { shippingQuoteId: shippingQuote.quoteId, shippingAddress: {
          cityId: shippingQuote.address.cityId, zoneId: shippingQuote.address.zoneId, districtId: shippingQuote.address.districtId
        } } : {}),
        ...(appliedCode && promoApplied?.promo?.status === "applied" ? {
          promoCode: cartPromo.savedCode,
          // The sale replacements the customer confirmed, so the server never charges ones they have not seen.
          promoAcceptedSales: promoApplied.promo.replacedSales.filter((sale) => sale.item)
            .map((sale) => ({ item: sale.item!, previousLineTotal: sale.previousLineTotal, lineTotal: sale.lineTotal }))
        } : {}),
        items
      };
      sentCode = payload.promoCode?.trim().toUpperCase();

      const data = await submitCheckout(payload, accessToken, {
        requireAuthentication: user != null,
        idempotencyKey: await getCheckoutIdempotencyKey(payload)
      });
      if (!data) throw new Error("Checkout failed");
      if (data.kind === "paymob_redirect") {
        rememberPendingCheckout(data.checkoutId, lang);
        redirectToPaymob(data.checkoutUrl);
      } else {
        setPlacedPromo(promoApplied?.promo?.status === "applied" ? promoApplied.promo : null);
        setOrderId(data.orderCode);
        clear();
        clearPendingCheckout();
      }
    } catch (error) {
      const code = (error as { code?: string })?.code;
      const rejected = code === "PROMO_REJECTED" ? (error as { body?: { promo?: PromoRejectionDto } }).body?.promo : undefined;
      // Only the code this order sent is dropped: another tab may have saved a different one meanwhile.
      if (code === "PROMO_REJECTED" && sentCode && loadPromoCode().trim().toUpperCase() === sentCode) cartPromo.saveCode(null);
      const message = rejected
        ? fillTemplate(dict.promo.removedAtCheckout, { code: rejected.code, reason: promoRejectionMessage(rejected, dict, lang) })
        : code === "PROMO_CONFIRMATION_REQUIRED" ? dict.promo.confirmNeeded
        : code === "SHIPPING_QUOTE_CHANGED" ? dict.checkout.shippingChanged
        : code === "CHECKOUT_AMOUNT_CHANGED" ? dict.checkout.amountChanged
          : code === "SHIPPING_UNSUPPORTED" ? dict.checkout.shippingUnsupported
            : code === "SHIPPING_UNAVAILABLE" ? dict.checkout.shippingUnavailable
              : code === "SHIPPING_ADDRESS_INVALID" ? dict.checkout.shippingAddressInvalid
                : code === "SHIPPING_COD_LIMIT" ? dict.checkout.shippingCodLimit
                  : code === "PAYMENT_UNAVAILABLE" ? dict.checkout.paymentUnavailable
                  : code === "PAYMENT_MINIMUM" ? dict.promo.onlineMinimum
                  : error instanceof Error && error.message ? error.message : dict.checkout.checkoutFailed;
      setErrors((state) => ({
        ...state,
        submit: message
      }));
      if (code === "SHIPPING_QUOTE_CHANGED" || code === "CHECKOUT_AMOUNT_CHANGED" || code === "PROMO_REJECTED") {
        setQuoted(null); setShippingRetry(value => value + 1);
      }
      // Prices moved on the server: price the code again, which asks for a fresh confirmation when its sale replacements changed.
      if (appliedCode && (code === "PROMO_CONFIRMATION_REQUIRED" || code === "CHECKOUT_AMOUNT_CHANGED" || code === "SHIPPING_QUOTE_CHANGED")) {
        cartPromo.refresh();
      }
    } finally {
      placingRef.current = false;
      setPlacing(false);
    }
  };

  return {
    shipping: { enabled: availability?.enabled ?? null, addresses: availability?.addresses ?? [], quote: shippingQuote,
      loading: shippingLoading, error: shippingError, retry: () => {
        setQuoted(null); setShippingRetry(value => value + 1); cartPromo.refresh();
        Promise.all([fetchProducts({ lang }), fetchOffers({ lang }), fetchCollections({ lang })])
          .then(([products, offers, collections]) => setCatalog({ products, offers, collections })).catch(() => {});
      } },
    totalAmount,
    form,
    errors,
    placing,
    paymobMethods: belowOnlineMinimum ? [] : paymobMethods,
    promo: {
      savedCode: cartPromo.savedCode,
      saveCode: (code: string | null, acceptedSales?: string) => { setPromoNotice(null); cartPromo.saveCode(code, acceptedSales); },
      signedIn: cartPromo.signedIn,
      loginHref: cartPromo.loginHref,
      result: cartPromo.priced?.promo ?? null,
      applied: promoApplied?.promo?.status === "applied" ? promoApplied.promo : null,
      confirmation: cartPromo.confirmation,
      confirm: cartPromo.confirm,
      decline: () => { setPromoNotice(null); cartPromo.decline(); },
      preview: cartPromo.preview,
      productsTotal,
      addons: cartPromo.addons,
      notice: promoNotice,
      onlineMinimum: belowOnlineMinimum && paymobMethods.length > 0
    },
    orderId,
    placedPromo,
    resolved: shownItems,
    setOptions,
    subtotal,
    setField,
    placeOrder
  };
}
