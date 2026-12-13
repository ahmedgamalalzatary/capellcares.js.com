"use client";

import { useSearchParams } from "next/navigation";
import { ProductGrid } from "./product-grid";
import { resolveProductUrlFilters } from "@/lib/product-url-filters";
import type { ProductGridProps } from "../../../types/product-grid.types";

/** The products grid opened on the search text and category in the URL. It reads the URL in the browser, so the page around it stays cached; render it under Suspense with the unfiltered grid as the fallback. */
export function ProductGridFromUrl(props: Omit<ProductGridProps, "initialSearch" | "initialCategory">) {
  const searchParams = useSearchParams();
  const { initialSearch, initialCategory } = resolveProductUrlFilters(new URLSearchParams(searchParams.toString()), props.categories);
  return <ProductGrid {...props} initialSearch={initialSearch} initialCategory={initialCategory} />;
}
