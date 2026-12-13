import { describe, expect, it } from "vitest";

import { resolveProductUrlFilters } from "@/features/catalog/lib/product-url-filters";

const categories = [
  { id: 1, parentId: null, slug: "care", name: { ar: "العناية", en: "Care" }, isLeaf: false },
  { id: 2, parentId: 1, slug: "serums", name: { ar: "سيروم", en: "Serums" }, isLeaf: true },
  { id: 3, parentId: 1, slug: "dry-skin", name: { ar: "جافة", en: "Dry" }, isLeaf: true },
  { id: 4, parentId: 2, slug: "dry-skin", name: { ar: "جافة", en: "Dry" }, isLeaf: true }
] as any[];

const read = (query: string) => resolveProductUrlFilters(new URLSearchParams(query), categories);

describe("product list filters from the URL", () => {
  it("reads the search text and a known category id", () => {
    expect(read("q=rose&categoryId=2")).toEqual({ initialSearch: "rose", initialCategory: 2 });
  });

  it("falls back to a unique category slug when the id is missing or invalid", () => {
    expect(read("category=serums&categoryId=abc")).toEqual({ initialSearch: "", initialCategory: 2 });
    expect(read("category=serums")).toEqual({ initialSearch: "", initialCategory: 2 });
  });

  it("ignores a duplicate slug and an unknown id rather than guessing", () => {
    expect(read("category=dry-skin")).toEqual({ initialSearch: "", initialCategory: undefined });
    expect(read("categoryId=99")).toEqual({ initialSearch: "", initialCategory: undefined });
  });

  it("returns no filters for a bare listing", () => {
    expect(read("")).toEqual({ initialSearch: "", initialCategory: undefined });
  });
});
