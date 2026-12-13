"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { AdminConfirmModal } from "@/shared/components/admin/admin-confirm-modal";
import { ForbiddenPage } from "@/shell/permission-gate";
import { StepCount, Stepper } from "@/shared/components/admin/stepper";
import { useWizardSteps } from "@/shared/hooks/use-wizard-steps";
import { useAdminAuth } from "@/features/auth/admin-auth";
import { AdminShell } from "@/shell/admin-shell";
import { Alert } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Card, CardBody, CardHeader } from "@/shared/components/ui/card";
import { Field } from "@/shared/components/ui/field";
import { Input, InputWithAddon, Select } from "@/shared/components/ui/input";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { api } from "@/infrastructure/api/client";
import { buildCategoryTreeOptions } from "@/shared/catalog/category-tree";
import { getErrorMessage } from "@/shared/lib/errors";
import { formatMoney, formatNumber } from "@/shared/lib/format";
import { hasErpPermission } from "@/infrastructure/session/erp-permissions";
import { getStore, useStore } from "@/infrastructure/store";
import { cn } from "@/shared/lib/utils";
import { SelectionGroup } from "@/features/discounts/components/selection-group";
import { previewPrice } from "@/features/discounts/lib/discount";
import type { DiscountCatalog } from "@/features/discounts/lib/targets";
import { useDiscountDraft } from "@/features/discounts/hooks/use-discount-draft";

const STEPS = [
  { id: "items", label: "العناصر", title: "اختاري العناصر", description: "يمكنك جمع منتجات وأقسام وعروض ومجموعات في خصم واحد." },
  { id: "details", label: "بيانات الخصم", title: "بيانات الخصم", description: "نوع الخصم وقيمته وفترة تطبيقه." },
  { id: "review", label: "المراجعة والتطبيق", title: "مراجعة العناصر والتطبيق", description: "راجعي العناصر المستهدفة ثم طبّقي الخصم." }
] as const;

type StepId = (typeof STEPS)[number]["id"];

const FIELD_GRID = "grid gap-x-4 gap-y-5 @lg:grid-cols-2";

export default function BulkDiscountsScreen() {
  const router = useRouter();
  const { user } = useAdminAuth();
  const products = useStore((state) => state.products);
  const offers = useStore((state) => state.offers);
  const collections = useStore((state) => state.collections);
  const categories = useStore((state) => state.categories);
  const loaded = useStore((state) => state.loaded);
  const loadError = useStore((state) => state.error);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const categoryOptions = buildCategoryTreeOptions(categories);
  const draft = useDiscountDraft({ categories, products, offers, collections } as DiscountCatalog);

  const { step, current, goTo, next, stepIndex, stepItems, reached } = useWizardSteps({
    steps: STEPS,
    requirements: draft.requirements,
    checkRequirements: draft.checkRequirements
  });

  const save = async () => {
    if (!draft.checkRequirements(["items", "value", "dates", "amounts"])) {
      goTo(!draft.included.length ? stepIndex("items") : stepIndex("details"));
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await api.post("/api/erp/discounts/bulk", {
        ...draft.selectionPayload(),
        discount: { type: draft.type, value: draft.value, startsAt: new Date(draft.startsAt).toISOString(), endsAt: new Date(draft.endsAt).toISOString(), status: "active" }
      });
      await getStore().refetch();
      toast.success("تم تطبيق الخصم على العناصر المختارة.");
      goTo(0);
      draft.clearSelection();
    } catch (error) {
      setSaveError(getErrorMessage(error, "تعذر تطبيق الخصم."));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (saving || draft.included.length === 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      await api.post("/api/erp/discounts/bulk", { ...draft.selectionPayload(), discount: null });
      await getStore().refetch();
      toast.success("تمت إزالة الخصومات عن العناصر المختارة.");
      setConfirmRemove(false);
      goTo(0);
      draft.clearSelection();
    } catch (error) {
      setSaveError(getErrorMessage(error, "تعذر إزالة الخصومات."));
      setConfirmRemove(false);
    } finally {
      setSaving(false);
    }
  };

  if (!hasErpPermission(user, "discounts.manage")) {
    return (
      <ForbiddenPage title="إدارة الخصومات" crumbs={[{ label: "إدارة الخصومات" }]} message="لا تملكين صلاحية إدارة الخصومات." />
    );
  }

  const isLast = step === STEPS.length - 1;
  const canApply = draft.canApply && !saving;

  const stepContent: Record<StepId, ReactNode> = {
    items: (
      <div className="grid gap-5 @3xl:grid-cols-2">
        <SelectionGroup title="الأقسام" prefix="قسم" items={categoryOptions.map((option) => ({ id: option.id, label: option.label, depth: option.depth }))} selected={draft.categoryIds} onToggle={draft.toggleCategory} />
        <SelectionGroup title="المنتجات" prefix="منتج" items={products.filter((item) => !item.deletedAt).map((item) => ({ id: item.id, label: item.name.ar }))} selected={draft.productIds} onToggle={draft.toggleProduct} />
        <SelectionGroup title="العروض" prefix="عرض" items={offers.filter((item) => !item.deletedAt).map((item) => ({ id: item.id, label: item.name.ar }))} selected={draft.offerIds} onToggle={draft.toggleOffer} />
        <SelectionGroup title="المجموعات" prefix="مجموعة" items={collections.filter((item) => !item.deletedAt).map((item) => ({ id: item.id, label: item.name.ar }))} selected={draft.collectionIds} onToggle={draft.toggleCollection} />
      </div>
    ),
    details: (
      <div className="grid gap-5">
        <div className={FIELD_GRID}>
          <Field label="نوع الخصم" htmlFor="bulk-discount-type">
            <Select id="bulk-discount-type" value={draft.type} onChange={(event) => draft.setType(event.target.value as "percentage" | "fixed")}>
              <option value="percentage">نسبة مئوية</option>
              <option value="fixed">مبلغ ثابت</option>
            </Select>
          </Field>
          <Field label="قيمة الخصم" htmlFor="bulk-discount-value" error={draft.errors.value}>
            <InputWithAddon
              id="bulk-discount-value"
              type="number"
              inputMode="decimal"
              min="0"
              max={draft.type === "percentage" ? 100 : undefined}
              className="num"
              addon={draft.type === "percentage" ? "%" : "ج.م"}
              aria-invalid={Boolean(draft.errors.value) || undefined}
              value={draft.value}
              onChange={(event) => draft.setValue(Number(event.target.value))}
            />
          </Field>
          <Field label="بداية الخصم" htmlFor="bulk-discount-start" error={draft.errors.dates}>
            <Input id="bulk-discount-start" type="datetime-local" value={draft.startsAt} onChange={(event) => draft.setStartsAt(event.target.value)} />
          </Field>
          <Field label="نهاية الخصم" htmlFor="bulk-discount-end">
            <Input id="bulk-discount-end" type="datetime-local" value={draft.endsAt} onChange={(event) => draft.setEndsAt(event.target.value)} />
          </Field>
        </div>
      </div>
    ),
    review: (
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-text-2"><span className="num font-medium text-text-strong">{formatNumber(draft.included.length)}</span> عنصر مستهدف</span>
        </div>
        {draft.targets.length === 0 ? (
          <div className="rounded-well border border-dashed border-line-strong bg-sunken px-6 py-10 text-center text-sm text-text-muted">
            لم تختاري أي عنصر بعد. عودي إلى خطوة العناصر.
          </div>
        ) : (
          <div className="grid max-h-[30rem] overflow-y-auto rounded-well shadow-[inset_0_0_0_1px_var(--line)]">
            {draft.targets.map((target) => {
              const excluded = draft.isExcluded(target);
              return (
                <label
                  key={`${target.kind}:${target.id}`}
                  className={cn(
                    "grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-line px-3 py-2.5 transition-colors last:border-b-0 hover:bg-sunken",
                    excluded && "opacity-50"
                  )}
                >
                  <input
                    type="checkbox"
                    className="size-4"
                    aria-label={`استبعاد ${target.label}`}
                    checked={!excluded}
                    onChange={() => draft.toggleExclusion(target.kind, target.id)}
                  />
                  <span className="grid min-w-0 gap-0.5">
                    <span className="truncate text-base text-text-strong">{target.label}</span>
                    {target.hasDiscount ? <span className="text-xs text-warning">خصم موجود سيُستبدل</span> : null}
                  </span>
                  <span className="flex items-center gap-1.5 whitespace-nowrap text-sm text-text-muted">
                    <span className="num">{formatMoney(target.price)}</span>
                    <ArrowLeft aria-hidden className="size-3.5 text-icon-faint" />
                    <span className="num text-text-2">{formatMoney(previewPrice(target.price, draft.type, draft.value))}</span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
        {draft.invalidFixed.length > 0 ? <Alert tone="danger">المبلغ الثابت يساوي أو يتجاوز سعر {formatNumber(draft.invalidFixed.length)} من العناصر المختارة.</Alert> : null}
        {draft.invalidZero ? <Alert tone="danger">لا يمكن تطبيق خصم على عنصر سعره صفر.</Alert> : null}
        {draft.type === "percentage" && draft.value > 100 ? <Alert tone="danger">النسبة لا يمكن أن تتجاوز 100%.</Alert> : null}
        {!draft.validDates && (draft.startsAt || draft.endsAt) ? <Alert tone="warning">تأكدي أن تاريخ النهاية بعد تاريخ البداية.</Alert> : null}
        {saveError ? <Alert tone="danger">{saveError}</Alert> : null}
      </div>
    )
  };

  return (
    <AdminShell
      title="إدارة الخصومات"
      description="اختاري منتجات أو أقسامًا أو عروضًا أو مجموعات وطبّقي خصمًا واحدًا عليها."
      crumbs={[{ label: "المنتجات", href: "/products" }, { label: "إدارة الخصومات" }]}
    >
      {!loaded ? (
        <div className="grid gap-5">
          <Skeleton className="h-16 rounded-well" />
          <Skeleton className="h-72 rounded-well" />
        </div>
      ) : loadError ? (
        <Alert tone="danger" title="تعذر تحميل العناصر">{loadError}</Alert>
      ) : (
        <div className="grid gap-5">
          <Stepper steps={stepItems} current={step} isReachable={(index) => index <= reached} onSelect={goTo} />

          <Card>
            <CardHeader title={current.title} description={current.description} actions={<StepCount current={step} total={STEPS.length} />} />
            <CardBody className="@container">{stepContent[current.id]}</CardBody>
            <footer className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-4 sm:px-6">
              <Button variant="ghost" onClick={() => router.push("/products")}>إلغاء</Button>
              <div className="ms-auto flex flex-wrap items-center gap-2">
                {step > 0 ? (
                  <Button variant="ghost" onClick={() => goTo(step - 1)}>
                    <ArrowRight /> السابق
                  </Button>
                ) : null}
                {!isLast ? (
                  <Button variant="primary" onClick={next}>
                    التالي <ArrowLeft />
                  </Button>
                ) : (
                  <>
                    <Button variant="ghost" disabled={draft.included.length === 0 || saving} onClick={() => setConfirmRemove(true)}>إزالة الخصومات</Button>
                    <Button variant="primary" disabled={!canApply} onClick={() => { void save(); }}>
                      {saving ? "جارٍ التطبيق…" : "تطبيق الخصم"}
                    </Button>
                  </>
                )}
              </div>
            </footer>
          </Card>
        </div>
      )}

      <AdminConfirmModal
        open={confirmRemove}
        title="إزالة الخصومات"
        confirmLabel="تأكيد الإزالة"
        tone="danger"
        onClose={() => setConfirmRemove(false)}
        onConfirm={remove}
        disableCancel={saving}
        disableConfirm={saving}
      >
        <p>ستُزال الخصومات الحالية عن {formatNumber(draft.included.length)} من العناصر المختارة.</p>
      </AdminConfirmModal>
    </AdminShell>
  );
}
