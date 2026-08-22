import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CoverWall } from "@/components/cover-wall";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: mocks.useQuery,
}));
vi.mock("@/components/cover-image", () => ({
  CoverImage: ({ alt, src }: { alt: string; src: string }) => (
    <span aria-label={alt} data-src={src} data-testid="catalog-cover" />
  ),
}));

describe("CoverWall", () => {
  beforeEach(() => {
    mocks.useQuery.mockReset();
  });

  it("renders a regular eight-card fallback when the catalog is unavailable", () => {
    mocks.useQuery.mockReturnValue({
      data: undefined,
      isError: true,
    });

    render(<CoverWall />);

    const wall = screen.getByTestId("landing-cover-wall");
    const cards = Array.from(
      wall.querySelectorAll<HTMLElement>(".landing-cover-card"),
    );

    expect(screen.getAllByTestId("landing-cover-fallback")).toHaveLength(8);
    expect(cards).toHaveLength(8);
    expect(cards.every((card) => card.dataset.mobile === "true")).toBe(true);
    expect(cards.every((card) => card.dataset.tablet === "true")).toBe(true);
    expect(cards[0]?.style.getPropertyValue("--cover-rotate")).toBe("-10deg");
    expect(cards[7]?.style.getPropertyValue("--cover-rotate")).toBe("10deg");
    expect(cards[0]?.style.getPropertyValue("--cover-bottom")).toBe(
      cards[7]?.style.getPropertyValue("--cover-bottom"),
    );
  });

  it("renders each distinct catalog cover exactly once", () => {
    mocks.useQuery.mockReturnValue({
      data: {
        data: [
          {
            id: "series-1",
            slug: "series-one",
            title: "Series One",
            coverUrl: "https://example.com/series-one.jpg",
          },
          {
            id: "series-2",
            slug: "series-two",
            title: "Series Two",
            coverUrl: "https://example.com/series-two.jpg",
          },
          {
            id: "series-1-copy",
            slug: "series-one-copy",
            title: "Series One Copy",
            coverUrl: "https://example.com/series-one.jpg",
          },
        ],
      },
      isError: false,
    });

    render(<CoverWall />);

    const catalogCovers = screen.getAllByTestId("catalog-cover");
    expect(catalogCovers).toHaveLength(2);
    expect(screen.queryByTestId("landing-cover-fallback")).toBeNull();
    expect(
      new Set(catalogCovers.map((cover) => cover.getAttribute("data-src")))
        .size,
    ).toBe(catalogCovers.length);
  });
});
