"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Gift, Pencil, Plus, Search, Trash2 } from "lucide-react";
import type { AddonOwnerType, AddonQtyMode, AddonTriggerType, AdminItemAddonDto, ItemAddonInput, Product } from "@capella/shared";
import { Alert } from "@/shared/components/ui/alert";
import { Badge, type BadgeTone } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card, CardBody, CardHeader } from "@/shared/components/ui/card";
import { Field } from "@/shared/components/ui/field";
import { Input, InputWithIcon, Select } from "@/shared/components/ui/input";
import { Modal } from "@/shared/components/ui/modal";
import { SwitchField } from "@/shared/components/ui/switch";
import { api } from "@/infrastructure/api/client";
import { getErrorMessage } from "@/shared/lib/errors";
import { formatNumber } from "@/shared/lib/format";
import { useStore } from "@/infrastructure/store";
import { toDateTimeLocal, toIsoOrEmpty } from "@/features/discounts/lib/discount";

const QTY_MODE_LABELS: Record<AddonQtyMode, string> = {
  per_unit: "لكل قطعة مشتراة",
  per_order: "مرة واحدة لكل طلب"
};

type Draft = { id: number | null; trigger: string; addonItemId: string; addonQty: string; qtyMode: AddonQtyMode; startsAt: string; endsAt: string; active: boolean };

/** Where an add-on stands right now, for its badge. */
function addonState(addon: AdminItemAddonDto, now = new Date()): { label: string; tone: BadgeTone } {
  if (addon.status !== "active") return { label: "متوقفة", tone: "neutral" };
  if (new Date(addon.endsAt) < now) return { label: "انتهت", tone: "neutral" };
  if (new Date(addon.startsAt) > now) return { label: "مجدولة", tone: "info" };
  return { label: "سارية", tone: "success" };
}

const formatDate = (value: string) => new Date(value).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });

function matchesSearch(query: string, ...fields: (string | null)[]) {
  const text = fields.join(" ").toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

/**
 * Free add-ons of one product, offer or collection: buying it adds a free product to the order at 0 between two dates.
 * A product's add-on can be earned by any of its sizes or by one size. Any promo code the customer applies replaces them.
 */
export function ItemAddonsPanel({ ownerType, ownerId, product }: { ownerType: AddonOwnerType; ownerId: number; product?: Product }) {
  const products = useStore((s) => s.products);
  const [addons, setAddons] = useState<AdminItemAddonDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [search, setSearch] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const variantOptions = useMemo(() => products.filter((item) => !item.deletedAt).flatMap((item) =>
    item.variants.map((variant) => ({ id: variant.id, label: `${item.name.ar} — ${variant.size}`, nameEn: item.name.en }))), [products]);

  const visibleAddons = addons?.filter((addon) =>
    matchesSearch(search, addon.addonNameAr ?? "منتج محذوف", addon.addonNameEn, addon.addonSizeLabel));
  const matchingOptions = draft ? variantOptions.filter((option) =>
    matchesSearch(productSearch, option.label, option.nameEn)) : [];
  const selectedOption = variantOptions.find((option) => String(option.id) === draft?.addonItemId);

  const load = useCallback(() => {
    setLoadError(null);
    api.get<{ items: AdminItemAddonDto[] }>(`/api/erp/addons?ownerType=${ownerType}&ownerId=${ownerId}`)
      .then((result) => setAddons(result.items))
      .catch((error) => setLoadError(getErrorMessage(error, "تعذر تحميل الإضافات المجانية.")));
  }, [ownerType, ownerId]);

  useEffect(load, [load]);

  const triggerLabel = (addon: AdminItemAddonDto) => {
    if (addon.triggerType !== "variant") return ownerType === "product" ? "كل المقاسات" : null;
    const size = product?.variants.find((variant) => variant.id === addon.triggerId)?.size;
    return size ? `مقاس ${size}` : "مقاس محذوف";
  };

  const openNew = () => {
    setProductSearch("");
    const now = new Date();
    const inMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    setFormError(null);
    setDraft({ id: null, trigger: `${ownerType}:${ownerId}`, addonItemId: "", addonQty: "1", qtyMode: "per_unit",
      startsAt: toDateTimeLocal(now.toISOString()), endsAt: toDateTimeLocal(inMonth.toISOString()), active: true });
  };

  const openEdit = (addon: AdminItemAddonDto) => {
    setProductSearch("");
    setFormError(null);
    setDraft({ id: addon.id, trigger: `${addon.triggerType}:${addon.triggerId}`, addonItemId: String(addon.addonItemId), addonQty: String(addon.addonQty),
      qtyMode: addon.qtyMode, startsAt: toDateTimeLocal(addon.startsAt), endsAt: toDateTimeLocal(addon.endsAt), active: addon.status === "active" });
  };

  const save = async () => {
    if (!draft) return;
    const [triggerType, triggerId] = draft.trigger.split(":") as [AddonTriggerType, string];
    const qty = Number(draft.addonQty);
    if (!draft.addonItemId) return setFormError("اختاري المنتج المجاني.");
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) return setFormError("الكمية من 1 إلى 99.");
    if (!draft.startsAt || !draft.endsAt) return setFormError("حددي تاريخ البداية والنهاية.");
    if (new Date(draft.endsAt) <= new Date(draft.startsAt)) return setFormError("تاريخ النهاية يجب أن يكون بعد البداية.");
    const body: ItemAddonInput = { triggerType, triggerId: Number(triggerId), addonItemType: "product_variant", addonItemId: Number(draft.addonItemId),
      addonQty: qty, qtyMode: draft.qtyMode, startsAt: toIsoOrEmpty(draft.startsAt), endsAt: toIsoOrEmpty(draft.endsAt), status: draft.active ? "active" : "inactive" };
    setSaving(true);
    setFormError(null);
    try {
      if (draft.id) await api.put(`/api/erp/addons/${draft.id}`, body);
      else await api.post("/api/erp/addons", body);
      setDraft(null);
      load();
    } catch (error) {
      setFormError(getErrorMessage(error, "تعذر حفظ الإضافة المجانية."));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (addon: AdminItemAddonDto) => {
    if (!window.confirm(`حذف الإضافة المجانية «${addon.addonNameAr ?? ""}»؟`)) return;
    try {
      await api.del(`/api/erp/addons/${addon.id}`);
      load();
    } catch (error) {
      setLoadError(getErrorMessage(error, "تعذر حذف الإضافة المجانية."));
    }
  };

  return (
    <Card className="mt-6">
      <CardHeader
        title="الإضافات المجانية"
        description="منتج مجاني يضاف تلقائياً للطلب عند الشراء خلال المدة المحددة. لو استخدم العميل كود خصم يحل الكود محل الإضافات."
        actions={<Button size="sm" onClick={openNew}><Plus aria-hidden /> إضافة منتج مجاني</Button>}
      />
      <CardBody>
        {loadError ? <Alert tone="danger">{loadError}</Alert> : null}
        {addons === null && !loadError ? <p className="text-sm text-text-muted">جارٍ التحميل…</p> : null}
        {addons?.length === 0 ? <p className="text-sm text-text-muted">لا توجد إضافات مجانية.</p> : null}
        {addons && addons.length > 0 ? (
          <InputWithIcon icon={<Search />} type="search" className="mb-3" aria-label="بحث في الإضافات المجانية"
            placeholder="ابحثي باسم المنتج أو المقاس" value={search} onChange={(event) => setSearch(event.target.value)} />
        ) : null}
        {addons?.length && !visibleAddons?.length ? <p role="status" className="text-sm text-text-muted">لا توجد نتائج.</p> : null}
        {visibleAddons?.length ? (
          <ul className="grid gap-3">
            {visibleAddons.map((addon) => {
              const state = addonState(addon);
              const trigger = triggerLabel(addon);
              return (
                <li key={addon.id} className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-sunken px-4 py-3">
                  <div className="grid min-w-0 gap-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-text-strong">
                      <Gift aria-hidden className="size-4" />
                      {addon.addonNameAr ? `${addon.addonNameAr}${addon.addonSizeLabel ? ` — ${addon.addonSizeLabel}` : ""}` : "منتج محذوف"}
                      <span className="text-text-muted">× {formatNumber(addon.addonQty)}</span>
                      <Badge tone={state.tone}>{state.label}</Badge>
                    </p>
                    <p className="text-xs text-text-muted">
                      {[trigger, QTY_MODE_LABELS[addon.qtyMode], `${formatDate(addon.startsAt)} ← ${formatDate(addon.endsAt)}`].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button size="icon-sm" variant="ghost" aria-label="تعديل" onClick={() => openEdit(addon)}><Pencil aria-hidden /></Button>
                    <Button size="icon-sm" variant="danger-ghost" aria-label="حذف" onClick={() => remove(addon)}><Trash2 aria-hidden /></Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </CardBody>

      <Modal
        className="sm:max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto]"
        open={draft !== null}
        title={draft?.id ? "تعديل الإضافة المجانية" : "إضافة منتج مجاني"}
        onClose={() => setDraft(null)}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setDraft(null)}>إلغاء</Button>
            <Button variant="primary" onClick={save} disabled={saving}>{saving ? "جارٍ الحفظ…" : "حفظ"}</Button>
          </>
        )}
      >
        {draft ? (
          <div className="grid gap-4">
            {ownerType === "product" && product ? (
              <Field label="يُمنح عند شراء" htmlFor="addon-trigger">
                <Select id="addon-trigger" value={draft.trigger} onChange={(event) => setDraft({ ...draft, trigger: event.target.value })}>
                  <option value={`product:${product.id}`}>كل المقاسات</option>
                  {product.variants.map((variant) => <option key={variant.id} value={`variant:${variant.id}`}>مقاس {variant.size} فقط</option>)}
                </Select>
              </Field>
            ) : null}
            <Field label="المنتج المجاني" htmlFor="addon-item">
              <InputWithIcon id="addon-item" icon={<Search />} type="search" aria-label="بحث عن منتج مجاني"
                placeholder="ابحثي باسم المنتج أو المقاس" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} />
              <div key={productSearch} role="radiogroup" aria-label="نتائج بحث المنتج المجاني"
                className="h-42 overflow-y-auto overscroll-contain rounded-control p-1">
                {matchingOptions.map((option) => (
                  <label key={option.id} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-sm text-text transition-colors hover:bg-hover has-checked:bg-surface has-checked:font-medium has-checked:text-text-strong pointer-coarse:min-h-11">
                    <input type="radio" className="size-4 shrink-0" name="addon-item" value={option.id}
                      checked={draft.addonItemId === String(option.id)}
                      onChange={(event) => setDraft({ ...draft, addonItemId: event.target.value })} />
                    <span className="min-w-0 break-words">{option.label}</span>
                  </label>
                ))}
                {!matchingOptions.length ? <p role="status" className="grid h-full place-items-center text-sm text-text-muted">لا توجد نتائج.</p> : null}
              </div>
              {selectedOption ? <p role="status" className="text-sm text-text-2">المختار: {selectedOption.label}</p> : null}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="الكمية" htmlFor="addon-qty">
                <Input id="addon-qty" type="number" min={1} max={99} inputMode="numeric" value={draft.addonQty}
                  onChange={(event) => setDraft({ ...draft, addonQty: event.target.value })} />
              </Field>
              <Field label="طريقة الحساب" htmlFor="addon-mode">
                <Select id="addon-mode" value={draft.qtyMode} onChange={(event) => setDraft({ ...draft, qtyMode: event.target.value as AddonQtyMode })}>
                  {(Object.keys(QTY_MODE_LABELS) as AddonQtyMode[]).map((mode) => <option key={mode} value={mode}>{QTY_MODE_LABELS[mode]}</option>)}
                </Select>
              </Field>
              <Field label="من" htmlFor="addon-starts">
                <Input id="addon-starts" type="datetime-local" value={draft.startsAt} onChange={(event) => setDraft({ ...draft, startsAt: event.target.value })} />
              </Field>
              <Field label="إلى" htmlFor="addon-ends">
                <Input id="addon-ends" type="datetime-local" value={draft.endsAt} onChange={(event) => setDraft({ ...draft, endsAt: event.target.value })} />
              </Field>
            </div>
            <SwitchField label="مفعّلة" checked={draft.active} onCheckedChange={(active) => setDraft({ ...draft, active })} />
            {formError ? <Alert tone="danger">{formError}</Alert> : null}
          </div>
        ) : null}
      </Modal>
    </Card>
  );
}
