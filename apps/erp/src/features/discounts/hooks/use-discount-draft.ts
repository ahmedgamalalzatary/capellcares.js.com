"use client";

import { useMemo, useState } from "react";
import { toggleId } from "@/features/discounts/lib/discount";
import { buildDiscountTargets, isTargetExcluded, type DiscountCatalog, type DiscountTarget } from "@/features/discounts/lib/targets";

export type DiscountType = "percentage" | "fixed";

export type DiscountRequirement = {
  key: string;
  label: string;
  target: string;
  ok: boolean;
};

export function useDiscountDraft(catalog: DiscountCatalog) {
  const [productIds, setProductIds] = useState<number[]>([]);
  const [offerIds, setOfferIds] = useState<number[]>([]);
  const [collectionIds, setCollectionIds] = useState<number[]>([]);
  const [categoryIds, setCategoryIds] = useState<number[]>([]);
  const [excludedVariants, setExcludedVariants] = useState<number[]>([]);
  const [excludedOffers, setExcludedOffers] = useState<number[]>([]);
  const [excludedCollections, setExcludedCollections] = useState<number[]>([]);
  const [type, setType] = useState<DiscountType>("percentage");
  const [value, setValue] = useState(0);
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const excluded = { variants: excludedVariants, offers: excludedOffers, collections: excludedCollections };

  const targets = useMemo(
    () => buildDiscountTargets({ ...catalog, productIds, offerIds, collectionIds, categoryIds }),
    [catalog, productIds, offerIds, collectionIds, categoryIds]
  );

  const isExcluded = (target: DiscountTarget) => isTargetExcluded(target, excluded);
  const included = targets.filter((target) => !isExcluded(target));
  const invalidFixed = type === "fixed" ? included.filter((target) => value >= target.price) : [];
  const invalidZero = included.some((target) => target.price <= 0);
  const validDates = Boolean(startsAt && endsAt && new Date(startsAt).getTime() < new Date(endsAt).getTime());

  const requirements: DiscountRequirement[] = [
    { key: "items", label: "اختيار عنصر واحد على الأقل", target: "items", ok: included.length > 0 },
    { key: "value", label: "قيمة خصم صحيحة", target: "details", ok: value > 0 && Number.isFinite(value) && (type !== "percentage" || value <= 100) },
    { key: "dates", label: "فترة الخصم", target: "details", ok: validDates },
    { key: "amounts", label: "مبالغ صحيحة", target: "review", ok: invalidFixed.length === 0 && !invalidZero }
  ];
  const missing = requirements.filter((requirement) => !requirement.ok);

  const checkRequirements = (keys: string[]) => {
    const failing = requirements.filter((requirement) => keys.includes(requirement.key) && !requirement.ok);
    setErrors((current) => {
      const next = { ...current };
      for (const key of keys) delete next[key];
      for (const requirement of failing) next[requirement.key] = requirement.label;
      return next;
    });
    return failing.length === 0;
  };

  const selectionPayload = () => ({
    productIds,
    offerIds,
    collectionIds,
    categoryIds,
    excludeVariantIds: targets.filter((target) => target.kind === "variant" && isExcluded(target)).map((target) => target.id),
    excludeOfferIds: targets.filter((target) => target.kind === "offer" && isExcluded(target)).map((target) => target.id),
    excludeCollectionIds: targets.filter((target) => target.kind === "collection" && isExcluded(target)).map((target) => target.id)
  });

  const toggleExclusion = (kind: DiscountTarget["kind"], id: number) => {
    const setter = kind === "variant" ? setExcludedVariants : kind === "offer" ? setExcludedOffers : setExcludedCollections;
    setter((current) => toggleId(current, id));
  };

  const clearSelection = () => {
    setProductIds([]);
    setOfferIds([]);
    setCollectionIds([]);
    setCategoryIds([]);
    setExcludedVariants([]);
    setExcludedOffers([]);
    setExcludedCollections([]);
  };

  return {
    productIds,
    offerIds,
    collectionIds,
    categoryIds,
    excluded,
    type,
    value,
    startsAt,
    endsAt,
    errors,
    targets,
    included,
    invalidFixed,
    invalidZero,
    validDates,
    requirements,
    missing,
    canApply: missing.length === 0,
    setType,
    setValue,
    setStartsAt,
    setEndsAt,
    toggleProduct: (id: number) => setProductIds((current) => toggleId(current, id)),
    toggleOffer: (id: number) => setOfferIds((current) => toggleId(current, id)),
    toggleCollection: (id: number) => setCollectionIds((current) => toggleId(current, id)),
    toggleCategory: (id: number) => setCategoryIds((current) => toggleId(current, id)),
    toggleExclusion,
    isExcluded,
    checkRequirements,
    selectionPayload,
    clearSelection
  };
}
