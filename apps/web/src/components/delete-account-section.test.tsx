import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DeleteAccountSection } from "@/components/delete-account-section";
import { ApiError, deleteAccount } from "@/lib/api";
import { detachLocalPush } from "@/lib/push";
import { createClient } from "@/lib/supabase/client";

const mocks = vi.hoisted(() => ({
  clear: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return { ...actual, useQueryClient: () => ({ clear: mocks.clear }) };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, replace: mocks.replace }),
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, deleteAccount: vi.fn() };
});
vi.mock("@/lib/push", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/push")>();
  return { ...actual, detachLocalPush: vi.fn() };
});
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

async function openAndConfirm() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Supprimer le compte" }));
  await user.type(
    screen.getByLabelText("Confirmez votre mot de passe"),
    "secret",
  );
  await user.type(
    screen.getByLabelText(/Saisissez DELETE pour confirmer/),
    "DELETE",
  );
  return user;
}

describe("DeleteAccountSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    vi.mocked(createClient).mockReturnValue({
      auth: {
        signInWithPassword: mocks.signInWithPassword,
        signOut: mocks.signOut,
      },
    } as unknown as ReturnType<typeof createClient>);
    mocks.signInWithPassword.mockResolvedValue({
      data: { session: { access_token: "fresh-access-token" } },
      error: null,
    });
    mocks.signOut.mockResolvedValue({ error: null });
    vi.mocked(deleteAccount).mockResolvedValue();
    vi.mocked(detachLocalPush).mockResolvedValue();
  });

  it("requires a password and the exact destructive confirmation", async () => {
    const user = userEvent.setup();
    render(<DeleteAccountSection email="reader@example.test" />);

    await user.click(
      screen.getByRole("button", { name: "Supprimer le compte" }),
    );
    const finalButton = screen.getByRole("button", {
      name: "Supprimer mon compte",
    });
    expect(finalButton).toHaveProperty("disabled", true);

    await user.type(
      screen.getByLabelText("Confirmez votre mot de passe"),
      "secret",
    );
    await user.type(
      screen.getByLabelText(/Saisissez DELETE pour confirmer/),
      "delete",
    );
    expect(finalButton).toHaveProperty("disabled", true);

    await user.clear(screen.getByLabelText(/Saisissez DELETE pour confirmer/));
    await user.type(
      screen.getByLabelText(/Saisissez DELETE pour confirmer/),
      "DELETE",
    );
    expect(finalButton).toHaveProperty("disabled", false);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Supprimer le compte" }),
    );
  });

  it("reauthenticates with Supabase, deletes, purges local state and lands safely", async () => {
    window.localStorage.setItem("dokja:onboarding-step", "2");
    render(<DeleteAccountSection email="reader@example.test" />);
    const user = await openAndConfirm();

    await user.click(
      screen.getByRole("button", { name: "Supprimer mon compte" }),
    );

    await waitFor(() =>
      expect(mocks.signInWithPassword).toHaveBeenCalledWith({
        email: "reader@example.test",
        password: "secret",
      }),
    );
    expect(deleteAccount).toHaveBeenCalledWith("fresh-access-token");
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/"));
    expect(mocks.clear).toHaveBeenCalledOnce();
    expect(window.localStorage.getItem("dokja:onboarding-step")).toBeNull();
    expect(detachLocalPush).toHaveBeenCalledOnce();
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });

  it("keeps the dialog open and sends no delete when reauthentication fails", async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: { session: null },
      error: new Error("invalid credentials"),
    });
    render(<DeleteAccountSection email="reader@example.test" />);
    const user = await openAndConfirm();

    await user.click(
      screen.getByRole("button", { name: "Supprimer mon compte" }),
    );

    expect((await screen.findByRole("alert")).textContent).toMatch(
      /mot de passe n’a pas pu être confirmé/,
    );
    expect(screen.getByRole("dialog").hasAttribute("open")).toBe(true);
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("does not clean up or close the dialog after an API failure", async () => {
    vi.mocked(deleteAccount).mockRejectedValue(
      new ApiError("Suppression indisponible.", 503, "ACCOUNT_DELETION_FAILED"),
    );
    render(<DeleteAccountSection email="reader@example.test" />);
    await openAndConfirm();

    const finalButton = screen.getByRole("button", {
      name: "Supprimer mon compte",
    });
    fireEvent.click(finalButton);
    fireEvent.click(finalButton);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Suppression indisponible.",
    );
    expect(deleteAccount).toHaveBeenCalledOnce();
    expect(mocks.clear).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog").hasAttribute("open")).toBe(true);
  });
});
