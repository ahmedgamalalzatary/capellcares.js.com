import { describe, expect, it } from "vitest";

import { buildCategoryHref, buildCategoryPath, parseCategoryParam } from "@/shared/lib/category-links";

describe("category links", () => {
  it("puts the category id in the path so each category page can be cached on its own URL", () => {
    expect(buildCategoryHref("en", { id: 62, slug: "curly-hair" })).toBe("/en/category/curly-hair-62");
    expect(buildCategoryPath({ id: 62, slug: "curly-hair" })).toBe("/category/curly-hair-62");
  });

  it("falls back to the bare slug when the id is unknown", () => {
    expect(buildCategoryHref("ar", { slug: "curly-hair" })).toBe("/ar/category/curly-hair");
  });

  it("reads the slug and id back out of the path segment", () => {
    expect(parseCategoryParam("curly-hair-62")).toEqual({ slug: "curly-hair", id: 62 });
    expect(parseCategoryParam("spf-50-7")).toEqual({ slug: "spf-50", id: 7 });
  });

  it("treats a segment without a trailing id as a bare slug", () => {
    expect(parseCategoryParam("curly-hair")).toEqual({ slug: "curly-hair" });
    expect(parseCategoryParam("62")).toEqual({ slug: "62" });
  });
});
