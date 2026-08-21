import { describe, expect, it } from "vitest";

import type { SeriesDetailResponse } from "@/lib/api";
import {
  readThroughInCache,
  setLibraryState,
  toggleChapterInCache,
  type SeriesCache,
} from "@/lib/series-cache";

const ids = [1, 2, 3, 4, 5].map(
  (value) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`,
);

function cache(readIndexes: number[] = []): SeriesCache {
  const response: SeriesDetailResponse = {
    data: {
      series: {
        id: "00000000-0000-4000-8000-000000000100",
        slug: "series",
        title: "Series",
        description: null,
        type: "MANGA",
        status: "ONGOING",
        originalLanguage: null,
        publicationYear: null,
        coverUrl: null,
        alternativeTitles: [],
      },
      inLibrary: false,
      libraryStatus: null,
      notifyNewChapters: null,
      progress: {
        read: readIndexes.length,
        total: 5,
        percentage: readIndexes.length * 20,
        nextChapter: null,
      },
      chapters: ["1", "2", "2.5", "3", "4"].map((numberLabel, index) => ({
        id: ids[index]!,
        number: numberLabel,
        numberLabel,
        volume: null,
        variant: "main",
        title: null,
        publishedAt: null,
        read: readIndexes.includes(index),
      })),
      pagination: { page: 1, perPage: 50, totalItems: 5, totalPages: 1 },
    },
  };
  return { pages: [response], pageParams: [1] };
}

describe("series optimistic cache", () => {
  it("adds a series as Planned with notifications disabled", () => {
    const added = setLibraryState(cache(), true);
    expect(added.pages[0]?.data.libraryStatus).toBe("PLANNED");
    expect(added.pages[0]?.data.notifyNewChapters).toBe(false);
    const removed = setLibraryState(added, false);
    expect(removed.pages[0]?.data.notifyNewChapters).toBeNull();
  });

  it("toggles a chapter and recalculates progress immediately", () => {
    const updated = toggleChapterInCache(cache(), ids[0]!, true);
    expect(updated.pages[0]?.data.chapters[0]?.read).toBe(true);
    expect(updated.pages[0]?.data.progress).toMatchObject({
      read: 1,
      total: 5,
      percentage: 20,
      nextChapter: { numberLabel: "2" },
    });
    expect(updated.pages[0]?.data.inLibrary).toBe(true);
  });

  it("keeps the first unread hole as Continue Reading", () => {
    const updated = toggleChapterInCache(cache([0, 1, 3]), ids[4]!, true);
    expect(updated.pages[0]?.data.progress.nextChapter?.numberLabel).toBe(
      "2.5",
    );
  });

  it("read-through includes decimal chapters and stops at the target", () => {
    const updated = readThroughInCache(cache(), ids[3]!);
    expect(
      updated.pages[0]?.data.chapters.map((chapter) => chapter.read),
    ).toEqual([true, true, true, true, false]);
    expect(updated.pages[0]?.data.progress).toMatchObject({
      read: 4,
      percentage: 80,
    });
  });
});
