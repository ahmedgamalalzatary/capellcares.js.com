import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toggleAdviceStatus = vi.fn();
const reorderAdvices = vi.fn().mockResolvedValue(undefined);
const { showErrorToast } = vi.hoisted(() => ({ showErrorToast: vi.fn() }));

vi.mock("@/shared/lib/errors", () => ({ showErrorToast }));
vi.mock("@/features/auth/admin-auth", () => ({
  useAdminAuth: () => ({
    user: { name: "Admin User", email: "admin@capella.test", role: "admin", permissionKeys: ["advices.read", "advices.update", "advices.delete", "advices.toggle_status"] },
    hydrated: true,
    logout: vi.fn()
  })
}));
vi.mock("@/shell/admin-shell", () => ({
  AdminShell: ({ children, actions }: any) => createElement("div", null, actions, children)
}));

const mockState = {
  loaded: true,
  advices: [{
    id: 1,
    title: { ar: "نصيحة", en: "Advice" },
    description: { ar: "وصف", en: "Description" },
    videoUrl: "https://instagram.com/capella",
    status: "active" as const,
    sortOrder: 1,
    createdAt: "",
    updatedAt: ""
  }]
};

vi.mock("@/infrastructure/store", () => ({
  useStore: (selector: any) => selector(mockState),
  getStore: () => ({ toggleAdviceStatus, reorderAdvices, deleteAdvice: vi.fn() })
}));

import { AdvicesScreen } from "@/features/advices/screens/advices-screen";

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {}
  }));
  toggleAdviceStatus.mockReset();
  showErrorToast.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AdvicesScreen", () => {
  it("keeps the toggle dialog open and shows the refusal when the server fails", async () => {
    toggleAdviceStatus.mockRejectedValue(new Error("API 500"));
    render(createElement(AdvicesScreen));

    fireEvent.pointerDown(screen.getByRole("button", { name: "إجراءات نصيحة" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "إيقاف" }));
    fireEvent.click(screen.getByRole("button", { name: "تأكيد" }));

    expect(await screen.findByText("تعذر تحديث حالة النصيحة. حاولي مرة أخرى.")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(showErrorToast).toHaveBeenCalled();
  });

  it("hides reorder controls while searching", () => {
    render(createElement(AdvicesScreen));

    fireEvent.change(screen.getByPlaceholderText("ابحثي باسم النصيحة…"), { target: { value: "Advice" } });

    expect(screen.queryByLabelText("تحريك لأسفل")).not.toBeInTheDocument();
  });
});
