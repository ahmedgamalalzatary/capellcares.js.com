import { createElement } from "react";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RevealText } from "@/features/ask-capella/components/ask-capella-reveal";

function stubMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduce && query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} }));
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("RevealText", () => {
  it("writes a new answer out word by word", () => {
    vi.useFakeTimers();
    stubMotion(false);
    render(createElement(RevealText, { text: "Try the rose serum tonight", animate: true }));

    const paragraph = screen.getByTestId("reveal-text");
    expect(paragraph.textContent).toBe("Try");

    // Each step schedules the next after rendering, so time moves on in small steps, as it does for real.
    const tick = () => act(() => { vi.advanceTimersByTime(30); });
    tick();
    expect(paragraph.textContent?.split(" ").length).toBeGreaterThan(1);
    expect(paragraph.textContent).not.toBe("Try the rose serum tonight");

    for (let i = 0; i < 10; i += 1) tick();
    expect(paragraph.textContent).toBe("Try the rose serum tonight");
  });

  it("the whole answer is there for screen readers from the start", () => {
    vi.useFakeTimers();
    stubMotion(false);
    render(createElement(RevealText, { text: "Try the rose serum", animate: true }));

    expect(screen.getByText("Try the rose serum", { selector: ".sr-only" })).toBeInTheDocument();
  });

  it("shows the whole answer at once for people who ask for less motion, and for older answers", () => {
    stubMotion(true);
    const { unmount } = render(createElement(RevealText, { text: "Try the rose serum", animate: true }));
    expect(screen.getByTestId("reveal-text").textContent).toBe("Try the rose serum");
    unmount();

    stubMotion(false);
    render(createElement(RevealText, { text: "An older answer", animate: false }));
    expect(screen.getByTestId("reveal-text").textContent).toBe("An older answer");
  });
});
