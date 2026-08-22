import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ActivityPage, groupActivityItems } from "@/components/activity-page";
import type { ActivityItem, ActivityResponse } from "@/lib/api";

const mocks = vi.hoisted(() => ({
  fetchNextPage: vi.fn(),
  refetch: vi.fn(),
  search: new URLSearchParams("scope=following"),
  useInfiniteQuery: vi.fn(),
}));

vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => <span aria-label={alt || undefined} />,
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => mocks.search,
}));
vi.mock("@tanstack/react-query", () => ({
  useInfiniteQuery: mocks.useInfiniteQuery,
}));

const series = {
  id: "00000000-0000-4000-8000-000000000001",
  slug: "solo-leveling",
  title: "Solo Leveling",
  type: "MANHWA" as const,
  status: "ONGOING" as const,
  coverUrl: null,
};

function item(
  id: string,
  activityAt = "2026-08-21T12:00:00.000Z",
  overrides: Partial<ActivityItem> = {},
): ActivityItem {
  return {
    id,
    series: { ...series, id },
    chapters: [
      {
        id: "00000000-0000-4000-8000-000000000011",
        numberLabel: "11",
        read: false,
      },
    ],
    activityAt,
    dateSource: "DISCOVERED",
    allRead: false,
    ...overrides,
  };
}

function page(items: ActivityItem[], nextCursor: string | null = null) {
  return { data: { items, nextCursor } } satisfies ActivityResponse;
}

function loaded(
  pages: ActivityResponse[],
  options: { hasNextPage?: boolean } = {},
) {
  mocks.useInfiniteQuery.mockReturnValue({
    data: { pages },
    isPending: false,
    isError: false,
    hasNextPage: options.hasNextPage ?? false,
    isFetchingNextPage: false,
    fetchNextPage: mocks.fetchNextPage,
    refetch: mocks.refetch,
  });
}

describe("ActivityPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.search = new URLSearchParams("scope=following");
  });

  it("keeps scope and type filters in accessible URLs", () => {
    loaded([page([])]);
    render(<ActivityPage />);

    expect(
      screen.getByRole("tab", { name: "Pour vous" }).getAttribute("href"),
    ).toBe("/activity?scope=following");
    expect(
      screen
        .getByRole("tab", { name: "Tout le catalogue" })
        .getAttribute("href"),
    ).toBe("/activity?scope=all");
    expect(
      screen.getByRole("link", { name: "Manhwa" }).getAttribute("href"),
    ).toBe("/activity?scope=following&type=MANHWA");
  });

  it("groups publication days without shifting them through the local timezone", () => {
    const groups = groupActivityItems(
      [
        item("00000000-0000-4000-8000-000000000021"),
        item("00000000-0000-4000-8000-000000000022", "2026-08-20T12:00:00"),
        item("00000000-0000-4000-8000-000000000023", "2026-08-01T00:00:00Z", {
          dateSource: "PUBLISHED",
        }),
      ],
      new Date("2026-08-21T14:00:00"),
    );

    expect(groups.map(({ label }) => label)).toEqual([
      "Aujourd’hui",
      "Hier",
      "Plus tôt",
    ]);
  });

  it("renders a batch once and links to its first unread chapter", () => {
    loaded([
      page([
        item("00000000-0000-4000-8000-000000000031", undefined, {
          chapters: [
            {
              id: "00000000-0000-4000-8000-000000000201",
              numberLabel: "201",
              read: true,
            },
            {
              id: "00000000-0000-4000-8000-000000000202",
              numberLabel: "202",
              read: false,
            },
            {
              id: "00000000-0000-4000-8000-000000000203",
              numberLabel: "203",
              read: false,
            },
          ],
        }),
      ]),
    ]);
    render(<ActivityPage />);

    const activity = screen.getByRole("link", {
      name: "Solo Leveling, Chapitres 201–203",
    });
    expect(activity.getAttribute("href")).toContain(
      "chapter=00000000-0000-4000-8000-000000000202",
    );
  });

  it("shows the personal empty state with Explore", () => {
    loaded([page([])]);
    render(<ActivityPage />);

    expect(
      screen.getByText("Aucune sortie récente dans votre bibliothèque"),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Explorer les séries" })
        .getAttribute("href"),
    ).toBe("/explore");
  });

  it("offers retry after a global failure", () => {
    mocks.useInfiniteQuery.mockReturnValue({
      isPending: false,
      isError: true,
      refetch: mocks.refetch,
    });
    render(<ActivityPage />);
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(mocks.refetch).toHaveBeenCalledOnce();
  });

  it("renders feed-shaped skeletons while loading", () => {
    mocks.useInfiniteQuery.mockReturnValue({ isPending: true });
    render(<ActivityPage />);
    expect(screen.getByRole("status").getAttribute("aria-label")).toBe(
      "Activité en cours de chargement",
    );
  });

  it("loads another cursor page and removes duplicate boundary items", () => {
    const repeated = item("00000000-0000-4000-8000-000000000041");
    loaded(
      [
        page([repeated], "next"),
        page([
          repeated,
          item("00000000-0000-4000-8000-000000000042", undefined, {
            series: { ...series, title: "Tower of God" },
          }),
        ]),
      ],
      { hasNextPage: true },
    );
    render(<ActivityPage />);

    expect(screen.getAllByText("Solo Leveling")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Afficher plus" }));
    expect(mocks.fetchNextPage).toHaveBeenCalledOnce();
  });
});
