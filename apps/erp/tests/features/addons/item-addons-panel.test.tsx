import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ItemAddonsPanel } from "@/features/addons/components/item-addons-panel";

const products = [
  { name: { ar: "شامبو", en: "Shampoo" }, variants: [{ id: 1, size: "250ml" }] },
  { name: { ar: "بلسم", en: "Conditioner" }, variants: [{ id: 2, size: "500ml" }] }
];

vi.mock("@/infrastructure/store", () => ({
  useStore: (select: (state: { products: typeof products }) => unknown) => select({ products })
}));
vi.mock("@/infrastructure/api/client", () => ({
  api: { get: async () => ({
    items: products.map(({ name, variants: [variant] }) => ({
      id: variant.id, addonItemId: variant.id, addonNameAr: name.ar, addonNameEn: name.en,
      addonSizeLabel: variant.size, addonQty: 1, qtyMode: "per_unit", status: "active",
      triggerType: "offer", triggerId: 7, startsAt: "2026-01-01", endsAt: "2027-01-01"
    }))
  }) }
}));

afterEach(cleanup);

it("filters saved add-ons by name and size and restores the list on clear", async () => {
  render(<ItemAddonsPanel ownerType="offer" ownerId={7} />);
  await screen.findByText(/شامبو/);
  const search = screen.getByRole("searchbox", { name: "بحث في الإضافات المجانية" });
  fireEvent.change(search, { target: { value: " SHAM " } });
  expect(screen.queryByText(/بلسم/)).toBeNull();
  expect(screen.getByText(/شامبو/)).toBeTruthy();
  fireEvent.change(search, { target: { value: "500" } });
  expect(screen.queryByText(/شامبو/)).toBeNull();
  fireEvent.change(search, { target: { value: "xyz" } });
  expect(screen.getByText("لا توجد نتائج.")).toBeTruthy();
  fireEvent.change(search, { target: { value: "" } });
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
});

it("shows live results inline, keeps the choice across searches and resets on reopen", async () => {
  render(<ItemAddonsPanel ownerType="offer" ownerId={7} />);
  await screen.findByText(/شامبو/);
  fireEvent.click(screen.getByRole("button", { name: "إضافة منتج مجاني" }));
  const search = screen.getByRole("searchbox", { name: "بحث عن منتج مجاني" });
  expect(screen.getAllByRole("radio")).toHaveLength(2);
  fireEvent.change(search, { target: { value: "بل" } });
  expect(screen.queryByRole("radio", { name: /شامبو/ })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: /بلسم/ }));
  fireEvent.change(search, { target: { value: "xyz" } });
  expect(screen.getByText("لا توجد نتائج.")).toBeTruthy();
  expect(screen.getByText(/المختار: بلسم/)).toBeTruthy();
  fireEvent.change(search, { target: { value: "sham" } });
  fireEvent.click(screen.getByRole("radio", { name: /شامبو/ }));
  fireEvent.change(search, { target: { value: "" } });
  expect(screen.getByRole("radio", { checked: true }).getAttribute("value")).toBe("1");
  fireEvent.click(screen.getByText("إلغاء"));
  fireEvent.click(screen.getByRole("button", { name: "إضافة منتج مجاني" }));
  expect(screen.getAllByRole("radio")).toHaveLength(2);
  expect(screen.queryByRole("radio", { checked: true })).toBeNull();
});
