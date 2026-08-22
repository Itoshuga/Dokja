import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HomePage } from "@/components/home-page";
import type { HomeResponse } from "@/lib/api";

const mocks = vi.hoisted(() => ({
  refetch: vi.fn(),
  useQuery: vi.fn(),
}));

vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => <span aria-label={alt} />,
}));
vi.mock("@/components/notification-bell", () => ({
  NotificationBell: () => <a href="/notifications">Notifications</a>,
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: mocks.useQuery,
}));

const series = {
  id: "00000000-0000-4000-8000-000000000001",
  slug: "solo-leveling",
  title: "Solo Leveling",
  type: "MANHWA" as const,
  status: "ONGOING" as const,
  coverUrl: null,
};
const chapter2 = {
  id: "00000000-0000-4000-8000-000000000002",
  numberLabel: "2",
};
const chapter3 = {
  id: "00000000-0000-4000-8000-000000000003",
  numberLabel: "3",
};

function response(data: Partial<HomeResponse["data"]> = {}): HomeResponse {
  return {
    data: {
      libraryCount: 1,
      continueReading: [],
      newChapters: [],
      upToDate: [],
      recentlyRead: [],
      planned: [],
      ...data,
    },
  };
}

function loaded(data: HomeResponse) {
  mocks.useQuery.mockReturnValue({
    data,
    isPending: false,
    isError: false,
    refetch: mocks.refetch,
  });
}

describe("HomePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows an Explore action for an empty library", () => {
    loaded(response({ libraryCount: 0 }));
    render(<HomePage />);

    expect(screen.getByText("Commencez votre suivi")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /Explorer les séries/ })
        .getAttribute("href"),
    ).toBe("/explore");
  });

  it("links Continue Reading to the first canonical unread chapter", () => {
    loaded(
      response({
        continueReading: [
          {
            series,
            progress: { read: 2, total: 5, percentage: 40 },
            nextChapter: chapter2,
            lastReadAt: "2026-08-21T12:00:00.000Z",
          },
        ],
      }),
    );
    render(<HomePage />);

    expect(
      screen
        .getByRole("link", { name: /Reprendre Solo Leveling/ })
        .getAttribute("href"),
    ).toBe(
      "/series/solo-leveling?chapter=00000000-0000-4000-8000-000000000002#chapters",
    );
  });

  it("groups new chapters and focuses the first one", () => {
    loaded(
      response({
        newChapters: [
          {
            series,
            count: 2,
            firstChapter: chapter2,
            lastChapter: chapter3,
            activityAt: "2026-08-21T12:00:00.000Z",
            dateSource: "DISCOVERED",
          },
        ],
      }),
    );
    render(<HomePage />);

    expect(screen.getByText("2 nouveaux")).toBeTruthy();
    expect(screen.getByText("Chapitres 2 → 3")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /2 nouveaux chapitres/ })
        .getAttribute("href"),
    ).toContain(`chapter=${chapter2.id}`);
    expect(
      screen.getByRole("link", { name: "Voir tout" }).getAttribute("href"),
    ).toBe("/activity?scope=following");
  });

  it("renders calm up-to-date and recent-reading sections", () => {
    loaded(
      response({
        upToDate: [{ series, lastReadAt: "2026-08-20T12:00:00.000Z" }],
        recentlyRead: [
          {
            series: {
              ...series,
              id: chapter3.id,
              slug: "tower-of-god",
              title: "Tower of God",
            },
            lastReadChapter: chapter3,
            readAt: new Date().toISOString(),
          },
        ],
      }),
    );
    render(<HomePage />);

    expect(screen.getByRole("heading", { name: "À jour" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Récemment lus" })).toBeTruthy();
    expect(screen.getByText("Tout est à jour")).toBeTruthy();
    expect(screen.getByText("Tower of God")).toBeTruthy();
  });

  it("uses Planned items only when nothing can be continued", () => {
    loaded(
      response({
        planned: [
          {
            series,
            addedAt: "2026-08-21T12:00:00.000Z",
          },
        ],
      }),
    );
    render(<HomePage />);
    expect(screen.getByText("Prêt à commencer ?")).toBeTruthy();
  });

  it("exposes a useful skeleton while loading", () => {
    mocks.useQuery.mockReturnValue({ isPending: true });
    render(<HomePage />);
    expect(screen.getByRole("status").getAttribute("aria-label")).toBe(
      "Accueil en cours de chargement",
    );
  });

  it("allows retrying a global endpoint failure", () => {
    mocks.useQuery.mockReturnValue({
      isPending: false,
      isError: true,
      refetch: mocks.refetch,
    });
    render(<HomePage />);
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(mocks.refetch).toHaveBeenCalledOnce();
  });
});
