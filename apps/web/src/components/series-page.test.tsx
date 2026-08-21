import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SeriesPage } from "@/components/series-page";

const mocks = vi.hoisted(() => ({
  libraryMutate: vi.fn(),
  statusMutate: vi.fn(),
  chapterMutate: vi.fn(),
  bulkMutate: vi.fn(),
  preferenceMutate: vi.fn(),
  routerPush: vi.fn(),
  useMutation: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.routerPush }),
}));
vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => <span aria-label={alt} />,
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { access_token: "token" } }),
  useQueryClient: () => ({
    cancelQueries: vi.fn(),
    getQueryData: vi.fn(),
    setQueryData: vi.fn(),
    invalidateQueries: vi.fn(),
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
    mocks.useMutation
      .mockReset()
      .mockReturnValueOnce({ mutate: mocks.libraryMutate, isPending: false })
      .mockReturnValueOnce({ mutate: mocks.statusMutate, isPending: false })
      .mockReturnValueOnce({ mutate: mocks.chapterMutate, isPending: false })
      .mockReturnValueOnce({ mutate: mocks.bulkMutate, isPending: false })
      .mockReturnValueOnce({
        mutate: mocks.preferenceMutate,
        isPending: false,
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
});
