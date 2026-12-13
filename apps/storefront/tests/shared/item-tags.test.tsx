import { createElement } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ItemTags } from "@/shared/components/ui/item-tags";

describe("ItemTags", () => {
  it("uses stable unique keys when labels collide", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { rerender } = render(createElement(ItemTags, {
      variant: "badge",
      tags: [
        { kind: "offer", label: "Sale", href: "/en/offers/a" },
        { kind: "offer", label: "Sale", href: "/en/offers/b" }
      ]
    }));

    expect(screen.getAllByRole("link", { name: "Sale" }).map((link) => link.getAttribute("href")))
      .toEqual(["/en/offers/a", "/en/offers/b"]);

    rerender(createElement(ItemTags, {
      variant: "badge",
      tags: [
        { kind: "offer", label: "Sale", href: "/en/offers/b" },
        { kind: "offer", label: "Sale", href: "/en/offers/a" }
      ]
    }));

    expect(screen.getAllByRole("link", { name: "Sale" }).map((link) => link.getAttribute("href")))
      .toEqual(["/en/offers/b", "/en/offers/a"]);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
