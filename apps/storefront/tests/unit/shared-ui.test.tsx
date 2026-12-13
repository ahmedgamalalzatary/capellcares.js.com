import { createElement } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Table,
  TableBody,
  TableCell,
  TableRow
} from "@capella/shared/ui";

describe("shared UI exports", () => {
  it("renders shared button and input primitives in storefront", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();

    render(createElement("div", null,
      createElement(Button, { type: "button", onClick }, "Apply"),
      createElement(Input, { placeholder: "Search products" }),
      createElement(Card, null,
        createElement(CardHeader, null, createElement(CardTitle, null, "Featured")),
        createElement(CardContent, null, "Serum")
      ),
      createElement(Table, null,
        createElement(TableBody, null,
          createElement(TableRow, null, createElement(TableCell, null, "Row"))
        )
      )
    ));

    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(onClick).toHaveBeenCalledTimes(1);

    const input = screen.getByPlaceholderText("Search products");
    await user.type(input, "serum");
    expect(input).toHaveValue("serum");

    expect(screen.getByText("Featured")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Row" })).toBeInTheDocument();
  });
});
