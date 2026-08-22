import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Landing from "@/app/page";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
  }),
}));
vi.mock("@/components/cover-wall", () => ({
  CoverWall: () => <div data-testid="landing-cover-wall" />,
}));

describe("landing route session", () => {
  beforeEach(() => {
    mocks.getUser.mockReset();
  });

  it("renders the anonymous state from the server when no claim exists", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });

    render(await Landing());

    expect(screen.getByRole("link", { name: "Connexion" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Tableau de bord" })).toBeNull();
  });

  it("renders the authenticated state directly from the server claim", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "00000000-0000-4000-8000-000000000001" } },
    });

    render(await Landing());

    expect(screen.getByRole("link", { name: "Tableau de bord" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Connexion" })).toBeNull();
  });

  it("keeps the public landing available when auth is unavailable", async () => {
    mocks.getUser.mockRejectedValue(new Error("Auth unavailable"));

    render(await Landing());

    expect(screen.getByRole("link", { name: "Connexion" })).toBeTruthy();
    expect(screen.getByTestId("landing-cover-wall")).toBeTruthy();
  });
});
