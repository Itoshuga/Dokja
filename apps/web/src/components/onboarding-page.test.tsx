import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OnboardingPage } from "@/components/onboarding-page";
import type { LibraryItem } from "@/lib/api";

const SERIES_ID = "00000000-0000-4000-8000-000000000010";
const CHAPTER_ID = "00000000-0000-4000-8000-000000000025";

const mocks = vi.hoisted(() => ({
  addToLibrary: vi.fn(),
  completeOnboarding: vi.fn(),
  getLibrary: vi.fn(),
  getOnboardingStatus: vi.fn(),
  importSeries: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  removeFromLibrary: vi.fn(),
  replace: vi.fn(),
  searchChapters: vi.fn(),
  searchSeries: vi.fn(),
  setInitialProgress: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mocks.push,
    refresh: mocks.refresh,
    replace: mocks.replace,
  }),
}));
vi.mock("@/components/cover-image", () => ({
  CoverImage: ({ alt }: { alt: string }) => <span aria-label={alt} />,
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    addToLibrary: mocks.addToLibrary,
    completeOnboarding: mocks.completeOnboarding,
    getLibrary: mocks.getLibrary,
    getOnboardingStatus: mocks.getOnboardingStatus,
    importSeries: mocks.importSeries,
    removeFromLibrary: mocks.removeFromLibrary,
    searchChapters: mocks.searchChapters,
    searchSeries: mocks.searchSeries,
    setInitialProgress: mocks.setInitialProgress,
  };
});

function libraryItem(overrides: Partial<LibraryItem> = {}): LibraryItem {
  return {
    entryId: "00000000-0000-4000-8000-000000000100",
    status: "PLANNED",
    notifyNewChapters: false,
    addedAt: "2026-08-22T00:00:00.000Z",
    updatedAt: "2026-08-22T00:00:00.000Z",
    lastReadAt: null,
    latestChapterAt: "2026-08-22T00:00:00.000Z",
    series: {
      id: SERIES_ID,
      slug: "solo-leveling",
      title: "Solo Leveling",
      type: "MANHWA",
      status: "COMPLETED",
      coverUrl: null,
    },
    progress: {
      read: 0,
      total: 200,
      percentage: 0,
      nextChapter: { id: CHAPTER_ID, numberLabel: "1" },
    },
    remaining: 200,
    isUpToDate: false,
    ...overrides,
  };
}

let items: LibraryItem[];

function libraryResponse() {
  return {
    data: {
      items,
      continueReading: [],
      counts: {
        ALL: items.length,
        READING: 0,
        PLANNED: items.length,
        PAUSED: 0,
        COMPLETED: 0,
        DROPPED: 0,
      },
      pagination: {
        page: 1,
        perPage: 50,
        totalItems: items.length,
        totalPages: items.length ? 1 : 0,
      },
    },
  };
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <OnboardingPage />
    </QueryClientProvider>,
  );
}

describe("OnboardingPage", () => {
  beforeEach(() => {
    vi.useRealTimers();
    window.localStorage.clear();
    items = [];
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.getOnboardingStatus.mockResolvedValue({
      data: { completed: false, completedAt: null },
    });
    mocks.getLibrary.mockImplementation(async () => libraryResponse());
    mocks.completeOnboarding.mockResolvedValue({
      data: { completed: true, completedAt: "2026-08-22T00:00:00.000Z" },
    });
    mocks.searchSeries.mockResolvedValue({
      data: [
        {
          provider: "MANGA_UPDATES",
          externalId: "42",
          title: "Solo Leveling",
          type: "MANHWA",
          coverUrl: null,
        },
      ],
      pagination: {
        page: 1,
        perPage: 25,
        totalItems: 1,
        totalPages: 1,
      },
    });
    mocks.importSeries.mockResolvedValue({
      data: {
        created: true,
        series: {
          id: SERIES_ID,
          slug: "solo-leveling",
          title: "Solo Leveling",
          type: "MANHWA",
          status: "COMPLETED",
        },
        source: { provider: "MANGA_UPDATES", externalId: "42" },
      },
    });
    mocks.addToLibrary.mockImplementation(async () => {
      items = [libraryItem()];
      return {
        data: {
          seriesId: SERIES_ID,
          inLibrary: true,
          status: "PLANNED",
          notifyNewChapters: false,
        },
      };
    });
    mocks.removeFromLibrary.mockImplementation(async () => {
      items = [];
      return {
        data: {
          seriesId: SERIES_ID,
          inLibrary: false,
          progressPreserved: true,
        },
      };
    });
    mocks.searchChapters.mockResolvedValue({
      data: [
        {
          id: CHAPTER_ID,
          numberLabel: "10.5",
          title: "Special",
          volume: null,
        },
      ],
    });
    mocks.setInitialProgress.mockResolvedValue({
      data: {
        seriesId: SERIES_ID,
        mode: "READING",
        markedThrough: 10,
        targetChapterId: CHAPTER_ID,
        libraryStatus: "READING",
        notifyNewChapters: true,
        progress: {
          read: 10,
          total: 200,
          percentage: 5,
          nextChapter: null,
        },
      },
    });
  });

  it("keeps Welcome short and opens the shared series search", async () => {
    renderPage();
    expect(
      await screen.findByRole("heading", {
        name: "Votre prochaine lecture commence ici.",
      }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Commencer" }));
    expect(
      screen.getByRole("heading", { name: "Que lisez-vous en ce moment ?" }),
    ).toBeTruthy();
  });

  it("allows Skip and routes to Home after persisted completion", async () => {
    renderPage();
    fireEvent.click(
      await screen.findByRole("button", { name: "Passer pour l’instant" }),
    );
    await waitFor(() => expect(mocks.completeOnboarding).toHaveBeenCalled());
    expect(mocks.replace).toHaveBeenCalledWith("/home");
  });

  it("searches, adds and removes multiple-selection entries incrementally", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Commencer" }));
    const input = screen.getByRole("searchbox");
    fireEvent.change(input, { target: { value: "Solo" } });
    act(() => vi.advanceTimersByTime(320));

    const add = await screen.findByRole("button", {
      name: "Ajouter Solo Leveling",
    });
    fireEvent.click(add);
    await waitFor(() =>
      expect(screen.getByLabelText("Retirer Solo Leveling")).toBeTruthy(),
    );
    expect(mocks.importSeries).toHaveBeenCalledWith({
      provider: "MANGA_UPDATES",
      externalId: "42",
    });
    expect(mocks.addToLibrary).toHaveBeenCalledWith(SERIES_ID, "PLANNED");

    fireEvent.click(screen.getByRole("button", { name: "Continuer (1)" }));
    expect(
      await screen.findByRole("heading", { name: "Où en êtes-vous ?" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retour" }));
    expect(await screen.findByLabelText("Retirer Solo Leveling")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Retirer Solo Leveling"));
    await waitFor(() =>
      expect(screen.queryByLabelText("Retirer Solo Leveling")).toBeNull(),
    );
  });

  it("shows loading then an explicit no-results state", async () => {
    let settleSearch!: (value: {
      data: never[];
      pagination: {
        page: number;
        perPage: number;
        totalItems: number;
        totalPages: number;
      };
    }) => void;
    mocks.searchSeries.mockReturnValue(
      new Promise((resolve) => {
        settleSearch = resolve;
      }),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Commencer" }));
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "Absent" },
    });
    act(() => vi.advanceTimersByTime(320));

    expect(await screen.findByLabelText("Recherche en cours")).toBeTruthy();
    await act(async () => {
      settleSearch({
        data: [],
        pagination: {
          page: 1,
          perPage: 25,
          totalItems: 0,
          totalPages: 0,
        },
      });
    });
    expect(
      await screen.findByText("Aucun résultat pour « Absent »"),
    ).toBeTruthy();
  });

  it("exposes a retryable series-search error", async () => {
    mocks.searchSeries.mockRejectedValueOnce(new Error("provider down"));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Commencer" }));
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "Solo" },
    });
    act(() => vi.advanceTimersByTime(320));

    expect(
      await screen.findByText("La recherche est momentanément indisponible."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeTruthy();
  });

  it("restores persisted Library selections after a remount", async () => {
    items = [libraryItem()];
    mocks.getLibrary.mockResolvedValue(libraryResponse());
    window.localStorage.setItem("dokja:onboarding-step", "2");

    const firstRender = renderPage();
    expect(await screen.findByLabelText("Retirer Solo Leveling")).toBeTruthy();
    firstRender.unmount();

    renderPage();
    expect(await screen.findByLabelText("Retirer Solo Leveling")).toBeTruthy();
  });

  it("supports decimal chapter lookup and saves one initial-progress operation", async () => {
    items = [libraryItem()];
    mocks.getLibrary.mockResolvedValue(libraryResponse());
    window.localStorage.setItem("dokja:onboarding-step", "3");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();

    await screen.findByRole("heading", { name: "Où en êtes-vous ?" });
    fireEvent.click(screen.getByRole("button", { name: "En lecture" }));
    const chapterInput = screen.getByLabelText("Dernier chapitre lu");
    fireEvent.change(chapterInput, { target: { value: "10.5" } });
    act(() => vi.advanceTimersByTime(220));
    fireEvent.click(
      await screen.findByRole("button", { name: /Chapitre 10\.5/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() =>
      expect(mocks.setInitialProgress).toHaveBeenCalledWith(SERIES_ID, {
        mode: "READING",
        chapterId: CHAPTER_ID,
      }),
    );
    expect(await screen.findByText("Enregistré")).toBeTruthy();
  });

  it("maps Planned and Finished to independent robust mutations", async () => {
    items = [libraryItem()];
    mocks.getLibrary.mockResolvedValue(libraryResponse());
    window.localStorage.setItem("dokja:onboarding-step", "3");
    renderPage();
    await screen.findByRole("button", { name: "Tout lu" });

    fireEvent.click(screen.getByRole("button", { name: "Tout lu" }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() =>
      expect(mocks.setInitialProgress).toHaveBeenCalledWith(SERIES_ID, {
        mode: "FINISHED",
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Pas commencé" }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() =>
      expect(mocks.setInitialProgress).toHaveBeenLastCalledWith(SERIES_ID, {
        mode: "PLANNED",
      }),
    );
  });
});
