import type {
  LibraryItemRecord,
  ProgressSnapshot,
  SeriesDetailRecord,
} from "@dokja/database";

export interface TrackingPersistence {
  findSeriesBySlug(
    slug: string,
    userId: string | null,
    page: number,
    perPage: number,
  ): Promise<SeriesDetailRecord | null>;
  listLibrary(userId: string): Promise<readonly LibraryItemRecord[]>;
  addToLibrary(userId: string, seriesId: string): Promise<unknown | null>;
  removeFromLibrary(userId: string, seriesId: string): Promise<boolean>;
  setChapterRead(
    userId: string,
    chapterId: string,
    read: boolean,
  ): Promise<string | null>;
  readThrough(
    userId: string,
    seriesId: string,
    chapterId: string,
  ): Promise<Readonly<{ markedThrough: number }> | null>;
  getProgress(userId: string, seriesId: string): Promise<ProgressSnapshot>;
}

export const TRACKING_PERSISTENCE = Symbol("TRACKING_PERSISTENCE");
