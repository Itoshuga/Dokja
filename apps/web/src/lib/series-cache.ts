import type { InfiniteData } from "@tanstack/react-query";

import type { LibraryStatus, Progress, SeriesDetailResponse } from "@/lib/api";

export type SeriesCache = InfiniteData<SeriesDetailResponse, number>;

function withProgress(
  cache: SeriesCache,
  progress: Progress,
  inLibrary?: boolean,
  libraryStatus?: LibraryStatus | null,
) {
  return {
    ...cache,
    pages: cache.pages.map((page) => ({
      ...page,
      data: {
        ...page.data,
        ...(inLibrary === undefined
          ? {}
          : {
              inLibrary,
              libraryStatus: inLibrary
                ? (libraryStatus ??
                  (page.data.libraryStatus === "PLANNED" ||
                  page.data.libraryStatus === null
                    ? "READING"
                    : page.data.libraryStatus))
                : null,
              notifyNewChapters: inLibrary
                ? page.data.libraryStatus === "PLANNED" ||
                  page.data.libraryStatus === null
                  ? true
                  : (page.data.notifyNewChapters ?? true)
                : null,
            }),
        progress,
      },
    })),
  };
}

function progressAfter(
  cache: SeriesCache,
  changedCount: number,
  chapters: readonly { id: string; numberLabel: string; read: boolean }[],
) {
  const current = cache.pages[0]?.data.progress;
  if (!current) return null;
  const read = Math.min(
    current.total,
    Math.max(0, current.read + changedCount),
  );
  const next = chapters.find((chapter) => !chapter.read);
  return {
    read,
    total: current.total,
    percentage:
      current.total === 0 ? 0 : Math.round((read / current.total) * 1_000) / 10,
    nextChapter: next ? { id: next.id, numberLabel: next.numberLabel } : null,
  };
}

export function toggleChapterInCache(
  cache: SeriesCache,
  chapterId: string,
  read: boolean,
) {
  let changed = 0;
  const pages = cache.pages.map((page) => ({
    ...page,
    data: {
      ...page.data,
      ...(read ? { inLibrary: true } : {}),
      chapters: page.data.chapters.map((chapter) => {
        if (chapter.id !== chapterId || chapter.read === read) return chapter;
        changed += read ? 1 : -1;
        return { ...chapter, read };
      }),
    },
  }));
  const chapters = pages.flatMap((page) => page.data.chapters);
  const progress = progressAfter(cache, changed, chapters);
  return progress
    ? withProgress({ ...cache, pages }, progress, read ? true : undefined)
    : cache;
}

export function readThroughInCache(cache: SeriesCache, chapterId: string) {
  const ordered = cache.pages.flatMap((page) => page.data.chapters);
  const targetIndex = ordered.findIndex((chapter) => chapter.id === chapterId);
  if (targetIndex < 0) return cache;
  const ids = new Set(
    ordered.slice(0, targetIndex + 1).map((chapter) => chapter.id),
  );
  let changed = 0;
  const pages = cache.pages.map((page) => ({
    ...page,
    data: {
      ...page.data,
      inLibrary: true,
      chapters: page.data.chapters.map((chapter) => {
        if (!ids.has(chapter.id) || chapter.read) return chapter;
        changed += 1;
        return { ...chapter, read: true };
      }),
    },
  }));
  const chapters = pages.flatMap((page) => page.data.chapters);
  const progress = progressAfter(cache, changed, chapters);
  return progress ? withProgress({ ...cache, pages }, progress, true) : cache;
}

export function replaceSeriesProgress(
  cache: SeriesCache,
  progress: Progress,
  inLibrary?: boolean,
  libraryStatus?: LibraryStatus | null,
) {
  return withProgress(cache, progress, inLibrary, libraryStatus);
}

export function setLibraryState(
  cache: SeriesCache,
  inLibrary: boolean,
  status: LibraryStatus = "PLANNED",
) {
  return {
    ...cache,
    pages: cache.pages.map((page) => ({
      ...page,
      data: {
        ...page.data,
        inLibrary,
        libraryStatus: inLibrary ? status : null,
        notifyNewChapters: inLibrary ? status === "READING" : null,
      },
    })),
  };
}
