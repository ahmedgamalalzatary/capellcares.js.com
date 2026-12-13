"use client";

import { useRouter } from "next/navigation";
import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ChevronLeft, ImagePlus } from "lucide-react";
import type { Category } from "@capella/shared";
import { StepCount, Stepper } from "@/shared/components/admin/stepper";
import { useWizardSteps } from "@/shared/hooks/use-wizard-steps";
import { Alert } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Card, CardBody, CardHeader } from "@/shared/components/ui/card";
import { Field } from "@/shared/components/ui/field";
import { Select } from "@/shared/components/ui/input";
import { resolveMediaSrc, validateImageFile } from "@/shared/lib/media";
import { useImageUpload } from "@/shared/hooks/use-image-upload";
import { ImageActions } from "@/shared/components/forms/image-actions";
import { LangSlotRow } from "@/shared/components/forms/media-frame";
import { api, type ErpUploadContext } from "@/infrastructure/api/client";
import { getErrorMessage } from "@/shared/lib/errors";
import { buildCategoryTreeOptions, getDescendantCategoryIds } from "@/shared/catalog/category-tree";
import { showErrorToast } from "@/shared/lib/errors";
import { getStore } from "@/infrastructure/store";
import { cn } from "@/shared/lib/utils";
import { BilingualNameFields } from "@/shared/components/forms/editor-form-parts";
import { slugifyFormName } from "@/shared/catalog/slug";

interface Props {
  mode: "new" | "edit";
  initial?: Category;
  categories: Category[];
}

const STEPS = [
  { id: "basics", label: "الأساسيات", title: "ما هو هذا القسم؟", description: "الاسم باللغتين، وموقعه في شجرة الأقسام." },
  { id: "image", label: "الصورة", title: "صورة القسم", description: "للقسم الرئيسي: صورة لكل لغة تظهر في صف الأقسام بالمتجر. للقسم الفرعي المباشر: صورة تظهر في قوائم المتجر." }
] as const;

type StepId = (typeof STEPS)[number]["id"];

const FIELD_GRID = "grid gap-x-4 gap-y-5 @lg:grid-cols-2";

function ImageWell({
  value,
  onChange,
  uploadContext,
  disabled
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  uploadContext: ErpUploadContext;
  disabled?: boolean;
}) {
  const { busy, error, upload } = useImageUpload(uploadContext);

  const handleFiles = async (files: FileList | null) => {
    const url = await upload(files);
    if (url) onChange(url);
  };

  return (
    <div className="grid w-fit max-w-full gap-2">
      <div className="flex flex-wrap items-center gap-4 rounded-well bg-sunken p-3">
        <div className="size-24 shrink-0">
          {value ? (
            <img src={resolveMediaSrc(value)} alt="" className="size-full rounded-thumb object-cover" />
          ) : (
            <div className="grid size-full place-items-center rounded-thumb border border-dashed border-line-strong text-text-muted">
              <ImagePlus aria-hidden className="size-5" />
            </div>
          )}
        </div>
        <div className="grid min-w-0 gap-1">
          <span className="text-base font-medium text-text-strong">{value ? "الصورة مضافة" : "لا توجد صورة"}</span>
          <span className="text-xs text-text-muted">PNG أو JPG أو WEBP — حتى 4 ميجابايت.</span>
          <ImageActions
            className="mt-1"
            hasImage={Boolean(value)}
            busy={busy}
            canUpload={!disabled && !busy}
            disabled={disabled}
            onFiles={(files) => { void handleFiles(files); }}
            onRemove={() => onChange(null)}
            removeLabel="إزالة الصورة"
            replaceLabel="استبدال الصورة"
          />
        </div>
      </div>
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}

/** A main category's two shop pictures (Arabic and English), side by side; the shop shows the other language's picture when one is missing.
 * The upload itself is owned by CategoryForm, so it outlives this field when the wizard changes step and Save can wait for it. */
function ShopImagesField({
  arValue,
  enValue,
  uploading,
  error,
  onUpload,
  onRemove,
  disabled
}: {
  arValue: string | null;
  enValue: string | null;
  uploading: "ar" | "en" | null;
  error: string | null;
  onUpload: (lang: "ar" | "en", files: FileList | null) => void;
  onRemove: (lang: "ar" | "en") => void;
  disabled?: boolean;
}) {
  return (
    <div className="@container grid gap-3">
      <div className="grid gap-4 @lg:grid-cols-2">
        {(["ar", "en"] as const).map((lang) => {
          const value = lang === "ar" ? arValue : enValue;
          const other = lang === "ar" ? enValue : arValue;
          return (
            <LangSlotRow
              key={lang}
              lang={lang}
              title={lang === "ar" ? "الصورة العربية" : "الصورة الإنجليزية"}
              emptyNote={other ? "تظهر الصورة الأخرى بدلها" : "غير مضافة"}
              src={value ? resolveMediaSrc(value) : null}
              inputTestId={`category-shop-image-${lang}-input`}
              canUpload={!disabled && uploading === null}
              busy={uploading !== null}
              onFiles={(files) => onUpload(lang, files)}
              onRemove={() => onRemove(lang)}
              removeLabel={`إزالة الصورة ${lang === "ar" ? "العربية" : "الإنجليزية"}`}
            />
          );
        })}
      </div>
      {uploading ? <p role="status" className="text-sm text-text-muted">جارٍ رفع الصورة…</p> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </div>
  );
}

export function CategoryForm({ mode, initial, categories }: Props) {
  const router = useRouter();
  const editing = mode === "edit";
  const [nameAr, setNameAr] = useState(initial?.name.ar ?? "");
  const [nameEn, setNameEn] = useState(initial?.name.en ?? "");
  const [parentId, setParentId] = useState<number | null>(initial?.parentId ?? null);
  const [imagePath, setImagePath] = useState(initial?.imagePath ?? null);
  const [arShopImagePath, setArShopImagePath] = useState(initial?.arShopImagePath ?? null);
  const [enShopImagePath, setEnShopImagePath] = useState(initial?.enShopImagePath ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [shopUploading, setShopUploading] = useState<"ar" | "en" | null>(null);
  const [shopUploadError, setShopUploadError] = useState<string | null>(null);
  // Only the latest shop-picture upload may write its result; an older one that finishes late is ignored.
  const shopUploadSeq = useRef(0);

  const setShopImage = (lang: "ar" | "en", value: string | null) => (lang === "ar" ? setArShopImagePath(value) : setEnShopImagePath(value));

  const uploadShopImage = async (lang: "ar" | "en", files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const validationError = validateImageFile(file);
    if (validationError) {
      setShopUploadError(validationError);
      return;
    }
    const seq = ++shopUploadSeq.current;
    setShopUploading(lang);
    setShopUploadError(null);
    try {
      const result = await api.uploadImage(file, uploadContext);
      if (seq === shopUploadSeq.current) setShopImage(lang, result.url);
    } catch (uploadError) {
      if (seq === shopUploadSeq.current) setShopUploadError(getErrorMessage(uploadError, "تعذر رفع الصورة"));
    } finally {
      if (seq === shopUploadSeq.current) setShopUploading(null);
    }
  };

  const availableCategories = useMemo(() => {
    const excluded = initial ? getDescendantCategoryIds(categories, initial.id) : new Set<number>([-1]);
    return categories.filter((category) => !category.deletedAt && !excluded.has(category.id));
  }, [categories, initial]);

  const parentOptions = useMemo(() => buildCategoryTreeOptions(availableCategories), [availableCategories]);
  const selectedPath = useMemo(() => {
    const byId = new Map(availableCategories.map((category) => [category.id, category]));
    const segments: string[] = [];
    let currentId = parentId;
    const guard = new Set<number>();
    while (currentId != null && !guard.has(currentId)) {
      guard.add(currentId);
      const current = byId.get(currentId);
      if (!current) break;
      segments.unshift(current.name.ar);
      currentId = current.parentId;
    }
    return segments;
  }, [availableCategories, parentId]);

  const selectedDepth = selectedPath.length;
  const canEditImage = selectedDepth === 1;
  const canEditShopImages = selectedDepth === 0;
  const uploadContext: ErpUploadContext = mode === "edit" ? "categories.update" : "categories.create";

  const requirements = useMemo(() => [
    { key: "nameAr", label: "الاسم بالعربية", target: "basics", ok: nameAr.trim().length > 0 },
    { key: "nameEn", label: "الاسم بالإنجليزية", target: "basics", ok: nameEn.trim().length > 0 }
  ], [nameAr, nameEn]);

  const checkRequirements = (keys: string[]) => {
    const failing = requirements.filter((requirement) => keys.includes(requirement.key) && !requirement.ok);
    setErrors((current) => {
      const next = { ...current };
      for (const key of keys) delete next[key];
      for (const requirement of failing) next[requirement.key] = requirement.key === "nameAr" ? "أدخلي الاسم بالعربية" : "أدخلي الاسم بالإنجليزية";
      return next;
    });
    return failing.length === 0;
  };

  const { step, current, goTo, next, stepIndex, stepItems, reached } = useWizardSteps({
    steps: STEPS,
    requirements,
    editing,
    validateWhenEditing: true,
    checkRequirements
  });

  const save = async () => {
    if (shopUploading) return;
    const nextErrors: Record<string, string> = {};
    if (!nameAr.trim()) nextErrors.nameAr = "أدخلي الاسم بالعربية";
    if (!nameEn.trim()) nextErrors.nameEn = "أدخلي الاسم بالإنجليزية";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      goTo(stepIndex("basics"));
      return;
    }
    setSaving(true);
    try {
      await getStore().upsertCategory({
        id: initial?.id,
        slug: initial?.slug ?? slugifyFormName(nameEn),
        name: { ar: nameAr.trim(), en: nameEn.trim() },
        parentId,
        imagePath: canEditImage ? imagePath : null,
        enShopImagePath: canEditShopImages ? enShopImagePath : null,
        arShopImagePath: canEditShopImages ? arShopImagePath : null,
        isLeaf: true,
        deletedAt: initial?.deletedAt ?? null
      });
      router.push("/categories");
    } catch (error) {
      showErrorToast(error);
    } finally {
      setSaving(false);
    }
  };

  const isLast = step === STEPS.length - 1;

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
          <Field label="القسم الأب (اختياري)" htmlFor="category-parent" hint="اتركيه فارغًا ليكون قسمًا رئيسيًا.">
            <Select
              id="category-parent"
              value={parentId ?? ""}
              onChange={(event) => setParentId(event.target.value ? Number(event.target.value) : null)}
            >
              <option value="">— قسم رئيسي —</option>
              {parentOptions.map((option) => (
                <option key={option.id} value={option.id}>{`${"— ".repeat(option.depth)}${option.label}`}</option>
              ))}
            </Select>
          </Field>
          <Field label="الموقع في الشجرة">
            <div data-testid="category-path" className="flex h-10 min-w-0 items-center gap-1.5 overflow-hidden rounded-control bg-sunken px-3 shadow-[inset_0_0_0_1px_var(--line)] pointer-coarse:h-11">
              {selectedPath.length === 0 ? (
                <span className="text-sm text-text-muted">قسم رئيسي</span>
              ) : (
                selectedPath.map((segment, index) => (
                  <Fragment key={`${segment}-${index}`}>
                    {index > 0 ? <ChevronLeft aria-hidden className="size-3.5 shrink-0 text-icon-faint" /> : null}
                    <span className={cn("truncate text-sm", index === selectedPath.length - 1 ? "font-medium text-text-strong" : "text-text-2")}>
                      {segment}
                    </span>
                  </Fragment>
                ))
              )}
            </div>
          </Field>
        </div>
      </div>
    ),
    image: (
      <div className="grid gap-3">
        {canEditShopImages ? (
          <ShopImagesField
            arValue={arShopImagePath}
            enValue={enShopImagePath}
            uploading={shopUploading}
            error={shopUploadError}
            onUpload={(lang, files) => { void uploadShopImage(lang, files); }}
            onRemove={(lang) => setShopImage(lang, null)}
            disabled={saving}
          />
        ) : canEditImage ? (
          <ImageWell value={imagePath} onChange={setImagePath} uploadContext={uploadContext} disabled={saving} />
        ) : (
          <Alert tone="info">صور القسم متاحة للأقسام الرئيسية والأقسام الفرعية المباشرة فقط.</Alert>
        )}
      </div>
    )
  };

  return (
    <div className="grid gap-5">
      <Stepper steps={stepItems} current={step} isReachable={(index) => index <= reached} onSelect={goTo} />

      <Card>
        <CardHeader title={current.title} description={current.description} actions={<StepCount current={step} total={STEPS.length} />} />
        <CardBody className="@container">{stepContent[current.id]}</CardBody>
        <footer className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-4 sm:px-6">
          <Button variant="ghost" onClick={() => router.push("/categories")}>إلغاء</Button>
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
            {editing || isLast ? (
              <Button variant="primary" disabled={saving || shopUploading !== null} onClick={() => { void save(); }}>
                {saving ? "جارٍ الحفظ…" : editing ? "حفظ التعديلات" : "إنشاء القسم"}
              </Button>
            ) : null}
          </div>
        </footer>
      </Card>
    </div>
  );
}
