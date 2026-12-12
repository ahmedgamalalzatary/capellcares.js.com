"use client";

import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { GOVERNORATES, formatPrice } from "@capella/shared";
import { ProductIllustration } from "@/components/ui/product-illustration";
import { useCart } from "@/components/providers/cart-provider";
import { planSet, priceSelection, type SetOption, type SetPlan } from "@/lib/complete-set";
import type { CheckoutFormProps } from "../../types/checkout-view.types";

export function CheckoutForm({
  lang,
  dict,
  form,
  errors,
  placing,
  setOptions = [],
  paymobMethods,
  setField,
  placeOrder,
  shipping
}: CheckoutFormProps) {
  const formId = useId();
  const addresses = shipping?.addresses ?? [];
  const cities = [...new Map(addresses.map(row => [row.cityId, row])).values()];
  const zones = [...new Map(addresses.filter(row => row.cityId === form.shippingCityId).map(row => [row.zoneId, row])).values()];
  const districts = addresses.filter(row => row.cityId === form.shippingCityId && row.zoneId === form.shippingZoneId);
  return (
    <div className="grid gap-7">
      <form
        id={formId}
        className="grid divide-y divide-(--hairline) rounded-lg border border-(--hairline) bg-surface px-5 shadow-(--shadow-1) sm:px-7"
        onSubmit={(event) => {
          event.preventDefault();
          void placeOrder();
        }}
        noValidate
      >
        <Section title={dict.checkout.contact}>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={dict.checkout.fullName} error={errors.fullName}>
              <input className="input" value={form.fullName} onChange={(event) => setField("fullName", event.target.value)} />
            </Field>
            <Field label={dict.checkout.email} error={errors.email}>
              <input className="input" type="email" value={form.email} onChange={(event) => setField("email", event.target.value)} />
            </Field>
            <Field label={dict.checkout.phone} error={errors.phone}>
              <input className="input" inputMode="tel" placeholder="01XXXXXXXXX" value={form.phone} onChange={(event) => setField("phone", event.target.value)} />
            </Field>
          </div>
        </Section>

        <Section title={dict.checkout.shipping}>
          <div className="grid gap-4 md:grid-cols-2">
            {/* Display only. Capella ships within Egypt exclusively, so this field
                is fixed and disabled: it is NOT part of the checkout form state and
                is never sent to the API — placeOrder builds its payload from `form`,
                which has no country key. It exists purely to tell the customer where
                we deliver. If shipping ever expands, this must become a real field
                (form state + validation + order payload) instead of a label. */}
            <Field label={dict.checkout.country}>
              {/* defaultValue, not value: a controlled field with no onChange warns. */}
              <select className="select" defaultValue="EG" disabled aria-readonly="true">
                <option value="EG">{dict.checkout.countryEgypt}</option>
              </select>
            </Field>
            {shipping?.enabled ? <>
              <Field label={dict.checkout.governorate} error={errors.governorate}>
                <select className="select" value={form.shippingCityId ?? ""} onChange={event => setField("shippingCityId", event.target.value)} disabled={placing}>
                  <option value="">—</option>
                  {cities.map(row => <option key={row.cityId} value={row.cityId}>{row.cityName[lang]}</option>)}
                </select>
              </Field>
              <Field label={dict.checkout.zone} error={errors.city}>
                <select className="select" value={form.shippingZoneId ?? ""} onChange={event => setField("shippingZoneId", event.target.value)} disabled={!form.shippingCityId || placing}>
                  <option value="">—</option>
                  {zones.map(row => <option key={row.zoneId} value={row.zoneId}>{row.zoneName[lang]}</option>)}
                </select>
              </Field>
              <Field label={dict.checkout.district}>
                <select className="select" value={form.shippingDistrictId ?? ""} onChange={event => setField("shippingDistrictId", event.target.value)} disabled={!form.shippingZoneId || placing}>
                  <option value="">—</option>
                  {districts.map(row => <option key={row.districtId} value={row.districtId}>{row.districtName[lang]}</option>)}
                </select>
              </Field>
            </> : <>
            <Field label={dict.checkout.governorate} error={errors.governorate}>
              <select className="select" value={form.governorate} onChange={(event) => setField("governorate", event.target.value)}>
                <option value="">—</option>
                {GOVERNORATES.map((governorate) => (
                  <option key={governorate} value={governorate}>
                    {governorate}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={dict.checkout.city} error={errors.city}>
              <input className="input" value={form.cityArea} onChange={(event) => setField("cityArea", event.target.value)} />
            </Field>
            </>}
            <Field label={dict.checkout.addressLine} error={errors.addressLine} fullWidth>
              <input className="input" value={form.addressLine} onChange={(event) => setField("addressLine", event.target.value)} />
            </Field>
            <Field label={dict.checkout.building} error={errors.building}>
              <input className="input" value={form.buildingApartment} onChange={(event) => setField("buildingApartment", event.target.value)} />
            </Field>
            <Field label={dict.checkout.notes} fullWidth>
              <textarea className="textarea" value={form.notes} onChange={(event) => setField("notes", event.target.value)} rows={3} />
            </Field>
          </div>
        </Section>

        {shipping?.loading && <p role="status" className="text-sm text-(--ink-2)">{dict.checkout.shippingLoading}</p>}
        {(shipping?.error || errors.shipping) && <div role="alert" className="text-sm text-(--danger)">
          <p>{shipping?.error ?? errors.shipping}</p>
          <button type="button" className="btn btn--ghost" onClick={shipping?.retry} disabled={placing || shipping?.loading}>{dict.checkout.retryShipping}</button>
        </div>}

        <Section title={dict.checkout.payment}>
          <div className="grid gap-2.5">
            <label
              className="grid cursor-pointer grid-cols-[20px_1fr] items-center gap-3.5 rounded-[12px] border border-(--hairline) bg-surface px-4 py-3.5"
              data-active={form.paymentMethod === "cod"}
            >
              <input type="radio" name="pay" value="cod" aria-label={dict.checkout.cod} checked={form.paymentMethod === "cod"} onChange={() => setField("paymentMethod", "cod")} />
              <div>
                <div className="font-semibold">{dict.checkout.cod}</div>
                <div className="text-sm text-(--ink-2)">{dict.checkout.codDesc}</div>
              </div>
            </label>
            {paymobMethods.length > 0 && (
              <label
                className="grid cursor-pointer grid-cols-[20px_1fr] items-center gap-3.5 rounded-[12px] border border-(--hairline) bg-surface px-4 py-3.5"
                data-active={form.paymentMethod === "paymob"}
              >
                <input type="radio" name="pay" value="paymob" aria-label={dict.checkout.payOnline}
                  checked={form.paymentMethod === "paymob"} onChange={() => setField("paymentMethod", "paymob")} />
                <div>
                  <div className="font-semibold">{dict.checkout.payOnline}</div>
                  <div className="text-sm text-(--ink-2)">{dict.checkout.payOnlineDesc}</div>
                </div>
              </label>
            )}
          </div>
        </Section>
      </form>

      {!placing && setOptions.length > 0 && <CompleteSet options={setOptions} lang={lang} dict={dict} />}
      {errors.submit && <span className="text-sm text-(--danger)">{errors.submit}</span>}

      <button type="submit" form={formId} className="btn btn--primary btn--block h-[52px]"
        disabled={placing || (shipping != null && (shipping.loading || shipping.enabled == null || (shipping.enabled && !shipping.quote)))}>
        {placing ? dict.common.loading : dict.checkout.placeOrder}
      </button>
    </div>
  );
}

function CompleteSet({ options, lang, dict }: Pick<CheckoutFormProps, "lang" | "dict"> & { options: SetOption[] }) {
  const { lines, applySet } = useCart();
  const plan = planSet(lines, options);
  if (!plan || !applySet) return null;

  const key = [plan.slug, ...plan.remaining.map(part => `${part.variantId}:${part.qty}`)].join("/");
  return <SetPicker key={key} plan={plan} lang={lang} dict={dict} />;
}

function SetPicker({ plan, lang, dict }: Pick<CheckoutFormProps, "lang" | "dict"> & { plan: SetPlan }) {
  const { lines, applySet } = useCart();
  const { slug, remaining, separate, saving } = plan;
  const [selected, setSelected] = useState(() => remaining.map(part => part.variantId));
  const { complete, difference, next } = priceSelection(lines, plan, selected);
  const href = `/${lang}/collections/${slug}`;
  return (
    <Section standalone title={dict.collections.complete} action={
      <Link href={href} target="_blank" rel="noopener" className="shrink-0 text-sm text-(--ink-2) underline underline-offset-4 hover:text-ink">
        {dict.collections.viewSet}
      </Link>
    }>
      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
        {remaining.map(part => (
          <li key={part.variantId} className="min-w-0">
            <label dir="ltr" className="flex h-full cursor-pointer items-center gap-3 rounded-(--radius) border border-(--hairline) p-3 transition-colors hover:border-warm">
              <ProductIllustration product={part.product} lang={lang} className="h-auto max-h-16 w-auto max-w-14 shrink-0 rounded-md" />
              <span dir={lang === "ar" ? "rtl" : "ltr"} className="grid min-w-0 flex-1 gap-1 text-start text-sm font-medium text-ink wrap-anywhere">
                <span>{part.qty > 1 && `${part.qty} × `}<bdi>{part.label}</bdi></span>
                {remaining.length > 1 && <span className="text-xs text-(--ink-2)">{formatPrice(part.unit * part.qty, lang)}</span>}
              </span>
              <input type="checkbox" className="size-4 shrink-0 accent-(--accent)"
                checked={selected.includes(part.variantId)}
                onChange={() => setSelected(ids => ids.includes(part.variantId)
                  ? ids.filter(id => id !== part.variantId)
                  : [...ids, part.variantId])}
              />
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-3 border-t border-(--hairline) pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid gap-1" aria-live="polite">
          <span className="text-sm text-(--ink-2)">{complete ? dict.collections.setChange : dict.collections.selectedCost}</span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <bdi dir="ltr" className="text-xl font-semibold text-ink">{difference > 0 ? "+" : ""}{formatPrice(difference, lang)}</bdi>
            {complete && saving > 0 && (
              <>
                <del className="text-sm text-(--ink-3)">{formatPrice(separate, lang)}</del>
                <span className="chip chip--accent">{dict.common.save} {formatPrice(saving, lang)}</span>
              </>
            )}
          </div>
          <p className="text-xs text-(--ink-3)">{complete ? dict.collections.setSwap : dict.collections.partialPricing}</p>
        </div>
        <button type="button" className="btn btn--outline-accent shrink-0" disabled={!selected.length || !applySet} onClick={() => applySet?.(next)}>
          {complete ? dict.collections.switchToSet : dict.collections.addSelected}
        </button>
      </div>
    </Section>
  );
}

function Section({ title, action, children, standalone }: { title: string; action?: ReactNode; children: ReactNode; standalone?: boolean }) {
  return (
    <section className={standalone
      ? "grid gap-4 rounded-lg border border-(--hairline) bg-surface p-5 shadow-(--shadow-1) sm:gap-5 sm:p-7"
      : "grid gap-4 py-5 sm:gap-5 sm:py-7"}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 text-lg font-medium tracking-[-0.005em] text-ink sm:text-xl">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({
  label,
  error,
  fullWidth,
  children
}: {
  label: string;
  error?: string;
  fullWidth?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={fullWidth ? "grid gap-1.5 md:col-span-2" : "grid gap-1.5"}>
      <label className="grid gap-1.5 text-sm font-medium text-(--ink-2)">
        {label}
        {children}
      </label>
      {error && <span className="text-xs text-(--danger)">{error}</span>}
    </div>
  );
}
