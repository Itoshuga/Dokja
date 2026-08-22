import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LibraryPage } from "@/components/library-page";
import { activityKeys, homeKeys } from "@/lib/api";

const mocks = vi.hoisted(() => ({
  invalidateQueries: vi.fn(),
  mutationConfigs: [] as unknown[],
  cancelQueries: vi.fn(),
  getQueryData: vi.fn(),
  setQueryData: vi.fn(),
  statusMutate: vi.fn(),
  preferenceMutate: vi.fn(),
  removeMutate: vi.fn(),
  useInfiniteQuery: vi.fn(),
  useMutation: vi.fn(),
}));

vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => <span aria-label={alt} />,
}));
vi.mock("@tanstack/react-query", () => ({
  useInfiniteQuery: mocks.useInfiniteQuery,
  useMutation: mocks.useMutation,
  useQueryClient: () => ({
    invalidateQueries: mocks.invalidateQueries,
    cancelQueries: mocks.cancelQueries,
    getQueryData: mocks.getQueryData,
    setQueryData: mocks.setQueryData,
  }),
}));

const item = {
  entryId: "00000000-0000-4000-8000-000000000001",
  status: "READING" as const,
  notifyNewChapters: true,
  addedAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  lastReadAt: "2026-01-02T00:00:00.000Z",
  latestChapterAt: "2026-01-02T00:00:00.000Z",
  series: {
    id: "00000000-0000-4000-8000-000000000002",
    slug: "solo",
    title: "Solo Leveling",
    type: "MANHWA" as const,
    status: "ONGOING" as const,
    coverUrl: null,
  },
  progress: {
    read: 1,
    total: 2,
    percentage: 50,
    nextChapter: {
      id: "00000000-0000-4000-8000-000000000003",
      numberLabel: "2",
    },
  },
  remaining: 1,
  isUpToDate: false,
};

function queryResult(items = [item]) {
  return {
    data: {
      pageParams: [1],
      pages: [
        {
          data: {
            items,
            continueReading: items,
            counts: {
              ALL: items.length,
              READING: items.length,
              PLANNED: 0,
              PAUSED: 0,
              COMPLETED: 0,
              DROPPED: 0,
            },
            pagination: {
              page: 1,
              perPage: 24,
              totalItems: items.length,
              totalPages: items.length ? 1 : 0,
            },
          },
        },
      ],
    },
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    refetch: vi.fn(),
    fetchNextPage: vi.fn(),
  };
}

describe("LibraryPage", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/library");
    Object.values(mocks).forEach((mock) => {
      if (typeof mock === "function") mock.mockReset();
    });
    mocks.mutationConfigs.length = 0;
    let mutationIndex = 0;
    const mutations = [
      mocks.statusMutate,
      mocks.preferenceMutate,
      mocks.removeMutate,
    ];
    mocks.useMutation.mockImplementation((config) => {
      mocks.mutationConfigs.push(config);
      return {
        mutate: mutations[mutationIndex++ % mutations.length],
        isPending: false,
      };
    });
  });

  it("shows a useful empty state linked to Explore", () => {
    mocks.useInfiniteQuery.mockReturnValue(queryResult([]));
    render(<LibraryPage />);
    expect(screen.getByText("Votre bibliothèque est vide")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Explorer/i }).getAttribute("href"),
    ).toBe("/explore");
  });

  it("links Continue Reading to the first unread chapter", () => {
    mocks.useInfiniteQuery.mockReturnValue(queryResult());
    render(<LibraryPage />);

    const continueLink = screen
      .getAllByRole("link")
      .find((link) => link.getAttribute("href")?.includes("?chapter="));
    expect(continueLink?.getAttribute("href")).toBe(
      "/series/solo?chapter=00000000-0000-4000-8000-000000000003#chapters",
    );
  });

  it("combines URL-backed filters and search with keyboard controls", async () => {
    const user = userEvent.setup();
    mocks.useInfiniteQuery.mockReturnValue(queryResult());
    render(<LibraryPage />);

    const searchbox = screen.getByRole("searchbox");
    await user.type(searchbox, "Solo");
    expect(window.location.search).toContain("q=Solo");
    await user.keyboard("{Escape}");
    expect((searchbox as HTMLInputElement).value).toBe("");

    const planned = screen.getByRole("button", { name: /^À lire/ });
    planned.focus();
    await user.keyboard(" ");
    expect(planned.getAttribute("aria-pressed")).toBe("true");
    expect(window.location.search).toContain("status=planned");
  });

  it("offers an accessible touch-friendly status dialog", async () => {
    const user = userEvent.setup();
    mocks.useInfiniteQuery.mockReturnValue(queryResult());
    render(<LibraryPage />);

    await user.click(
      screen.getByRole("button", { name: /Modifier le statut/ }),
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: /En pause/ }));
    expect(mocks.statusMutate).toHaveBeenCalledWith({
      seriesId: item.series.id,
      status: "PAUSED",
    });
  });

  it("removes a paused item from Continue Reading optimistically and rolls back", async () => {
    mocks.useInfiniteQuery.mockReturnValue(queryResult());
    const previous = queryResult().data;
    mocks.getQueryData.mockReturnValue(previous);
    render(<LibraryPage />);

    const mutation = mocks.mutationConfigs[0] as {
      onMutate: (variables: {
        seriesId: string;
        status: "PAUSED";
      }) => Promise<{ previous: typeof previous }>;
      onError: (
        error: Error,
        variables: { seriesId: string; status: "PAUSED" },
        context: { previous: typeof previous },
      ) => void;
      onSettled: () => void;
    };
    const variables = { seriesId: item.series.id, status: "PAUSED" } as const;
    const context = await mutation.onMutate(variables);
    const optimistic = mocks.setQueryData.mock.calls[0]?.[1];
    expect(optimistic.pages[0].data.items).toEqual([]);
    expect(optimistic.pages[0].data.continueReading).toEqual([]);

    mutation.onError(new Error("network"), variables, context);
    expect(mocks.setQueryData.mock.calls.at(-1)?.[1]).toBe(previous);

    mutation.onSettled();
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({
      queryKey: homeKeys.all,
    });
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({
      queryKey: activityKeys.all,
    });
  });
});
