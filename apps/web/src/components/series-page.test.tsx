import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SeriesPage } from "@/components/series-page";
import { activityKeys, homeKeys, markNotificationRead } from "@/lib/api";

const mocks = vi.hoisted(() => ({
  libraryMutate: vi.fn(),
  statusMutate: vi.fn(),
  chapterMutate: vi.fn(),
  bulkMutate: vi.fn(),
  preferenceMutate: vi.fn(),
  markNotificationRead: vi.fn(),
  invalidateQueries: vi.fn(),
  mutationConfigs: [] as unknown[],
  routerPush: vi.fn(),
  useMutation: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.routerPush }),
}));
vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => <span aria-label={alt} />,
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    markNotificationRead: mocks.markNotificationRead,
  };
});
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { access_token: "token" } }),
  useQueryClient: () => ({
    cancelQueries: vi.fn(),
    getQueryData: vi.fn(),
    setQueryData: vi.fn(),
    invalidateQueries: mocks.invalidateQueries,
  }),
  useMutation: mocks.useMutation,
  useInfiniteQuery: () => ({
    isPending: false,
    isError: false,
    hasNextPage: false,
    data: {
      pageParams: [1],
      pages: [
        {
          data: {
            series: {
              id: "00000000-0000-4000-8000-000000000100",
              slug: "solo",
              title: "Solo",
              description: null,
              type: "MANHWA",
              status: "COMPLETED",
              originalLanguage: "ko",
              publicationYear: 2018,
              coverUrl: null,
              alternativeTitles: [],
            },
            inLibrary: false,
            libraryStatus: null,
            notifyNewChapters: null,
            progress: { read: 0, total: 1, percentage: 0, nextChapter: null },
            chapters: [
              {
                id: "00000000-0000-4000-8000-000000000001",
                number: "1",
                numberLabel: "1",
                volume: null,
                variant: "main",
                title: null,
                publishedAt: null,
                read: false,
              },
            ],
            pagination: { page: 1, perPage: 50, totalItems: 1, totalPages: 1 },
          },
        },
      ],
    },
  }),
}));

describe("SeriesPage interactions", () => {
  beforeEach(() => {
    mocks.libraryMutate.mockReset();
    mocks.chapterMutate.mockReset();
    mocks.statusMutate.mockReset();
    mocks.bulkMutate.mockReset();
    mocks.preferenceMutate.mockReset();
    mocks.markNotificationRead.mockReset().mockResolvedValue({
      data: {
        id: "00000000-0000-4000-8000-000000000099",
        readAt: "2026-08-21T12:00:00.000Z",
      },
    });
    mocks.invalidateQueries.mockReset();
    mocks.mutationConfigs.length = 0;
    let mutationIndex = 0;
    const mutations = [
      mocks.libraryMutate,
      mocks.statusMutate,
      mocks.chapterMutate,
      mocks.bulkMutate,
      mocks.preferenceMutate,
    ];
    mocks.useMutation.mockReset().mockImplementation((config) => {
      mocks.mutationConfigs.push(config);
      return {
        mutate: mutations[mutationIndex++ % mutations.length],
        isPending: false,
      };
    });
  });

  it("exposes add-to-library and chapter toggle as large explicit actions", () => {
    render(<SeriesPage slug="solo" />);
    fireEvent.click(
      screen.getByRole("button", { name: "Ajouter à ma bibliothèque" }),
    );
    expect(mocks.libraryMutate).toHaveBeenCalledWith(true);
    fireEvent.click(
      screen.getByRole("button", { name: "Marquer le chapitre 1 comme lu" }),
    );
    expect(mocks.chapterMutate).toHaveBeenCalledWith({
      chapterId: "00000000-0000-4000-8000-000000000001",
      read: true,
    });
  });

  it("marks the in-app notification read after a Push deep link", async () => {
    const notificationId = "00000000-0000-4000-8000-000000000099";
    render(<SeriesPage pushNotificationId={notificationId} slug="solo" />);

    await waitFor(() =>
      expect(markNotificationRead).toHaveBeenCalledWith(notificationId),
    );
  });

  it("invalidates Home after chapter progress advances", () => {
    render(<SeriesPage slug="solo" />);
    const chapterMutation = mocks.mutationConfigs[2] as {
      onSuccess: (
        response: {
          data: {
            progress: {
              read: number;
              total: number;
              percentage: number;
              nextChapter: null;
            };
            libraryStatus: "READING";
          };
        },
        variables: { read: boolean },
      ) => void;
    };

    chapterMutation.onSuccess(
      {
        data: {
          progress: {
            read: 1,
            total: 1,
            percentage: 100,
            nextChapter: null,
          },
          libraryStatus: "READING",
        },
      },
      { read: true },
    );

    expect(mocks.invalidateQueries).toHaveBeenCalledWith({
      queryKey: homeKeys.all,
    });
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({
      queryKey: activityKeys.all,
    });
  });
});
