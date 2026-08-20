import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LibraryPage } from "@/components/library-page";

const mocks = vi.hoisted(() => ({ useQuery: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.useQuery }));

describe("LibraryPage", () => {
  beforeEach(() => mocks.useQuery.mockReset());

  it("shows a useful empty state linked to Explore", () => {
    mocks.useQuery.mockReturnValue({
      data: { data: [] },
      isPending: false,
      isError: false,
    });
    render(<LibraryPage />);
    expect(screen.getByText("Votre bibliothèque est vide")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Explorer/i }).getAttribute("href"),
    ).toBe("/explore");
  });
});
