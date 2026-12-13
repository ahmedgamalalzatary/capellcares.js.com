"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Plus, Trash2 } from "lucide-react";
import { StepCount, Stepper } from "@/shared/components/admin/stepper";
import { useWizardSteps } from "@/shared/hooks/use-wizard-steps";
import { Alert } from "@/shared/components/ui/alert";
import { Swatch } from "@/shared/components/ui/badge";
import { StatusChoice } from "@/shared/components/forms/status-choice";
import { ReorderButtons } from "@/shared/components/admin/reorder-buttons";
import { Button } from "@/shared/components/ui/button";
import { Card, CardBody, CardHeader } from "@/shared/components/ui/card";
import { Field } from "@/shared/components/ui/field";
import { Input, InputWithAddon, Select } from "@/shared/components/ui/input";
import { getDescendantCategoryIds } from "@/shared/catalog/category-tree";
import { formatMoney, formatNumber } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { ErpUploadContext } from "@/infrastructure/api/client";
import { useBundleForm } from "@/features/bundles/hooks/use-bundle-form";
import type { BundleEntity, BundleFormProps } from "@/features/bundles/types";
import type { BundleConfig } from "@/features/bundles/bundle-config";
import { CategoryPicker } from "@/shared/components/forms/category-picker";
import { BilingualEditorField, BilingualNameFields } from "@/shared/components/forms/editor-form-parts";
import { HoverImageUpload } from "@/shared/components/forms/hover-image-upload";
import { EntityMediaUpload } from "@/shared/components/forms/entity-media-upload";
import { RelatedItemsField } from "@/shared/components/forms/related-items-field";

/** Same two-column grid on every step so fields line up in rows and columns. */
const FIELD_GRID = "grid gap-x-4 gap-y-5 @lg:grid-cols-2";

interface Props<TBundle extends BundleEntity> extends BundleFormProps<TBundle> {
  config: BundleConfig;
}

/** The one offer/collection editor; everything specific comes from the `config`. */
export function BundleForm<TBundle extends BundleEntity>({ config, mode, initial, products, categories, relatedOptions = [], relatedItemsAvailable = true }: Props<TBundle>) {
  const router = useRouter();
  const editing = mode === "edit";
  const kind = config.kind;
  const { form: formCopy } = config.copy;
  const [saving, setSaving] = useState(false);
  const {
    nameAr, setNameAr,
    nameEn, setNameEn,
    descAr, setDescAr,
    descEn, setDescEn,
    price, setPrice,
    youtubeUrl, setYoutubeUrl,
    media, setMedia,
    arHoverImagePath, setArHoverImagePath,
    enHoverImagePath, setEnHoverImagePath,
    status, setStatus,
    categoryId, setCategoryId,
    rows, relatedItems, setRelatedItems,
    errors, relatedSelectableOptions, originalTotal,
    addRow, removeRow, moveRow, updateRow,
    requirements, checkRequirements, missing, canPublish,
    save
  } = useBundleForm(config, { mode, initial, products, categories, relatedOptions, relatedItemsAvailable });

  const steps = [
    { id: "basics", label: "الأساسيات", title: formCopy.basicsTitle, description: "الاسم باللغتين، القسم، والوصف الظاهر للعميل." },
    { id: "bundle", label: formCopy.bundleLabel, title: formCopy.bundleTitle, description: formCopy.bundleDescription },
    { id: "media", label: "الوسائط", title: formCopy.mediaTitle, description: formCopy.mediaDescription },
    { id: "related", label: "العناصر المرتبطة", title: "العناصر المرتبطة", description: formCopy.relatedDescription }
  ] as const;
  type StepId = (typeof steps)[number]["id"];

  const statusOptions = [
    { value: "inactive", label: "مسودة", hint: formCopy.statusInactiveHint, tone: "neutral" },
    { value: "active", label: "نشط", hint: formCopy.statusActiveHint, tone: "success" }
  ] as const;

  const { step, current, goTo, next, stepIndex, stepItems, reached } = useWizardSteps({
    steps,
    requirements,
    editing,
    checkRequirements
  });

  const uploadContext = (editing ? `${kind}s.update` : `${kind}s.create`) as ErpUploadContext;
  const listHref = `/${kind}s`;
  const savings = originalTotal - Number(price || 0);
  const rootCategories = categories.filter((category) => category.parentId == null);
  const allowedCategoryIds = categoryId != null ? getDescendantCategoryIds(categories, categoryId) : null;
  // Until a category is picked every product stays listed so existing rows don't read as empty.
  const categoryProducts = products.filter(
    (product) => !product.deletedAt && (allowedCategoryIds == null || allowedCategoryIds.has(product.categoryId))
  );

  const submit = async (asStatus?: "inactive") => {
    setSaving(true);
    const didSave = await save(asStatus ? { asStatus } : {});
    setSaving(false);
    if (didSave) {
      router.push(listHref);
      return;
    }
    const publishing = (asStatus ?? status) === "active";
    const target = publishing ? missing[0]?.target : !nameAr.trim() && !nameEn.trim() ? "basics" : undefined;
    if (target) goTo(stepIndex(target as StepId));
  };

  const isLast = step === steps.length - 1;
  const primaryLabel = editing ? "حفظ التعديلات" : status === "active" ? formCopy.primaryPublish : formCopy.primarySave;

  const stepContent: Record<StepId, ReactNode> = {
    basics: (
      <div className="grid gap-5">
        <div className={FIELD_GRID}>
          <BilingualNameFields
            arValue={nameAr}
            enValue={nameEn}
            onArChange={setNameAr}
            onEnChange={setNameEn}
            arError={errors.nameAr}
            enError={errors.nameEn}
          />
        </div>
        <div className={FIELD_GRID}>
          <Field label="القسم" htmlFor={`${kind}-category`} error={errors.categoryId}>
            <CategoryPicker id={`${kind}-category`} categories={rootCategories} value={categoryId} onChange={setCategoryId} />
          </Field>
          <Field label="رابط فيديو يوتيوب" htmlFor={`${kind}-youtube`} hint="اختياري.">
            <Input id={`${kind}-youtube`} dir="ltr" inputMode="url" value={youtubeUrl} onChange={(event) => setYoutubeUrl(event.target.value)} placeholder="https://youtube.com/…" />
          </Field>
        </div>
        <BilingualEditorField label="الوصف" arValue={descAr} onArChange={setDescAr} enValue={descEn} onEnChange={setDescEn} multiline />
      </div>
    ),
    bundle: (
      <div className="grid gap-6">
        <section className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-text-strong">{formCopy.bundleHeading}</h3>
              <p className="text-sm text-text-muted">{formCopy.bundleHeadingHint}</p>
            </div>
            <Button size="sm" onClick={addRow}>
              <Plus /> إضافة منتج
            </Button>
          </div>
          {errors.rows ? <Alert tone="danger">{errors.rows}</Alert> : null}
          {rows.length === 0 ? (
            <div className="grid justify-items-center gap-2 rounded-well border border-dashed border-line-strong bg-sunken px-6 py-10 text-center">
              <p className="text-base font-medium text-text-strong">{formCopy.bundleEmptyTitle}</p>
              <p className="max-w-sm text-sm text-text-muted">{formCopy.bundleEmptyHint}</p>
            </div>
          ) : (
            <>
              <div aria-hidden className="hidden gap-3 px-0.5 text-xs font-medium text-text-muted @2xl:grid @2xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_5.5rem_minmax(0,1fr)_minmax(0,1fr)_2.75rem]">
                <span>المنتج</span>
                <span>المقاس</span>
                <span>الكمية</span>
                <span>السعر الفردي</span>
                <span>المجموع</span>
                <span />
              </div>
              <ol className="grid gap-2">
              {rows.map((row, index) => {
                const product = products.find((candidate) => candidate.id === row.productId);
                const variants = product?.variants ?? [];
                const variant = variants.find((candidate) => candidate.id === row.variantId);
                return (
                  <li
                    key={row.id ?? index}
                    data-testid="bundle-item-row"
                    className="grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-control bg-sunken p-3 @2xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_5.5rem_minmax(0,1fr)_minmax(0,1fr)_2.75rem] @2xl:items-center @2xl:bg-transparent @2xl:p-0"
                  >
                    <div className="col-span-2 flex items-center justify-between @2xl:hidden">
                      <span className="text-sm font-medium text-text-2">
                        عنصر <span className="num">{formatNumber(index + 1)}</span>
                      </span>
                      <Button variant="danger-ghost" size="icon-sm" aria-label="حذف العنصر" onClick={() => removeRow(index)}>
                        <Trash2 />
                      </Button>
                    </div>
                    <Field label={<span className="@2xl:sr-only">المنتج</span>} htmlFor={`${kind}-item-product-${index}`} className="col-span-2 @2xl:col-span-1">
                      <Select id={`${kind}-item-product-${index}`} value={row.productId} onChange={(event) => updateRow(index, { productId: Number(event.target.value) })}>
                        <option value={0}>— اختاري منتجًا —</option>
                        {categoryProducts.map((candidate) => (
                          <option key={candidate.id} value={candidate.id}>{candidate.name.ar}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label={<span className="@2xl:sr-only">المقاس</span>} htmlFor={`${kind}-item-variant-${index}`}>
                      <Select id={`${kind}-item-variant-${index}`} disabled={!product} value={row.variantId} onChange={(event) => updateRow(index, { variantId: Number(event.target.value) })}>
                        <option value={0}>— مقاس —</option>
                        {variants.map((candidate) => (
                          <option key={candidate.id} value={candidate.id}>{candidate.size}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label={<span className="@2xl:sr-only">الكمية</span>} htmlFor={`${kind}-item-qty-${index}`}>
                      <Input
                        id={`${kind}-item-qty-${index}`}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        className="num"
                        value={row.qty}
                        onChange={(event) => updateRow(index, { qty: Number(event.target.value) })}
                      />
                    </Field>
                    <div className="grid content-start gap-1.5">
                      <span className="text-sm font-medium text-text-2 @2xl:sr-only">السعر الفردي</span>
                      <span className="num flex h-10 items-center text-text-2 @2xl:h-auto">{variant ? formatMoney(variant.price) : "—"}</span>
                    </div>
                    <div className="grid content-start gap-1.5">
                      <span className="text-sm font-medium text-text-2 @2xl:sr-only">المجموع</span>
                      <span className="num flex h-10 items-center font-medium text-text-strong @2xl:h-auto">{variant ? formatMoney(variant.price * row.qty) : "—"}</span>
                    </div>
                    <div className="col-span-2 flex items-center justify-end gap-0.5 @2xl:col-span-1">
                      {rows.length > 1 ? (
                        <ReorderButtons index={index} count={rows.length} className="gap-0.5" onMove={moveRow} />
                      ) : null}
                      <Button variant="danger-ghost" size="icon-sm" aria-label="حذف العنصر" className="hidden @2xl:inline-flex" onClick={() => removeRow(index)}>
                        <Trash2 />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ol>
            </>
          )}
        </section>

        <div className={cn(FIELD_GRID, "border-t border-line pt-5")}>
          <Field label={formCopy.priceLabel} htmlFor={`${kind}-price`} error={errors.price} hint={formCopy.priceHint}>
            <InputWithAddon
              id={`${kind}-price`}
              type="number"
              inputMode="decimal"
              min="0"
              className="num"
              addon="ج.م"
              aria-invalid={Boolean(errors.price) || undefined}
              value={price}
              onChange={(event) => setPrice(Number(event.target.value))}
            />
          </Field>
          <div className="grid content-start gap-1.5">
            <span className="text-sm font-medium text-text-2">ملخّص الحساب</span>
            <div className="grid gap-1.5 rounded-control bg-sunken px-3 py-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-text-muted">السعر الأصلي</span>
                <span className="num text-text-2">{formatMoney(originalTotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-text-muted">التوفير</span>
                <span className={cn("num font-medium", savings > 0 ? "text-success" : "text-text-muted")}>{formatMoney(Math.max(0, savings))}</span>
              </div>
            </div>
          </div>
        </div>
        {savings < 0 ? <Alert tone="warning">{formCopy.savingsWarning}</Alert> : null}
      </div>
    ),
    media: (
      <div className="grid gap-6">
        <div className="grid gap-3">
          <EntityMediaUpload value={media} onChange={setMedia} uploadContext={uploadContext} entityLabel={formCopy.entityLabel} testIdPrefix={kind} />
          {errors.image ? <p role="alert" className="text-sm text-danger">{errors.image}</p> : null}
        </div>
        <section className="grid gap-3 border-t border-line pt-5">
          <div>
            <h3 className="text-base font-bold text-text-strong">صورة التمرير</h3>
            <p className="text-sm text-text-muted">{formCopy.hoverDescription}</p>
          </div>
          <HoverImageUpload
            arValue={arHoverImagePath}
            enValue={enHoverImagePath}
            onChange={(lang, value) => (lang === "ar" ? setArHoverImagePath(value) : setEnHoverImagePath(value))}
            uploadContext={uploadContext}
            entityLabel={formCopy.entityLabel}
            testIdPrefix={kind}
          />
        </section>
      </div>
    ),
    related: (
      <div className={cn(FIELD_GRID, "border-t border-line pt-5")}>
        <section className="grid content-start gap-3">
          <div>
            <h3 className="text-base font-bold text-text-strong">العناصر المرتبطة</h3>
            <p className="text-sm text-text-muted">{formCopy.relatedDescription}</p>
          </div>
          {!relatedItemsAvailable ? (
            <Alert tone="warning">
              تعذر تحميل العناصر المرتبطة الحالية، لذلك أُوقف هذا القسم مؤقتًا حتى لا تُحذف. يمكنك تعديل باقي البيانات وحفظها.
            </Alert>
          ) : null}
          <RelatedItemsField
            value={relatedItems ?? []}
            options={relatedSelectableOptions}
            onChange={setRelatedItems}
            disabled={!relatedItemsAvailable}
          />
        </section>
        <section className="grid content-start gap-4">
          <div>
            <h3 className="text-base font-bold text-text-strong">{formCopy.statusHeading}</h3>
            <p className="text-sm text-text-muted">المسودة مخفية عن المتجر حتى تنشريها.</p>
          </div>
          <StatusChoice name={`${kind}-status`} value={status} onChange={setStatus} legend={formCopy.statusHeading} options={statusOptions} />
          {canPublish ? (
            <p className="flex items-center gap-2 text-sm text-text-2">
              <Swatch tone="success" /> كل بيانات النشر مكتملة.
            </p>
          ) : (
            <div className="grid gap-1.5">
              <p className="text-sm text-text-2">مطلوب قبل النشر:</p>
              <ul className="flex flex-wrap gap-1.5">
                {missing.map((requirement) => (
                  <li key={requirement.key}>
                    <button
                      type="button"
                      onClick={() => goTo(stepIndex(requirement.target as StepId))}
                      className="inline-flex h-7 items-center rounded-full bg-warning-soft px-2.5 text-xs font-medium text-warning transition-colors hover:bg-warning-soft/70 pointer-coarse:h-9"
                    >
                      {requirement.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    )
  };

  return (
    <div className="grid gap-5">
      <Stepper steps={stepItems} current={step} isReachable={(index) => index <= reached} onSelect={goTo} />

      <Card>
        <CardHeader title={current.title} description={current.description} actions={<StepCount current={step} total={steps.length} />} />
        <CardBody className="@container">{stepContent[current.id]}</CardBody>
        <footer className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-4 sm:px-6">
          <Button variant="ghost" onClick={() => router.push(listHref)}>إلغاء</Button>
          <div className="ms-auto flex flex-wrap items-center gap-2">
            {step > 0 ? (
              <Button variant="ghost" onClick={() => goTo(step - 1)}>
                <ArrowRight /> السابق
              </Button>
            ) : null}
            {!isLast ? (
              <Button variant={editing ? "secondary" : "primary"} onClick={next}>
                التالي <ArrowLeft />
              </Button>
            ) : null}
            {!editing && !isLast ? (
              <Button variant="ghost" className="underline underline-offset-4" disabled={saving} onClick={() => { void submit("inactive"); }}>
                حفظ كمسودة
              </Button>
            ) : null}
            {editing || isLast ? (
              <Button variant="primary" disabled={saving} onClick={() => { void submit(); }}>
                {saving ? "جارٍ الحفظ…" : primaryLabel}
              </Button>
            ) : null}
          </div>
        </footer>
      </Card>
    </div>
  );
}
