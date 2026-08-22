import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { LandingPage } from "@/components/landing-page";

vi.mock("@/components/cover-wall", () => ({
  CoverWall: () => <div data-testid="landing-cover-wall" />,
}));

describe("LandingPage", () => {
  it("shows the anonymous navigation and calls to action", () => {
    render(<LandingPage authenticated={false} />);

    const navigation = screen.getByRole("navigation", {
      name: "Navigation publique",
    });
    expect(
      within(navigation)
        .getByRole("link", { name: "Connexion" })
        .getAttribute("href"),
    ).toBe("/login");
    expect(
      within(navigation)
        .getByRole("link", { name: "Inscription" })
        .getAttribute("href"),
    ).toBe("/signup");
    expect(
      screen.getByRole("link", { name: /Commencer/ }).getAttribute("href"),
    ).toBe("/signup");
    expect(
      screen.getByRole("link", { name: "Explorer" }).getAttribute("href"),
    ).toBe("/explore");
    expect(screen.queryByRole("link", { name: "Tableau de bord" })).toBeNull();
  });

  it("shows the authenticated navigation and calls to action", () => {
    render(<LandingPage authenticated />);

    expect(
      screen
        .getByRole("link", { name: "Tableau de bord" })
        .getAttribute("href"),
    ).toBe("/home");
    expect(
      screen.getByRole("link", { name: /Ouvrir Dokja/ }).getAttribute("href"),
    ).toBe("/home");
    expect(
      screen.getByRole("link", { name: "Explorer" }).getAttribute("href"),
    ).toBe("/explore");
    expect(screen.queryByRole("link", { name: "Connexion" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Inscription" })).toBeNull();
  });

  it("keeps the product promise as the unique heading", () => {
    render(<LandingPage authenticated={false} />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(
      "Suivez chaque chapitre.",
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(
      "Ne perdez jamais le fil.",
    );
    expect(screen.getByTestId("landing-cover-wall")).toBeTruthy();
  });
});
