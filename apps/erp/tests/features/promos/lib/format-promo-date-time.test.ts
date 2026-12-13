import { describe, expect, it } from "vitest";
import { formatPromoDateTime } from "@/features/promos/lib/format-promo-date-time";

describe("formatPromoDateTime", () => {
  it("formats in Cairo time with Latin digits", () => {
    const formatted = formatPromoDateTime("2026-06-01T10:00:00.000Z");
    expect(formatted).toMatch(/2026/);
    expect(formatted).toMatch(/1:00|01:00|13:00/);
    expect(formatted).not.toMatch(/[٠-٩]/);
  });
});
