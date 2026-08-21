import type {
  LibraryItemRecord,
  LibraryListOptions,
  LibraryPageRecord,
  ProgressSnapshot,
  SeriesDetailRecord,
} from "@dokja/database";

export interface TrackingPersistence {
  findSeriesBySlug(
    slug: string,
    userId: string | null,
    page: number,
    perPage: number,
    chapterId: string | null,
  ): Promise<SeriesDetailRecord | null>;
  listLibrary(
    userId: string,
    options: LibraryListOptions,
  ): Promise<LibraryPageRecord>;
  addToLibrary(
    userId: string,
    seriesId: string,
    status?: LibraryItemRecord["status"],
  ): Promise<Readonly<{
    status: LibraryItemRecord["status"];
    notifyNewChapters: boolean;
  }> | null>;
  updateLibraryStatus(
    userId: string,
    seriesId: string,
    status: LibraryItemRecord["status"],
  ): Promise<Readonly<{
    status: LibraryItemRecord["status"];
    notifyNewChapters: boolean;
  }> | null>;
  removeFromLibrary(userId: string, seriesId: string): Promise<boolean>;
  setNewChapterNotifications(
    userId: string,
    seriesId: string,
    enabled: boolean,
  ): Promise<Readonly<{ notifyNewChapters: boolean }> | null>;
  setChapterRead(
    userId: string,
    chapterId: string,
    read: boolean,
  ): Promise<Readonly<{
    seriesId: string;
    status: LibraryItemRecord["status"] | null;
  }> | null>;
  readThrough(
    userId: string,
    seriesId: string,
    chapterId: string,
  ): Promise<Readonly<{
    markedThrough: number;
    status: LibraryItemRecord["status"] | null;
  }> | null>;
  getProgress(userId: string, seriesId: string): Promise<ProgressSnapshot>;
}

export const TRACKING_PERSISTENCE = Symbol("TRACKING_PERSISTENCE");
