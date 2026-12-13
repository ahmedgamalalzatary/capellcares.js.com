import { createElement } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { login, replace } = vi.hoisted(() => ({ login: vi.fn(), replace: vi.fn() }));
let currentUser: { name: string; email: string; role: "admin" | "staff"; permissionKeys: string[] } | null = null;

vi.mock("@/features/auth/admin-auth", () => ({
  useAdminAuth: () => ({ user: currentUser, hydrated: true, login })
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace })
}));

import { LoginScreen } from "@/features/auth/screens/login-screen";

beforeEach(() => {
  login.mockReset();
  replace.mockReset();
  currentUser = null;
});

describe("LoginScreen", () => {
  it("submits the typed credentials and opens the dashboard", async () => {
    login.mockResolvedValue({ ok: true });
    render(createElement(LoginScreen));

    fireEvent.change(screen.getByLabelText("البريد الإلكتروني"), { target: { value: "admin@capella.test" } });
    fireEvent.change(screen.getByLabelText("كلمة المرور"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "تسجيل الدخول" }));

    await waitFor(() => expect(login).toHaveBeenCalledWith("admin@capella.test", "secret"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/dashboard"));
  });

  it("shows the refusal and stays on the login screen", async () => {
    login.mockResolvedValue({ ok: false, error: "بيانات الدخول غير صحيحة" });
    render(createElement(LoginScreen));

    fireEvent.change(screen.getByLabelText("البريد الإلكتروني"), { target: { value: "admin@capella.test" } });
    fireEvent.change(screen.getByLabelText("كلمة المرور"), { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "تسجيل الدخول" }));

    expect(await screen.findByText("بيانات الدخول غير صحيحة")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("sends an already signed-in user straight to the dashboard", () => {
    currentUser = { name: "Admin", email: "admin@capella.test", role: "admin", permissionKeys: [] };
    render(createElement(LoginScreen));

    expect(replace).toHaveBeenCalledWith("/dashboard");
  });
});
