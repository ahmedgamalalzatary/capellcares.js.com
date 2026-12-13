import { createElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDict } from "@capella/shared";

vi.mock("@/features/ask-capella/components/ask-capella-overlay", () => ({
  AskCapellaOverlay: ({ onClose }: { onClose: () => void }) =>
    createElement("div", { role: "dialog", "aria-label": "assistant" },
      createElement("button", { type: "button", onClick: onClose }, "close"))
}));

import { AskCapellaButton } from "@/features/ask-capella/components/ask-capella-button";

beforeEach(() => {
  window.sessionStorage.clear();
});

describe.each([["en"], ["ar"]] as const)("AskCapellaButton (%s)", (lang) => {
  it("opens the assistant from its localized launcher label", () => {
    const dict = getDict(lang);
    render(createElement(AskCapellaButton, { lang }));

    const launcher = screen.getByRole("button", { name: dict.ask.button });
    fireEvent.click(launcher);

    expect(screen.getByRole("dialog", { name: "assistant" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: dict.ask.button })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "close" }));

    expect(screen.getByRole("button", { name: dict.ask.button })).toHaveFocus();
  });
});
