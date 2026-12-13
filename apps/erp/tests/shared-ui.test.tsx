import { createElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  Badge,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@capella/shared/ui";

describe("shared UI exports", () => {
  it("renders shared badge and label primitives in ERP", async () => {
    render(createElement("div", null,
      createElement(Label, { htmlFor: "sku" }, "SKU"),
      createElement(Input, { id: "sku", defaultValue: "CAP-1" }),
      createElement(Badge, { variant: "outline" }, "Draft"),
      createElement(Select, null,
        createElement(SelectTrigger, { "aria-label": "Status" }, createElement(SelectValue, { placeholder: "Choose" })),
        createElement(SelectContent, null, createElement(SelectItem, { value: "draft" }, "Draft"))
      )
    ));

    expect(screen.getByLabelText("SKU")).toHaveValue("CAP-1");
    const drafts = screen.getAllByText("Draft");
    const badge = drafts.find((el) => el.getAttribute("data-slot") === "badge");
    expect(badge).toBeTruthy();

    const combobox = screen.getByRole("combobox", { name: "Status" });
    fireEvent.pointerDown(combobox, { button: 0, ctrlKey: false, pointerType: "mouse" });
    fireEvent.click(await screen.findByRole("option", { name: "Draft" }));

    expect(combobox).toHaveTextContent("Draft");
  });
});
